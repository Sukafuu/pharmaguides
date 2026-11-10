'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const DEFAULT_ITERATIONS = 600000;
const EXCLUDED_BUILD_PATHS = [
  'server.js',
  'package.json',
  'package-lock.json',
  'PRODUCT.md',
  'README.md',
  'wirkstoffe-guides.zip',
  'scripts',
  'tests',
  'data',
  'node_modules',
  'Gemfile',
  'Gemfile.lock'
];
const PROTECTED_FEED_PATHS = ['sitemap.xml', 'feed.xml'];

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeBaseUrl(raw) {
  if (!raw || raw === '/') return '';
  const trimmed = String(raw).trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function extractBaseUrl(html) {
  const match = html.match(/<meta\s+name=["']pharmaguides-base-url["']\s+content=["']([^"']*)["'][^>]*>/i);
  return normalizeBaseUrl(match ? match[1] : '');
}

function markPlaintextEncrypted(html) {
  if (/name=["']pharmaguides-encrypted["']/i.test(html)) {
    return html;
  }
  const metaTag = '<meta name="pharmaguides-encrypted" content="true">';
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1>\n  ${metaTag}`);
  }
  return `${metaTag}\n${html}`;
}

function deriveKey(password, salt, iterations) {
  return crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256');
}

function encryptWithKey(plaintext, key, salt, iterations) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    v: 1,
    salt: salt.toString('base64url'),
    iterations,
    iv: iv.toString('base64url'),
    ct: Buffer.concat([ciphertext, authTag]).toString('base64url')
  };
}

function decryptWithPassword(payload, password) {
  const salt = Buffer.from(payload.salt, 'base64url');
  const iv = Buffer.from(payload.iv, 'base64url');
  const combined = Buffer.from(payload.ct, 'base64url');
  const key = deriveKey(password, salt, payload.iterations);
  const ciphertext = combined.subarray(0, combined.length - 16);
  const authTag = combined.subarray(combined.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function buildLockShell(payload, baseUrl, buildId) {
  const prefix = normalizeBaseUrl(baseUrl);
  const cookiePath = `${prefix || ''}/`;
  const payloadJson = JSON.stringify(payload);

  return `<!doctype html>
<html lang="de" class="pg-locked-shell">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="light dark">
  <meta name="robots" content="noindex, nofollow">
  <meta name="pharmaguides-base-url" content="${escapeAttr(prefix)}">
  <meta http-equiv="Cache-Control" content="no-store, no-cache, must-revalidate">
  <meta http-equiv="Pragma" content="no-cache">
  <title>Passwort erforderlich · PharmaGuides</title>
  <link rel="stylesheet" href="${escapeAttr(prefix)}/assets/css/style.css?v=${escapeAttr(buildId)}">
  <style>html.pg-pending body { visibility: hidden; }</style>
  <script>
    if (document.cookie.split(';').some(function (part) { return part.trim().indexOf('pharmaguides_site_key=') === 0; })) {
      document.documentElement.classList.add('pg-pending');
    }
    window.__pgCookiePath = ${JSON.stringify(cookiePath)};
  </script>
</head>
<body>
  <main class="site-access-shell">
    <section class="site-access-card" aria-labelledby="site-access-title">
      <h1 id="site-access-title">Passwort erforderlich</h1>
      <p>Diese Website ist geschützt. Geben Sie das Website-Passwort ein, um fortzufahren.</p>
      <form class="admin-form" id="site-access-form">
        <label class="field">
          <span class="field-label">Website-Passwort</span>
          <input class="calc-input" id="site-access-password" name="password" type="password" autocomplete="current-password" required autofocus>
        </label>
        <button class="primary-button" type="submit" id="site-access-submit">Website öffnen</button>
        <p class="admin-message" id="site-access-message" role="alert" aria-live="polite"></p>
      </form>
    </section>
  </main>
  <script id="pg-encrypted-payload" type="application/json">${payloadJson}</script>
  <script src="${escapeAttr(prefix)}/assets/js/site-access.js?v=${escapeAttr(buildId)}"></script>
</body>
</html>
`;
}

async function collectFiles(dir, rootDir = dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath, rootDir)));
    } else if (entry.isFile()) {
      const relPosix = path.relative(rootDir, fullPath).split(path.sep).join('/');
      files.push({ fullPath, relPosix });
    }
  }
  return files;
}

async function removeUnwantedArtifacts(siteDir, pathsToRemove) {
  for (const relPath of pathsToRemove) {
    await fs.rm(path.join(siteDir, relPath), { recursive: true, force: true });
  }
}

async function encryptSite(options = {}) {
  const siteDir = path.resolve(options.siteDir || process.env.SITE_DIR || path.join(process.cwd(), '_site'));
  const rawLockFlag = options.lockEnabled ?? process.env.SITE_LOCK_ENABLED;
  const lockEnabled = String(rawLockFlag ?? 'true').trim().toLowerCase() !== 'false';
  const password = options.password ?? process.env.SITE_PASSWORD ?? '';
  const iterations = Number(options.iterations || process.env.PBKDF2_ITERATIONS || DEFAULT_ITERATIONS);
  const buildId = String(options.buildId || Date.now());

  const stat = await fs.stat(siteDir).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error(`Build-Verzeichnis nicht gefunden: ${siteDir}`);
  }

  await removeUnwantedArtifacts(siteDir, EXCLUDED_BUILD_PATHS);

  if (!lockEnabled) {
    console.log('Website-Schutz ist deaktiviert (SITE_LOCK_ENABLED=false). Seiten bleiben unverschlüsselt.');
    return { lockEnabled: false, encryptedHtmlCount: 0, encryptedJsonCount: 0 };
  }

  if (typeof password !== 'string' || password.length < 8) {
    throw new Error(
      'SITE_PASSWORD muss gesetzt und mindestens 8 Zeichen lang sein. ' +
      'Hinterlegen Sie das Repository-Secret SITE_PASSWORD unter GitHub Settings → Secrets and variables → Actions.'
    );
  }

  await removeUnwantedArtifacts(siteDir, PROTECTED_FEED_PATHS);
  await fs.writeFile(path.join(siteDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n', 'utf8');

  const salt = crypto.randomBytes(16);
  const key = deriveKey(password, salt, iterations);
  const files = await collectFiles(siteDir);

  let encryptedHtmlCount = 0;
  let encryptedJsonCount = 0;

  for (const file of files) {
    if (file.relPosix.startsWith('assets/')) continue;
    if (file.relPosix === 'admin/index.html') continue;

    if (file.relPosix === 'search.json') {
      const rawJson = await fs.readFile(file.fullPath, 'utf8');
      const parsed = JSON.parse(rawJson);
      if (parsed && parsed.encrypted === true) {
        throw new Error('search.json ist bereits verschlüsselt. Bitte zuerst sauber neu bauen.');
      }
      const payload = encryptWithKey(rawJson, key, salt, iterations);
      await fs.writeFile(file.fullPath, JSON.stringify(Object.assign({ encrypted: true }, payload)), 'utf8');
      encryptedJsonCount += 1;
      continue;
    }

    if (file.relPosix.endsWith('.html')) {
      const rawHtml = await fs.readFile(file.fullPath, 'utf8');
      if (rawHtml.includes('id="pg-encrypted-payload"')) {
        throw new Error(`${file.relPosix} ist bereits verschlüsselt. Bitte zuerst sauber neu bauen.`);
      }
      const baseUrl = extractBaseUrl(rawHtml);
      const markedHtml = markPlaintextEncrypted(rawHtml);
      const payload = encryptWithKey(markedHtml, key, salt, iterations);
      const shellHtml = buildLockShell(payload, baseUrl, buildId);
      await fs.writeFile(file.fullPath, shellHtml, 'utf8');
      encryptedHtmlCount += 1;
    }
  }

  console.log(`Website verschlüsselt: ${encryptedHtmlCount} HTML-Dateien und ${encryptedJsonCount} JSON-Dateien.`);
  return { lockEnabled: true, encryptedHtmlCount, encryptedJsonCount };
}

if (require.main === module) {
  encryptSite().catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}

module.exports = {
  encryptSite,
  encryptWithKey,
  decryptWithPassword,
  deriveKey,
  buildLockShell,
  normalizeBaseUrl
};
