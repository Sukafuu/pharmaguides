(function () {
  'use strict';

  var isAdminPage = document.documentElement.dataset.adminPage === 'true';
  var baseUrl = document.querySelector('meta[name="pharmaguides-base-url"]').content;
  var sitePasswordKey = 'pharmaguides.sitePasswordHash';
  var siteLockKey = 'pharmaguides.siteLockEnabled';
  var unlockedKey = 'pharmaguides.siteUnlocked';

  function hashPassword(password) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(password)).then(function (buffer) {
      return Array.prototype.map.call(new Uint8Array(buffer), function (byte) {
        return byte.toString(16).padStart(2, '0');
      }).join('');
    });
  }

  function fallbackStatus() {
    return Promise.resolve({
      siteLockEnabled: localStorage.getItem(siteLockKey) === 'true',
      sitePasswordSet: Boolean(localStorage.getItem(sitePasswordKey))
    });
  }

  function getStatus() {
    return fetch(baseUrl + '/api/access/status').then(function (response) {
      if (!response.ok || !(response.headers.get('content-type') || '').includes('application/json')) throw new Error('API_UNAVAILABLE');
      return response.json();
    }).catch(fallbackStatus);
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
      fetch(baseUrl + '/api/access/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password })
      }).then(function (response) {
        if (!response.ok || !(response.headers.get('content-type') || '').includes('application/json')) throw new Error('API_UNAVAILABLE');
        return response.json();
      }).catch(function (error) {
        if (error.message !== 'API_UNAVAILABLE' && error.name !== 'TypeError') throw error;
        return hashPassword(password).then(function (hash) {
          if (hash !== localStorage.getItem(sitePasswordKey)) throw new Error('Das Passwort ist nicht korrekt.');
          sessionStorage.setItem(unlockedKey, 'true');
        });
      }).then(function () {
        document.documentElement.classList.remove('site-locked');
        gate.remove();
      }).catch(function (error) {
        message.textContent = error.message;
      });
    });
  }

  if (isAdminPage) return;
  getStatus().then(function (status) {
    if (status.siteLockEnabled && status.sitePasswordSet && sessionStorage.getItem(unlockedKey) !== 'true') {
      document.documentElement.classList.add('site-locked');
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showGate);
      else showGate();
    }
  });
}());
