(function () {
  'use strict';

  var loginPanel = document.getElementById('admin-login-panel');
  var settingsPanel = document.getElementById('admin-settings-panel');
  var loginForm = document.getElementById('admin-login-form');
  var loginPassword = document.getElementById('admin-password');
  var loginCopy = document.getElementById('admin-login-copy');
  var loginSubmit = document.getElementById('admin-login-submit');
  var loginMessage = document.getElementById('admin-login-message');
  var loginConfirmationField = document.getElementById('admin-password-confirm-field');
  var isSetup = false;

  function request(url, options) {
    return fetch(url, Object.assign({ headers: { 'Content-Type': 'application/json' } }, options || {})).then(function (response) {
      return response.json().then(function (body) {
        if (!response.ok) throw new Error(body.error || 'Die Anfrage ist fehlgeschlagen.');
        return body;
      });
    });
  }

  function setMessage(element, message, isError) {
    element.textContent = message;
    element.classList.toggle('admin-message-error', Boolean(isError));
  }

  function showSettings() {
    loginPanel.hidden = true;
    settingsPanel.hidden = false;
    request('/api/access/settings').then(function (settings) {
      document.getElementById('site-lock-enabled').checked = settings.siteLockEnabled;
      document.getElementById('site-password').dataset.hasPassword = String(settings.sitePasswordSet);
    }).catch(function (error) {
      setMessage(loginMessage, error.message, true);
    });
  }

  function passwordsMatch(first, second) {
    return first.length >= 8 && first === second;
  }

  function configureLogin(setupRequired) {
    isSetup = setupRequired;
    if (!isSetup) {
      loginCopy.textContent = 'Melden Sie sich an, um die Website-Einstellungen zu verwalten.';
      loginSubmit.textContent = 'Anmelden';
      loginPassword.autocomplete = 'current-password';
      loginConfirmationField.hidden = true;
      document.getElementById('admin-password-confirm').required = false;
    }
  }

  request('/api/access/status').then(function (status) {
    configureLogin(status.adminSetupRequired);
    if (status.adminAuthenticated) showSettings();
  }).catch(function (error) {
    setMessage(loginMessage, error.message, true);
  });

  loginForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var password = loginPassword.value;
    var confirmation = document.getElementById('admin-password-confirm');

    if (isSetup) {
      if (!passwordsMatch(password, confirmation.value)) {
        setMessage(loginMessage, 'Verwenden Sie mindestens 8 Zeichen und geben Sie das Passwort zweimal identisch ein.', true);
        return;
      }
    }

    request('/api/access/login', { method: 'POST', body: JSON.stringify({ password: password }) }).then(function () {
      showSettings();
    }).catch(function (error) {
      setMessage(loginMessage, error.message, true);
    });
  });

  document.getElementById('site-lock-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var enabled = document.getElementById('site-lock-enabled').checked;
    var password = document.getElementById('site-password').value;
    var confirmation = document.getElementById('site-password-confirm').value;
    var message = document.getElementById('site-lock-message');

    if (enabled && !passwordsMatch(password, confirmation) && !document.getElementById('site-password').dataset.hasPassword) {
      setMessage(message, 'Zum Aktivieren müssen Sie ein mindestens 8 Zeichen langes Passwort zweimal eingeben.', true);
      return;
    }
    if (password || confirmation) {
      if (!passwordsMatch(password, confirmation)) {
        setMessage(message, 'Die Website-Passwörter stimmen nicht überein oder sind zu kurz.', true);
        return;
      }
      request('/api/access/settings', { method: 'PUT', body: JSON.stringify({ siteLockEnabled: enabled, sitePassword: password }) }).then(function () {
        setMessage(message, enabled ? 'Website-Schutz aktiviert.' : 'Website-Schutz deaktiviert.', false);
      }).catch(function (error) {
        setMessage(message, error.message, true);
      });
      return;
    }
    if (enabled && !document.getElementById('site-password').dataset.hasPassword) {
      setMessage(message, 'Legen Sie zuerst ein Website-Passwort fest.', true);
      return;
    }
    request('/api/access/settings', { method: 'PUT', body: JSON.stringify({ siteLockEnabled: enabled }) }).then(function () {
      setMessage(message, enabled ? 'Website-Schutz aktiviert.' : 'Website-Schutz deaktiviert.', false);
    }).catch(function (error) {
      setMessage(message, error.message, true);
    });
  });

  document.getElementById('admin-password-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var password = document.getElementById('new-admin-password').value;
    var confirmation = document.getElementById('new-admin-password-confirm').value;
    var message = document.getElementById('admin-password-message');

    if (!passwordsMatch(password, confirmation)) {
      setMessage(message, 'Verwenden Sie mindestens 8 Zeichen und geben Sie das Passwort zweimal identisch ein.', true);
      return;
    }
    request('/api/access/admin-password', { method: 'PUT', body: JSON.stringify({ password: password }) }).then(function () {
      setMessage(message, 'Admin-Passwort geändert.', false);
      document.getElementById('admin-password-form').reset();
    }).catch(function (error) {
      setMessage(message, error.message, true);
    });
  });

  document.getElementById('admin-logout').addEventListener('click', function () {
    request('/api/access/logout', { method: 'POST' }).then(function () {
      window.location.reload();
    });
  });

}());
