'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');

const PORT = Number(process.env.PORT || 8080);
const UPSTREAM_URL = process.env.UPSTREAM_URL;
const DATA_FILE = process.env.ACCESS_DATA_FILE || path.join(process.cwd(), 'data', 'access-control.json');
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const sessions = new Map();

let statePromise = loadState();

async function loadState() {
  try {
    const data = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
    return {
      adminPasswordHash: data.adminPasswordHash || null,
      sitePasswordHash: data.sitePasswordHash || null,
      siteLockEnabled: data.siteLockEnabled === true
    };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { adminPasswordHash: null, sitePasswordHash: null, siteLockEnabled: false };
  }
}

async function saveState(state) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  const temporaryFile = `${DATA_FILE}.tmp`;
  await fs.writeFile(temporaryFile, JSON.stringify(state, null, 2), { mode: 0o600 });
  await fs.rename(temporaryFile, DATA_FILE);
}

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(`scrypt:${salt.toString('base64url')}:${derivedKey.toString('base64url')}`);
    });
  });
}

function verifyPassword(password, storedHash) {
  return new Promise((resolve, reject) => {
    const parts = storedHash && storedHash.split(':');
    if (!parts || parts.length !== 3 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const salt = Buffer.from(parts[1], 'base64url');
    const expected = Buffer.from(parts[2], 'base64url');
    crypto.scrypt(password, salt, expected.length, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(crypto.timingSafeEqual(expected, derivedKey));
    });
  });
}

function parseCookies(request) {
  return Object.fromEntries((request.headers.cookie || '').split(';').filter(Boolean).map((part) => {
    const separator = part.indexOf('=');
    return [part.slice(0, separator).trim(), decodeURIComponent(part.slice(separator + 1).trim())];
  }));
}

function createSession() {
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

function hasSession(request) {
  const token = parseCookies(request).pharmaguides_session;
  const expiresAt = sessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    if (token) sessions.delete(token);
    return false;
  }
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  return true;
}

function setSessionCookie(response, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  response.setHeader('Set-Cookie', `pharmaguides_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secure}`);
}

function clearSessionCookie(response) {
  response.setHeader('Set-Cookie', 'pharmaguides_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
}

function sendJson(response, statusCode, body) {
  const payload = JSON.stringify(body);
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(payload);
}

async function readBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16 * 1024) throw new Error('Die Anfrage ist zu groß.');
  }
  return body;
}

async function readJson(request) {
  return JSON.parse(await readBody(request) || '{}');
}

function passwordIsValid(password) {
  return typeof password === 'string' && password.length >= 8;
}

function unauthorizedPage() {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Passwort erforderlich</title><link rel="stylesheet" href="/assets/css/style.css"></head><body><main class="wrap"><section class="site-access-card"><h1>Passwort erforderlich</h1><p>Diese Website ist geschützt. Geben Sie das Website-Passwort ein, um fortzufahren.</p><form class="admin-form" method="post" action="/api/access/unlock"><label class="field"><span class="field-label">Website-Passwort</span><input class="calc-input" name="password" type="password" autocomplete="current-password" required></label><button class="primary-button" type="submit">Website öffnen</button></form></section></main></body></html>`;
}

function parseFormBody(body) {
  return Object.fromEntries(new URLSearchParams(body));
}

async function handleApi(request, response, url) {
  const state = await statePromise;
  if (url.pathname === '/api/access/status' && request.method === 'GET') {
    sendJson(response, 200, {
      adminSetupRequired: !state.adminPasswordHash,
      adminAuthenticated: hasSession(request),
      siteLockEnabled: state.siteLockEnabled,
      sitePasswordSet: Boolean(state.sitePasswordHash)
    });
    return true;
  }

  if (url.pathname === '/api/access/login' && request.method === 'POST') {
    const body = await readJson(request);
    if (!passwordIsValid(body.password)) {
      sendJson(response, 400, { error: 'Das Passwort muss mindestens 8 Zeichen lang sein.' });
      return true;
    }
    if (state.adminPasswordHash) {
      if (!(await verifyPassword(body.password, state.adminPasswordHash))) {
        sendJson(response, 401, { error: 'Das Admin-Passwort ist nicht korrekt.' });
        return true;
      }
    } else {
      state.adminPasswordHash = await hashPassword(body.password);
      await saveState(state);
    }
    setSessionCookie(response, createSession());
    sendJson(response, 200, { ok: true });
    return true;
  }

  if (url.pathname === '/api/access/unlock' && request.method === 'POST') {
    const rawBody = await readBody(request);
    let body;
    try {
      body = JSON.parse(rawBody || '{}');
    } catch {
      body = parseFormBody(rawBody);
    }
    if (!(await verifyPassword(body.password, state.sitePasswordHash))) {
      sendJson(response, 401, { error: 'Das Website-Passwort ist nicht korrekt.' });
      return true;
    }
    setSessionCookie(response, createSession());
    if ((request.headers.accept || '').includes('text/html')) {
      response.writeHead(303, { Location: '/' });
      response.end();
    } else {
      sendJson(response, 200, { ok: true });
    }
    return true;
  }

  if (url.pathname === '/api/access/logout' && request.method === 'POST') {
    const token = parseCookies(request).pharmaguides_session;
    if (token) sessions.delete(token);
    clearSessionCookie(response);
    sendJson(response, 200, { ok: true });
    return true;
  }

  if (!hasSession(request)) {
    sendJson(response, 401, { error: 'Admin-Anmeldung erforderlich.' });
    return true;
  }

  if (url.pathname === '/api/access/settings' && request.method === 'GET') {
    sendJson(response, 200, {
      siteLockEnabled: state.siteLockEnabled,
      sitePasswordSet: Boolean(state.sitePasswordHash)
    });
    return true;
  }

  if (url.pathname === '/api/access/settings' && request.method === 'PUT') {
    const body = await readJson(request);
    if (typeof body.siteLockEnabled !== 'boolean') {
      sendJson(response, 400, { error: 'siteLockEnabled muss boolean sein.' });
      return true;
    }
    if (body.sitePassword !== undefined && body.sitePassword !== '') {
      if (!passwordIsValid(body.sitePassword)) {
        sendJson(response, 400, { error: 'Das Website-Passwort muss mindestens 8 Zeichen lang sein.' });
        return true;
      }
      state.sitePasswordHash = await hashPassword(body.sitePassword);
    }
    if (body.siteLockEnabled && !state.sitePasswordHash) {
      sendJson(response, 400, { error: 'Zum Aktivieren muss zuerst ein Website-Passwort festgelegt werden.' });
      return true;
    }
    state.siteLockEnabled = body.siteLockEnabled;
    await saveState(state);
    sendJson(response, 200, { ok: true });
    return true;
  }

  if (url.pathname === '/api/access/admin-password' && request.method === 'PUT') {
    const body = await readJson(request);
    if (!passwordIsValid(body.password)) {
      sendJson(response, 400, { error: 'Das Admin-Passwort muss mindestens 8 Zeichen lang sein.' });
      return true;
    }
    state.adminPasswordHash = await hashPassword(body.password);
    await saveState(state);
    sendJson(response, 200, { ok: true });
    return true;
  }

  sendJson(response, 404, { error: 'API-Endpunkt nicht gefunden.' });
  return true;
}

async function proxy(request, response, url) {
  if (!UPSTREAM_URL) {
    response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('UPSTREAM_URL ist nicht konfiguriert.');
    return;
  }
  const target = new URL(UPSTREAM_URL);
  const upstreamBasePath = target.pathname.endsWith('/') ? target.pathname.slice(0, -1) : target.pathname;
  target.pathname = `${upstreamBasePath}${url.pathname}`;
  target.search = url.search;
  const upstreamResponse = await fetch(target, { headers: { Accept: request.headers.accept || '*/*' } });
  const headers = Object.fromEntries(upstreamResponse.headers);
  delete headers['content-encoding'];
  delete headers['content-length'];
  response.writeHead(upstreamResponse.status, headers);
  response.end(Buffer.from(await upstreamResponse.arrayBuffer()));
}

async function requestHandler(request, response) {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith('/api/access/')) {
      await handleApi(request, response, url);
      return;
    }
    const state = await statePromise;
    const isAdminPage = url.pathname === '/admin/' || url.pathname === '/admin';
    const isPublicAsset = url.pathname.startsWith('/assets/');
    if (state.siteLockEnabled && !isAdminPage && !isPublicAsset && !hasSession(request)) {
      response.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(unauthorizedPage());
      return;
    }
    await proxy(request, response, url);
  } catch (error) {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Interner Serverfehler.');
    console.error(error);
  }
}

if (require.main === module) {
  http.createServer(requestHandler).listen(PORT, () => {
    console.log(`PharmaGuides access proxy listening on port ${PORT}`);
  });
}

module.exports = { requestHandler, hashPassword, verifyPassword };
