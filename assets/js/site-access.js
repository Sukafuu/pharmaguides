(function () {
  'use strict';

  var ADMIN_PASSWORD_KEY = 'pharmaguides.adminPasswordHash';
  var SITE_PASSWORD_KEY = 'pharmaguides.sitePasswordHash';
  var SITE_LOCK_KEY = 'pharmaguides.siteLockEnabled';
  var SITE_UNLOCKED_KEY = 'pharmaguides.siteUnlocked';
  var isAdminPage = document.documentElement.dataset.adminPage === 'true';

  function read(key) {
    return window.localStorage.getItem(key);
  }

  function write(key, value) {
    window.localStorage.setItem(key, value);
  }

  function remove(key) {
    window.localStorage.removeItem(key);
  }

  function isSiteLocked() {
    return read(SITE_LOCK_KEY) === 'true' && Boolean(read(SITE_PASSWORD_KEY));
  }

  function bytesToHex(bytes) {
    return Array.prototype.map.call(new Uint8Array(bytes), function (byte) {
      return byte.toString(16).padStart(2, '0');
    }).join('');
  }

  function hashPassword(password) {
    if (!window.crypto || !window.crypto.subtle) {
      return Promise.reject(new Error('Diese Umgebung unterstützt keine sichere Passwortprüfung.'));
    }
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(password)).then(bytesToHex);
  }

  function showGate() {
    var gate = document.createElement('div');
    gate.id = 'site-access-gate';
    gate.className = 'site-access-gate';
    gate.innerHTML = '<div class="site-access-card"><h1>Passwort erforderlich</h1><p>Diese Website ist derzeit geschützt. Geben Sie das Website-Passwort ein, um fortzufahren.</p><form id="site-access-form"><label class="field"><span class="field-label">Website-Passwort</span><input class="calc-input" id="site-access-password" type="password" autocomplete="current-password" required></label><button class="primary-button" type="submit">Website öffnen</button><p class="admin-message" id="site-access-message" role="alert" aria-live="polite"></p></form></div>';
    document.body.appendChild(gate);

    document.getElementById('site-access-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var password = document.getElementById('site-access-password').value;
      var message = document.getElementById('site-access-message');
      hashPassword(password).then(function (hash) {
        if (hash !== read(SITE_PASSWORD_KEY)) {
          throw new Error('Das Passwort ist nicht korrekt.');
        }
        write(SITE_UNLOCKED_KEY, 'true');
        document.documentElement.classList.remove('site-locked');
        gate.remove();
      }).catch(function (error) {
        message.textContent = error.message;
      });
    });
  }

  window.PharmaguidesAccess = {
    adminPasswordKey: ADMIN_PASSWORD_KEY,
    sitePasswordKey: SITE_PASSWORD_KEY,
    siteLockKey: SITE_LOCK_KEY,
    siteUnlockedKey: SITE_UNLOCKED_KEY,
    hashPassword: hashPassword,
    read: read,
    write: write,
    remove: remove,
    isSiteLocked: isSiteLocked
  };

  if (!isAdminPage && isSiteLocked() && read(SITE_UNLOCKED_KEY) !== 'true') {
    document.documentElement.classList.add('site-locked');
    document.addEventListener('DOMContentLoaded', showGate);
  }
}());
