// Event check-in, for an event's page (?e=CODE), or on the home page for
// whichever event's check-in is open right now. Two layouts:
//  - phone: one volunteer on their own phone; remembers their details there.
//  - kiosk (&kiosk=1): the event iPad. The event (with its hosts rotating)
//    and rotating banner cards on the left; a big QR code for phones on the
//    right, with a button that opens a sign-in form below it, or, for an
//    event with its iPad QR code turned off, just the sign-in form there.
//    Resets after each check-in and never remembers anyone.
// The home page uses the iPad layout on wide screens and the phone layout on
// phones, and switches events on its own as check-in opens and closes.
// &preview=1 (the admin modal's preview) shows everything but can't save.
// A small "Staff" link signs in staff, each with their own PIN: an admin's opens the admin tools
// (and the event's Staff screen during an event); anyone else's opens the Staff screen of an event
// they have a role at, while its check-in is open.
// Check-in starts with an email or phone (S12-P3, |Q1132, |Q1133): if it
// matches someone registered or who's been before, they're offered as
// "Pat S." to tap, and nothing more about them is shown; anyone else types
// their name. A workshop's walk-in also gives their ZIP, to register at the
// table. Details remembered on a personal phone skip straight to the form.
window.CheckIn = { start: function (given) {
  'use strict';

  var params = given || new URLSearchParams(location.search);
  var code = (params.get('e') || '').trim();
  var home = !code;
  var kiosk = params.get('kiosk') === '1' || (home && window.matchMedia('(min-width: 800px)').matches);
  var preview = params.get('preview') === '1';
  var REMEMBER_KEY = 'habo319.volunteer';
  var KIOSK_DONE_SECONDS = 10;
  var KIOSK_IDLE_MS = 3 * 60 * 1000;
  var STAFF_REFRESH_MS = 20 * 1000;
  var HOME_RECHECK_MS = 60 * 1000;

  var root = document.getElementById('checkin');
  var esc = App.esc;
  var event = null;
  var screen = null;          // 'form' | 'done' | 'status' | 'staff' | 'staff-code'
  var timers = { idle: null, banner: null, hosts: null, staff: null, done: null, recheck: null };
  var staff = null;           // signed-in staff, in memory only: { token, name } (admin) or { code } (event staff)
  var sig = null;             // the signature pad on the form: { canvas, ink }
  var adminHtml = null;       // the admin tools page, once loaded
  // Who's checking in on the form: 'contact' (the email-or-phone box), 'pick'
  // (their matches to tap), 'chosen' (one tapped), or 'full' (name typed in).
  var who = { stage: 'contact', contact: '', matches: [], chosen: null, needsZip: false };

  ['gate', 'survey', 'thanks'].forEach(function (id) { document.getElementById(id).hidden = true; });
  root.hidden = false;
  if (kiosk) document.body.classList.add('kiosk');

  /* ── Formatting ── */

  function fmtDate(ymd) {
    var p = ymd.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }
  function fmtTime(hm) {
    var p = hm.split(':').map(Number);
    return (p[0] % 12 || 12) + ':' + ('0' + p[1]).slice(-2) + (p[0] < 12 ? ' AM' : ' PM');
  }
  function fmtHours(h) {
    var n = Math.round(Number(h) * 100) / 100;
    return n + (n === 1 ? ' hour' : ' hours');
  }
  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }
  function photo(p, cls) {
    return p.photo
      ? '<img class="' + cls + '" src="' + esc(p.photo) + '" alt="">'
      : '<span class="' + cls + ' initials">' + esc(initials(p.name)) + '</span>';
  }
  // The phone check-in link: what the kiosk's QR code opens.
  function phoneUrl() {
    var url = new URL(location.href);
    url.search = '';
    url.searchParams.set('e', event.code);
    return url.toString();
  }

  /* ── Screens ── */

  function stopTimers() {
    clearTimeout(timers.recheck);
    clearInterval(timers.banner);
    clearInterval(timers.hosts);
    clearInterval(timers.staff);
    clearInterval(timers.done);
  }

  function show(name, html, withStaffLink) {
    stopTimers();
    screen = name;
    root.innerHTML = (preview ? '<div class="preview-banner">Preview: check-in is turned off here.</div>' : '') + html +
      (withStaffLink ? '<div class="staff-link"><button type="button" class="link-btn" id="ci-staff">Staff</button></div>' : '');
    var staff = document.getElementById('ci-staff');
    if (staff) staff.addEventListener('click', openStaffCode);
    window.scrollTo(0, 0);
    if (kiosk) armIdleReset();
  }

  // The event's name, time, place, and description. `inside` goes at the
  // bottom of the same card (the iPad's hosts banner).
  function eventHeader(inside) {
    var when = event.date ? fmtDate(event.date) + (event.start ? ' · ' + fmtTime(event.start) + ' – ' + fmtTime(event.end) : '') : '';
    return '<section class="card event-card">' +
      '<h2>' + esc(event.name) + '</h2>' +
      (when ? '<p class="muted">' + esc(when) + '</p>' : '') +
      (event.location ? '<p class="muted">' + esc(event.location) + '</p>' : '') +
      (event.description ? '<p class="event-desc">' + esc(event.description) + '</p>' : '') +
      (inside || '') +
      '</section>';
  }

  function message(title, text) {
    show('status', (event ? eventHeader() : '') +
      '<section class="card"><h2>' + esc(title) + '</h2><p class="muted">' + esc(text) + '</p></section>', !!event || home);
  }

  var STATUS = {
    upcoming: 'Not open yet',
    closed: 'Check-in closed',
    unscheduled: 'Not scheduled yet'
  };

  function statusText() {
    if (event.status === 'upcoming' && event.opensAt) {
      var opens = new Date(event.opensAt).toLocaleString(undefined, {
        timeZone: event.timeZone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit'
      });
      return 'Check-in opens ' + opens + '.';
    }
    return { closed: 'Check-in for this event has closed.', unscheduled: "This event doesn't have a date and time yet." }[event.status] ||
      "Check-in isn't open right now.";
  }

  /* ── Check-in form ── */

  function formHtml() {
    var saved = kiosk || preview ? {} : remembered();
    if (saved.firstName && who.stage === 'contact') who.stage = 'full';
    var resolved = who.stage === 'chosen' || who.stage === 'full';
    var waivers = event.waivers.map(function (w) {
      var controls = w.type === 'Optional'
        ? '<label class="choice-row"><input type="radio" name="w-' + esc(w.id) + '" value="agree"> I agree</label>' +
          '<label class="choice-row"><input type="radio" name="w-' + esc(w.id) + '" value="decline"> No thanks</label>'
        : '<label class="choice-row"><input type="checkbox" name="w-' + esc(w.id) + '" value="agree"> I agree</label>';
      return '<section class="card waiver" data-w="' + esc(w.id) + '"><h3>' + esc(w.title) + (w.type === 'Optional' ? ' <span class="muted">(optional)</span>' : '') + '</h3>' +
        '<div class="waiver-text">' + esc(w.text) + '</div>' + controls + '</section>';
    }).join('');
    return '<form id="ci-form" novalidate>' +
      '<section class="card" id="ci-who">' + whoHtml(saved) + '</section>' +
      '<div id="ci-rest"' + (resolved ? '' : ' hidden') + '>' +
      waivers +
      (event.waivers.length ? '<section class="card" id="ci-sig-card"><div class="ig"><label>Sign here with your finger</label>' +
        '<div class="sig-box"><canvas id="ci-sig" class="sig-pad" aria-label="Signature box"></canvas>' +
        '<span class="sig-x" aria-hidden="true">X</span><span class="sig-line" aria-hidden="true"></span>' +
        '<button type="button" class="link-btn sig-clear" id="ci-sig-clear">Clear</button></div>' +
        '<p class="muted small">Your signature applies to the waivers above.</p></div></section>' : '') +
      '<button class="btn btn-accent" type="submit" id="ci-submit"' + (preview ? ' disabled' : '') + '>Check in</button>' +
      '</div>' +
      '<p class="err" id="ci-err" role="alert"></p>' +
      '</form>';
  }

  // The form's first card: who's checking in, by stage (see `who`).
  function whoHtml(saved) {
    var title = '<h2>' + (kiosk ? 'Sign in' : 'Check in') + '</h2>';
    var zip = function () {
      return field('ci-zip', 'ZIP code', 'postal-code', '', 'text') +
        '<p class="muted small">For this workshop\'s registration.</p>';
    };
    if (who.stage === 'contact') {
      // At a workshop, only an email gets the after survey, the way into the Bale Class (your words, Dec 24).
      return title + field('ci-contact', 'Email or phone', 'email', who.contact, 'contact') +
        (event.workshop ? '<p class="muted small ci-email-note">Email required for the HABO Bale Gardener web app.</p>' : '') +
        '<button class="btn btn-primary" type="button" id="ci-lookup">Next</button>';
    }
    if (who.stage === 'pick') {
      return title + '<p class="muted">Is this you? Tap your name.</p><div class="who-list">' +
        who.matches.map(function (m, i) {
          return '<button type="button" class="btn btn-secondary who-btn" data-i="' + i + '">' + esc(m.label) + '</button>';
        }).join('') + '</div>' +
        '<button type="button" class="link-btn" id="ci-none">Not me: I\'ll type my name</button>' +
        '<button type="button" class="link-btn" id="ci-change">Use a different email or phone</button>';
    }
    if (who.stage === 'chosen') {
      return title + '<div class="who-chosen"><span>Checking in as ' + esc(who.chosen.label) + '</span>' +
        '<button type="button" class="link-btn inline" id="ci-change">Not you?</button></div>' + (who.needsZip ? zip() : '');
    }
    saved = saved || {};
    var typed = who.contact, email = saved.email || (/@/.test(typed) ? typed : ''), phone = saved.phone || (/@/.test(typed) ? '' : typed);
    return title +
      (saved.firstName ? '<p class="muted">Welcome back! Your details are filled in. <button type="button" class="link-btn inline" id="ci-forget">Not you?</button></p>' : '') +
      '<div class="row2">' +
        field('ci-first', 'First name', 'given-name', saved.firstName) +
        field('ci-last', 'Last name', 'family-name', saved.lastName) +
      '</div>' +
      field('ci-email', 'Email', 'email', email, 'email') +
      field('ci-phone', 'Phone', 'tel', phone, 'tel') +
      '<p class="muted small">Email or phone, at least one, so we can recognize you next time.' + (event.workshop ? ' Email required for the HABO Bale Gardener web app.' : '') + '</p>' +
      (event.workshop ? zip() : '');
  }

  // Listens on the first card's buttons, after it's drawn or redrawn.
  function bindWho() {
    var on = function (id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    on('ci-lookup', lookup);
    var contact = document.getElementById('ci-contact');
    if (contact) contact.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); lookup(); } });
    Array.prototype.forEach.call(root.querySelectorAll('.who-btn'), function (b) {
      b.addEventListener('click', function () {
        var m = who.matches[Number(b.dataset.i)];
        who.stage = 'chosen';
        who.chosen = m;
        who.needsZip = !!event.workshop && !m.registered;
        redrawWho();
      });
    });
    on('ci-none', function () { who.stage = 'full'; redrawWho(); });
    on('ci-change', function () { who.stage = 'contact'; who.chosen = null; redrawWho(); });
    on('ci-forget', function () { remember(null); who = freshWho(); renderForm(); });
  }

  function freshWho() { return { stage: 'contact', contact: '', matches: [], chosen: null, needsZip: false }; }

  // Redraws the first card for the next stage, and shows the rest of the form once we know who it is.
  function redrawWho() {
    document.getElementById('ci-who').innerHTML = whoHtml(null);
    document.getElementById('ci-err').textContent = '';
    bindWho();
    var rest = document.getElementById('ci-rest');
    rest.hidden = !(who.stage === 'chosen' || who.stage === 'full');
    if (!rest.hidden && !sig) setupSignature();
    var first = document.querySelector('#ci-who input');
    if (first && !first.value) first.focus({ preventScroll: true });
    updateStep();
  }

  // The email or phone typed: who it might be, at this event.
  function lookup() {
    var input = document.getElementById('ci-contact');
    var err = document.getElementById('ci-err');
    var typed = input.value.trim();
    err.textContent = '';
    if (!typed) { err.textContent = 'Please enter your email or phone number.'; return; }
    who.contact = typed;
    if (preview) { who.stage = 'full'; redrawWho(); return; }
    App.working('Looking you up…', App.api('checkinLookup', { code: event.code, contact: typed }))
      .then(function (res) {
        if (res.matches.length) { who.stage = 'pick'; who.matches = res.matches; }
        else who.stage = 'full';
        redrawWho();
      })
      .catch(function (error) { err.textContent = error.message; });
  }

  // A box on the form. 'contact' takes an email or a phone number, so it's plain text with the email keyboard.
  function field(id, label, autocomplete, value, type) {
    var contact = type === 'contact';
    return '<div class="ig"><label for="' + id + '">' + esc(label) + '</label>' +
      '<input id="' + id + '" type="' + (contact ? 'text' : type || 'text') + '" autocomplete="' + (kiosk ? 'off' : autocomplete) + '" value="' + esc(value || '') + '"' +
      (type === 'tel' ? ' inputmode="tel"' : contact ? ' inputmode="email" autocapitalize="off" spellcheck="false"' : id === 'ci-zip' ? ' inputmode="numeric" maxlength="10"' : '') +
      (kiosk ? ' enterkeyhint="' + (contact ? 'go' : 'next') + '"' : '') + '></div>';
  }

  function renderForm() {
    who = freshWho();
    sig = null;
    if (kiosk) {
      var hosts = event.kioskHosts && event.kioskHosts.length ? '<div class="kiosk-hosts" id="ci-hosts"></div>' : '';
      var cards = event.banner && event.banner.cards.length ? '<section class="card kiosk-banner" id="ci-banner"></section>' : '';
      // The event's iPad QR code turned off (admin tools, the event): the
      // sign-in form takes the right side, open from the start.
      var qrOn = event.qrOnIpad !== false;
      // What to do next, at the foot of the right side while there's more below (Dec 12, 2026).
      var stepBar = '<div class="kiosk-step is-off" id="ci-step" aria-hidden="true"><button type="button" class="btn" id="ci-step-btn" tabindex="-1"></button></div>';
      var right = qrOn
        ? '<section class="card kiosk-qr"><div id="ci-qr"></div>' +
            '<p class="kiosk-scan">Scan QR code to check in</p>' +
            '<p class="kiosk-or">-OR-</p>' +
            '<button type="button" class="btn btn-primary kiosk-toggle" id="ci-manual-toggle" aria-expanded="false" aria-controls="ci-manual">' +
              'Tap here to sign-in on this device</button>' +
          '</section>' +
          '<div class="kiosk-manual" id="ci-manual" hidden>' +
            '<button type="button" class="link-btn kiosk-back" id="ci-back">← Back to the QR code</button>' + formHtml() + stepBar + '</div>'
        : '<div class="kiosk-manual kiosk-form-only" id="ci-manual">' + formHtml() + stepBar + '</div>';
      show('form', '<div class="kiosk-grid">' +
        '<div class="kiosk-left">' + eventHeader(hosts) + cards + '</div>' +
        '<div class="kiosk-right" id="ci-right">' + right + '</div>' +
        '</div>', true);
      if (hosts) rotate('ci-hosts', event.kioskHosts, hostSlide, 'hosts');
      if (cards) rotate('ci-banner', event.banner.cards, BannerView.render, 'banner');
      if (qrOn) {
        drawQr();
        document.getElementById('ci-manual-toggle').addEventListener('click', toggleManual);
        document.getElementById('ci-back').addEventListener('click', toggleManual);
      } else {
        setupSignature();
      }
      watchSteps();
    } else {
      show('form', eventHeader() + formHtml(), true);
      setupSignature();
    }
    document.getElementById('ci-form').addEventListener('submit', submit);
    bindWho();
  }

  function drawQr() {
    loadQrLib().then(function () {
      var target = document.getElementById('ci-qr');
      if (!target) return;
      var qr = qrcode(0, 'M');
      qr.addData(phoneUrl());
      qr.make();
      target.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
    });
  }

  var qrLib = null;
  function loadQrLib() {
    if (!qrLib && typeof qrcode === 'function') qrLib = Promise.resolve();   // already on the page (the dev link's)
    if (!qrLib) {
      qrLib = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'assets/qrcode.js';
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    return qrLib;
  }

  /* ── Signature pad ── */

  function setupSignature() {
    var canvas = document.getElementById('ci-sig');
    sig = null;
    // A box out of sight can't be measured: it's set up when it shows (redrawWho, toggleManual).
    if (!canvas || !canvas.clientWidth) return;
    var ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
    var w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    var ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.5;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = '#111';
    sig = { canvas: canvas, ink: 0 };
    var last = null;
    // In the canvas's own coordinates, even if the screen has since rotated.
    var pos = function (e) {
      var r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * w / r.width, y: (e.clientY - r.top) * h / r.height };
    };
    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
      last = pos(e);
      ctx.beginPath();
      ctx.arc(last.x, last.y, 1.2, 0, Math.PI * 2);
      ctx.fill();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!last) return;
      e.preventDefault();
      var p = pos(e);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      sig.ink += Math.abs(p.x - last.x) + Math.abs(p.y - last.y);
      last = p;
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
      canvas.addEventListener(t, function () { last = null; });
    });
    document.getElementById('ci-sig-clear').addEventListener('click', function () {
      ctx.clearRect(0, 0, w, h);
      sig.ink = 0;
    });
  }

  /* ── iPad: the sign-in form, in place of the QR code ── */

  // "Tap here to sign-in on this device" puts the QR code away, so the form has the whole right side;
  // "Back to the QR code" brings it back (Dec 12, 2026: on Sam's iPad, the form below the QR code,
  // with a waiver in its own scroll box, left people unsure what to do after filling in their name).
  function toggleManual() {
    var panel = document.getElementById('ci-manual');
    var button = document.getElementById('ci-manual-toggle');
    var qr = document.querySelector('.kiosk-qr');
    panel.hidden = !panel.hidden;
    if (qr) qr.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
    document.getElementById('ci-right').scrollTop = 0;
    updateStep();
    if (panel.hidden) return;
    if (!sig) setupSignature();   // the signature box can only be measured once it's showing
    var first = document.querySelector('#ci-who input');
    if (first) first.focus({ preventScroll: true });
  }

  // The bar at the foot of the right side: while Check in is out of sight, it names the next thing
  // to do below (agree to a waiver, sign, Check in), and a tap scrolls to it.
  function watchSteps() {
    var box = document.getElementById('ci-right');
    var form = document.getElementById('ci-form');
    if (!box || !form) return;
    box.addEventListener('scroll', updateStep, { passive: true });
    form.addEventListener('change', updateStep);
    form.addEventListener('input', updateStep);
    form.addEventListener('pointerup', updateStep);
    document.getElementById('ci-step-btn').addEventListener('click', function () {
      var to = updateStep.target;
      if (!to) return;
      to.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (to.tagName === 'INPUT') to.focus({ preventScroll: true });   // the name step: straight to typing
    });
    if (!watchSteps.bound) { window.addEventListener('resize', updateStep); watchSteps.bound = true; }
    // The keyboard (Dec 12, |S9-P29): its return key goes to the next empty box, not Check in; once the name
    // and an email or phone are in, it closes the keyboard and brings the next step into view.
    // The boxes come and go with the email-or-phone stages (S12-P3), so each is looked up when it's needed.
    var boxes = ['ci-first', 'ci-last', 'ci-email', 'ci-phone', 'ci-zip'];
    var v = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
    var named = function () { return identityStep().done; };
    var hints = function () { var k = named() ? 'done' : 'next'; boxes.forEach(function (id) { var el = document.getElementById(id); if (el) el.enterKeyHint = k; }); };
    form.addEventListener('input', hints);
    form.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || boxes.indexOf(e.target.id) === -1) return;
      e.preventDefault();
      if (named()) {
        e.target.blur();
        setTimeout(function () { updateStep(); var to = updateStep.target; if (to && to.tagName !== 'INPUT') to.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 350);
        return;
      }
      var at = boxes.indexOf(e.target.id), order = boxes.slice(at + 1).concat(boxes.slice(0, at));
      var next = order.map(function (id) { return document.getElementById(id); }).filter(function (el) { return el && !el.value.trim() && !(el.id === 'ci-phone' && v('ci-email')); })[0];
      if (next) next.focus();
    });
    // When the keyboard closes, the iPad can leave the page itself pushed up: put it back.
    form.addEventListener('focusout', function () {
      setTimeout(function () { if (boxes.indexOf((document.activeElement || {}).id) === -1) { window.scrollTo(0, 0); updateStep(); } }, 150);
    });
    hints();
    updateStep();
  }
  function updateStep() {
    var bar = document.getElementById('ci-step');
    var box = document.getElementById('ci-right');
    var panel = document.getElementById('ci-manual');
    var submitBtn = document.getElementById('ci-submit');
    if (!bar || !box || !panel || !submitBtn) return;
    var view = box.getBoundingClientRect();
    var off = function (yes) { bar.classList.toggle('is-off', yes); bar.setAttribute('aria-hidden', String(yes)); document.getElementById('ci-step-btn').tabIndex = yes ? -1 : 0; };
    if (panel.hidden || submitBtn.getBoundingClientRect().bottom <= view.bottom + 1) { off(true); return; }
    // First, who it is (|C1361): until then, the bar asks for it.
    var steps = [identityStep()];
    steps = steps.concat(event.waivers.map(function (w) {
      var card = panel.querySelector('.waiver[data-w="' + w.id.replace(/"/g, '') + '"]');
      return { el: card && (card.querySelector('.choice-row') || card), done: !!panel.querySelector('input[name="w-' + w.id + '"]:checked'),
        say: w.type === 'Optional' ? 'Next: ' + w.title + ' (optional)' : 'Next: agree to the ' + w.title };
    }));
    var sigCard = document.getElementById('ci-sig-card');
    if (sigCard) steps.push({ el: sigCard, done: !!(sig && sig.ink > 40), say: 'Next: sign' });
    // The first one not done, in order; the arrow says where it is: below, above, or on screen.
    var next = steps.filter(function (s) { return s.el && !s.done; })[0];
    var to = next ? next.el : submitBtn, at = to.getBoundingClientRect();
    var arrow = at.top > view.bottom - 70 ? '↓ ' : at.bottom < view.top ? '↑ ' : '';
    updateStep.target = to;
    document.getElementById('ci-step-btn').textContent = arrow + (next ? next.say : 'Check in');
    off(false);
  }

  // The first step on the form, whichever stage it's at: its box, whether it's done, and what the bar says.
  function identityStep() {
    var get = function (id) { return document.getElementById(id); };
    var filled = function (id) { var el = get(id); return !!(el && el.value.trim()); };
    var zipOk = !get('ci-zip') || /^\d{5}(-\d{4})?$/.test(get('ci-zip').value.trim());
    if (who.stage === 'contact') return { el: get('ci-contact'), done: false, say: 'Enter your email OR phone number' };
    if (who.stage === 'pick') return { el: root.querySelector('.who-btn'), done: false, say: 'Tap your name' };
    if (who.stage === 'chosen') return { el: get('ci-zip') || get('ci-who'), done: zipOk, say: 'Enter your ZIP code' };
    var named = filled('ci-first') && filled('ci-last') && (filled('ci-email') || filled('ci-phone'));
    var firstEmpty = ['ci-first', 'ci-last', 'ci-email', 'ci-zip'].map(get).filter(function (el) { return el && !el.value.trim(); })[0];
    return { el: firstEmpty || get('ci-first'), done: named && zipOk,
      say: 'Enter your name and email OR phone number' + (get('ci-zip') ? ', and ZIP' : '') };
  }

  /* ── iPad: rotating hosts and banner cards ── */

  // Shows items one at a time in the box with this id, a few seconds each,
  // with a dot for each when there's more than one. A Video card stays up
  // longer (Oct 20, 2026): a Drive video for the seconds on its card, and a
  // YouTube video until it ends, or 15 minutes if YouTube never says.
  function rotate(boxId, items, draw, timer) {
    var i = 0;
    var next = function () { i = (i + 1) % items.length; paint(); };
    var paint = function () {
      clearTimeout(timers[timer]);
      var box = document.getElementById(boxId);
      if (!box) return;
      var dots = items.length > 1 ? '<div class="bn-dots">' + items.map(function (_, k) {
        return '<span class="' + (k === i ? 'on' : '') + '"></span>';
      }).join('') + '</div>' : '';
      box.innerHTML = '<div class="rot-slide">' + draw(items[i]) + '</div>' + dots;
      if (timer === 'banner') { registerQr(box, items[i]); fitCard(box); }
      var video = items[i].layout === 'video' && items[i].video;
      if (items.length > 1) {
        timers[timer] = setTimeout(next, video ? (video.kind === 'drive' ? video.seconds : 15 * 60) * 1000 : event.banner.seconds * 1000);
      }
      if (video && video.kind === 'youtube') onVideoEnd(box, items.length > 1 ? next : null);
    };
    paint();
  }

  // A workshop's own card (S12-P3): its registration link as a QR code, at the foot of its words.
  function registerQr(box, card) {
    if (!card.register) return;
    var body = box.querySelector('.bv-body');
    if (!body) return;
    var spot = document.createElement('div');
    spot.className = 'bn-reg-qr';
    body.appendChild(spot);
    loadQrLib().then(function () {
      var qr = qrcode(0, 'M');
      qr.addData(card.register);
      qr.make();
      spot.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
      fitCard(box);
    }).catch(function () { spot.remove(); });
  }

  // A card whose words don't fit its box has them made smaller until they do, down to 70% at most
  // (Dec 12, 2026: on Sam's iPad a long card was cut off, top and bottom).
  function fitCard(box) {
    var body = box.querySelector('.bv-body');
    if (!body) return;
    var parts = [].slice.call(body.querySelectorAll('.bv-title, .bv-text'));
    parts.forEach(function (p) { p.style.fontSize = ''; p.dataset.base = parseFloat(getComputedStyle(p).fontSize); });
    for (var k = 0.95; k >= 0.7 && body.scrollHeight > body.clientHeight + 1; k -= 0.05) {
      parts.forEach(function (p) { p.style.fontSize = (p.dataset.base * k).toFixed(1) + 'px'; });
    }
    if (!fitCard.bound) {
      fitCard.bound = true;
      window.addEventListener('resize', function () { var b = document.getElementById('ci-banner'); if (b) fitCard(b); });
    }
  }

  // When the YouTube video in this box ends: the next card, or, when it's the
  // only card, the video again. YouTube's player script loads only for this.
  var youtubeApi = null;
  function onVideoEnd(box, then) {
    var frame = box.querySelector('iframe.bv-yt');
    if (!frame) return;
    if (!youtubeApi) {
      youtubeApi = new Promise(function (resolve) {
        if (window.YT && window.YT.Player) { resolve(window.YT); return; }
        var before = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = function () { if (before) before(); resolve(window.YT); };
        var s = document.createElement('script');
        s.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(s);
      });
    }
    youtubeApi.then(function (YT) {
      if (!frame.isConnected) return;
      new YT.Player(frame, { events: { onStateChange: function (e) {
        if (e.data !== YT.PlayerState.ENDED || !frame.isConnected) return;
        if (then) then(); else e.target.playVideo();
      } } });
    });
  }

  function hostSlide(h) {
    return '<div class="bn-host">' + photo(h, 'bn-photo') +
      '<div><div class="bn-label">' + (h.role === 'Host' ? 'Your host' : 'Co-host') + '</div>' +
      '<div class="bn-name">' + esc(h.name) + '</div>' +
      (h.title ? '<div class="muted">' + esc(h.title) + '</div>' : '') +
      (h.bio ? '<p class="bn-bio">' + esc(h.bio) + '</p>' : '') + '</div></div>';
  }

  /* ── Check-in ── */

  function submit(e) {
    e.preventDefault();
    if (preview) return;
    var err = document.getElementById('ci-err');
    var value = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
    var decisions = {};
    var missing = null;
    event.waivers.forEach(function (w) {
      var picked = document.querySelector('input[name="w-' + w.id + '"]:checked');
      if (picked) decisions[w.id] = picked.value;
      else if (!missing) missing = w;
    });
    var input = { code: event.code, decisions: decisions, method: kiosk ? 'kiosk' : 'phone' };
    err.textContent = '';
    if (who.stage === 'contact' || who.stage === 'pick') { err.textContent = 'Please enter your email or phone, then tap Next.'; return; }
    if (who.stage === 'chosen') {
      // Someone tapped as "Pat S.": their reference, with the email or phone it was found by.
      input.ref = who.chosen.ref;
      input.contact = who.contact;
    } else {
      input.firstName = value('ci-first');
      input.lastName = value('ci-last');
      input.email = value('ci-email');
      input.phone = value('ci-phone');
      if (!input.firstName || !input.lastName) { err.textContent = 'Please enter your first and last name.'; return; }
      if (!input.email && !input.phone) { err.textContent = 'Please enter an email or phone number.'; return; }
    }
    if (document.getElementById('ci-zip')) {
      input.zip = value('ci-zip');
      if (!/^\d{5}(-\d{4})?$/.test(input.zip)) { err.textContent = 'Please enter your 5-digit ZIP code.'; return; }
    }
    if (missing) {
      err.textContent = missing.type === 'Optional'
        ? 'Please choose yes or no for "' + missing.title + '".'
        : 'Please agree to "' + missing.title + '" to check in.';
      return;
    }
    // A dot or two isn't a signature.
    if (event.waivers.length && !(sig && sig.ink > 40)) { err.textContent = 'Please sign in the signature box.'; return; }
    if (event.waivers.length) input.signature = sig.canvas.toDataURL('image/png');

    App.working('Checking you in…', App.api('checkIn', input))
      .then(function (res) {
        if (!kiosk && input.firstName) remember({ firstName: input.firstName, lastName: input.lastName, email: input.email, phone: input.phone });
        done(res);
      })
      .catch(function (error) { err.textContent = error.message; });
  }

  function done(res) {
    var events = res.eventCount === 1 ? '1 event' : res.eventCount + ' events';
    var greeting = res.already ? "You're already checked in, " + res.firstName + '.'
      : res.returning ? 'Welcome back, ' + res.firstName + '!' : 'Welcome, ' + res.firstName + '!';
    var detail = res.already ? 'No need to check in again.'
      : res.returning ? 'This is your ' + ordinal(res.eventCount) + ' event with us. Thank you!'
      : 'Thanks for joining us today.';
    var today = res.hours ? '<p class="done-hours">' + esc(fmtHours(res.hours)) + ' of volunteer time for ' + esc(res.eventName) + '</p>' : '';
    var total = (res.returning || res.already) && res.totalHours
      ? '<div class="done-total"><div class="done-total-num">' + esc(fmtHours(res.totalHours)) + '</div>' +
        '<div class="muted">with us so far, across ' + esc(events) + ', counting today</div></div>'
      : '';
    var hosts = event.hostsOnConfirmation && event.hosts.length
      ? '<section class="card hosts"><h3>' + (event.hosts.length === 1 ? 'Your host today' : 'Your hosts today') + '</h3>' +
        event.hosts.map(function (h) {
          return '<div class="host-row">' + photo(h, 'host-photo') + '<div><div class="host-name">' + esc(h.name) + '</div>' +
            '<div class="muted">' + esc(h.role + (h.title ? ' · ' + h.title : '')) + '</div></div></div>';
        }).join('') + '</section>'
      : '';
    // At a workshop: the after survey comes by email (|M1881, |Q1140), the next morning, or sooner with testing timing: "soon" (your words, Dec 24).
    var next = res.workshop
      ? '<p class="done-next muted">' + (res.emailed
        ? 'We\'ll email you a short survey about today soon. Sending it opens the HABO Bale Gardener web app for you.'
        : 'We send a short survey about today by email. Please give an email at the table so we can send it.') + '</p>'
      : '';
    show('done', '<section class="card done"><div class="done-mark" aria-hidden="true">✓</div>' +
      '<h2>' + esc(greeting) + '</h2><p>' + esc(detail) + '</p>' + today + total + next +
      (kiosk ? '<p class="muted">This screen resets in <span id="ci-count">' + KIOSK_DONE_SECONDS + '</span> seconds.</p>' +
        '<button class="btn btn-primary" type="button" id="ci-next">Next person</button>' : '') +
      '</section>' + hosts, false);
    if (kiosk) {
      var left = KIOSK_DONE_SECONDS;
      timers.done = setInterval(function () {
        left -= 1;
        var c = document.getElementById('ci-count');
        if (c) c.textContent = left;
        if (left <= 0) renderForm();
      }, 1000);
      document.getElementById('ci-next').addEventListener('click', renderForm);
    }
  }

  /* ── Staff ── */

  function eventOpen() { return !!event && event.status === 'open'; }
  function staffAuth() { return staff && staff.token ? { token: staff.token } : { staffCode: staff && staff.code }; }

  // Round 4 (|Q1204): a PIN is typed on its own number pad, everywhere one is asked for: no keyboard, no saved-password box.
  // On a computer, its number keys work too.
  function pinPadHtml(id) {
    return '<div class="pin-dots" id="' + id + '-dots" aria-live="polite"></div>' +
      '<div class="pin-pad" id="' + id + '-pad">' + ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', '⌫'].map(function (k) {
        return '<button type="button" class="pin-key' + (/\d/.test(k) ? '' : ' pin-key-fn') + '" data-key="' + k + '"' + (k === '⌫' ? ' aria-label="Delete"' : '') + '>' + k + '</button>';
      }).join('') + '</div>';
  }
  // entry: { typed }. changed(): after each key. Returns a function that stops the computer's keys.
  function wirePinPad(id, entry, changed, enter) {
    var draw = function () {
      var dots = document.getElementById(id + '-dots');
      if (!dots) return;
      dots.textContent = entry.typed ? entry.typed.replace(/./g, '●') : '';
      dots.setAttribute('aria-label', entry.typed.length + (entry.typed.length === 1 ? ' number' : ' numbers') + ' typed');
    };
    var press = function (key) {
      if (key === 'Clear') entry.typed = '';
      else if (key === '⌫') entry.typed = entry.typed.slice(0, -1);
      else if (/^\d$/.test(key) && entry.typed.length < 8) entry.typed += key;
      draw();
      if (changed) changed();
    };
    Array.prototype.forEach.call(root.querySelectorAll('#' + id + '-pad [data-key]'), function (k) {
      k.addEventListener('click', function () { press(k.dataset.key); });
    });
    var onKey = function (e) {
      if (!document.getElementById(id + '-pad') || document.getElementById(id + '-pad').offsetParent === null) return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); press('⌫'); }
      else if (e.key === 'Enter' && enter) { e.preventDefault(); enter(); }
    };
    document.addEventListener('keydown', onKey);
    draw();
    return { draw: draw, stop: function () { document.removeEventListener('keydown', onKey); } };
  }
  var codePad = null;

  function openStaffCode() {
    var open = eventOpen();
    show('staff-code', (event ? eventHeader() : '') +
      '<div class="card" id="st-code-form"><h2>Staff</h2>' +
      '<p class="muted">' + (open ? 'Enter your PIN.' : 'Enter your admin PIN.') + '</p>' +
      '<p class="st-pin-step">' + (open ? 'Your PIN' : 'Admin PIN') + '</p>' + pinPadHtml('st-code') +
      '<button class="btn btn-primary" type="button" id="st-code-open">Open</button>' +
      '<button class="btn btn-secondary" type="button" id="st-back">Back to check-in</button>' +
      '<p class="err" id="st-err" role="alert"></p></div>', false);
    var codeEntry = { typed: '' };
    if (codePad) codePad.stop();
    var submit = function () { document.getElementById('st-code-open').click(); };
    codePad = wirePinPad('st-code', codeEntry, function () { document.getElementById('st-err').textContent = ''; }, submit);
    document.getElementById('st-back').addEventListener('click', function () { if (codePad) codePad.stop(); signOut(); });
    document.getElementById('st-code-open').addEventListener('click', function (e) {
      var entered = codeEntry.typed;
      var button = e.currentTarget;
      if (!entered) { document.getElementById('st-err').textContent = 'Type your PIN on the pad.'; return; }
      button.disabled = true;
      App.api('staffSignIn', { code: event ? event.code : '', pin: entered, kiosk: kiosk })
        .then(function (res) {
          if (codePad) { codePad.stop(); codePad = null; }
          // |Q1209: the PIN from their email works once: they pick their own first.
          if (res.mustChange) return openOwnPin(entered, res);
          staffSignedIn(res, entered);
        })
        .catch(function (error) {
          codeEntry.typed = '';
          if (codePad) codePad.draw();
          document.getElementById('st-err').textContent = error.message;
          button.disabled = false;
        });
    });
  }

  // Signed in: an admin to the menu (during an event) or the admin tools; anyone else to the event's Staff screen.
  function staffSignedIn(res, pin) {
    if (res.role === 'admin') {
      staff = { token: res.token, name: res.name };
      if (res.headcount) renderStaffMenu(); else openAdmin();
    } else {
      // Someone with a role at the event, by their own PIN (with their name and role).
      staff = { code: pin, who: res.name || '', title: res.title || '' };
      renderStaff(res.headcount);
    }
  }

  // |Q1209: signed in with the one-time PIN from their email, they pick their own on the pad, twice, and are then signed
  // in with it. An admin's is 6 to 8 numbers.
  var ownPad = null;
  function openOwnPin(oneTime, res) {
    var size = res.admin ? '6 to 8' : '4 to 8';
    show('staff-own', (event ? eventHeader() : '') +
      '<div class="card" id="st-own-form"><h2>Pick your own PIN</h2>' +
      '<p class="muted">Hi ' + esc(String(res.name || '').split(' ')[0]) + '. The PIN from your email works once. Pick your own now: ' + size + ' numbers you\'ll remember. ' +
      'It\'s the one you\'ll use from now on, for every event you\'re at.</p>' +
      '<p class="st-pin-step" id="st-own-step">Your new PIN: ' + size + ' numbers</p>' + pinPadHtml('st-own') +
      '<button class="btn btn-primary" type="button" id="st-own-next">Next</button>' +
      '<button class="btn btn-secondary" type="button" id="st-own-back">Back to check-in</button>' +
      '<p class="err" id="st-own-err" role="alert"></p></div>', false);
    var entry = { first: '', typed: '' };
    var draw = function () {
      var again = !!entry.first;
      document.getElementById('st-own-step').textContent = again ? 'The same again' : 'Your new PIN: ' + size + ' numbers';
      document.getElementById('st-own-next').textContent = again ? 'Save my PIN' : 'Next';
      if (ownPad) ownPad.draw();
    };
    var next = function () {
      var err = document.getElementById('st-own-err');
      err.textContent = '';
      var ok = res.admin ? /^[0-9]{6,8}$/ : /^[0-9]{4,8}$/;
      if (!ok.test(entry.typed)) { err.textContent = 'A PIN is ' + size + ' numbers.'; return; }
      if (!entry.first) { entry.first = entry.typed; entry.typed = ''; draw(); return; }
      if (entry.typed !== entry.first) { entry.first = ''; entry.typed = ''; draw(); err.textContent = 'The two didn\'t match. Start again: your new PIN.'; return; }
      var chosen = entry.first;
      App.working('Saving your PIN…', App.api('staffOwnPin', { code: event ? event.code : '', pin: oneTime, newPin: chosen, kiosk: kiosk }))
        .then(function (signed) { if (ownPad) { ownPad.stop(); ownPad = null; } staffSignedIn(signed, chosen); })
        .catch(function (error) { entry.first = ''; entry.typed = ''; draw(); err.textContent = error.message; });
    };
    if (ownPad) ownPad.stop();
    ownPad = wirePinPad('st-own', entry, function () { document.getElementById('st-own-err').textContent = ''; }, next);
    document.getElementById('st-own-next').addEventListener('click', next);
    document.getElementById('st-own-back').addEventListener('click', function () { if (ownPad) { ownPad.stop(); ownPad = null; } signOut(); });
    draw();
  }

  // For an admin during an event: the head count or the admin tools.
  function renderStaffMenu() {
    show('staff-menu', eventHeader() +
      '<section class="card"><h2>Staff</h2><p class="muted">Signed in as ' + esc(staff.name) + '.</p></section>' +
      '<button class="btn btn-primary" type="button" id="st-menu-count">' + (event && event.workshop ? 'The roll' : 'Head count') + '</button>' +
      '<button class="btn btn-secondary" type="button" id="st-menu-admin">Admin tools: events, people, waivers, cards</button>' +
      '<button class="btn btn-secondary" type="button" id="st-menu-out">Sign out</button>' +
      '<p class="err" id="st-err" role="alert"></p>', false);
    document.getElementById('st-menu-count').addEventListener('click', function () {
      this.disabled = true;
      App.api('staffHeadcount', Object.assign({ code: event.code }, staffAuth()))
        .then(function (data) { renderStaff(data); })
        .catch(staffError);
    });
    document.getElementById('st-menu-admin').addEventListener('click', openAdmin);
    document.getElementById('st-menu-out').addEventListener('click', signOut);
  }

  function staffError(error) {
    var err = document.getElementById('st-err');
    if (err) err.textContent = error.message;
    Array.prototype.forEach.call(root.querySelectorAll('button'), function (b) { b.disabled = false; });
  }

  function renderStaff(data, saved) {
    var last = data.lastRecorded;
    var lastLine = last && !saved
      ? '<p class="muted">Last head count: ' + esc(last.counted) + ' counted by ' + esc(last.staffName) + ' at ' + esc(last.time) +
        ' (check-ins then: ' + esc(last.system) + ')</p>'
      : '';
    // A workshop's roll (|C1467): everyone who checked in, ticked; its staff untick anyone who isn't there.
    var list = data.people.length
      ? data.people.map(function (p) {
          if (data.workshop) {
            return '<label class="st-row st-roll"><span><input type="checkbox" data-present="' + esc(p.id) + '"' + (p.present ? ' checked' : '') + '> ' +
              esc(p.name) + (p.present ? '' : ' <b class="st-absent">Not here</b>') + '</span><span class="muted">' + esc(p.time) + ' · ' + esc(p.method) + '</span></label>';
          }
          return '<div class="st-row"><span>' + esc(p.name) + '</span><span class="muted">' + esc(p.time) + ' · ' + esc(p.method) + '</span></div>';
        }).join('')
      : '<p class="muted">No one has checked in yet.</p>';
    var who = staff && !staff.token && staff.who ? '<p class="muted st-who">Signed in as ' + esc(staff.who) + (staff.title ? ', ' + esc(staff.title) : '') + '.</p>' : '';
    show('staff', '<section class="card staff">' +
      '<div class="st-head"><h2>' + esc(data.eventName) + '</h2><button type="button" class="btn btn-secondary st-small" id="st-done">' +
        (staff && staff.token ? 'Back' : 'Done') + '</button></div>' +
      who + '<div class="st-count"><span class="st-num">' + esc(data.count) + '</span> checked in' +
        (data.workshop && data.absent ? ' · ' + esc(data.absent) + ' not here' : '') + '</div>' + lastLine +
      (saved ? '<p class="st-saved">Head count saved: ' + esc(saved.counted) + ' counted, ' + esc(saved.system) + ' checked in' +
        (saved.counted === saved.system ? ' ✓' : ' (difference ' + esc(saved.counted - saved.system) + ')') + '.</p>' : '') +
      '</section>' +
      // Round 3 (|Q1195): a workshop's roll is its count, so it has no head count to record; other events keep theirs.
      (data.workshop ? '' :
        '<form class="card" id="st-record" novalidate><h3>Record a head count</h3>' +
        '<div class="row2"><div class="ig"><label for="st-name">Your name</label><input id="st-name" autocomplete="off"></div>' +
        '<div class="ig"><label for="st-counted">People counted</label><input id="st-counted" type="number" inputmode="numeric" min="0"></div></div>' +
        '<div class="ig"><label for="st-note">Note (optional)</label><input id="st-note" autocomplete="off"></div>' +
        '<button class="btn btn-primary" type="submit">Save head count</button>' +
        '<p class="err" id="st-err" role="alert"></p></form>') +
      '<section class="card"><h3>' + (data.workshop ? 'The roll' : 'Checked in') + '</h3>' +
        (data.workshop ? '<p class="muted small">Everyone who checked in is ticked. Untick anyone who isn\'t here: they get no thank-you, no survey, no HABO Bale Gardener and no hours.</p>' +
          '<p class="err" id="st-err" role="alert"></p>' : '') +
        list + '</section>' +
      // Round 3 (|Q1193 (a)): a workshop staff member can change their own PIN here.
      (staff && !staff.token && staff.who ?
        '<section class="card"><h3>Your PIN</h3><p class="muted small">Pick one you\'ll remember: 4 to 8 numbers. It\'s the same for every event you\'re at.</p>' +
        '<button class="btn btn-secondary" type="button" id="st-pin-open">Change my PIN</button>' +
        // Round 4 (|C1610): its own number pad, so no keyboard and no saved-password box opens.
        '<div id="st-pin-form" hidden>' +
        '<p class="st-pin-step" id="st-pin-step">New PIN: 4 to 8 numbers</p>' + pinPadHtml('st-pin') +
        '<button class="btn btn-primary" type="button" id="st-pin-next">Next</button>' +
        '<p class="err" id="st-pin-err" role="alert"></p></div>' +
        '<p class="st-saved" id="st-pin-done" hidden>Your PIN is changed. Use it next time you sign in.</p></section>' : ''), false);
    Array.prototype.forEach.call(root.querySelectorAll('[data-present]'), function (box) {
      box.addEventListener('change', function () {
        var y = window.scrollY;
        App.working(box.checked ? 'Marking them here…' : 'Marking them not here…',
          App.api('staffSetPresent', Object.assign({ code: event.code, checkinId: box.dataset.present, present: box.checked }, staffAuth())))
          .then(function (fresh) { renderStaff(fresh); window.scrollTo(0, y); })
          .catch(function (error) { box.checked = !box.checked; staffError(error); });
      });
    });
    document.getElementById('st-done').addEventListener('click', staff && staff.token ? renderStaffMenu : signOut);
    var rec = document.getElementById('st-record');
    if (rec) rec.addEventListener('submit', recordCount);
    if (rec && staff && (staff.name || staff.who)) document.getElementById('st-name').value = staff.name || staff.who;
    var pinOpen = document.getElementById('st-pin-open');
    if (pinOpen) {
      pinOpen.addEventListener('click', function () {
        pinOpen.hidden = true;
        document.getElementById('st-pin-form').hidden = false;
        pinEntry.first = ''; pinEntry.typed = '';
        drawPin();
      });
      if (pinPad) pinPad.stop();
      pinPad = wirePinPad('st-pin', pinEntry, function () { document.getElementById('st-pin-err').textContent = ''; }, changePin);
      document.getElementById('st-pin-next').addEventListener('click', changePin);
    }
    timers.staff = setInterval(refreshStaff, STAFF_REFRESH_MS);
  }

  // Round 3 (|Q1193 (a)): a workshop staff member's own new PIN. Nothing is emailed: they chose it.
  // Round 4 (|C1610): typed on its own pad, then the same again.
  var pinEntry = { first: '', typed: '' }, pinPad = null;
  function drawPin() {
    var again = !!pinEntry.first;
    document.getElementById('st-pin-step').textContent = again ? 'The same again' : 'New PIN: 4 to 8 numbers';
    if (pinPad) pinPad.draw();
    document.getElementById('st-pin-next').textContent = again ? 'Save my PIN' : 'Next';
  }
  function changePin() {
    var err = document.getElementById('st-pin-err');
    err.textContent = '';
    if (!/^[0-9]{4,8}$/.test(pinEntry.typed)) { err.textContent = 'A PIN is 4 to 8 numbers.'; return; }
    if (!pinEntry.first) { pinEntry.first = pinEntry.typed; pinEntry.typed = ''; drawPin(); return; }
    if (pinEntry.typed !== pinEntry.first) { pinEntry.first = ''; pinEntry.typed = ''; drawPin(); err.textContent = 'The two didn\'t match. Start again: your new PIN.'; return; }
    var pin = pinEntry.first;
    App.working('Changing your PIN…', App.api('staffChangePin', { code: event.code, staffCode: staff.code, newPin: pin, kiosk: kiosk }))
      .then(function () {
        staff.code = pin;
        pinEntry.first = ''; pinEntry.typed = '';
        if (pinPad) { pinPad.stop(); pinPad = null; }
        document.getElementById('st-pin-form').hidden = true;
        document.getElementById('st-pin-done').hidden = false;
      })
      .catch(function (error) { pinEntry.first = ''; pinEntry.typed = ''; drawPin(); err.textContent = error.message; });
  }

  function refreshStaff() {
    // Don't redraw while someone is typing a head count, or a new PIN.
    var form = document.getElementById('st-record'), pinForm = document.getElementById('st-pin-form');
    var typed = form && Array.prototype.some.call(form.querySelectorAll('input'), function (i) {
      return i.value && !(i.id === 'st-name' && staff && i.value === staff.name);
    });
    if (pinForm && !pinForm.hidden) typed = true;
    if (typed || !staff) return;
    App.api('staffHeadcount', Object.assign({ code: event.code }, staffAuth()))
      .then(function (data) {
        if (screen !== 'staff') return;
        var y = window.scrollY;
        renderStaff(data);
        window.scrollTo(0, y);
      })
      .catch(function () {});
  }

  function recordCount(e) {
    e.preventDefault();
    var err = document.getElementById('st-err');
    var button = e.target.querySelector('button[type=submit]');
    var input = Object.assign({
      code: event.code,
      staffName: document.getElementById('st-name').value.trim(),
      counted: document.getElementById('st-counted').value.trim(),
      note: document.getElementById('st-note').value.trim()
    }, staffAuth());
    err.textContent = '';
    if (!input.staffName) { err.textContent = 'Enter your name.'; return; }
    if (input.counted === '') { err.textContent = 'Enter the number of people you counted.'; return; }
    button.disabled = true;
    App.api('staffRecordCount', input)
      .then(function (data) { renderStaff(data, data.lastRecorded); })
      .catch(function (error) { err.textContent = error.message; button.disabled = false; });
  }

  /* ── Admin tools ── */

  // The Sheet's admin modal, full screen in a frame. Its server calls
  // (google.script.run in the Sheet) go to the backend under this sign-in.
  var ADMIN_SHIM = '(' + function () {
    function runner(ok, fail) {
      return new Proxy({}, {
        get: function (_, name) {
          if (name === 'withSuccessHandler') return function (f) { return runner(f, fail); };
          if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
          return function (arg) {
            var bridge = parent.StaffAdmin;
            var call = bridge ? bridge.call(String(name), arg) : Promise.reject(new Error('Signed out.'));
            call.then(function (r) { if (ok) ok(r); }, function (e) { if (fail) fail(e); });
          };
        }
      });
    }
    window.google = { script: { run: runner(null, null) } };
    // Work in the admin tools counts as activity for the iPad's idle reset.
    ['input', 'click', 'touchstart', 'keydown'].forEach(function (t) {
      document.addEventListener(t, function () { parent.dispatchEvent(new Event('staff-activity')); }, true);
    });
  } + ')();';

  function openAdmin() {
    var duringEvent = eventOpen();
    show('admin', '<div class="admin-wrap"><div class="admin-bar">' +
      '<div><strong>HABO 319 Admin</strong> <span class="muted">· ' + esc(staff.name) + '</span></div>' +
      '<button type="button" class="btn btn-secondary st-small" id="ad-back">' + (duringEvent ? 'Back' : 'Sign out') + '</button></div>' +
      '<div class="admin-body" id="ad-body"><p class="muted center admin-loading">Loading admin tools…</p></div></div>', false);
    document.getElementById('ad-back').addEventListener('click', duringEvent ? renderStaffMenu : signOut);
    var token = staff.token;
    window.StaffAdmin = {
      call: function (fn, arg) {
        if (!staff || staff.token !== token) return Promise.reject(new Error('Signed out.'));
        return App.api('admin', { token: token, fn: fn, arg: arg });
      }
    };
    (adminHtml ? Promise.resolve(adminHtml) : App.api('adminPage', { token: token }).then(function (r) { return (adminHtml = r.html); }))
      .then(function (html) {
        var body = document.getElementById('ad-body');
        if (!body || screen !== 'admin') return;
        var frame = document.createElement('iframe');
        frame.className = 'admin-frame';
        frame.title = 'Admin tools';
        frame.srcdoc = html.replace(/<head>/i, function () { return '<head><script>' + ADMIN_SHIM + '<\/script>'; });
        body.textContent = '';
        body.appendChild(frame);
      })
      .catch(function (error) {
        var body = document.getElementById('ad-body');
        if (body) body.innerHTML = '<p class="err admin-loading">' + esc(error.message) + '</p>';
      });
  }

  // Ends any staff sign-in and goes back to check-in.
  function signOut() {
    endStaff();
    route();
  }

  function endStaff() {
    if (codePad) { codePad.stop(); codePad = null; }
    if (pinPad) { pinPad.stop(); pinPad = null; }
    if (staff && staff.token) App.api('staffSignOut', { token: staff.token }).catch(function () {});
    staff = null;
    window.StaffAdmin = null;
  }

  /* ── Kiosk idle reset ── */

  // On the iPad, any screen other than a fresh form goes back to the form
  // after a few idle minutes, so the next person never sees someone else's
  // details or the staff head count.
  function armIdleReset() {
    var reset = function () {
      clearTimeout(timers.idle);
      timers.idle = setTimeout(function () {
        endStaff();
        if (home) location.reload();   // picks up whichever event is open now
        else if (event) route();
      }, KIOSK_IDLE_MS);
    };
    if (!armIdleReset.bound) {
      ['input', 'click', 'touchstart', 'keydown'].forEach(function (t) { document.addEventListener(t, reset, true); });
      window.addEventListener('staff-activity', reset);
      armIdleReset.bound = true;
    }
    reset();
  }

  /* ── Remembered details (personal phones only) ── */

  function remembered() {
    try { return JSON.parse(localStorage.getItem(REMEMBER_KEY)) || {}; } catch (e) { return {}; }
  }
  function remember(details) {
    try {
      if (details) localStorage.setItem(REMEMBER_KEY, JSON.stringify(details));
      else localStorage.removeItem(REMEMBER_KEY);
    } catch (e) {}
  }

  /* ── Start ── */

  function route() {
    if (!event) {
      message('No events right now', 'There is no event coming up for check-in. Please check back later.');
      recheckLater();
      return;
    }
    if (event.status === 'open' || preview) renderForm();
    else {
      message(STATUS[event.status] || 'Check-in closed', statusText());
      recheckLater();
    }
  }

  // The home page looks again every minute while no check-in is open, so it
  // switches to the event by itself when check-in opens.
  function recheckLater() {
    if (home) timers.recheck = setTimeout(function () { location.reload(); }, HOME_RECHECK_MS);
  }

  function load(eventCode) {
    return App.api('getEvent', { code: eventCode, kiosk: kiosk }).then(function (ev) {
      event = ev;
      document.title = ev.name + ' · Check-in';
      route();
    });
  }

  show('loading', '<section class="card"><p class="muted">Loading…</p></section>', false);
  if (!App.isConfigured) { message('Not available', 'Check-in is not set up yet.'); return; }
  if (home) {
    App.api('activeEvent', {})
      .then(function (res) {
        if (res.code) return load(res.code);
        route();
      })
      .catch(function (error) { message('Not available', error.message); recheckLater(); });
  } else {
    load(code).catch(function (error) { message('Event not found', error.message); });
  }
} };
