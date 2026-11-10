(function () {
  'use strict';

  var access = window.PharmaguidesAccess;
  var loginPanel = document.getElementById('admin-login-panel');
  var settingsPanel = document.getElementById('admin-settings-panel');
  var loginForm = document.getElementById('admin-login-form');
  var loginPassword = document.getElementById('admin-password');
  var loginCopy = document.getElementById('admin-login-copy');
  var loginSubmit = document.getElementById('admin-login-submit');
  var loginMessage = document.getElementById('admin-login-message');
  var loginConfirmationField = document.getElementById('admin-password-confirm-field');
  var isSetup = !access.read(access.adminPasswordKey);

  function setMessage(element, message, isError) {
    element.textContent = message;
    element.classList.toggle('admin-message-error', Boolean(isError));
  }

  function showSettings() {
    loginPanel.hidden = true;
    settingsPanel.hidden = false;
    document.getElementById('site-lock-enabled').checked = access.read(access.siteLockKey) === 'true';
  }

  function passwordsMatch(first, second) {
    return first.length >= 8 && first === second;
  }

  if (!isSetup) {
    loginCopy.textContent = 'Melden Sie sich an, um die Website-Einstellungen zu verwalten.';
    loginSubmit.textContent = 'Anmelden';
    loginPassword.autocomplete = 'current-password';
    loginConfirmationField.hidden = true;
    document.getElementById('admin-password-confirm').required = false;
  }

  if (window.sessionStorage.getItem('pharmaguides.adminAuthenticated') === 'true') {
    showSettings();
  }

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

    access.hashPassword(password).then(function (hash) {
      if (!isSetup && hash !== access.read(access.adminPasswordKey)) {
        throw new Error('Das Admin-Passwort ist nicht korrekt.');
      }
      return isSetup ? access.write(access.adminPasswordKey, hash) : null;
    }).then(function () {
      window.sessionStorage.setItem('pharmaguides.adminAuthenticated', 'true');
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

    if (enabled && !access.read(access.sitePasswordKey) && !passwordsMatch(password, confirmation)) {
      setMessage(message, 'Zum Aktivieren müssen Sie ein mindestens 8 Zeichen langes Passwort zweimal eingeben.', true);
      return;
    }
    if (password || confirmation) {
      if (!passwordsMatch(password, confirmation)) {
        setMessage(message, 'Die Website-Passwörter stimmen nicht überein oder sind zu kurz.', true);
        return;
      }
      access.hashPassword(password).then(function (hash) {
        access.write(access.sitePasswordKey, hash);
        access.write(access.siteLockKey, String(enabled));
        setMessage(message, enabled ? 'Website-Schutz aktiviert.' : 'Website-Schutz deaktiviert.', false);
      }).catch(function (error) {
        setMessage(message, error.message, true);
      });
      return;
    }
    if (enabled && !access.read(access.sitePasswordKey)) {
      setMessage(message, 'Legen Sie zuerst ein Website-Passwort fest.', true);
      return;
    }
    access.write(access.siteLockKey, String(enabled));
    setMessage(message, enabled ? 'Website-Schutz aktiviert.' : 'Website-Schutz deaktiviert.', false);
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
    access.hashPassword(password).then(function (hash) {
      access.write(access.adminPasswordKey, hash);
      setMessage(message, 'Admin-Passwort geändert.', false);
      document.getElementById('admin-password-form').reset();
    }).catch(function (error) {
      setMessage(message, error.message, true);
    });
  });

  document.getElementById('admin-logout').addEventListener('click', function () {
    window.sessionStorage.removeItem('pharmaguides.adminAuthenticated');
    window.location.reload();
  });
}());
