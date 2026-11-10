(function () {
  'use strict';

  var COOKIE_NAME = 'pharmaguides_site_key';
  var PROXY_HINT_COOKIE = 'pharmaguides_site_active';

  function getBaseUrl() {
    var meta = document.querySelector('meta[name="pharmaguides-base-url"]');
    var raw = meta ? meta.content : '';
    if (!raw || raw === '/') return '';
    return raw.replace(/\/+$/, '');
  }

  function getCookiePath() {
    var path = typeof window.__pgCookiePath === 'string' && window.__pgCookiePath
      ? window.__pgCookiePath
      : (getBaseUrl() || '') + '/';
    if (path !== '/' && window.location.pathname.indexOf(path) !== 0) {
      return '/';
    }
    return path;
  }

  function readCookie(name) {
    var prefix = name + '=';
    var parts = document.cookie ? document.cookie.split(';') : [];
    for (var i = 0; i < parts.length; i += 1) {
      var part = parts[i].trim();
      if (part.indexOf(prefix) === 0) {
        return part.slice(prefix.length);
      }
    }
    return null;
  }

  function setSessionCookie(name, value) {
    var cookie = name + '=' + value + '; path=' + getCookiePath() + '; SameSite=Lax';
    if (window.location.protocol === 'https:') {
      cookie += '; Secure';
    }
    document.cookie = cookie;
  }

  function clearCookie(name) {
    var secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = name + '=; path=' + getCookiePath() + '; Max-Age=0; SameSite=Lax' + secure;
    document.cookie = name + '=; path=/; Max-Age=0; SameSite=Lax' + secure;
  }

  function fromBase64Url(value) {
    var padded = value.replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4 !== 0) padded += '=';
    var binary = window.atob(padded);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function toBase64Url(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = '';
    for (var i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function requireSubtle() {
    if (!window.crypto || !window.crypto.subtle) {
      return Promise.reject(new Error('Sichere Entschlüsselung erfordert HTTPS oder localhost.'));
    }
    return Promise.resolve(window.crypto.subtle);
  }

  function deriveAesKey(password, saltB64, iterations) {
    return requireSubtle().then(function (subtle) {
      return subtle.importKey(
        'raw',
        new TextEncoder().encode(password),
        'PBKDF2',
        false,
        ['deriveKey']
      ).then(function (baseKey) {
        return subtle.deriveKey(
          {
            name: 'PBKDF2',
            salt: fromBase64Url(saltB64),
            iterations: iterations,
            hash: 'SHA-256'
          },
          baseKey,
          { name: 'AES-GCM', length: 256 },
          true,
          ['decrypt']
        );
      });
    });
  }

  function importSessionKey(keyB64) {
    return requireSubtle().then(function (subtle) {
      return subtle.importKey(
        'raw',
        fromBase64Url(keyB64),
        { name: 'AES-GCM' },
        false,
        ['decrypt']
      );
    });
  }

  function decryptPayload(payload, aesKey) {
    return requireSubtle().then(function (subtle) {
      return subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64Url(payload.iv) },
        aesKey,
        fromBase64Url(payload.ct)
      );
    }).then(function (plainBuffer) {
      return new TextDecoder().decode(plainBuffer);
    });
  }

  function decryptJson(payload) {
    var keyB64 = readCookie(COOKIE_NAME);
    if (!keyB64) {
      return Promise.reject(new Error('Keine aktive Sitzung zum Entschlüsseln vorhanden.'));
    }
    return importSessionKey(keyB64)
      .then(function (key) { return decryptPayload(payload, key); })
      .then(function (text) { return JSON.parse(text); })
      .catch(function (error) {
        clearCookie(COOKIE_NAME);
        throw error;
      });
  }

  function lockSite() {
    if (readCookie(COOKIE_NAME)) {
      clearCookie(COOKIE_NAME);
      window.location.reload();
      return;
    }
    if (readCookie(PROXY_HINT_COOKIE)) {
      fetch(getBaseUrl() + '/api/access/site-logout', {
        method: 'POST',
        credentials: 'same-origin'
      }).finally(function () {
        window.location.reload();
      });
    }
  }

  function renderDecryptedDocument(html) {
    // document.open() während die Shell noch lädt, lässt Chrome hängen
    // (Seite bleibt leer, Titel bleibt „Passwort erforderlich“).
    if (document.readyState !== 'complete') {
      window.addEventListener('load', function () { renderDecryptedDocument(html); }, { once: true });
      return;
    }
    document.open();
    document.write(html);
    document.close();
    if (window.location.hash && window.location.hash.length > 1) {
      window.setTimeout(function () {
        var id = decodeURIComponent(window.location.hash.slice(1));
        var target = document.getElementById(id);
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView();
        }
      }, 0);
    }
  }

  function initLockButton() {
    var btn = document.getElementById('site-lock-button');
    if (!btn || btn.dataset.bound === 'true') return;
    if (readCookie(COOKIE_NAME) || readCookie(PROXY_HINT_COOKIE)) {
      btn.hidden = false;
      btn.dataset.bound = 'true';
      btn.addEventListener('click', lockSite);
    }
  }

  window.PharmaguidesSiteAccess = {
    decryptJson: decryptJson,
    lockSite: lockSite,
    hasSessionKey: function () {
      return Boolean(readCookie(COOKIE_NAME));
    },
    clearSessionKey: function () {
      clearCookie(COOKIE_NAME);
    }
  };

  var payloadEl = document.getElementById('pg-encrypted-payload');
  if (payloadEl) {
    var payload = JSON.parse(payloadEl.textContent);
    var savedKey = readCookie(COOKIE_NAME);

    if (savedKey) {
      importSessionKey(savedKey)
        .then(function (key) { return decryptPayload(payload, key); })
        .then(renderDecryptedDocument)
        .catch(function () {
          clearCookie(COOKIE_NAME);
          document.documentElement.classList.remove('pg-pending');
        });
    } else {
      document.documentElement.classList.remove('pg-pending');
    }

    var form = document.getElementById('site-access-form');
    var input = document.getElementById('site-access-password');
    var submit = document.getElementById('site-access-submit');
    var message = document.getElementById('site-access-message');

    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var password = input.value;
        message.textContent = '';
        message.classList.remove('admin-message-error');
        submit.disabled = true;
        submit.textContent = 'Wird entschlüsselt …';

        deriveAesKey(password, payload.salt, payload.iterations)
          .then(function (aesKey) {
            return decryptPayload(payload, aesKey).then(function (html) {
              return window.crypto.subtle.exportKey('raw', aesKey).then(function (raw) {
                setSessionCookie(COOKIE_NAME, toBase64Url(raw));
                renderDecryptedDocument(html);
              });
            });
          })
          .catch(function (error) {
            submit.disabled = false;
            submit.textContent = 'Website öffnen';
            input.value = '';
            input.focus();
            message.classList.add('admin-message-error');
            message.textContent = error && error.message && error.message.indexOf('HTTPS') !== -1
              ? error.message
              : 'Das Website-Passwort ist nicht korrekt.';
          });
      });
    }
    return;
  }

  var isEncryptedDoc = Boolean(document.querySelector('meta[name="pharmaguides-encrypted"][content="true"]'));
  if (isEncryptedDoc && !readCookie(COOKIE_NAME)) {
    window.location.reload();
    return;
  }

  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    if (isEncryptedDoc && !readCookie(COOKIE_NAME)) {
      window.location.reload();
      return;
    }
    if (document.documentElement.dataset.adminPage !== 'true' && !isEncryptedDoc && !readCookie(PROXY_HINT_COOKIE)) {
      var btn = document.getElementById('site-lock-button');
      if (btn && !btn.hidden) window.location.reload();
    }
  });

  if (isEncryptedDoc) {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && !readCookie(COOKIE_NAME)) {
        window.location.reload();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLockButton);
  } else {
    initLockButton();
  }
  window.addEventListener('load', initLockButton);
}());
