(function () {
  'use strict';

  var loginPanel = document.getElementById('admin-login-panel');
  var settingsPanel = document.getElementById('admin-settings-panel');
  var ghPanel = document.getElementById('gh-pages-panel');
  var loginForm = document.getElementById('admin-login-form');
  var loginPassword = document.getElementById('admin-password');
  var loginCopy = document.getElementById('admin-login-copy');
  var loginSubmit = document.getElementById('admin-login-submit');
  var loginMessage = document.getElementById('admin-login-message');
  var loginConfirmationField = document.getElementById('admin-password-confirm-field');
  var isSetup = false;

  function getMeta(name) {
    var el = document.querySelector('meta[name="' + name + '"]');
    return el ? el.content : '';
  }

  var baseUrl = getMeta('pharmaguides-base-url').replace(/\/+$/, '');
  if (baseUrl === '/') baseUrl = '';

  function setMessage(element, message, isError) {
    element.textContent = message;
    element.classList.toggle('admin-message-error', Boolean(isError));
  }

  function request(path, options) {
    return fetch(baseUrl + path, Object.assign({
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }
    }, options || {})).then(function (response) {
      var contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        var err = new Error('PROXY_UNAVAILABLE');
        err.code = 'PROXY_UNAVAILABLE';
        throw err;
      }
      return response.json().then(function (body) {
        if (!response.ok) throw new Error(body.error || 'Die Anfrage ist fehlgeschlagen.');
        return body;
      });
    });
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

  function guessGitHubRepo() {
    var configured = getMeta('pharmaguides-github-repo');
    if (configured) return configured;
    var host = window.location.hostname;
    if (host.endsWith('.github.io')) {
      var owner = host.slice(0, -'.github.io'.length);
      var repo = baseUrl.replace(/^\//, '').split('/')[0] || (owner + '.github.io');
      return owner + '/' + repo;
    }
    return '';
  }

  function activateGitHubPagesMode() {
    loginPanel.hidden = true;
    settingsPanel.hidden = true;
    ghPanel.hidden = false;

    var statusBox = document.getElementById('gh-live-status');
    var repoInput = document.getElementById('gh-repo');
    var branchInput = document.getElementById('gh-branch');
    var tokenInput = document.getElementById('gh-token');
    var connectForm = document.getElementById('gh-connect-form');
    var connectSubmit = document.getElementById('gh-connect-submit');
    var connectMessage = document.getElementById('gh-connect-message');
    var controlsForm = document.getElementById('gh-controls');
    var lockCheckbox = document.getElementById('gh-site-lock-enabled');
    var saveSubmit = document.getElementById('gh-save-submit');
    var saveMessage = document.getElementById('gh-save-message');
    var pagesSettingsLink = document.getElementById('gh-pages-settings-link');
    var secretsLink = document.getElementById('gh-secrets-link');

    var guessedRepo = guessGitHubRepo();
    if (guessedRepo) {
      repoInput.value = guessedRepo;
      pagesSettingsLink.href = 'https://github.com/' + guessedRepo + '/settings/pages';
      secretsLink.href = 'https://github.com/' + guessedRepo + '/settings/secrets/actions';
    }

    function updateRepoLinks(repo) {
      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return;
      pagesSettingsLink.href = 'https://github.com/' + repo + '/settings/pages';
      secretsLink.href = 'https://github.com/' + repo + '/settings/secrets/actions';
    }

    function setStatus(isEncrypted, customText) {
      statusBox.classList.toggle('admin-status-warn', !isEncrypted);
      statusBox.textContent = customText;
    }

    function checkLiveEncryption() {
      var cacheBust = '?t=' + Date.now();
      return fetch((baseUrl || '') + '/search.json' + cacheBust, { cache: 'no-store' })
        .then(function (res) {
          if (!res.ok) throw new Error('search.json nicht erreichbar');
          return res.json();
        })
        .then(function (data) {
          if (data && !Array.isArray(data) && data.encrypted === true) {
            setStatus(true, 'Website-Schutz ist aktiv (AES-256-GCM Build-Verschlüsselung). Direkte Abrufe, Links und search.json sind vollständig verschlüsselt.');
            return;
          }
          setStatus(false, 'Website-Schutz ist derzeit nicht aktiv (Seiten werden unverschlüsselt ausgeliefert). Stellen Sie unter GitHub Settings → Pages auf „GitHub Actions“ um und setzen Sie das Secret SITE_PASSWORD.');
        })
        .catch(function () {
          return fetch((baseUrl || '') + '/' + cacheBust, { cache: 'no-store' })
            .then(function (res) { return res.text(); })
            .then(function (html) {
              if (html.indexOf('id="pg-encrypted-payload"') !== -1) {
                setStatus(true, 'Website-Schutz ist aktiv (AES-256-GCM Build-Verschlüsselung). Direkte Abrufe, Links und search.json sind verschlüsselt.');
              } else {
                setStatus(false, 'Website-Schutz ist derzeit nicht aktiv (Seiten werden unverschlüsselt ausgeliefert).');
              }
            })
            .catch(function () {
              setStatus(false, 'Der aktuelle Verschlüsselungsstatus konnte nicht ermittelt werden.');
            });
        });
    }

    checkLiveEncryption();

    document.getElementById('gh-lock-browser-session').addEventListener('click', function () {
      if (window.PharmaguidesSiteAccess && typeof window.PharmaguidesSiteAccess.clearSessionKey === 'function') {
        window.PharmaguidesSiteAccess.clearSessionKey();
      }
      var footerLockBtn = document.getElementById('site-lock-button');
      if (footerLockBtn) footerLockBtn.hidden = true;
      setMessage(document.getElementById('gh-session-message'), 'Browser-Sitzung gesperrt. Beim nächsten Besuch der Website wird erneut nach dem Passwort gefragt.', false);
    });

    var activeToken = '';
    var activeRepo = '';
    var variableExists = false;

    function ghFetch(url, options) {
      var headers = {
        Authorization: 'Bearer ' + activeToken,
        Accept: 'application/vnd.github+json'
      };
      if (options && options.body) {
        headers['Content-Type'] = 'application/json';
      }
      return fetch('https://api.github.com' + url, Object.assign({ headers: headers }, options || {}));
    }

    connectForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var repo = repoInput.value.trim();
      var token = tokenInput.value.trim();

      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
        setMessage(connectMessage, 'Bitte ein gültiges Repository im Format Benutzername/Repository angeben.', true);
        return;
      }
      if (!token) {
        setMessage(connectMessage, 'Bitte einen GitHub-Token eingeben.', true);
        return;
      }

      activeToken = token;
      activeRepo = repo;
      updateRepoLinks(repo);
      connectSubmit.disabled = true;
      setMessage(connectMessage, 'Verbinde mit GitHub …', false);

      ghFetch('/repos/' + repo + '/actions/variables/SITE_LOCK_ENABLED')
        .then(function (res) {
          if (res.status === 404) {
            variableExists = false;
            return { value: 'true' };
          }
          if (!res.ok) {
            return res.json().catch(function () { return {}; }).then(function (body) {
              throw new Error(body.message || 'GitHub-Zugriff fehlgeschlagen (HTTP ' + res.status + '). Prüfen Sie Token-Berechtigungen (Actions & Variables: Read/Write).');
            });
          }
          variableExists = true;
          return res.json();
        })
        .then(function (variable) {
          lockCheckbox.checked = String(variable.value).toLowerCase() !== 'false';
          controlsForm.hidden = false;
          setMessage(connectMessage, 'Verbunden mit ' + repo + '.', false);
        })
        .catch(function (error) {
          activeToken = '';
          controlsForm.hidden = true;
          setMessage(connectMessage, error.message, true);
        })
        .finally(function () {
          connectSubmit.disabled = false;
        });
    });

    controlsForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!activeToken || !activeRepo) return;

      var enabled = lockCheckbox.checked;
      var branch = branchInput.value.trim() || 'main';
      var value = enabled ? 'true' : 'false';

      saveSubmit.disabled = true;
      setMessage(saveMessage, 'Speichere Einstellung und starte Build …', false);

      function saveVariable() {
        if (variableExists) {
          return ghFetch('/repos/' + activeRepo + '/actions/variables/SITE_LOCK_ENABLED', {
            method: 'PATCH',
            body: JSON.stringify({ name: 'SITE_LOCK_ENABLED', value: value })
          }).then(function (res) {
            if (res.status === 404) {
              variableExists = false;
              return createVariable();
            }
            if (!res.ok) throw new Error('Variable konnte nicht aktualisiert werden (HTTP ' + res.status + ').');
          });
        }
        return createVariable();
      }

      function createVariable() {
        return ghFetch('/repos/' + activeRepo + '/actions/variables', {
          method: 'POST',
          body: JSON.stringify({ name: 'SITE_LOCK_ENABLED', value: value })
        }).then(function (res) {
          if (!res.ok) throw new Error('Variable SITE_LOCK_ENABLED konnte nicht erstellt werden (HTTP ' + res.status + ').');
          variableExists = true;
        });
      }

      saveVariable()
        .then(function () {
          return ghFetch('/repos/' + activeRepo + '/actions/workflows/pages.yml/dispatches', {
            method: 'POST',
            body: JSON.stringify({ ref: branch })
          });
        })
        .then(function (res) {
          if (!res.ok) {
            throw new Error('Einstellung gespeichert, aber Workflow pages.yml konnte auf Branch „' + branch + '“ nicht gestartet werden (HTTP ' + res.status + ').');
          }
          setMessage(
            saveMessage,
            (enabled ? 'Website-Schutz aktiviert' : 'Website-Schutz deaktiviert') +
              ' – GitHub Actions baut die Seite auf Branch „' + branch + '“ neu (ca. 1–2 Minuten).',
            false
          );
        })
        .catch(function (error) {
          setMessage(saveMessage, error.message, true);
        })
        .finally(function () {
          saveSubmit.disabled = false;
        });
    });
  }

  request('/api/access/status').then(function (status) {
    configureLogin(status.adminSetupRequired);
    if (status.adminAuthenticated) showSettings();
  }).catch(function (error) {
    if (error.code === 'PROXY_UNAVAILABLE' || error.name === 'TypeError') {
      activateGitHubPagesMode();
      return;
    }
    setMessage(loginMessage, error.message, true);
  });

  loginForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var password = loginPassword.value;
    var confirmation = document.getElementById('admin-password-confirm');

    if (isSetup && !passwordsMatch(password, confirmation.value)) {
      setMessage(loginMessage, 'Verwenden Sie mindestens 8 Zeichen und geben Sie das Passwort zweimal identisch ein.', true);
      return;
    }

    request('/api/access/login', {
      method: 'POST',
      body: JSON.stringify({ password: password })
    }).then(showSettings).catch(function (error) {
      setMessage(loginMessage, error.message, true);
    });
  });

  document.getElementById('site-lock-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var enabled = document.getElementById('site-lock-enabled').checked;
    var passwordField = document.getElementById('site-password');
    var confirmationField = document.getElementById('site-password-confirm');
    var password = passwordField.value;
    var confirmation = confirmationField.value;
    var message = document.getElementById('site-lock-message');

    if ((password || confirmation) && !passwordsMatch(password, confirmation)) {
      setMessage(message, 'Die Website-Passwörter stimmen nicht überein oder sind zu kurz.', true);
      return;
    }
    if (enabled && !password && passwordField.dataset.hasPassword !== 'true') {
      setMessage(message, 'Legen Sie zuerst ein Website-Passwort fest.', true);
      return;
    }

    request('/api/access/settings', {
      method: 'PUT',
      body: JSON.stringify({ siteLockEnabled: enabled, sitePassword: password })
    }).then(function () {
      if (password) {
        passwordField.dataset.hasPassword = 'true';
        passwordField.value = '';
        confirmationField.value = '';
      }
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
    request('/api/access/admin-password', {
      method: 'PUT',
      body: JSON.stringify({ password: password })
    }).then(function () {
      setMessage(message, 'Admin-Passwort geändert.', false);
      document.getElementById('admin-password-form').reset();
    }).catch(function (error) {
      setMessage(message, error.message, true);
    });
  });

  document.getElementById('admin-logout').addEventListener('click', function () {
    request('/api/access/logout', { method: 'POST' }).then(function () {
      window.location.reload();
    }).catch(function (error) {
      setMessage(loginMessage, error.message, true);
    });
  });
}());
