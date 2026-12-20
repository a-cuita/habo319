// HABO's Bale Gardener Class (S12-U1): one gardener's bale garden, drawn as a
// diagram of its bales in place of the litter page's map; each bale's
// conditioning from the book's chart, bale by bale; temperature readings with
// graphs; plantings at a spot on a bale; notes; a way to enter many readings in
// a row; and everything recorded, newest first.
// Load config.js and art.js first. Opened on the web app's own link (its dev
// link, while it's tried), the page calls the backend through
// google.script.run; on the public site, it POSTs to config.js's API_URL.
(function () {
  'use strict';

  var config = window.BALE_CONFIG || {};
  var inAppsScript = typeof google !== 'undefined' && google.script && google.script.run;
  var GARDEN_KEY = 'habo-bale-garden';
  var COLORS = ['#b45309', '#2563eb', '#2c8a3d', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#db2777'];
  var VIEWS = ['v-loading', 'v-soon', 'v-setup', 'v-garden', 'v-bale', 'v-entry', 'v-log'];

  var state = { data: null, gardenId: '', baleId: '', entryBale: '', spot: null, saved: [], fert: '', face: 'Top' };
  // Each face of a bale, as drawn to tap: end to end by top to bottom, in proportion (|Q1114 (a)).
  var FACES = { 'Top': [360, 140], 'Front side': [360, 180], 'Back side': [360, 180], 'Left end': [140, 180], 'Right end': [140, 180] };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; }

  /* ── Backend ── */

  function ask(action, data) {
    var body = JSON.stringify(Object.assign({ action: action }, data || {}));
    var asked = inAppsScript
      ? new Promise(function (resolve, reject) {
        google.script.run.withSuccessHandler(function (s) { resolve(JSON.parse(s)); }).withFailureHandler(reject).api(body);
      })
      : fetch(config.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body })
        .then(function (res) {
          if (!res.ok) throw new Error('The Bale Gardener Class\'s server didn\'t answer (' + res.status + '). Please try again.');
          return res.json();
        });
    return asked.then(function (res) {
      if (res.success) return res.data;
      throw new Error(res.error || 'Something went wrong. Please try again.');
    }, function (err) {
      throw new Error(/Failed to fetch|NetworkError|Load failed/i.test(String(err && err.message))
        ? 'The page couldn\'t reach HABO. Check your signal, then try again.' : (err && err.message) || String(err));
    });
  }
  var busy = 0;
  function api(action, data) {
    busy++; $('working').hidden = false;
    return ask(action, data).then(function (d) {
      if (--busy <= 0) { busy = 0; $('working').hidden = true; }
      return d;
    }, function (err) {
      if (--busy <= 0) { busy = 0; $('working').hidden = true; }
      throw err;
    });
  }
  // Writes, and takes the fresh data the backend sends back.
  function write(action, data) {
    return api(action, data).then(function (d) {
      state.data = d && d.data ? d.data : d;
      return d;
    });
  }

  function notice(msg, ok) {
    var n = $('notice');
    n.className = 'bg-notice' + (ok ? ' ok' : '');
    n.innerHTML = '<span>' + esc(msg) + '</span><button type="button" aria-label="Close">×</button>';
    n.hidden = false;
    n.querySelector('button').onclick = function () { n.hidden = true; };
    clearTimeout(notice.t);
    if (ok) notice.t = setTimeout(function () { n.hidden = true; }, 3500);
  }

  /* ── Dates: kept as text, YYYY-MM-DD and YYYY-MM-DDTHH:MM, read the same everywhere ── */

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function nowTime() { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function ms(s) { return Date.parse(String(s).length > 10 ? s + ':00Z' : s + 'T12:00:00Z'); }
  function dayNum(start, on) { return Math.round((ms(on) - ms(start)) / 86400000) + 1; }
  function addDays(day, n) { var d = new Date(ms(day) + n * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function fmtDay(day, weekday) {
    if (!day) return '';
    return new Date(ms(day.slice(0, 10))).toLocaleDateString('en-US', weekday ? { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  function fmtTime(t) {
    if (!t) return '';
    if (String(t).length <= 10) return fmtDay(t);
    return fmtDay(t.slice(0, 10)) + ', ' + new Date(ms(t)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  }

  /* ── The garden and its bales ── */

  function gardens() { return (state.data && state.data.gardens) || []; }
  function garden() {
    var gs = gardens();
    return gs.filter(function (g) { return g.id === state.gardenId; })[0] || gs[0] || null;
  }
  function bales(g) {
    g = g || garden();
    if (!g) return [];
    return state.data.bales.filter(function (b) { return b.garden === g.id; })
      .sort(function (a, b) { return a.row - b.row || a.col - b.col; });
  }
  // Bales sit in rows, each row as long as it's grown (|Q1115 (a)); wide rows scroll sideways.
  function widest(bs) { return bs.reduce(function (m, b) { return Math.max(m, b.col); }, 1); }
  function lastRow(bs) { return bs.reduce(function (m, b) { return Math.max(m, b.row); }, 0); }
  function columns(n) { return 'repeat(' + n + ', minmax(' + (n > 3 ? '96px' : '0') + ', 1fr))'; }
  function place(b) { return ' style="grid-row:' + b.row + ';grid-column:' + b.col + '"'; }
  function bale(id) { return state.data.bales.filter(function (b) { return b.id === id; })[0] || null; }
  function gardenOf(b) { return gardens().filter(function (g) { return g.id === b.garden; })[0] || null; }
  function startOf(b) { var g = gardenOf(b); return b.start || (g && g.start) || ''; }
  function plantDay(b) { return b.fertilizer ? state.data.settings.plantDay[b.fertilizer] : null; }
  function lastDay(b) { return Math.max(plantDay(b) || 0, chartDays()); }
  function chartDays() { var s = state.data.schedule; return s.length ? s[s.length - 1].day : 12; }
  function current(b) { var s = startOf(b); return s ? dayNum(s, today()) : null; }
  function stage(b) {
    if (b.finished && b.finished <= today()) return 'spent';
    var d = current(b);
    return d && d >= 1 ? 'cooking' : 'fresh';
  }
  function done(b, day) { return state.data.steps.some(function (s) { return s.bale === b.id && s.day === day; }); }
  function readingsOf(b) {
    return state.data.readings.filter(function (r) { return r.bale === b.id; }).sort(function (x, y) { return x.taken < y.taken ? -1 : x.taken > y.taken ? 1 : 0; });
  }

  // What a day of conditioning asks of a bale, from its column of the chart.
  function step(b, day) {
    if (!b.fertilizer || day < 1) return null;
    var row = state.data.schedule.filter(function (s) { return s.day === day; })[0];
    var pd = plantDay(b);
    if (row) return { fert: row[b.fertilizer], water: row.water, plant: day === pd };
    if (pd && day < pd) return { wait: true, left: pd - day };
    if (pd && day === pd) return { plant: true };
    return null;
  }
  function stepLine(s) {
    if (!s) return '';
    if (s.wait) return 'Waiting to plant: ' + s.left + ' more day' + (s.left === 1 ? '' : 's');
    if (!s.fert && s.plant) return 'Plant today';
    // The chart's own words where it isn't an amount: "Skip", "Plant today", "Wait 5 more days".
    var fv = String(s.fert || '');
    var f = /^skip$/i.test(fv) ? 'No fertilizer today' : /^(plant today|wait\b)/i.test(fv) ? fv : 'Fertilizer: ' + fv;
    return f + (s.water ? ' · ' + s.water : '');
  }

  function fertLabel(b) {
    if (!b.fertilizer) return 'No fertilizer set';
    return b.fertilizer + (b.fertilizerName ? ' · ' + b.fertilizerName : '');
  }
  function detailText(f, v) {
    if (v === '' || v == null) return '';
    if (f.kind === 'Money') return '$' + Number(v).toFixed(2);
    if (f.kind === 'Date') return fmtDay(String(v));
    return String(v);
  }
  function detailsLine(b) {
    return (state.data.fields || []).map(function (f) {
      var t = detailText(f, b.details && b.details[f.name]);
      return t ? f.name + ': ' + t : '';
    }).filter(Boolean).join(' · ');
  }
  function dayLabel(b) {
    if (stage(b) === 'spent') return 'Finished ' + fmtDay(b.finished);
    var s = startOf(b);
    if (!s) return 'No start date';
    var d = current(b);
    if (d < 1) return 'Starts ' + fmtDay(s);
    var pd = plantDay(b);
    if (pd && d === pd) return 'Day ' + d + ': planting day';
    if (pd && d < pd) return 'Day ' + d + ' of ' + pd;
    return pd ? 'Planted on day ' + pd + ' (' + fmtDay(addDays(s, pd - 1)) + ')' : 'Day ' + d;
  }

  /* ── The bale art ── */

  function injectArt() {
    if (!window.BALE_ART || $('bale-art-defs')) return;
    var holder = document.createElement('div');
    holder.innerHTML = '<svg id="bale-art-defs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false">' + window.BALE_ART + '</svg>';
    document.body.insertBefore(holder.firstChild, document.body.firstChild);
  }
  function art(st) {
    return '<svg class="bg-art" viewBox="0 0 520 360" role="img" aria-label="' + st + ' bale"><use href="#bale-' + st + '"></use></svg>';
  }

  /* ── Graphs: temperature over time, one line for each bale ── */

  function chart(series, empty) {
    var all = [];
    series.forEach(function (s) { s.points.forEach(function (p) { all.push(p); }); });
    if (!all.length) return '<p class="muted small">' + esc(empty || 'No readings yet.') + '</p>';
    var W = 340, H = 180, L = 38, R = 10, T = 10, B = 26;
    var t0 = Math.min.apply(null, all.map(function (p) { return p.t; })), t1 = Math.max.apply(null, all.map(function (p) { return p.t; }));
    if (t1 - t0 < 86400000) { t0 -= 43200000; t1 += 43200000; }
    var v0 = Math.min.apply(null, all.map(function (p) { return p.v; })), v1 = Math.max.apply(null, all.map(function (p) { return p.v; }));
    var step10 = v1 - v0 > 60 ? 20 : 10;
    v0 = Math.floor((v0 - 2) / step10) * step10; v1 = Math.ceil((v1 + 2) / step10) * step10;
    var x = function (t) { return L + (t - t0) / (t1 - t0) * (W - L - R); };
    var y = function (v) { return T + (v1 - v) / (v1 - v0) * (H - T - B); };
    var out = '<svg class="bg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Temperature over time">';
    for (var v = v0; v <= v1; v += step10) {
      out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="bg-grid-line"/>' +
        '<text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" class="bg-axis">' + v + '°</text>';
    }
    var d0 = new Date(t0).toISOString().slice(0, 10), d1 = new Date(t1).toISOString().slice(0, 10);
    out += '<text x="' + L + '" y="' + (H - 6) + '" class="bg-axis">' + esc(fmtDay(d0)) + '</text>';
    out += '<text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end" class="bg-axis">' + esc(fmtDay(d1)) + '</text>';
    series.forEach(function (s) {
      if (!s.points.length) return;
      out += '<polyline fill="none" stroke="' + s.color + '" stroke-width="2.5" stroke-linejoin="round" points="' +
        s.points.map(function (p) { return x(p.t).toFixed(1) + ',' + y(p.v).toFixed(1); }).join(' ') + '"/>';
      s.points.forEach(function (p) { out += '<circle cx="' + x(p.t).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="3.5" fill="' + s.color + '"/>'; });
    });
    out += '</svg>';
    if (series.length > 1) {
      out += '<ul class="bg-key">' + series.filter(function (s) { return s.points.length; }).map(function (s) {
        return '<li><span style="background:' + s.color + '"></span>' + esc(s.name) + '</li>';
      }).join('') + '</ul>';
    }
    return out;
  }
  function seriesOf(b, i) {
    return { name: b.name, color: COLORS[i % COLORS.length], points: readingsOf(b).map(function (r) { return { t: ms(r.taken), v: r.temp }; }) };
  }

  /* ── Views ── */

  function show(id) {
    VIEWS.forEach(function (v) { $(v).hidden = v !== id; });
    window.scrollTo(0, 0);
  }

  function route() {
    if (!state.data) return;
    var h = location.hash.replace(/^#\/?/, '').split('/');
    if (!gardens().length || h[0] === 'setup') return drawSetup(h[1] === 'new' || !gardens().length);
    if (h[0] === 'bale' && bale(h[1])) return drawBale(h[1]);
    if (h[0] === 'entry') return drawEntry();
    if (h[0] === 'log') return drawLog();
    drawGarden();
  }
  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  // Setting up a garden, or changing its settings.
  function drawSetup(fresh) {
    var g = fresh ? null : garden();
    state.setupFor = g ? g.id : '';
    $('setup-title').textContent = g ? 'Garden settings' : 'Set up your garden';
    $('setup-intro').textContent = g ? 'Rows and bales in a row can grow here, never shrink, so no bale is lost.'
      : 'Your bales, as they stand: how many rows, and how many bales in each row.';
    $('g-name').value = g ? g.name : '';
    $('g-place').value = g ? g.place : '';
    $('g-rows').value = g ? g.rows : 2;
    $('g-cols').value = g ? g.cols : 2;
    $('g-start').value = g ? g.start : '';
    $('setup-cancel').hidden = !gardens().length;
    $('setup-grid').hidden = !!g;
    $('setup-err').textContent = '';
    drawPreview();
    show('v-setup');
  }
  function drawPreview() {
    var r = Math.min(12, Math.max(1, parseInt($('g-rows').value, 10) || 1)), c = Math.min(12, Math.max(1, parseInt($('g-cols').value, 10) || 1));
    var cells = '';
    for (var i = 0; i < r * c; i++) cells += '<span></span>';
    $('setup-preview').style.gridTemplateColumns = 'repeat(' + c + ', 1fr)';
    $('setup-preview').innerHTML = cells;
  }

  function drawGarden() {
    var g = garden();
    state.gardenId = g.id; store(GARDEN_KEY, g.id);
    var bs = bales(g);
    $('garden-name').textContent = g.name;
    $('garden-sub').textContent = [g.place, g.start ? 'Conditioning from ' + fmtDay(g.start, true) : 'No start date yet', bs.length + ' bale' + (bs.length === 1 ? '' : 's')]
      .filter(Boolean).join(' · ');
    var pick = $('garden-pick');
    pick.hidden = gardens().length < 2;
    pick.innerHTML = gardens().map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === g.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('');
    $('diagram').style.gridTemplateColumns = columns(widest(bs));
    $('add-form').hidden = true;
    $('add-open').hidden = false;
    $('diagram').innerHTML = bs.map(function (b) {
      var last = readingsOf(b).slice(-1)[0];
      return '<button type="button" class="bg-cell" data-bale="' + esc(b.id) + '"' + place(b) + '>' + art(stage(b)) +
        '<strong>' + esc(b.name) + '</strong>' +
        '<span class="bg-cell-line">' + esc(fertLabel(b)) + '</span>' +
        '<span class="bg-cell-line">' + esc(dayLabel(b)) + '</span>' +
        (last ? '<span class="bg-cell-temp">' + esc(last.temp) + '°F · ' + esc(fmtTime(last.taken)) + '</span>' : '') +
        '</button>';
    }).join('');
    // Today: each bale's step, to tick off.
    $('today-list').innerHTML = bs.map(function (b) {
      var line, d = current(b), s = d ? step(b, d) : null, tick = '';
      if (stage(b) === 'spent') line = 'Finished for the season.';
      else if (!b.fertilizer) line = 'Set its fertilizer to see its steps.';
      else if (!startOf(b)) line = 'Set a start date to see its steps.';
      else if (d < 1) line = 'Conditioning starts ' + fmtDay(startOf(b), true) + '.';
      else if (s) {
        line = 'Day ' + d + ': ' + stepLine(s);
        if (!s.wait) tick = '<button type="button" class="bg-tick" data-tick="' + esc(b.id) + '" data-day="' + d + '" aria-pressed="' + done(b, d) + '">' + (done(b, d) ? '✓ Done' : 'Done') + '</button>';
      } else line = dayLabel(b) + '.';
      return '<li><div><strong>' + esc(b.name) + '</strong><span>' + esc(line) + '</span></div>' + tick + '</li>';
    }).join('') || '<li class="muted">No bales yet.</li>';
    $('garden-chart').innerHTML = chart(bs.map(seriesOf), 'No readings yet. Enter readings to see each bale\'s temperature over time.');
    var credit = state.data.settings.credit;
    $('credit').textContent = 'Conditioning schedule: ' + (credit || 'the book\'s At-a-Glance Conditioning Summary Chart') + '. All amounts are per bale.';
    show('v-garden');
  }

  function drawBale(id) {
    var b = bale(id), g = gardenOf(b);
    if (state.baleId !== id) { state.face = 'Top'; state.spot = null; $('plant-form').hidden = true; }
    state.baleId = id; state.gardenId = g.id;
    $('bale-art').innerHTML = art(stage(b));
    $('bale-name').textContent = b.name;
    var det = detailsLine(b);
    $('bale-sub').innerHTML = esc(fertLabel(b) + ' · ' + dayLabel(b)) + (det ? '<br><span class="bg-details-line">' + esc(det) + '</span>' : '');
    // Conditioning
    var d = current(b), s = d ? step(b, d) : null, html;
    if (!b.fertilizer) html = '<p class="muted">Choose this bale\'s fertilizer, under This bale, to see its steps.</p>';
    else if (!startOf(b)) html = '<p class="muted">Set a start date, for the garden or this bale, to see its steps.</p>';
    else if (d < 1) html = '<p>Conditioning starts ' + esc(fmtDay(startOf(b), true)) + '.</p>';
    else if (s) {
      html = '<div class="bg-step"><span class="bg-step-day">Day ' + d + '</span><span>' + esc(stepLine(s)) + '</span>' +
        (s.wait ? '' : '<button type="button" class="bg-tick" data-tick="' + esc(b.id) + '" data-day="' + d + '" aria-pressed="' + done(b, d) + '">' + (done(b, d) ? '✓ Done' : 'Done') + '</button>') + '</div>';
    } else html = '<p>' + esc(dayLabel(b)) + '.</p>';
    $('cond-today').innerHTML = html;
    var days = '';
    if (b.fertilizer && startOf(b)) {
      for (var n = 1; n <= lastDay(b); n++) {
        var st = step(b, n), date = addDays(startOf(b), n - 1), past = d >= n, ok = done(b, n);
        if (!st) continue;
        days += '<li class="' + (n === d ? 'is-today ' : '') + (ok ? 'is-done' : past && !st.wait ? 'is-missed' : '') + '">' +
          '<span class="bg-day-n">' + n + '</span><span class="bg-day-what"><span>' + esc(stepLine(st)) + '</span><span class="muted small">' + esc(fmtDay(date, true)) + '</span></span>' +
          (st.wait ? '' : '<button type="button" class="bg-tick small" data-tick="' + esc(b.id) + '" data-day="' + n + '" aria-pressed="' + ok + '"' + (past ? '' : ' disabled') + '>' + (ok ? '✓' : 'Done') + '</button>') + '</li>';
      }
    }
    $('cond-days').innerHTML = days;
    // Temperature
    $('bale-chart').innerHTML = chart([seriesOf(b, 0)]);
    if (!$('r-when').value) $('r-when').value = today() + 'T' + nowTime();
    $('bale-readings').innerHTML = readingsOf(b).slice().reverse().slice(0, 8).map(function (r) {
      return '<li><span><strong>' + esc(r.temp) + '°F</strong> · ' + esc(fmtTime(r.taken)) + (r.note ? '<br><span class="muted small">' + esc(r.note) + '</span>' : '') + '</span>' +
        '<button type="button" class="link-btn" data-remove="readingRemove" data-id="' + esc(r.id) + '">Remove</button></li>';
    }).join('');
    // Plantings
    drawTop(b);
    $('bale-plantings').innerHTML = plantingsOf(b).map(function (p, i) {
      return '<li><span><strong>' + (i + 1) + '. ' + esc(p.what) + '</strong> · ' + esc(p.face) + ' · planted ' + esc(fmtDay(p.planted)) + (p.note ? '<br><span class="muted small">' + esc(p.note) + '</span>' : '') + '</span>' +
        '<button type="button" class="link-btn" data-remove="plantingRemove" data-id="' + esc(p.id) + '">Remove</button></li>';
    }).join('');
    // Notes
    $('bale-notes').innerHTML = state.data.notes.filter(function (x) { return x.bale === b.id; }).sort(function (x, y) { return x.at < y.at ? 1 : -1; }).map(function (x) {
      return '<li><span>' + esc(x.text) + '<br><span class="muted small">' + esc(fmtTime(x.at)) + '</span></span>' +
        '<button type="button" class="link-btn" data-remove="noteRemove" data-id="' + esc(x.id) + '">Remove</button></li>';
    }).join('');
    // This bale
    $('b-name').value = b.name;
    setFert(b.fertilizer);
    $('b-fname').value = b.fertilizerName || '';
    $('b-start').value = b.start || '';
    $('b-start-hint').textContent = g.start ? 'Blank: the garden\'s start date, ' + fmtDay(g.start, true) + '.' : 'Blank: the garden\'s start date, once it has one.';
    $('b-finished').value = b.finished || '';
    drawDetails(b);
    $('field-form').hidden = true;
    ['r-err', 'p-err', 'n-err', 'b-err'].forEach(function (e) { $(e).textContent = ''; });
    show('v-bale');
  }
  function plantingsOf(b) {
    return state.data.plantings.filter(function (p) { return p.bale === b.id; }).sort(function (x, y) { return x.planted < y.planted ? -1 : x.planted > y.planted ? 1 : 0; });
  }
  function setFert(f) {
    state.fert = f || '';
    document.querySelectorAll('[data-fert]').forEach(function (btn) { btn.setAttribute('aria-pressed', String(btn.getAttribute('data-fert') === state.fert)); });
  }

  // One face of the bale, end to end across the page, in proportion: the top shows the cut ends,
  // the sides and ends show the twine. Its plantings are numbered dots; a dashed ring marks a new tap.
  function drawTop(b) {
    var face = state.face, W = FACES[face][0], H = FACES[face][1], P = 8, i;
    var fill = { fresh: '#f5d56e', cooking: '#d9ad58', spent: '#7d5c3a' }[stage(b)];
    var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="bg-top-svg"><rect x="' + P + '" y="' + P + '" width="' + (W - 2 * P) + '" height="' + (H - 2 * P) + '" rx="12" fill="' + fill + '" stroke="#55350f" stroke-width="3"/>';
    if (face === 'Top') {
      for (i = 0; i < Math.round(W * H / 720); i++) {   // cut ends, the same every time
        var px = P + 14 + ((i * 53) % (W - 2 * P - 28)), py = P + 12 + ((i * 37) % (H - 2 * P - 24));
        out += '<ellipse cx="' + px + '" cy="' + py + '" rx="3" ry="2" fill="none" stroke="#55350f" stroke-opacity="0.25"/>';
      }
    } else {
      for (i = 0; i < Math.round(W / 6); i++) {   // stalks running up and down
        var fx = P + 6 + ((i * 41) % (W - 2 * P - 12)), fy = P + 6 + ((i * 29) % 30);
        out += '<line x1="' + fx + '" y1="' + fy + '" x2="' + (fx + 2) + '" y2="' + (H - P - 8 - ((i * 17) % 24)) + '" stroke="#55350f" stroke-opacity="0.18" stroke-width="2" stroke-linecap="round"/>';
      }
      [0.33, 0.69].forEach(function (t) {   // the twine, around the sides and ends
        var ty = (P + t * (H - 2 * P)).toFixed(1);
        out += '<line x1="' + P + '" y1="' + ty + '" x2="' + (W - P) + '" y2="' + ty + '" stroke="#8a6a3a" stroke-width="7"/>' +
          '<line x1="' + P + '" y1="' + ty + '" x2="' + (W - P) + '" y2="' + ty + '" stroke="#f6ecd0" stroke-width="3"/>';
      });
    }
    plantingsOf(b).forEach(function (p, n) {
      if (p.face !== face) return;
      var cx = P + p.along * (W - 2 * P), cy = P + p.across * (H - 2 * P);
      out += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="12" fill="#2c8a3d" stroke="#fff" stroke-width="2"/>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (cy + 4).toFixed(1) + '" text-anchor="middle" class="bg-dot-n">' + (n + 1) + '</text>';
    });
    if (state.spot) {
      var sx = P + state.spot.along * (W - 2 * P), sy = P + state.spot.across * (H - 2 * P);
      out += '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="12" fill="none" stroke="#2563eb" stroke-width="3" stroke-dasharray="4 3"/>';
    }
    $('bale-top').innerHTML = out + '</svg>';
    $('bale-top').className = 'bg-top' + (/end$/.test(face) ? ' is-end' : '');
    $('bale-top').setAttribute('aria-label', 'The bale\'s ' + face.toLowerCase() + ': tap where you planted');
    document.querySelectorAll('[data-face]').forEach(function (btn) { btn.setAttribute('aria-pressed', String(btn.getAttribute('data-face') === face)); });
  }
  function drawDetails(b) {
    $('b-details').innerHTML = (state.data.fields || []).map(function (f, i) {
      var v = b.details ? b.details[f.name] : '';
      var type = f.kind === 'Number' || f.kind === 'Money' ? 'number' : f.kind === 'Date' ? 'date' : 'text';
      var extra = f.kind === 'Money' ? ' step="0.01" inputmode="decimal"' : f.kind === 'Number' ? ' step="any" inputmode="decimal"' : f.kind === 'Text' ? ' maxlength="300" autocomplete="off"' : '';
      return '<div class="ig"><label for="bd-' + i + '">' + esc(f.name) + (f.kind === 'Money' ? ' ($)' : '') + '</label>' +
        '<input id="bd-' + i + '" data-detail="' + esc(f.name) + '" type="' + type + '"' + extra + ' value="' + esc(v) + '"></div>';
    }).join('') || '<p class="muted small">No details yet.</p>';
  }
  // What's typed in This bale, so adding a detail doesn't lose it.
  function baleDraft() {
    var details = {};
    document.querySelectorAll('[data-detail]').forEach(function (el) { details[el.getAttribute('data-detail')] = el.value; });
    return { name: $('b-name').value, fertilizer: state.fert, fertilizerName: $('b-fname').value, start: $('b-start').value, finished: $('b-finished').value, details: details };
  }
  function restoreDraft(d) {
    $('b-name').value = d.name; setFert(d.fertilizer); $('b-fname').value = d.fertilizerName; $('b-start').value = d.start; $('b-finished').value = d.finished;
    document.querySelectorAll('[data-detail]').forEach(function (el) {
      var k = el.getAttribute('data-detail');
      if (Object.prototype.hasOwnProperty.call(d.details, k)) el.value = d.details[k];
    });
  }
  function pickSpot(along, across) {
    state.spot = { along: Math.min(1, Math.max(0, along)), across: Math.min(1, Math.max(0, across)) };
    drawTop(bale(state.baleId));
    $('plant-where').textContent = 'Here, on the ' + state.face.toLowerCase() + ': ' + Math.round(state.spot.along * 100) + '% across, ' + Math.round(state.spot.across * 100) + '% down.';
    $('p-day').value = $('p-day').value || today();
    $('plant-form').hidden = false;
    $('p-what').focus();
  }

  // Entering readings one after another.
  function drawEntry() {
    var bs = bales();
    var g = garden();
    if (!state.entryBale || !bs.some(function (b) { return b.id === state.entryBale; })) state.entryBale = bs.length ? bs[0].id : '';
    $('entry-bales').style.gridTemplateColumns = columns(widest(bs));
    drawEntryBales();
    if (!$('e-day').value) $('e-day').value = today();
    if (!$('e-time').value) $('e-time').value = nowTime();
    $('e-err').textContent = '';
    drawSaved();
    show('v-entry');
  }
  function drawEntryBales() {
    $('entry-bales').innerHTML = bales().map(function (b) {
      return '<button type="button" class="choice" data-entry="' + esc(b.id) + '"' + place(b) + ' aria-pressed="' + (b.id === state.entryBale) + '">' + esc(b.name) + '</button>';
    }).join('');
  }
  function drawSaved() {
    $('entry-done-card').hidden = !state.saved.length;
    $('entry-done').innerHTML = state.saved.slice().reverse().map(function (s) {
      var b = bale(s.bale);
      return '<li><span><strong>' + esc(b ? b.name : '') + '</strong> · ' + esc(s.temp) + '°F · ' + esc(fmtTime(s.taken)) + (s.note ? ' · ' + esc(s.note) : '') + '</span>' +
        '<button type="button" class="link-btn" data-remove="readingRemove" data-id="' + esc(s.id) + '">Remove</button></li>';
    }).join('');
  }

  // Everything recorded, newest first.
  function drawLog() {
    var g = garden(), ids = {};
    bales(g).forEach(function (b) { ids[b.id] = b; });
    var items = [];
    state.data.readings.forEach(function (r) { if (ids[r.bale]) items.push({ at: r.taken, text: ids[r.bale].name + ': ' + r.temp + '°F' + (r.note ? ' · ' + r.note : ''), kind: 'Reading', remove: 'readingRemove', id: r.id }); });
    state.data.plantings.forEach(function (p) { if (ids[p.bale]) items.push({ at: p.planted, text: ids[p.bale].name + ': planted ' + p.what + ' (' + p.face.toLowerCase() + ')' + (p.note ? ' · ' + p.note : ''), kind: 'Planting', remove: 'plantingRemove', id: p.id }); });
    state.data.notes.forEach(function (x) { if (x.garden === g.id) items.push({ at: x.at, text: (ids[x.bale] ? ids[x.bale].name + ': ' : '') + x.text, kind: 'Note', remove: 'noteRemove', id: x.id }); });
    state.data.steps.forEach(function (s) {
      var b = ids[s.bale];
      if (!b || !startOf(b)) return;
      var st = step(b, s.day);
      items.push({ at: addDays(startOf(b), s.day - 1), text: b.name + ': day ' + s.day + ' done' + (st ? ' (' + stepLine(st) + ')' : ''), kind: 'Conditioning' });
    });
    items.sort(function (x, y) { return x.at < y.at ? 1 : x.at > y.at ? -1 : 0; });
    $('log-list').innerHTML = items.map(function (it) {
      return '<li><span><span class="bg-kind">' + esc(it.kind) + '</span> ' + esc(it.text) + '<br><span class="muted small">' + esc(fmtTime(it.at)) + '</span></span>' +
        (it.remove ? '<button type="button" class="link-btn" data-remove="' + it.remove + '" data-id="' + esc(it.id) + '">Remove</button>' : '') + '</li>';
    }).join('') || '<li class="muted">Nothing recorded yet.</li>';
    show('v-log');
  }

  /* ── What you press ── */

  function wire() {
    window.addEventListener('hashchange', route);
    document.querySelectorAll('[data-back]').forEach(function (btn) { btn.addEventListener('click', function () { go('#/garden'); }); });
    $('go-entry').onclick = function () { go('#/entry'); };
    $('go-log').onclick = function () { go('#/log'); };
    $('go-settings').onclick = function () { go('#/setup'); };
    $('go-new-garden').onclick = function () { go('#/setup/new'); };
    $('add-open').onclick = function () {
      var bs = bales(), n = lastRow(bs), opts = '';
      for (var r = 1; r <= n; r++) {
        var inRow = bs.filter(function (b) { return b.row === r; }).length;
        opts += '<option value="' + r + '">At the end of row ' + r + ' (' + inRow + ' bale' + (inRow === 1 ? '' : 's') + ')</option>';
      }
      $('add-row').innerHTML = opts + '<option value="new">In a new row</option>';
      $('add-row').value = n ? String(n) : 'new';
      $('add-err').textContent = '';
      $('add-form').hidden = false; $('add-open').hidden = true;
    };
    $('add-cancel').onclick = function () { $('add-form').hidden = true; $('add-open').hidden = false; };
    $('add-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var row = $('add-row').value;
      write('baleAdd', { garden: garden().id, row: row === 'new' ? 'new' : Number(row) }).then(function (d) {
        var b = bale(d.id);
        drawGarden();
        notice(b.name + ' added to row ' + b.row + '.', true);
      }, function (err) { $('add-err').textContent = err.message; });
    });
    $('field-open').onclick = function () { $('f-name').value = ''; $('f-err').textContent = ''; $('field-form').hidden = false; $('f-name').focus(); };
    $('field-cancel').onclick = function () { $('field-form').hidden = true; };
    $('field-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = $('f-name').value.trim();
      if (!name) { $('f-err').textContent = 'Name the detail first.'; return; }
      var draft = baleDraft();
      write('fieldAdd', { name: name, kind: $('f-kind').value }).then(function () {
        drawBale(state.baleId); restoreDraft(draft);
        notice('Every bale now keeps ' + name + '.', true);
      }, function (err) { $('f-err').textContent = err.message; });
    });
    $('setup-cancel').onclick = function () { go('#/garden'); };
    $('garden-pick').onchange = function () { state.gardenId = this.value; drawGarden(); };
    $('g-rows').oninput = drawPreview;
    $('g-cols').oninput = drawPreview;

    $('setup-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('setup-err').textContent = '';
      var g = { id: state.setupFor || '', name: $('g-name').value, place: $('g-place').value, rows: Number($('g-rows').value), cols: Number($('g-cols').value), start: $('g-start').value };
      if (!g.name.trim()) { $('setup-err').textContent = 'Give the garden a name.'; return; }
      var before = gardens().map(function (x) { return x.id; });
      write('gardenSave', { garden: g }).then(function () {
        var made = gardens().filter(function (x) { return before.indexOf(x.id) === -1; })[0];
        if (made) state.gardenId = made.id;
        notice(made ? 'Your garden is set up.' : 'Saved.', true);
        go('#/garden');
      }, function (err) { $('setup-err').textContent = err.message; });
    });

    document.addEventListener('click', function (e) {
      var cell = e.target.closest('[data-bale]');
      if (cell) return go('#/bale/' + cell.getAttribute('data-bale'));
      var tick = e.target.closest('[data-tick]');
      if (tick && !tick.disabled) {
        var on = tick.getAttribute('aria-pressed') !== 'true';
        tick.disabled = true;
        return write('stepSet', { bale: tick.getAttribute('data-tick'), day: Number(tick.getAttribute('data-day')), done: on })
          .then(route, function (err) { tick.disabled = false; notice(err.message); });
      }
      var rm = e.target.closest('[data-remove]');
      if (rm) {
        if (!window.confirm('Remove this? It stays in the Sheet, marked removed.')) return;
        var id = rm.getAttribute('data-id');
        return write(rm.getAttribute('data-remove'), { id: id }).then(function () {
          state.saved = state.saved.filter(function (s) { return s.id !== id; });
          notice('Removed.', true); route();
        }, function (err) { notice(err.message); });
      }
      var pick = e.target.closest('[data-entry]');
      if (pick) { state.entryBale = pick.getAttribute('data-entry'); drawEntryBales(); $('e-temp').focus(); return; }
      var face = e.target.closest('[data-face]');
      if (face) {
        state.face = face.getAttribute('data-face'); state.spot = null; $('plant-form').hidden = true;
        return drawTop(bale(state.baleId));
      }
      var fert = e.target.closest('[data-fert]');
      if (fert) setFert(fert.getAttribute('data-fert'));
    });

    $('reading-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('r-err').textContent = '';
      var temp = $('r-temp').value.trim(), when = $('r-when').value;
      if (!temp) { $('r-err').textContent = 'Enter the temperature.'; return; }
      if (!when) { $('r-err').textContent = 'Enter when it was taken.'; return; }
      write('readingAdd', { bale: state.baleId, temp: temp, taken: when.slice(0, 16), note: $('r-note').value }).then(function () {
        $('r-temp').value = ''; $('r-note').value = ''; $('r-when').value = '';
        notice('Reading saved.', true); route();
      }, function (err) { $('r-err').textContent = err.message; });
    });

    var top = $('bale-top');
    top.addEventListener('click', function (e) {
      var svg = top.querySelector('svg');
      if (!svg) return;
      var r = svg.getBoundingClientRect(), P = 8 / FACES[state.face][0] * r.width, Q = 8 / FACES[state.face][1] * r.height;
      pickSpot((e.clientX - r.left - P) / (r.width - 2 * P), (e.clientY - r.top - Q) / (r.height - 2 * Q));
    });
    top.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickSpot(0.5, 0.5); } });
    $('p-cancel').onclick = function () { state.spot = null; $('plant-form').hidden = true; drawTop(bale(state.baleId)); };
    $('plant-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('p-err').textContent = '';
      if (!state.spot) { $('p-err').textContent = 'Tap the bale where you planted.'; return; }
      if (!$('p-what').value.trim()) { $('p-err').textContent = 'Say what you planted.'; return; }
      write('plantingAdd', { bale: state.baleId, what: $('p-what').value, planted: $('p-day').value, along: state.spot.along, across: state.spot.across, face: state.face, note: $('p-note').value })
        .then(function () {
          state.spot = null; $('plant-form').hidden = true; $('p-what').value = ''; $('p-note').value = '';
          notice('Planting saved.', true); route();
        }, function (err) { $('p-err').textContent = err.message; });
    });

    $('note-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('n-err').textContent = '';
      var text = $('n-text').value;
      if (!text.trim()) { $('n-err').textContent = 'Write the note first.'; return; }
      var b = bale(state.baleId);
      write('noteAdd', { garden: b.garden, bale: b.id, at: today() + 'T' + nowTime(), text: text }).then(function () {
        $('n-text').value = ''; notice('Note saved.', true); route();
      }, function (err) { $('n-err').textContent = err.message; });
    });

    $('bale-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('b-err').textContent = '';
      var d = baleDraft();
      d.id = state.baleId;
      write('baleSave', { bale: d }).then(function () { notice('Saved.', true); route(); },
        function (err) { $('b-err').textContent = err.message; });
    });

    $('entry-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('e-err').textContent = '';
      var temp = $('e-temp').value.trim(), day = $('e-day').value, time = $('e-time').value;
      if (!state.entryBale) { $('e-err').textContent = 'Pick a bale.'; return; }
      if (!day || !time) { $('e-err').textContent = 'Enter the date and the time.'; return; }
      if (!temp) { $('e-err').textContent = 'Enter the temperature.'; $('e-temp').focus(); return; }
      var rec = { bale: state.entryBale, temp: temp, taken: day + 'T' + time.slice(0, 5), note: $('e-note').value };
      $('e-save').disabled = true;
      write('readingAdd', rec).then(function (d) {
        $('e-save').disabled = false;
        rec.id = d.id; rec.temp = Number(temp); state.saved.push(rec);
        var bs = bales(), i = bs.map(function (b) { return b.id; }).indexOf(state.entryBale);
        state.entryBale = bs[(i + 1) % bs.length].id;
        $('e-temp').value = ''; $('e-note').value = '';
        drawEntryBales(); drawSaved();
        notice('Saved. Next: ' + bale(state.entryBale).name + '.', true);
        $('e-temp').focus();
      }, function (err) { $('e-save').disabled = false; $('e-err').textContent = err.message; });
    });
  }

  /* ── Start ── */

  function start() {
    injectArt();
    wire();
    if (!inAppsScript && !config.API_URL) return show('v-soon');
    state.gardenId = store(GARDEN_KEY) || '';
    api('load').then(function (d) {
      state.data = d;
      route();
    }, function (err) {
      show('v-soon');
      notice(err.message);
    });
  }
  start();
})();
