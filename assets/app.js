// Shared helpers for the site's pages. Load config.js before this file.
// On the backend's own link (its dev link, where changes are tried before the
// site is published), the same pages call the backend through
// google.script.run, and their address comes from google.script.url.
(function () {
  'use strict';

  var config = window.APP_CONFIG || {};
  var inAppsScript = typeof google !== 'undefined' && !!(google.script && google.script.run);

  // Calls one backend action and resolves with its data. The JSON body is
  // sent as text/plain because Apps Script web apps can't answer the CORS
  // preflight that a JSON content type would trigger.
  function api(action, data) {
    var body = JSON.stringify(Object.assign({ action: action }, data || {}));
    var asked = inAppsScript
      ? new Promise(function (resolve, reject) {
          google.script.run.withSuccessHandler(function (s) { resolve(JSON.parse(s)); }).withFailureHandler(reject).api(body);
        })
      : !config.API_URL
        ? Promise.reject(new Error('Backend not configured'))
        : fetch(config.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body })
          .then(function (res) {
            if (!res.ok) throw new Error('Server error (' + res.status + ')');
            return res.json();
          });
    return asked.then(function (res) {
      if (!res.success) throw new Error(res.error || 'Request failed');
      return res.data;
    });
  }

  // The page's address parameters, as a URLSearchParams.
  function params(then) {
    if (inAppsScript && google.script.url) {
      google.script.url.getLocation(function (loc) {
        var p = new URLSearchParams();
        Object.keys(loc.parameter || {}).forEach(function (k) { p.set(k, loc.parameter[k]); });
        then(p);
      });
    } else {
      then(new URLSearchParams(location.search));
    }
  }

  // While a press waits on the server, the whole screen dims and blurs at
  // once, with what's happening in a box in the middle, wherever the press
  // was, and nothing can be pressed (S0-U40, as the litter page does). After
  // 20 seconds presses work again, so a slow signal never leaves it stuck.
  var scrim = null, waiting = 0, release = null, sayings = [];
  function working(label, promise) {
    if (!scrim) {
      scrim = document.createElement('div');
      scrim.className = 'app-working';
      scrim.setAttribute('role', 'status');
      scrim.setAttribute('aria-live', 'polite');
      scrim.innerHTML = '<div class="app-working-box"><div class="app-working-line"><span class="app-spinner" aria-hidden="true"></span><span class="app-working-text"></span></div>' +
        '<p class="app-working-saying" hidden></p></div>';
      document.body.appendChild(scrim);
    }
    // |S12-P4 (|M2068): one of the litter page's sayings under it, as in HABO Bale Gardener and HABO Invoicing.
    if (!waiting) {
      var say = scrim.querySelector('.app-working-saying');
      say.textContent = sayings.length ? sayings[Math.floor(Math.random() * sayings.length)] : '';
      say.hidden = !sayings.length;
    }
    waiting++;
    scrim.querySelector('.app-working-text').textContent = label;
    scrim.classList.add('on');
    clearTimeout(release);
    release = setTimeout(function () { waiting = 0; scrim.classList.remove('on'); }, 20000);
    var end = function () {
      waiting = Math.max(0, waiting - 1);
      if (!waiting) { clearTimeout(release); scrim.classList.remove('on'); }
    };
    return promise.then(function (v) { end(); return v; }, function (e) { end(); throw e; });
  }

  // Escapes text for HTML, including attribute values.
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // The sayings, asked for once, in the background.
  if (inAppsScript || config.API_URL) api('sayings').then(function (d) { sayings = (d && d.sayings) || []; }, function () {});

  window.App = { isConfigured: inAppsScript || !!config.API_URL, inAppsScript: inAppsScript, api: api, params: params, working: working, esc: esc };
})();
