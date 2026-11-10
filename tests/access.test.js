'use strict';

const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const test = require('node:test');
const vm = require('node:vm');

const { encryptSite } = require('../scripts/encrypt-site');
const { createHandler } = require('../server');

function fromBase64Url(value) {
  return Buffer.from(value, 'base64url');
}

async function webCryptoDecryptWithPassword(payload, password) {
  const subtle = webcrypto.subtle;
  const baseKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: fromBase64Url(payload.salt),
      iterations: payload.iterations,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['decrypt']
  );
  const plainBuffer = await subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64Url(payload.iv) },
    aesKey,
    fromBase64Url(payload.ct)
  );
  const rawKey = await subtle.exportKey('raw', aesKey);
  return {
    text: new TextDecoder().decode(plainBuffer),
    rawKeyB64: Buffer.from(rawKey).toString('base64url')
  };
}

async function webCryptoDecryptWithRawKey(payload, rawKeyB64) {
  const subtle = webcrypto.subtle;
  const key = await subtle.importKey(
    'raw',
    fromBase64Url(rawKeyB64),
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );
  const plainBuffer = await subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64Url(payload.iv) },
    key,
    fromBase64Url(payload.ct)
  );
  return new TextDecoder().decode(plainBuffer);
}

async function invokeHandler(handler, { method = 'GET', url = '/', headers = {}, body = '' } = {}) {
  const req = Readable.from(body ? [Buffer.from(body, 'utf8')] : []);
  req.method = method;
  req.url = url;
  req.headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  req.socket = { encrypted: false };

  let statusCode = 200;
  const resHeaders = {};
  const chunks = [];

  const res = {
    setHeader(name, value) {
      resHeaders[name.toLowerCase()] = value;
    },
    getHeader(name) {
      return resHeaders[name.toLowerCase()];
    },
    writeHead(code, hdrs = {}) {
      statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) {
        resHeaders[k.toLowerCase()] = v;
      }
    },
    end(chunk) {
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      resolveDone();
    }
  };

  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });

  await handler(req, res);
  await done;

  return {
    status: statusCode,
    headers: resHeaders,
    text: () => Buffer.concat(chunks).toString('utf8'),
    json: () => JSON.parse(Buffer.concat(chunks).toString('utf8'))
  };
}

async function createMockSite(rootDir) {
  const makePage = (title, bodyText) =>
    `<!doctype html><html lang="de" data-admin-page="false"><head><meta charset="utf-8"><meta name="pharmaguides-base-url" content="/pharmaguides"><title>${title} · PharmaGuides</title><meta name="description" content="Geheime Beschreibung ${title}"><link rel="stylesheet" href="/pharmaguides/assets/css/style.css"><script src="/pharmaguides/assets/js/site-access.js"></script></head><body><main>${bodyText}</main></body></html>`;

  const files = {
    'index.html': makePage('Start', 'Willkommen geheimer Starttext'),
    'guides/index.html': makePage('Guides', 'Alle geheimen Leitfäden'),
    'guides/minoxidil/index.html': makePage('Minoxidil-Verdünnung', 'Geheimer Leitfaden Inhalt'),
    'compounds/bpc-157/index.html': makePage('BPC-157', 'Geheimer Compound Inhalt'),
    'rechner/peptide/index.html': makePage('Peptid-Rechner', 'Geheimer Rechner'),
    'admin/index.html': '<!doctype html><html lang="de" data-admin-page="true"><head><meta name="pharmaguides-base-url" content="/pharmaguides"><title>Admin</title></head><body>Admin Panel</body></html>',
    'search.json': JSON.stringify([{ url: '/pharmaguides/guides/minoxidil/', title: 'Minoxidil', content: 'Geheimer Volltext' }]),
    'assets/css/style.css': 'body { color: #111; }',
    'assets/js/site-access.js': '// site access',
    'wirkstoffe-guides.zip': 'ZIP_CONTENT',
    'sitemap.xml': '<urlset></urlset>',
    'feed.xml': '<feed></feed>',
    'server.js': '// should not be published'
  };

  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(rootDir, relPath);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, content, 'utf8');
  }
}

test('encryptSite fails when lock is enabled and SITE_PASSWORD is missing or too short', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pg-enc-fail-'));
  try {
    await createMockSite(tmpDir);
    await assert.rejects(
      () => encryptSite({ siteDir: tmpDir, lockEnabled: 'true', password: '', iterations: 1000 }),
      /SITE_PASSWORD/
    );
    await assert.rejects(
      () => encryptSite({ siteDir: tmpDir, lockEnabled: 'true', password: 'short', iterations: 1000 }),
      /SITE_PASSWORD/
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('encryptSite encrypts all content pages and search.json, strips leaks, and decrypts via Web Crypto', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pg-enc-ok-'));
  try {
    await createMockSite(tmpDir);
    const result = await encryptSite({
      siteDir: tmpDir,
      lockEnabled: 'true',
      password: 'MeinGeheimesPasswort123',
      iterations: 1000,
      buildId: 'test1'
    });

    assert.equal(result.lockEnabled, true);
    assert.equal(result.encryptedHtmlCount, 5);
    assert.equal(result.encryptedJsonCount, 1);

    for (const removed of ['wirkstoffe-guides.zip', 'sitemap.xml', 'feed.xml', 'server.js']) {
      await assert.rejects(() => fs.stat(path.join(tmpDir, removed)));
    }
    const robots = await fs.readFile(path.join(tmpDir, 'robots.txt'), 'utf8');
    assert.match(robots, /Disallow:\s*\//);

    const guideHtml = await fs.readFile(path.join(tmpDir, 'guides/minoxidil/index.html'), 'utf8');
    assert.doesNotMatch(guideHtml, /Minoxidil-Verdünnung/);
    assert.doesNotMatch(guideHtml, /Geheimer Leitfaden Inhalt/);
    assert.doesNotMatch(guideHtml, /Geheime Beschreibung/);
    assert.match(guideHtml, /id="pg-encrypted-payload"/);
    assert.match(guideHtml, /\/pharmaguides\/assets\/css\/style\.css\?v=test1/);
    assert.match(guideHtml, /\/pharmaguides\/assets\/js\/site-access\.js\?v=test1/);

    const adminHtml = await fs.readFile(path.join(tmpDir, 'admin/index.html'), 'utf8');
    assert.match(adminHtml, /Admin Panel/);
    assert.doesNotMatch(adminHtml, /pg-encrypted-payload/);

    const encryptedSearch = JSON.parse(await fs.readFile(path.join(tmpDir, 'search.json'), 'utf8'));
    assert.equal(encryptedSearch.encrypted, true);
    assert.equal(encryptedSearch.v, 1);

    const match = guideHtml.match(/<script id="pg-encrypted-payload" type="application\/json">([^<]+)<\/script>/);
    assert.ok(match);
    const payload = JSON.parse(match[1]);

    await assert.rejects(() => webCryptoDecryptWithPassword(payload, 'FalschesPasswort'));

    const decryptedGuide = await webCryptoDecryptWithPassword(payload, 'MeinGeheimesPasswort123');
    assert.match(decryptedGuide.text, /Geheimer Leitfaden Inhalt/);
    assert.match(decryptedGuide.text, /<meta name="pharmaguides-encrypted" content="true">/);

    const decryptedSearchText = await webCryptoDecryptWithRawKey(encryptedSearch, decryptedGuide.rawKeyB64);
    const decryptedDocs = JSON.parse(decryptedSearchText);
    assert.equal(decryptedDocs[0].title, 'Minoxidil');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('encryptSite leaves pages unencrypted when SITE_LOCK_ENABLED=false', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pg-enc-off-'));
  try {
    await createMockSite(tmpDir);
    const result = await encryptSite({
      siteDir: tmpDir,
      lockEnabled: 'false',
      password: ''
    });
    assert.equal(result.lockEnabled, false);
    assert.equal(result.encryptedHtmlCount, 0);
    const guideHtml = await fs.readFile(path.join(tmpDir, 'guides/minoxidil/index.html'), 'utf8');
    assert.match(guideHtml, /Geheimer Leitfaden Inhalt/);
    await assert.rejects(() => fs.stat(path.join(tmpDir, 'wirkstoffe-guides.zip')));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('site-access.js unlocks encrypted payload, sets session-only cookie, and decrypts search.json', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pg-browser-'));
  try {
    await createMockSite(tmpDir);
    await encryptSite({
      siteDir: tmpDir,
      lockEnabled: 'true',
      password: 'MeinGeheimesPasswort123',
      iterations: 1000
    });

    const guideHtml = await fs.readFile(path.join(tmpDir, 'guides/minoxidil/index.html'), 'utf8');
    const encryptedSearch = JSON.parse(await fs.readFile(path.join(tmpDir, 'search.json'), 'utf8'));
    const payloadMatch = guideHtml.match(/<script id="pg-encrypted-payload" type="application\/json">([^<]+)<\/script>/);
    const siteAccessCode = await fs.readFile(path.join(__dirname, '..', 'assets/js/site-access.js'), 'utf8');

    const cookieStore = new Map();
    let writtenHtml = '';
    const formEmitter = new EventEmitter();
    const createClassList = (initial = []) => {
      const set = new Set(initial);
      return {
        add: (c) => set.add(c),
        remove: (c) => set.delete(c),
        toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
        has: (c) => set.has(c)
      };
    };

    const classList = createClassList(['pg-pending']);
    const messageEl = { textContent: '', classList: createClassList() };
    const passwordEl = { value: 'MeinGeheimesPasswort123', focus() {} };
    const submitEl = { disabled: false, textContent: 'Website öffnen' };

    const elements = {
      'pg-encrypted-payload': { textContent: payloadMatch[1] },
      'site-access-form': { addEventListener: (ev, fn) => formEmitter.on(ev, fn) },
      'site-access-password': passwordEl,
      'site-access-submit': submitEl,
      'site-access-message': messageEl
    };

    const windowObj = {
      __pgCookiePath: '/pharmaguides/',
      location: { protocol: 'https:', pathname: '/pharmaguides/guides/minoxidil/', hash: '', reload() {} },
      crypto: webcrypto,
      atob: (s) => Buffer.from(s, 'base64').toString('binary'),
      btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
      addEventListener() {},
      setTimeout
    };

    const documentObj = {
      readyState: 'complete',
      documentElement: {
        dataset: { adminPage: 'false' },
        classList
      },
      get cookie() {
        return Array.from(cookieStore.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
      },
      set cookie(str) {
        const parts = str.split(';').map((p) => p.trim());
        const [name, ...rest] = parts[0].split('=');
        const val = rest.join('=');
        assert.equal(parts.some((p) => /^Expires=/i.test(p)), false);
        if (parts.some((p) => p === 'Max-Age=0')) {
          cookieStore.delete(name);
        } else {
          assert.equal(parts.some((p) => /^Max-Age=/i.test(p)), false);
          cookieStore.set(name, val);
        }
      },
      getElementById: (id) => elements[id] || null,
      querySelector: (sel) => (sel === 'meta[name="pharmaguides-base-url"]' ? { content: '/pharmaguides' } : null),
      open() { writtenHtml = ''; },
      write(chunk) { writtenHtml += chunk; },
      close() {}
    };

    const context = {
      window: windowObj,
      document: documentObj,
      TextEncoder,
      TextDecoder,
      fetch: async () => ({ ok: true })
    };
    windowObj.document = documentObj;
    vm.runInNewContext(siteAccessCode, context);

    // Initially pg-pending should be removed because no cookie is present
    assert.equal(classList.has('pg-pending'), false);

    // Wrong password shows error & does not set cookie
    passwordEl.value = 'Falsch123';
    formEmitter.emit('submit', { preventDefault() {} });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(cookieStore.has('pharmaguides_site_key'), false);
    assert.match(messageEl.textContent, /nicht korrekt/);

    // Correct password sets session cookie, writes decrypted HTML, and decrypts search.json
    passwordEl.value = 'MeinGeheimesPasswort123';
    formEmitter.emit('submit', { preventDefault() {} });
    await new Promise((r) => setTimeout(r, 40));

    assert.equal(cookieStore.has('pharmaguides_site_key'), true);
    assert.match(writtenHtml, /Geheimer Leitfaden Inhalt/);

    const docs = await windowObj.PharmaguidesSiteAccess.decryptJson(encryptedSearch);
    assert.equal(docs[0].title, 'Minoxidil');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('server.js enforces protection, stops path traversal, separates admin/site sessions, and respects toggle', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pg-srv-'));
  const staticDir = path.join(tmpDir, '_site');
  const dataFile = path.join(tmpDir, 'data', 'access-control.json');
  await createMockSite(staticDir);

  const handler = createHandler({ staticDir, dataFile, basePath: '/pharmaguides' });

  function extractCookies(response) {
    const raw = response.headers['set-cookie'] || [];
    const list = Array.isArray(raw) ? raw : [raw];
    const jar = {};
    for (const item of list) {
      const [pair] = item.split(';');
      const eq = pair.indexOf('=');
      if (eq > 0) jar[pair.slice(0, eq)] = pair.slice(eq + 1);
    }
    return { jar, raw: list };
  }

  try {
    // 1. Default lock is enabled -> /, /guides/, and /search.json are blocked (401, no-store)
    for (const blockedPath of ['/', '/pharmaguides/', '/pharmaguides/guides/', '/pharmaguides/search.json']) {
      const res = await invokeHandler(handler, { url: blockedPath });
      assert.equal(res.status, 401, `${blockedPath} should return 401`);
      assert.match(res.headers['cache-control'] || '', /no-store/);
      assert.doesNotMatch(res.text(), /Geheimer/);
    }

    // 2. Path traversal attempts through /assets/ must be rejected with 400
    for (const badPath of [
      '/assets/%2e%2e/search.json',
      '/pharmaguides/assets/%2e%2e/guides/',
      '/assets/..%2fsearch.json',
      '/assets/%252e%252e/search.json'
    ]) {
      const res = await invokeHandler(handler, { url: badPath });
      assert.equal(res.status, 400, `${badPath} should be blocked with 400`);
    }

    // 3. Public assets & /admin/ remain accessible
    const cssRes = await invokeHandler(handler, { url: '/pharmaguides/assets/css/style.css' });
    assert.equal(cssRes.status, 200);
    const adminRes = await invokeHandler(handler, { url: '/pharmaguides/admin/' });
    assert.equal(adminRes.status, 200);

    // 4. First-time admin login sets admin cookie (session-only, no Max-Age/Expires)
    const loginRes = await invokeHandler(handler, {
      method: 'POST',
      url: '/pharmaguides/api/access/login',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'AdminPassword123' })
    });
    assert.equal(loginRes.status, 200);
    const adminCookies = extractCookies(loginRes);
    assert.ok(adminCookies.jar.pharmaguides_admin);
    assert.equal(adminCookies.raw.some((c) => /Max-Age=/i.test(c) || /Expires=/i.test(c)), false);

    // Admin sets site password
    const setPassRes = await invokeHandler(handler, {
      method: 'PUT',
      url: '/pharmaguides/api/access/settings',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `pharmaguides_admin=${adminCookies.jar.pharmaguides_admin}`
      },
      body: JSON.stringify({ siteLockEnabled: true, sitePassword: 'SitePassword123' })
    });
    assert.equal(setPassRes.status, 200);

    // 5. HTML form wrong password returns 401 HTML (not raw JSON)
    const wrongFormRes = await invokeHandler(handler, {
      method: 'POST',
      url: '/pharmaguides/api/access/unlock',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'text/html'
      },
      body: 'password=WrongPassword&next=/pharmaguides/guides/'
    });
    assert.equal(wrongFormRes.status, 401);
    assert.match(wrongFormRes.headers['content-type'] || '', /text\/html/);
    assert.match(wrongFormRes.text(), /nicht korrekt/);

    // 6. HTML form right password redirects safely to `next` and sets site cookie (NOT admin cookie!)
    const okFormRes = await invokeHandler(handler, {
      method: 'POST',
      url: '/pharmaguides/api/access/unlock',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'text/html'
      },
      body: 'password=SitePassword123&next=/pharmaguides/guides/'
    });
    assert.equal(okFormRes.status, 303);
    assert.equal(okFormRes.headers.location, '/pharmaguides/guides/');
    const siteCookies = extractCookies(okFormRes);
    assert.ok(siteCookies.jar.pharmaguides_site);
    assert.equal(siteCookies.jar.pharmaguides_admin, undefined);

    // 7. Site cookie allows viewing protected pages with no-store, but CANNOT access admin API!
    const unlockedGuideRes = await invokeHandler(handler, {
      url: '/pharmaguides/guides/',
      headers: { Cookie: `pharmaguides_site=${siteCookies.jar.pharmaguides_site}` }
    });
    assert.equal(unlockedGuideRes.status, 200);
    assert.match(unlockedGuideRes.headers['cache-control'] || '', /no-store/);
    assert.match(unlockedGuideRes.text(), /Alle geheimen Leitfäden/);

    const privEscRes = await invokeHandler(handler, {
      method: 'PUT',
      url: '/pharmaguides/api/access/admin-password',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `pharmaguides_site=${siteCookies.jar.pharmaguides_site}`
      },
      body: JSON.stringify({ password: 'HackedPassword123' })
    });
    assert.equal(privEscRes.status, 401);

    // 8. Site logout invalidates site session immediately
    const siteLogoutRes = await invokeHandler(handler, {
      method: 'POST',
      url: '/pharmaguides/api/access/site-logout',
      headers: { Cookie: `pharmaguides_site=${siteCookies.jar.pharmaguides_site}` }
    });
    assert.equal(siteLogoutRes.status, 200);
    const afterLogoutRes = await invokeHandler(handler, {
      url: '/pharmaguides/guides/',
      headers: { Cookie: `pharmaguides_site=${siteCookies.jar.pharmaguides_site}` }
    });
    assert.equal(afterLogoutRes.status, 401);

    // 9. Open redirect attempt in `next` is blocked
    const evilRedirectRes = await invokeHandler(handler, {
      method: 'POST',
      url: '/pharmaguides/api/access/unlock',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'text/html'
      },
      body: 'password=SitePassword123&next=//evil.example/phish'
    });
    assert.equal(evilRedirectRes.status, 303);
    assert.equal(evilRedirectRes.headers.location, '/pharmaguides/');

    // 10. Admin can toggle siteLockEnabled off and open access works
    const disableRes = await invokeHandler(handler, {
      method: 'PUT',
      url: '/pharmaguides/api/access/settings',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `pharmaguides_admin=${adminCookies.jar.pharmaguides_admin}`
      },
      body: JSON.stringify({ siteLockEnabled: false })
    });
    assert.equal(disableRes.status, 200);

    const openRes = await invokeHandler(handler, { url: '/pharmaguides/guides/' });
    assert.equal(openRes.status, 200);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('admin.js switches to GitHub Pages mode when proxy is missing and detects encrypted site', async () => {
  const adminCode = await fs.readFile(path.join(__dirname, '..', 'assets/js/admin.js'), 'utf8');

  const elements = {};
  const createEl = (id, extra = {}) => {
    const emitter = new EventEmitter();
    const el = Object.assign({
      id,
      hidden: false,
      disabled: false,
      checked: true,
      value: '',
      textContent: '',
      href: '',
      dataset: {},
      classList: {
        items: new Set(),
        toggle(c, force) { if (force) this.items.add(c); else this.items.delete(c); }
      },
      addEventListener: (ev, fn) => emitter.on(ev, fn),
      emit: (ev, arg) => emitter.emit(ev, arg),
      reset() {}
    }, extra);
    elements[id] = el;
    return el;
  };

  [
    'admin-login-panel', 'admin-settings-panel', 'gh-pages-panel', 'admin-login-form',
    'admin-password', 'admin-login-copy', 'admin-login-submit', 'admin-login-message',
    'admin-password-confirm-field', 'admin-password-confirm', 'site-lock-form',
    'admin-password-form', 'admin-logout', 'gh-live-status', 'gh-repo', 'gh-branch',
    'gh-token', 'gh-connect-form', 'gh-connect-submit', 'gh-connect-message',
    'gh-controls', 'gh-site-lock-enabled', 'gh-save-submit', 'gh-save-message',
    'gh-pages-settings-link', 'gh-secrets-link', 'gh-lock-browser-session', 'gh-session-message'
  ].forEach((id) => createEl(id));

  elements['gh-pages-panel'].hidden = true;
  elements['gh-controls'].hidden = true;
  elements['gh-branch'].value = 'main';

  const documentObj = {
    getElementById: (id) => elements[id] || null,
    querySelector: (sel) => {
      if (sel === 'meta[name="pharmaguides-base-url"]') return { content: '/pharmaguides' };
      if (sel === 'meta[name="pharmaguides-github-repo"]') return { content: 'Sukafuu/pharmaguides' };
      return null;
    }
  };

  const apiCalls = [];
  const fetchMock = async (url, opts = {}) => {
    apiCalls.push({ url, method: opts.method || 'GET', body: opts.body });
    if (url.includes('/api/access/status')) {
      return { ok: false, status: 404, headers: { get: () => 'text/html' } };
    }
    if (url.includes('/search.json')) {
      return { ok: true, status: 200, json: async () => ({ encrypted: true, v: 1 }) };
    }
    if (url.includes('/actions/variables/SITE_LOCK_ENABLED') && (!opts.method || opts.method === 'GET')) {
      return { ok: true, status: 200, json: async () => ({ name: 'SITE_LOCK_ENABLED', value: 'true' }) };
    }
    if (url.includes('/actions/variables/SITE_LOCK_ENABLED') && opts.method === 'PATCH') {
      return { ok: true, status: 204 };
    }
    if (url.includes('/workflows/pages.yml/dispatches')) {
      return { ok: true, status: 204 };
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };

  let clearedCookie = false;
  const windowObj = {
    location: { hostname: 'sukafuu.github.io', reload() {} },
    PharmaguidesSiteAccess: { clearSessionKey() { clearedCookie = true; } }
  };

  vm.runInNewContext(adminCode, { window: windowObj, document: documentObj, fetch: fetchMock });
  await new Promise((r) => setTimeout(r, 30));

  assert.equal(elements['admin-login-panel'].hidden, true);
  assert.equal(elements['gh-pages-panel'].hidden, false);
  assert.equal(elements['gh-repo'].value, 'Sukafuu/pharmaguides');
  assert.match(elements['gh-live-status'].textContent, /Website-Schutz ist aktiv/);

  // Browser session lock button works
  elements['gh-lock-browser-session'].emit('click');
  assert.equal(clearedCookie, true);

  // Connect & toggle OFF via GitHub API
  elements['gh-token'].value = 'ghp_test_token';
  elements['gh-connect-form'].emit('submit', { preventDefault() {} });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(elements['gh-controls'].hidden, false);
  assert.equal(elements['gh-site-lock-enabled'].checked, true);

  elements['gh-site-lock-enabled'].checked = false;
  elements['gh-controls'].emit('submit', { preventDefault() {} });
  await new Promise((r) => setTimeout(r, 30));

  const patchCall = apiCalls.find((c) => c.method === 'PATCH');
  const dispatchCall = apiCalls.find((c) => c.url.includes('dispatches'));
  assert.ok(patchCall);
  assert.equal(JSON.parse(patchCall.body).value, 'false');
  assert.ok(dispatchCall);
});
