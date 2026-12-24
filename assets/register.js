// A workshop's registration page (S12-P3): register/?w=EVENT ID, the link
// shared on social media and on the iPad's workshop card. Name, email or
// phone, and ZIP (|Q1122); then "You're registered", with Share and Copy link
// so they can pass it on (|M1879, |Q1136). HABO Invoicing sends the
// confirmation email a few minutes later (|Q1138).
window.Register = { start: function (params) {
  'use strict';

  var root = document.getElementById('register');
  var esc = App.esc;
  var id = (params.get('w') || '').trim();
  var ws = null;
  var PUBLIC_SITE = 'https://a-cuita.github.io/habo319/';

  ['gate', 'survey', 'thanks', 'checkin'].forEach(function (k) { var el = document.getElementById(k); if (el) el.hidden = true; });
  root.hidden = false;

  function fmtDate(ymd) {
    var p = ymd.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }
  function fmtTime(hm) {
    var p = hm.split(':').map(Number);
    return (p[0] % 12 || 12) + ':' + ('0' + p[1]).slice(-2) + (p[0] < 12 ? ' AM' : ' PM');
  }
  function when() { return ws.date ? fmtDate(ws.date) + (ws.start ? ' · ' + fmtTime(ws.start) + ' – ' + fmtTime(ws.end) : '') : ''; }

  // The link people share: this page's own address on the public site.
  function shareUrl() {
    if (!App.inAppsScript && /^https?:/.test(location.href)) return location.href.split('#')[0];
    return PUBLIC_SITE + 'register/?w=' + encodeURIComponent(id);
  }

  function header() {
    return '<section class="card event-card reg-card"><h2>' + esc(ws.name) + '</h2>' +
      (when() ? '<p class="muted">' + esc(when()) + '</p>' : '') +
      (ws.location ? '<p class="muted">' + esc(ws.location) + '</p>' : '') +
      (ws.description ? '<p class="event-desc">' + esc(ws.description) + '</p>' : '') +
      '<p class="muted small">Free, from the Help A Brother Out Foundation.</p></section>';
  }

  function message(title, text) {
    root.innerHTML = (ws ? header() : '') + '<section class="card"><h2>' + esc(title) + '</h2><p class="muted">' + esc(text) + '</p></section>';
  }

  function field(fid, label, autocomplete, type, extra) {
    return '<div class="ig"><label for="' + fid + '">' + esc(label) + '</label>' +
      '<input id="' + fid + '" type="' + (type || 'text') + '" autocomplete="' + autocomplete + '"' + (extra || '') + '></div>';
  }

  function shareCard(lead) {
    return '<section class="card"><h3>Share this workshop</h3><p class="muted">' + esc(lead) + '</p>' +
      '<div class="share-row"><button class="btn btn-primary" type="button" id="rg-share">Share</button>' +
      '<button class="btn btn-secondary" type="button" id="rg-copy">Copy link</button></div>' +
      '<p class="muted small" id="rg-shared" role="status"></p></section>';
  }

  // Share: the phone's share sheet (Facebook among its choices), with the link itself; where there
  // isn't one, the link is copied. Copy link copies it.
  function bindShare() {
    var said = document.getElementById('rg-shared');
    var copy = function () {
      var url = shareUrl();
      var done = function () { said.textContent = 'Link copied. Paste it anywhere: a post, a text, an email.'; };
      var fallback = function () {
        var t = document.createElement('textarea');
        t.value = url; document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); done(); } catch (e) { said.textContent = url; }
        t.remove();
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, fallback); else fallback();
    };
    document.getElementById('rg-copy').addEventListener('click', copy);
    document.getElementById('rg-share').addEventListener('click', function () {
      if (!navigator.share) { copy(); return; }
      navigator.share({ title: ws.name, text: ws.name + (when() ? ', ' + when() : '') + '. Free. Register here:', url: shareUrl() })
        .catch(function () {});
    });
  }

  function form() {
    root.innerHTML = header() +
      '<form class="card" id="rg-form" novalidate><h2>Register</h2>' +
      '<div class="row2">' + field('rg-first', 'First name', 'given-name') + field('rg-last', 'Last name', 'family-name') + '</div>' +
      field('rg-email', 'Email', 'email', 'email') +
      field('rg-phone', 'Phone', 'tel', 'tel', ' inputmode="tel"') +
      // Only an email gets the after survey, the way into the Bale Class (your words, Dec 24: a subtle message).
      '<p class="muted small">Email or phone, at least one. With an email, we\'ll send you a confirmation and a reminder the day before. Email required for the Bale Gardener Class web app.</p>' +
      field('rg-zip', 'ZIP code', 'postal-code', 'text', ' inputmode="numeric" maxlength="10"') +
      '<p class="muted small">Your ZIP helps us shape the workshop for the people coming.</p>' +
      '<button class="btn btn-accent" type="submit">Register</button>' +
      '<p class="err" id="rg-err" role="alert"></p></form>' +
      shareCard('Know someone who\'d like to come? Send them this workshop\'s link.');
    bindShare();
    document.getElementById('rg-form').addEventListener('submit', submit);
  }

  function submit(e) {
    e.preventDefault();
    var value = function (fid) { return document.getElementById(fid).value.trim(); };
    var err = document.getElementById('rg-err');
    var input = { w: id, firstName: value('rg-first'), lastName: value('rg-last'), email: value('rg-email'), phone: value('rg-phone'), zip: value('rg-zip') };
    err.textContent = '';
    if (!input.firstName || !input.lastName) { err.textContent = 'Please enter your first and last name.'; return; }
    if (!input.email && !input.phone) { err.textContent = 'Please enter an email or phone number.'; return; }
    if (!/^\d{5}(-\d{4})?$/.test(input.zip)) { err.textContent = 'Please enter your 5-digit ZIP code.'; return; }
    App.working('Registering…', App.api('register', input))
      .then(done)
      .catch(function (error) { err.textContent = error.message; });
  }

  function done(res) {
    root.innerHTML = '<section class="card done"><div class="done-mark" aria-hidden="true">✓</div>' +
      '<h2>' + esc((res.already ? 'You\'re already registered, ' : 'You\'re registered, ') + res.first + '!') + '</h2>' +
      '<p>' + esc(ws.name) + '</p>' +
      (when() ? '<p class="muted">' + esc(when()) + '</p>' : '') +
      (ws.location ? '<p class="muted">' + esc(ws.location) + '</p>' : '') +
      (res.emailed ? '<p class="done-next muted">You\'ll get a confirmation email shortly, and a reminder the day before.</p>' : '') +
      '</section>' +
      shareCard('Know someone who\'d like to come? Send them this workshop\'s link.');
    bindShare();
    window.scrollTo(0, 0);
  }

  root.innerHTML = '<section class="card"><p class="muted">Loading…</p></section>';
  if (!App.isConfigured) { message('Not available', 'Registration is not set up yet.'); return; }
  if (!id) { message('Workshop not found', 'This link is missing its workshop. Check the link.'); return; }
  App.api('workshopInfo', { w: id })
    .then(function (info) {
      ws = info;
      document.title = 'Register: ' + info.name;
      if (info.open) form();
      else message('Registration closed', 'This workshop is over, or doesn\'t have a date yet.');
    })
    .catch(function (error) { message('Workshop not found', error.message); });
} };
