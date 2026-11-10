'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8'
};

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
    if (typeof password !== 'string' || typeof storedHash !== 'string') {
      resolve(false);
      return;
    }
    const parts = storedHash.split(':');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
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

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseCookies(request) {
  const result = {};
  for (const part of (request.headers.cookie || '').split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const separator = trimmed.indexOf('=');
    if (separator <= 0) continue;
    const name = trimmed.slice(0, separator).trim();
    const rawValue = trimmed.slice(separator + 1).trim();
    try {
      result[name] = decodeURIComponent(rawValue);
    } catch {
      result[name] = rawValue;
    }
  }
  return result;
}

function appendSetCookie(response, cookieHeader) {
  const existing = response.getHeader('Set-Cookie');
  if (!existing) {
    response.setHeader('Set-Cookie', [cookieHeader]);
  } else if (Array.isArray(existing)) {
    response.setHeader('Set-Cookie', [...existing, cookieHeader]);
  } else {
    response.setHeader('Set-Cookie', [existing, cookieHeader]);
  }
}

function isSecureRequest(request) {
  return Boolean(
    (request.socket && request.socket.encrypted) ||
    request.headers['x-forwarded-proto'] === 'https' ||
    process.env.COOKIE_SECURE === 'true'
  );
}

function passwordIsValid(password) {
  return typeof password === 'string' && password.length >= 8;
}

function normalizeBasePath(raw) {
  if (!raw || raw === '/') return '';
  const trimmed = String(raw).trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function canonicalizePathname(rawPathname) {
  if (typeof rawPathname !== 'string' || !rawPathname.startsWith('/')) return null;
  if (rawPathname.includes('\\') || rawPathname.includes('\0')) return null;

  const hadTrailingSlash = rawPathname.length > 1 && rawPathname.endsWith('/');
  const rawSegments = rawPathname.split('/');
  const cleanSegments = [];

  for (let i = 1; i < rawSegments.length; i += 1) {
    const seg = rawSegments[i];
    if (seg === '') continue;
    let decoded;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return null;
    }
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('\0') ||
      /%2e/i.test(seg) ||
      /%2e/i.test(decoded)
    ) {
      return null;
    }
    cleanSegments.push(decoded);
  }

  if (cleanSegments.length === 0) return '/';
  const joined = `/${cleanSegments.join('/')}`;
  const lastSegment = cleanSegments[cleanSegments.length - 1];
  if (hadTrailingSlash && !lastSegment.includes('.')) {
    return `${joined}/`;
  }
  return joined;
}

function safeNextPath(nextRaw, fallback = '/') {
  if (typeof nextRaw !== 'string' || !nextRaw.startsWith('/')) return fallback;
  if (nextRaw.startsWith('//') || nextRaw.includes('\\') || /[\r\n\0]/.test(nextRaw)) {
    return fallback;
  }
  return nextRaw;
}

function sendJson(response, statusCode, body) {
  const payload = JSON.stringify(body);
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache'
  });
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
  return JSON.parse((await readBody(request)) || '{}');
}

function parseFormBody(body) {
  return Object.fromEntries(new URLSearchParams(body));
}

function createHandler(options = {}) {
  const UPSTREAM_URL = options.upstreamUrl ?? process.env.UPSTREAM_URL;
  const STATIC_DIR = options.staticDir ?? process.env.STATIC_DIR ?? path.join(process.cwd(), '_site');
  const DATA_FILE = options.dataFile ?? process.env.ACCESS_DATA_FILE ?? path.join(process.cwd(), 'data', 'access-control.json');
  const BASE_PATH = normalizeBasePath(options.basePath ?? process.env.BASE_PATH ?? '/pharmaguides');

  const adminSessions = new Map();
  const siteSessions = new Map();
  let statePromise = loadState();

  async function loadState() {
    try {
      const data = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
      return {
        adminPasswordHash: data.adminPasswordHash || null,
        sitePasswordHash: data.sitePasswordHash || null,
        siteLockEnabled: data.siteLockEnabled !== false
      };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return { adminPasswordHash: null, sitePasswordHash: null, siteLockEnabled: true };
    }
  }

  async function saveState(state) {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    const temporaryFile = `${DATA_FILE}.tmp`;
    await fs.writeFile(temporaryFile, JSON.stringify(state, null, 2), { mode: 0o600 });
    await fs.rename(temporaryFile, DATA_FILE);
  }

  function createSession(store) {
    const token = crypto.randomBytes(32).toString('base64url');
    store.set(token, Date.now() + SESSION_TTL_MS);
    return token;
  }

  function hasSession(store, cookieName, request) {
    const token = parseCookies(request)[cookieName];
    if (!token) return false;
    const expiresAt = store.get(token);
    if (!expiresAt || expiresAt <= Date.now()) {
      store.delete(token);
      return false;
    }
    store.set(token, Date.now() + SESSION_TTL_MS);
    return true;
  }

  function hasAdminSession(request) {
    return hasSession(adminSessions, 'pharmaguides_admin', request);
  }

  function hasSiteAccess(request) {
    return hasSession(siteSessions, 'pharmaguides_site', request) || hasAdminSession(request);
  }

  function setSessionCookie(request, response, cookieName, token, httpOnly = true) {
    const secure = isSecureRequest(request) ? '; Secure' : '';
    const httpOnlyAttr = httpOnly ? '; HttpOnly' : '';
    appendSetCookie(response, `${cookieName}=${encodeURIComponent(token)}${httpOnlyAttr}; SameSite=Lax; Path=/${secure}`);
  }

  function clearSessionCookie(request, response, cookieName, httpOnly = true) {
    const secure = isSecureRequest(request) ? '; Secure' : '';
    const httpOnlyAttr = httpOnly ? '; HttpOnly' : '';
    appendSetCookie(response, `${cookieName}=${httpOnlyAttr}; SameSite=Lax; Path=/; Max-Age=0${secure}`);
  }

  function resolvePaths(canonicalPath) {
    const hasConfiguredBase = BASE_PATH && (canonicalPath === BASE_PATH || canonicalPath.startsWith(`${BASE_PATH}/`));
    const effectivePath = hasConfiguredBase ? (canonicalPath.slice(BASE_PATH.length) || '/') : canonicalPath;
    const activePrefix = hasConfiguredBase ? BASE_PATH : '';
    return { effectivePath, activePrefix };
  }

  function unauthorizedPage({ error = '', next = '/', prefix = '', needsPasswordSetup = false } = {}) {
    const cssHref = `${prefix}/assets/css/style.css`;
    const actionHref = `${prefix}/api/access/unlock`;
    const adminHref = `${prefix}/admin/`;
    const errorHtml = error
      ? `<p class="admin-message admin-message-error" role="alert" aria-live="polite">${escapeHtml(error)}</p>`
      : '';
    const setupNotice = needsPasswordSetup
      ? `<p class="admin-message admin-message-error" role="status">Es wurde noch kein Website-Passwort festgelegt. Bitte richten Sie zuerst unter <a href="${escapeHtml(adminHref)}">${escapeHtml(adminHref)}</a> ein Admin- und Website-Passwort ein.</p>`
      : '';

    return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Passwort erforderlich · PharmaGuides</title><link rel="stylesheet" href="${escapeHtml(cssHref)}"></head><body><main class="site-access-shell"><section class="site-access-card"><h1>Passwort erforderlich</h1><p>Diese Website ist geschützt. Geben Sie das Website-Passwort ein, um fortzufahren.</p>${setupNotice}<form class="admin-form" method="post" action="${escapeHtml(actionHref)}"><input type="hidden" name="next" value="${escapeHtml(next)}"><label class="field"><span class="field-label">Website-Passwort</span><input class="calc-input" name="password" type="password" autocomplete="current-password" required autofocus></label><button class="primary-button" type="submit">Website öffnen</button>${errorHtml}</form></section></main></body></html>`;
  }

  async function handleApi(request, response, apiPath, prefix) {
    const state = await statePromise;

    if (apiPath === '/api/access/status' && request.method === 'GET') {
      sendJson(response, 200, {
        adminSetupRequired: !state.adminPasswordHash,
        adminAuthenticated: hasAdminSession(request),
        siteUnlocked: hasSiteAccess(request),
        siteLockEnabled: state.siteLockEnabled,
        sitePasswordSet: Boolean(state.sitePasswordHash)
      });
      return true;
    }

    if (apiPath === '/api/access/login' && request.method === 'POST') {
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
      setSessionCookie(request, response, 'pharmaguides_admin', createSession(adminSessions), true);
      sendJson(response, 200, { ok: true });
      return true;
    }

    if (apiPath === '/api/access/unlock' && request.method === 'POST') {
      const rawBody = await readBody(request);
      let body;
      try {
        body = JSON.parse(rawBody || '{}');
      } catch {
        body = parseFormBody(rawBody);
      }
      const next = safeNextPath(body.next, prefix ? `${prefix}/` : '/');
      const wantsHtml = (request.headers.accept || '').includes('text/html');

      if (!state.sitePasswordHash) {
        if (wantsHtml) {
          response.writeHead(401, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate, private',
            Pragma: 'no-cache'
          });
          response.end(unauthorizedPage({ next, prefix, needsPasswordSetup: true }));
        } else {
          sendJson(response, 401, { error: 'Es wurde noch kein Website-Passwort festgelegt.' });
        }
        return true;
      }

      if (!(await verifyPassword(body.password, state.sitePasswordHash))) {
        if (wantsHtml) {
          response.writeHead(401, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate, private',
            Pragma: 'no-cache'
          });
          response.end(unauthorizedPage({
            error: 'Das Website-Passwort ist nicht korrekt.',
            next,
            prefix
          }));
        } else {
          sendJson(response, 401, { error: 'Das Website-Passwort ist nicht korrekt.' });
        }
        return true;
      }

      setSessionCookie(request, response, 'pharmaguides_site', createSession(siteSessions), true);
      setSessionCookie(request, response, 'pharmaguides_site_active', '1', false);

      if (wantsHtml) {
        response.writeHead(303, { Location: next });
        response.end();
      } else {
        sendJson(response, 200, { ok: true });
      }
      return true;
    }

    if (apiPath === '/api/access/logout' && request.method === 'POST') {
      const token = parseCookies(request).pharmaguides_admin;
      if (token) adminSessions.delete(token);
      clearSessionCookie(request, response, 'pharmaguides_admin', true);
      sendJson(response, 200, { ok: true });
      return true;
    }

    if (apiPath === '/api/access/site-logout' && request.method === 'POST') {
      const token = parseCookies(request).pharmaguides_site;
      if (token) siteSessions.delete(token);
      clearSessionCookie(request, response, 'pharmaguides_site', true);
      clearSessionCookie(request, response, 'pharmaguides_site_active', false);
      sendJson(response, 200, { ok: true });
      return true;
    }

    if (!hasAdminSession(request)) {
      sendJson(response, 401, { error: 'Admin-Anmeldung erforderlich.' });
      return true;
    }

    if (apiPath === '/api/access/settings' && request.method === 'GET') {
      sendJson(response, 200, {
        siteLockEnabled: state.siteLockEnabled,
        sitePasswordSet: Boolean(state.sitePasswordHash)
      });
      return true;
    }

    if (apiPath === '/api/access/settings' && request.method === 'PUT') {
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

    if (apiPath === '/api/access/admin-password' && request.method === 'PUT') {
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

  async function serveStatic(response, effectivePath, applyNoStore) {
    const root = path.resolve(STATIC_DIR);
    const statRoot = await fs.stat(root).catch(() => null);
    if (!statRoot || !statRoot.isDirectory()) return false;

    let relPath = effectivePath.replace(/^\/+/, '');
    if (!relPath || effectivePath.endsWith('/')) {
      relPath = path.posix.join(relPath, 'index.html');
    }

    let filePath = path.resolve(root, relPath);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Zugriff verweigert.');
      return true;
    }

    let fileStat = await fs.stat(filePath).catch(() => null);
    if (fileStat && fileStat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      fileStat = await fs.stat(filePath).catch(() => null);
    }

    if (!fileStat || !fileStat.isFile()) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Seite nicht gefunden.');
      return true;
    }

    const ext = path.extname(filePath).toLowerCase();
    const headers = { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' };
    if (applyNoStore) {
      headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, private';
      headers.Pragma = 'no-cache';
    }
    response.writeHead(200, headers);
    response.end(await fs.readFile(filePath));
    return true;
  }

  async function proxy(request, response, url, canonicalPath, effectivePath, applyNoStore) {
    if (!UPSTREAM_URL) {
      if (await serveStatic(response, effectivePath, applyNoStore)) return;
      response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('UPSTREAM_URL ist nicht konfiguriert.');
      return;
    }

    const target = new URL(UPSTREAM_URL);
    const upstreamBasePath = normalizeBasePath(target.pathname);
    const pathForUpstream = upstreamBasePath && canonicalPath.startsWith(`${upstreamBasePath}/`)
      ? canonicalPath.slice(upstreamBasePath.length)
      : (upstreamBasePath && canonicalPath === upstreamBasePath ? '/' : canonicalPath);

    target.pathname = `${upstreamBasePath}${pathForUpstream}`;
    target.search = url.search;

    const upstreamResponse = await fetch(target, { headers: { Accept: request.headers.accept || '*/*' } });
    const headers = Object.fromEntries(upstreamResponse.headers);
    delete headers['content-encoding'];
    delete headers['content-length'];
    if (applyNoStore) {
      delete headers.etag;
      delete headers['last-modified'];
      delete headers.expires;
      headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, private';
      headers.Pragma = 'no-cache';
    }
    response.writeHead(upstreamResponse.status, headers);
    response.end(Buffer.from(await upstreamResponse.arrayBuffer()));
  }

  return async function requestHandler(request, response) {
    try {
      const rawUrl = String(request.url || '/');
      const queryIndex = rawUrl.indexOf('?');
      const rawPathOnly = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
      if (!canonicalizePathname(rawPathOnly)) {
        response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Ungültiger Pfad.');
        return;
      }

      const url = new URL(rawUrl, 'http://localhost');
      const canonicalPath = canonicalizePathname(url.pathname);
      if (!canonicalPath) {
        response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Ungültiger Pfad.');
        return;
      }

      const { effectivePath, activePrefix } = resolvePaths(canonicalPath);

      if (effectivePath.startsWith('/api/access/')) {
        await handleApi(request, response, effectivePath, activePrefix);
        return;
      }

      const state = await statePromise;
      const isAdminPage =
        effectivePath === '/admin' ||
        effectivePath === '/admin/' ||
        effectivePath === '/admin/index.html';
      const isPublicAsset = effectivePath.startsWith('/assets/') && effectivePath !== '/assets/';

      if (state.siteLockEnabled && !isAdminPage && !isPublicAsset && !hasSiteAccess(request)) {
        const nextUrl = `${canonicalPath}${url.search}`;
        response.writeHead(401, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          Pragma: 'no-cache'
        });
        response.end(unauthorizedPage({
          next: nextUrl,
          prefix: activePrefix,
          needsPasswordSetup: !state.sitePasswordHash
        }));
        return;
      }

      const applyNoStore = state.siteLockEnabled && !isPublicAsset;
      await proxy(request, response, url, canonicalPath, effectivePath, applyNoStore);
    } catch (error) {
      response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Interner Serverfehler.');
      console.error(error);
    }
  };
}

const requestHandler = createHandler();

if (require.main === module) {
  const PORT = Number(process.env.PORT || 8080);
  http.createServer(requestHandler).listen(PORT, () => {
    console.log(`PharmaGuides access proxy listening on port ${PORT}`);
  });
}

module.exports = { requestHandler, createHandler, hashPassword, verifyPassword, canonicalizePathname };
