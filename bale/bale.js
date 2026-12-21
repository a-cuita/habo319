// HABO's Bale Gardener Class (S12-U1): one gardener's bale garden, drawn as a
// diagram of its bales in place of the litter page's map; each bale's plan,
// its steps by day, with the book's two charts as templates to copy; the log,
// one row for each bale on each day, typed into like a spreadsheet and saved
// in the background (round 4): the date, the time if noted, the bale, its
// temperature, what it got (the record) and notes; the greenhouse's daily low
// and high; temperature in layers, with Montgomery's weather behind; plantings
// at a spot on a bale; and everything recorded, newest first.
// Load config.js and art.js first. Opened on the web app's own link (its dev
// link, while it's tried), the page calls the backend through
// google.script.run; on the public site, it POSTs to config.js's API_URL.
(function () {
  'use strict';

  var config = window.BALE_CONFIG || {};
  var inAppsScript = typeof google !== 'undefined' && google.script && google.script.run;
  var GARDEN_KEY = 'habo-bale-garden';
  var COLORS = ['#b45309', '#2563eb', '#2c8a3d', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#db2777'];
  var VIEWS = ['v-loading', 'v-soon', 'v-setup', 'v-garden', 'v-bale', 'v-log', 'v-plans', 'v-plan', 'v-all'];
  var WIDE = ['v-log', 'v-plan'];   // the tables get the width of a computer's screen
  // A phone or tablet: dates by calendar and temperatures by wheel, not typed (|S12-U1 round 4, 13 (a)).
  var TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var PICKER = typeof HTMLInputElement !== 'undefined' && 'showPicker' in HTMLInputElement.prototype;

  var state = { data: null, gardenId: '', baleId: '', planId: '', logBale: '', spot: null, face: 'Top', grids: [], weatherAsked: false };
  // Each face of a bale, as drawn to tap: end to end by top to bottom, in proportion (|Q1114 (a)).
  var FACES = { 'Top': [360, 140], 'Front side': [360, 180], 'Back side': [360, 180], 'Left end': [140, 180], 'Right end': [140, 180] };
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  // A treatment that names an amount fed the bale: "½ cup", "1/2 cup MGpf", "3 cups with P and K".
  var FED = /(\d|[½¼¾⅓⅔⅛])\s*(\/\s*\d+\s*)?(cups?|c\b|tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?|lbs?|pounds?|g\b|grams?|kg|ml|quarts?|qt|gallons?|gal|handfuls?|scoops?|shovels?)/i;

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

  /* ── Dates: kept as text, YYYY-MM-DD, and a time as HH:MM, read the same everywhere ── */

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
  function fmtClock(hm) {
    if (!hm) return '';
    var h = Number(hm.slice(0, 2)), m = hm.slice(3, 5);
    return (h % 12 || 12) + ':' + m + ' ' + (h < 12 ? 'AM' : 'PM');
  }
  function fmtTime(t) {
    if (!t) return '';
    if (String(t).length <= 10) return fmtDay(t);
    return fmtDay(t.slice(0, 10)) + ', ' + fmtClock(t.slice(11, 16));
  }
  // A date as the log shows it: Nov 28, with the year when it isn't this year's.
  function fmtCellDay(day) {
    if (!day) return '';
    return fmtDay(day) + (day.slice(0, 4) === today().slice(0, 4) ? '' : ', ' + day.slice(0, 4));
  }
  // A date as typed: 11/28, 11/28/26, Nov 28, 2026-11-28. Without a year: this year's, or last
  // year's if this year's is more than a month ahead (December's notes typed in January).
  function parseDay(s) {
    s = String(s || '').trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ');
    if (!s) return { v: '' };
    var x, y = null, m, d;
    if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) { y = +x[1]; m = +x[2]; d = +x[3]; }
    else if ((x = /^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2}|\d{4}))?$/.exec(s))) { m = +x[1]; d = +x[2]; y = x[3] ? +x[3] : null; }
    else if ((x = /^(?:[a-z]+ )?([a-z]{3})[a-z]*\.? (\d{1,2})(?: (\d{4}))?$/.exec(s))) { m = MONTHS.indexOf(x[1]) + 1; d = +x[2]; y = x[3] ? +x[3] : null; }
    else return { err: 'Date? Try 11/28 or Nov 28.' };
    if (y !== null && y < 100) y += 2000;
    var t = today(), guess = y === null;
    if (guess) y = +t.slice(0, 4);
    if (m < 1 || m > 12 || d < 1) return { err: 'Date? Try 11/28 or Nov 28.' };
    var v = y + '-' + pad(m) + '-' + pad(d);
    if (addDays(v, 0) !== v) return { err: 'There\'s no ' + fmtDay(y + '-' + pad(m) + '-01').split(' ')[0] + ' ' + d + '.' };
    if (guess && dayNum(t, v) > 32) v = (y - 1) + v.slice(4);
    return { v: v };
  }
  // A time as typed: 9:30, 930, 9:30 am, 2pm, 14:00. Blank is fine: a time is optional.
  function parseClock(s) {
    s = String(s || '').trim().toLowerCase().replace(/[\s.]/g, '');
    if (!s) return { v: '' };
    var x = /^(\d{1,2})(?::?(\d{2}))?(a|am|p|pm)?$/.exec(s), bad = { err: 'Time? Try 9:30 AM.' };
    if (!x) return bad;
    var h = +x[1], mi = x[2] ? +x[2] : 0;
    if (x[3]) {
      if (h < 1 || h > 12) return bad;
      h = h % 12 + (x[3][0] === 'p' ? 12 : 0);
    }
    if (h > 23 || mi > 59) return bad;
    return { v: pad(h) + ':' + pad(mi) };
  }
  function parseTemp(s) {
    s = String(s == null ? '' : s).trim().replace(/°|f$/gi, '').trim();
    if (!s) return { v: '' };
    var n = Number(s);
    return isFinite(n) && n >= -40 && n <= 212 ? { v: Math.round(n * 10) / 10 } : { err: 'Temp? A number, like 118.' };
  }
  function showTemp(v) { return v === '' || v == null ? '' : (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, ''); }
  function plain(s) { return { v: String(s || '').trim() }; }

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
  // A bale's color, the same on every graph: by its place in its garden.
  function colorOf(b) { var i = bales(gardenOf(b)).map(function (x) { return x.id; }).indexOf(b.id); return COLORS[Math.max(0, i) % COLORS.length]; }

  /* ── Plans: a bale's steps by day; each bale has its own plan and start date ── */

  function plans() { return (state.data && state.data.plans) || []; }
  function planById(id) { return plans().filter(function (p) { return p.id === id; })[0] || null; }
  function planOf(b) { return b.plan ? planById(b.plan) : null; }
  function startOf(b) { return b.start || ''; }
  function stepsOn(b, day) { var p = planOf(b); return p ? p.steps.filter(function (s) { return s.day === day; }) : []; }
  function lastDay(b) { var p = planOf(b); return p && p.steps.length ? p.steps[p.steps.length - 1].day : 0; }
  // The day its plan says to plant, where it says so.
  function plantDay(b) {
    var p = planOf(b), s = p ? p.steps.filter(function (x) { return /^plant\b/i.test(x.treatment); })[0] : null;
    return s ? s.day : null;
  }
  function current(b) { var s = startOf(b); return s ? dayNum(s, today()) : null; }
  function stage(b) {
    if (b.finished && b.finished <= today()) return 'spent';
    var d = current(b);
    return d && d >= 1 ? 'cooking' : 'fresh';
  }
  function stepText(st) { return [st.treatment, st.water].filter(Boolean).join(' · ') + (st.note ? ' (' + st.note + ')' : ''); }
  function stepsLine(sts) { return sts.map(stepText).join('; '); }
  // The plan's step for a day, as offered in the log's Treatment: "½ cup; water to saturation".
  function offerText(sts) {
    return sts.map(function (st) {
      return [st.treatment, st.water ? st.water.charAt(0).toLowerCase() + st.water.slice(1) : ''].filter(Boolean).join('; ');
    }).join('; ');
  }
  function same(a, b) { var n = function (s) { return String(s || '').toLowerCase().replace(/[\s;,.]+/g, ' ').trim(); }; return n(a) === n(b); }
  function planLabel(b) {
    var p = planOf(b);
    return (p ? p.name : 'No plan yet') + (b.fertilizerName ? ' · ' + b.fertilizerName : '');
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
    var pd = plantDay(b), last = lastDay(b);
    if (pd && d === pd) return 'Day ' + d + ': planting day';
    if (pd && d < pd) return 'Day ' + d + ' of ' + pd;
    if (last && d <= last) return 'Day ' + d + ' of ' + last;
    return 'Day ' + d;
  }
  // Today's line for a bale. A day is done when the log has its row (6 (a)).
  function todayOf(b) {
    var d = current(b), sts = d >= 1 ? stepsOn(b, d) : [], pd = plantDay(b);
    var logged = state.data.log.some(function (r) { return r.bale === b.id && r.date === today(); });
    var t;
    if (stage(b) === 'spent') t = { line: 'Finished for the season.' };
    else if (!planOf(b)) t = { line: 'Choose its plan to see its steps.' };
    else if (!startOf(b)) t = { line: 'Set its start date to see its steps.' };
    else if (d < 1) t = { line: 'Its plan starts ' + fmtDay(startOf(b), true) + '.' };
    else if (sts.length) t = { line: 'Day ' + d + ': ' + stepsLine(sts), day: d };
    else if (pd && d < pd) t = { line: 'Day ' + d + ': waiting to plant, ' + (pd - d) + ' more day' + (pd - d === 1 ? '' : 's') + '.' };
    else if (d <= lastDay(b)) t = { line: 'Day ' + d + ': nothing in its plan today.' };
    else t = { line: dayLabel(b) + '.' };
    t.logged = logged;
    return t;
  }
  function loggedMark(t) { return t.logged ? '<span class="bg-logged">✓ Logged</span>' : ''; }

  /* ── The log: one row for each bale on each day ── */

  function byWhen(x, y) {
    var a = x.date + (x.time || ''), c = y.date + (y.time || '');
    return a < c ? -1 : a > c ? 1 : (x.added < y.added ? -1 : x.added > y.added ? 1 : 0);
  }
  function logOf(b) { return state.data.log.filter(function (r) { return r.bale === b.id; }).sort(byWhen); }
  function recordLine(rs, withTreatment) {
    return rs.map(function (r) {
      return [fmtClock(r.time), r.temp !== '' ? r.temp + '°F' : '', withTreatment === false ? '' : r.treatment, r.notes].filter(Boolean).join(' · ');
    }).join('; ');
  }
  function lastTemp(b) { var r = b ? logOf(b).filter(function (x) { return x.temp !== ''; }).slice(-1)[0] : null; return r ? r.temp : ''; }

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

  /* ── Temperature in layers (10): front to back, each bale on a thin plane of its own, then the
     greenhouse's daily low to high, then outside's at the back; the two highs make a sloping surface
     across the top. Days with no reading are crossed by a muted, dashed line; a mark on a bale's floor
     shows a day it was fed. ── */

  function layered(o) {
    var dayMs = function (d) { return Date.parse(d + 'T12:00:00Z'); };
    var W = 340, H = 240, planes = [];
    o.bales.forEach(function (b) { planes.push({ bale: b }); });
    if (o.greenhouse && o.greenhouse.length) planes.push({ band: o.greenhouse, name: 'Greenhouse', color: '#4d9a63', gh: true });
    if (o.outside && o.outside.length) planes.push({ band: o.outside, name: 'Outside (' + o.place + ')', color: '#8b97ad', out: true });
    var ts = [], vs = [];
    o.bales.forEach(function (b) { b.points.forEach(function (q) { ts.push(q.t); vs.push(q.v); }); });
    if (!ts.length) return '<p class="muted small">' + esc(o.empty) + '</p>';
    planes.forEach(function (p) { if (p.band) p.band.forEach(function (r) { ts.push(dayMs(r.day)); vs.push(r.lo, r.hi); }); });
    var n = planes.length, depth = n > 1 ? Math.min(84, 24 * (n - 1)) : 0, DX = n > 1 ? depth / (n - 1) : 0, DY = DX * 0.55;
    var L = 34, R = 8 + depth, T = 10 + depth * 0.55, B = 30;
    var t0 = Math.min.apply(null, ts), t1 = Math.max.apply(null, ts);
    if (t1 - t0 < 86400000) { t0 -= 43200000; t1 += 43200000; }
    var v0 = Math.min.apply(null, vs), v1 = Math.max.apply(null, vs), step = v1 - v0 > 60 ? 20 : 10;
    v0 = Math.floor((v0 - 2) / step) * step; v1 = Math.ceil((v1 + 2) / step) * step;
    var x = function (t) { return L + (t - t0) / (t1 - t0) * (W - L - R); };
    var y = function (v) { return T + (v1 - v) / (v1 - v0) * (H - T - B); };
    var P = function (px, py, k) { return (px + k * DX).toFixed(1) + ',' + (py - k * DY).toFixed(1); };
    var back = n - 1, out = '<svg class="bg-chart bg-chart3d" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Temperature over time, in layers">';
    // The box: the back wall's grid, carried along the left wall to the front, and the floor.
    for (var v = v0; v <= v1; v += step) {
      out += '<polyline class="bg-grid-line" fill="none" points="' + P(L, y(v), 0) + ' ' + P(L, y(v), back) + ' ' + P(W - R, y(v), back) + '"/>' +
        '<text x="' + (L - 5) + '" y="' + (y(v) + 4) + '" text-anchor="end" class="bg-axis">' + v + '°</text>';
    }
    out += '<polygon class="bg-floor" points="' + P(L, H - B, 0) + ' ' + P(L, H - B, back) + ' ' + P(W - R, H - B, back) + ' ' + P(W - R, H - B, 0) + '"/>';
    var ticks = [t0];
    for (var w = t0 + 7 * 86400000; w < t1 - 3 * 86400000; w += 7 * 86400000) ticks.push(w);
    ticks.push(t1);
    ticks.forEach(function (t, i) {
      out += '<line x1="' + x(t).toFixed(1) + '" x2="' + x(t).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 4) + '" class="bg-floor-edge"/>' +
        '<text x="' + x(t).toFixed(1) + '" y="' + (H - B + 15) + '" text-anchor="' + (i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle') + '" class="bg-axis">' +
        esc(new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })) + '</text>';
    });
    var sorted = function (rows) { return rows.slice().sort(function (a, b) { return a.day < b.day ? -1 : 1; }); };
    var kOut = -1, kGh = -1;
    planes.forEach(function (p, k) { if (p.out) kOut = k; if (p.gh) kGh = k; });
    // Back to front.
    for (var k = n - 1; k >= 0; k--) {
      var p = planes[k];
      if (p.band) {
        out += '<polygon points="' + [P(L, T, k), P(W - R, T, k), P(W - R, H - B, k), P(L, H - B, k)].join(' ') + '" fill="' + p.color + '" fill-opacity="0.04"/>';
        var runs = [], run = [];
        sorted(p.band).forEach(function (r) {
          if (run.length && dayMs(r.day) - dayMs(run[run.length - 1].day) > 86400000) { runs.push(run); run = []; }
          run.push(r);
        });
        if (run.length) runs.push(run);
        runs.forEach(function (rs) {
          var top = rs.map(function (r) { return P(x(dayMs(r.day)), y(r.hi), k); }), bot = rs.slice().reverse().map(function (r) { return P(x(dayMs(r.day)), y(r.lo), k); });
          out += '<polygon class="bg-band" points="' + top.concat(bot).join(' ') + '" fill="' + p.color + '" fill-opacity="0.26"/>';
        });
        // In front of outside's band, the sloping surface from its highs forward to the greenhouse's.
        if (p.gh && kOut !== -1) {
          var outBy = {};
          o.outside.forEach(function (r) { outBy[r.day] = r; });
          var gh = sorted(p.band);
          for (var i = 1; i < gh.length; i++) {
            var a = gh[i - 1], c = gh[i], oa = outBy[a.day], oc = outBy[c.day];
            if (!oa || !oc || dayMs(c.day) - dayMs(a.day) > 86400000) continue;
            var lift = ((a.hi - oa.hi) + (c.hi - oc.hi)) / 2;   // up toward the front: lighter; down: darker
            out += '<polygon class="bg-slope" points="' + [P(x(dayMs(a.day)), y(oa.hi), kOut), P(x(dayMs(c.day)), y(oc.hi), kOut),
              P(x(dayMs(c.day)), y(c.hi), k), P(x(dayMs(a.day)), y(a.hi), k)].join(' ') + '" fill="#6f8a7c" fill-opacity="' + Math.max(0.1, Math.min(0.34, 0.22 - lift / 60)).toFixed(2) + '"/>';
          }
        }
      } else {
        var b = p.bale, pts = b.points.slice().sort(function (a2, c2) { return a2.t - c2.t; }), base = H - B, kr = k + 0.4;
        out += '<line x1="' + P(L, base, k).split(',')[0] + '" y1="' + P(L, base, k).split(',')[1] + '" x2="' + P(W - R, base, k).split(',')[0] + '" y2="' + P(W - R, base, k).split(',')[1] + '" stroke="' + b.color + '" stroke-opacity="0.3" stroke-width="1"/>';
        for (var j = 1; j < pts.length; j++) {
          var q0 = pts[j - 1], q1 = pts[j], gap = Math.round((dayMs(q1.day) - dayMs(q0.day)) / 86400000) > 1;
          // A thin ribbon: the line, and the same line a little further back.
          out += '<polygon points="' + [P(x(q0.t), y(q0.v), k), P(x(q1.t), y(q1.v), k), P(x(q1.t), y(q1.v), kr), P(x(q0.t), y(q0.v), kr)].join(' ') + '" fill="' + b.color + '" fill-opacity="' + (gap ? 0.07 : 0.22) + '"/>';
          var e0 = P(x(q0.t), y(q0.v), k).split(','), e1 = P(x(q1.t), y(q1.v), k).split(',');
          out += '<line x1="' + e0[0] + '" y1="' + e0[1] + '" x2="' + e1[0] + '" y2="' + e1[1] + '" stroke="' + b.color + '" stroke-linecap="round"' +
            (gap ? ' class="bg-gap" stroke-width="1.6" stroke-opacity="0.45" stroke-dasharray="3 4"' : ' stroke-width="2.2"') + '/>';
        }
        pts.forEach(function (q) { var c3 = P(x(q.t), y(q.v), k).split(','); out += '<circle cx="' + c3[0] + '" cy="' + c3[1] + '" r="2.8" fill="' + b.color + '"/>'; });
        (b.fed || []).forEach(function (d) {
          var c4 = P(x(dayMs(d)), base, k).split(','), cx = +c4[0], cy = +c4[1];
          out += '<path class="bg-fed" d="M' + (cx - 4) + ',' + (cy + 1) + ' L' + cx + ',' + (cy - 6) + ' L' + (cx + 4) + ',' + (cy + 1) + ' Z" fill="' + b.color + '" stroke="#fff" stroke-width="0.8"/>';
        });
      }
    }
    out += '</svg><ul class="bg-key">' + planes.map(function (p2) {
      return p2.bale ? '<li><span style="background:' + p2.bale.color + '"></span>' + esc(p2.bale.name) + '</li>'
        : '<li><span style="background:' + p2.color + ';opacity:0.5"></span>' + esc(p2.name) + ', low to high</li>';
    }).join('') + (o.bales.some(function (b2) { return (b2.fed || []).length; }) ? '<li><span class="bg-key-fed">▲</span>Fed</li>' : '') + '</ul>';
    return out;
  }
  // The graph for a garden's bales (all, or one): with the greenhouse, if it's in one, and outside.
  function tempChart(g, bs, empty) {
    var series = bs.map(function (b) {
      var rows = logOf(b);
      return { name: b.name, color: colorOf(b),
        points: rows.filter(function (r) { return r.temp !== ''; }).map(function (r) { return { day: r.date, t: ms(r.date + 'T' + (r.time || '12:00')), v: r.temp }; }),
        fed: rows.filter(function (r) { return FED.test(r.treatment); }).map(function (r) { return r.date; }) };
    }).filter(function (s) { return s.points.length; });
    var days = [];
    series.forEach(function (s) { s.points.forEach(function (q) { days.push(q.day); }); });
    days.sort();
    var from = days.length ? addDays(days[0], -1) : '', to = days.length ? addDays(days[days.length - 1], 1) : '';
    var within = function (r) { return r.date >= from && r.date <= to; };
    var ghRows = g.greenhouse ? (state.data.greenhouse || []).filter(function (r) { return r.garden === g.id && r.lo !== '' && r.hi !== '' && within(r); }) : [];
    return layered({
      bales: series, empty: empty, place: (state.data.settings.weather || {}).place || 'outside',
      greenhouse: ghRows.map(function (r) { return { day: r.date, lo: r.lo, hi: r.hi }; }),
      outside: (state.data.weather || []).filter(within).map(function (r) { return { day: r.date, lo: r.lo, hi: r.hi }; })
    });
  }

  // The weather outside: the days the graphs need that the Sheet doesn't have yet, from Open-Meteo,
  // fetched by the page and kept in the Sheet's Weather tab. If it can't be reached, the graphs go without.
  function askWeather() {
    var w = state.data.settings.weather || {};
    if (!w.place || !isFinite(w.lat) || !isFinite(w.lon)) return;
    var first = state.data.log.reduce(function (m, r) { return !m || r.date < m ? r.date : m; }, '');
    (state.data.greenhouse || []).forEach(function (r) { if (!first || r.date < first) first = r.date; });
    var last = addDays(today(), -1);
    if (!first || first > last) return;
    var have = {};
    (state.data.weather || []).forEach(function (r) { have[r.date] = true; });
    var missing = [];
    for (var d = first; d <= last; d = addDays(d, 1)) if (!have[d]) missing.push(d);
    if (!missing.length || state.weatherAsked === missing[0] + '..' + missing[missing.length - 1]) return;
    state.weatherAsked = missing[0] + '..' + missing[missing.length - 1];   // asked once a visit
    // The last three months from the forecast service; older days from its archive.
    var split = addDays(today(), -85), q = '?latitude=' + w.lat + '&longitude=' + w.lon + '&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=America%2FChicago';
    var asks = [];
    if (missing[0] < split) asks.push('https://archive-api.open-meteo.com/v1/archive' + q + '&start_date=' + missing[0] + '&end_date=' + (missing[missing.length - 1] < split ? missing[missing.length - 1] : addDays(split, -1)));
    if (missing[missing.length - 1] >= split) asks.push('https://api.open-meteo.com/v1/forecast' + q + '&start_date=' + (missing[0] > split ? missing[0] : split) + '&end_date=' + last);
    Promise.all(asks.map(function (u) { return fetch(u).then(function (res) { if (!res.ok) throw new Error('weather ' + res.status); return res.json(); }); })).then(function (all) {
      var rows = [];
      all.forEach(function (j) {
        var dl = j && j.daily;
        if (!dl || !dl.time) return;
        dl.time.forEach(function (day, i) {
          var lo = dl.temperature_2m_min[i], hi = dl.temperature_2m_max[i];
          if (!have[day] && day <= last && lo != null && hi != null) rows.push({ date: day, lo: lo, hi: hi });
        });
      });
      if (!rows.length) return null;
      return api('weatherSave', { rows: rows }).then(function (d) {
        state.data.weather = d.weather;
        var h = location.hash;
        if (/^#?\/?(garden)?$/.test(h) || /bale\//.test(h)) route();
      });
    }).catch(function (err) { if (window.console) console.warn('The weather wasn\'t fetched: ' + (err && err.message)); });
  }

  /* ── The temperature wheel, on a phone or tablet (13 (a)): whole degrees and tenths ── */

  var wheel = null;
  function openWheel(value, title, done) {
    var ITEM = 40;
    if (!wheel) {
      wheel = document.createElement('div');
      wheel.className = 'bg-wheel'; wheel.id = 'wheel'; wheel.hidden = true;
      var degs = '', tenths = '';
      for (var i = 0; i <= 200; i++) degs += '<div>' + i + '</div>';
      for (i = 0; i <= 9; i++) tenths += '<div>' + i + '</div>';
      wheel.innerHTML = '<div class="bg-wheel-sheet" role="dialog" aria-label="Temperature"><p class="bg-wheel-title"></p>' +
        '<div class="bg-wheel-cols"><div class="bg-wheel-band"></div><div class="bg-wheel-col" data-w="deg">' + degs + '</div><span class="bg-wheel-dot">.</span>' +
        '<div class="bg-wheel-col" data-w="tenth">' + tenths + '</div><span class="bg-wheel-unit">°F</span></div>' +
        '<div class="bg-wheel-btns"><button type="button" class="btn btn-secondary" data-w="clear">Clear</button><button type="button" class="btn btn-primary" data-w="done">Done</button></div></div>';
      document.body.appendChild(wheel);
      wheel.addEventListener('click', function (e) {
        var b = e.target.closest('[data-w]'), cb = wheel._done;
        if (e.target === wheel) { wheel.hidden = true; cb(null); return; }
        if (!b || b.classList.contains('bg-wheel-col')) return;
        var deg = Math.round(wheel.querySelector('[data-w="deg"]').scrollTop / ITEM), ten = Math.round(wheel.querySelector('[data-w="tenth"]').scrollTop / ITEM);
        wheel.hidden = true;
        cb(b.getAttribute('data-w') === 'clear' ? '' : Math.max(0, Math.min(200, deg)) + Math.max(0, Math.min(9, ten)) / 10);
      });
    }
    var v = value === '' || value == null ? 70 : Math.max(0, Math.min(200.9, Number(value)));
    wheel.querySelector('.bg-wheel-title').textContent = title;
    wheel._done = done;
    wheel.hidden = false;
    wheel.querySelector('[data-w="deg"]').scrollTop = Math.floor(v) * ITEM;
    wheel.querySelector('[data-w="tenth"]').scrollTop = Math.round((v - Math.floor(v)) * 10) % 10 * ITEM;
  }

  /* ── Tables typed into like a spreadsheet: the log, a plan's steps, and the greenhouse's days ──
     Tab moves along a row, Enter and the up and down arrows to the row above or below. A blank row
     waits at the bottom, carrying on from the row above it; typing in it adds another below. Each row
     saves as you leave it, in the background (1): rows wait their turn and go together, so typing never
     waits on saving. Any cell can be changed later in place. */

  function makeGrid(table) {
    var tbody = table.tBodies[0], o = null, keys = 0, pending = [], sending = false, tries = 0, held = null;
    var wrap = table.closest('.bg-sheet-wrap'), picker = null;

    function input(tr, key) { return tr.querySelector('[data-col="' + key + '"]'); }
    function col(key) { return o.cols.filter(function (c) { return c.key === key; })[0]; }
    function cellHtml(c, v) {
      if (c.options) {
        var opts = c.options();
        return '<td class="' + c.cls + '"><select data-col="' + c.key + '" aria-label="' + esc(c.label) + '"><option value="">' + esc(c.blank || '') + '</option>' +
          opts.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === v ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></td>';
      }
      var touchOnly = TOUCH && (c.wheel || (c.calendar && PICKER));
      return '<td class="' + c.cls + '"><input data-col="' + c.key + '" value="' + esc(c.show(v)) + '" autocomplete="off" spellcheck="' + (c.spell ? 'true' : 'false') + '"' +
        (c.mode ? ' inputmode="' + c.mode + '"' : '') + (touchOnly ? ' readonly inputmode="none"' : '') + ' aria-label="' + esc(c.label) + '">' +
        (c.key === 'treatment' && o.suggest ? '<button type="button" class="bg-use" data-use tabindex="-1" hidden>Use plan</button>' : '') + '</td>';
    }
    function rowHtml(vals, id) {
      if (o.readOnly) {
        return '<tr>' + o.cols.map(function (c) { return '<td class="ro ' + c.cls + '">' + esc(c.show(vals[c.key])) + '</td>'; }).join('') + '<td class="c-st"></td></tr>';
      }
      return '<tr' + (id ? ' data-id="' + esc(id) + '"' : ' class="is-blank"') + '>' + o.cols.map(function (c) { return cellHtml(c, vals[c.key]); }).join('') +
        '<td class="c-st"><span class="bg-st"></span><button type="button" class="link-btn bg-rm" data-rm tabindex="-1"' + (id ? '' : ' hidden') + '>Remove</button></td></tr>';
    }
    // A row's values, each cell read as typed; with mark, a cell that doesn't read is marked.
    function read(tr, mark) {
      var vals = {}, err = '';
      o.cols.forEach(function (c) {
        var el = input(tr, c.key), p = c.parse(el.value);
        if (mark) el.classList.toggle('is-bad', !!p.err);
        if (p.err) { err = err || p.err; vals[c.key] = ''; } else vals[c.key] = p.v;
      });
      return { vals: vals, err: err };
    }
    function alike(a, b) { return o.cols.every(function (c) { return String(a[c.key]) === String(b[c.key]); }); }
    function status(tr, msg, kind) {
      var st = tr.querySelector('.bg-st');
      if (!st) return;
      st.textContent = msg; st.title = msg;
      st.className = 'bg-st' + (kind ? ' is-' + kind : '');
      tr.classList.toggle('is-err', kind === 'err');
    }
    function suggest(tr) {
      if (!o.suggest) return;
      var el = input(tr, 'treatment'), use = tr.querySelector('[data-use]'), text = o.suggest(read(tr).vals);
      el.placeholder = text ? 'Plan: ' + text : '';
      use.hidden = !text || !!el.value.trim();
      el.parentNode.classList.toggle('has-use', !use.hidden);
      use.setAttribute('data-text', text || '');
    }
    function addBlank(from) {
      tbody.insertAdjacentHTML('beforeend', rowHtml(o.blank(from ? read(from).vals : null), ''));
      var tr = tbody.lastElementChild;
      tr._r = { key: ++keys, id: '', saved: null };
      suggest(tr);
      return tr;
    }
    function started(tr) { if (tr.classList.contains('is-blank')) { tr.classList.remove('is-blank'); addBlank(tr); } }
    // A cell, as you leave it: read, and shown the way the table writes it.
    function commit(el) {
      var c = col(el.getAttribute('data-col'));
      if (c.options) return;
      var p = c.parse(el.value);
      el.classList.toggle('is-bad', !!p.err);
      if (!p.err) el.value = c.show(p.v);
    }
    function fail(tr, msg) { status(tr, msg, 'err'); notice(msg); tr._r.erred = true; }
    // A row you've left: checked, then put in line to save.
    function save(tr) {
      var r = tr._r;
      if (!r || o.readOnly || !tr.parentNode || tr === held) return;
      var got = read(tr, true);
      if (got.err) { fail(tr, got.err); return; }
      if (r.saved && alike(got.vals, r.saved)) { if (pending.indexOf(tr) === -1 && !r.sending) status(tr, r.id ? '✓ Saved' : ''); return; }
      if (!r.id && o.empty(got.vals)) { status(tr, ''); return; }
      var miss = o.check(got.vals);
      if (miss) { input(tr, miss.col).classList.add('is-bad'); fail(tr, miss.err); return; }
      if (pending.indexOf(tr) === -1) pending.push(tr);
      status(tr, 'Waiting to save', 'wait');
      send();
    }
    // Sends every row waiting, together; one batch at a time.
    function send() {
      if (sending || !pending.length) return;
      sending = true;
      var batch = pending.splice(0, 100).filter(function (tr) { return tr.parentNode; }), sent = {};
      var items = batch.map(function (tr) {
        var vals = read(tr).vals;
        tr._r.sending = vals;
        status(tr, 'Saving…', 'wait');
        sent[tr._r.key] = tr;
        return Object.assign({ key: tr._r.key, id: tr._r.id || '' }, vals);
      });
      if (!items.length) { sending = false; return; }
      var forGrid = o;
      o.saveMany(items).then(function (d) {
        tries = 0;
        forGrid.merge(d);
        d.results.forEach(function (res) {
          var tr = sent[res.key], r = tr && tr._r;
          if (!r) return;
          var vals = r.sending; r.sending = null;
          if (res.error) { fail(tr, res.error); return; }
          r.id = res.id; r.saved = vals;
          tr.setAttribute('data-id', res.id); tr.classList.remove('is-blank');
          var rm = tr.querySelector('[data-rm]'); if (rm) rm.hidden = false;
          if (r.erred) { r.erred = false; $('notice').hidden = true; }   // its error, now fixed
          // Changed again while it was saving, and already left: in line again.
          if (!alike(read(tr).vals, vals)) { if (!tr.contains(document.activeElement)) save(tr); else status(tr, ''); }
          else status(tr, '✓ Saved', 'ok');
        });
      }, function (err) {
        // Not saved: back in line, tried again shortly. Nothing typed is lost.
        tries++;
        batch.forEach(function (tr) { tr._r.sending = null; if (pending.indexOf(tr) === -1) pending.push(tr); status(tr, 'Not saved yet: trying again', 'err'); });
        if (tries === 1 || tries % 5 === 0) notice('Not saved yet: ' + err.message + ' The page keeps trying; keep typing.');
        setTimeout(function () { sending = false; send(); }, Math.min(30000, 2000 * tries));
        sending = 'retry';
      }).then(function () {
        if (sending === 'retry') return;
        sending = false;
        send();
      });
    }
    function move(tr, key, dir) {
      var to = dir > 0 ? tr.nextElementSibling : tr.previousElementSibling;
      if (!to) return;
      var el = input(to, key);
      el.focus(); if (el.select) el.select();
    }
    // A dropdown picks by a word of a bale's name as you type it: "3" for Bale 3. What's typed
    // runs on while you type quickly, and starts again when you leave the dropdown.
    function pickByWord(el, ch) {
      var opts = Array.prototype.slice.call(el.options, 1);
      var find = function (t) {
        return opts.filter(function (op) { return op.text.toLowerCase().indexOf(t) === 0; })[0] ||
          opts.filter(function (op) { return op.text.toLowerCase().split(/\s+/).some(function (w) { return w.indexOf(t) === 0; }); })[0];
      };
      var t = (Date.now() - (el._typedAt || 0) < 900 ? el._typed || '' : '') + ch.toLowerCase(), hit = find(t);
      if (!hit) { t = ch.toLowerCase(); hit = find(t); }
      el._typed = t; el._typedAt = Date.now();
      if (hit && el.value !== hit.value) { el.value = hit.value; el.dispatchEvent(new Event('input', { bubbles: true })); }
    }
    // The calendar for a date cell: a date box over the cell, opened by the browser.
    function calendar(el) {
      if (!PICKER) return;
      if (!picker) {
        picker = document.createElement('input');
        picker.type = 'date'; picker.className = 'bg-picker'; picker.tabIndex = -1; picker.setAttribute('aria-hidden', 'true');
        wrap.appendChild(picker);
        picker.addEventListener('change', function () {
          var cell = picker._for;
          if (!cell || !picker.value) return;
          cell.value = col(cell.getAttribute('data-col')).show(picker.value);
          cell.dispatchEvent(new Event('input', { bubbles: true }));
          cell.focus();
        });
      }
      var a = el.getBoundingClientRect(), w = wrap.getBoundingClientRect();
      picker.style.left = (a.left - w.left + wrap.scrollLeft) + 'px'; picker.style.top = (a.top - w.top) + 'px';
      picker.style.width = a.width + 'px'; picker.style.height = a.height + 'px';
      picker.value = col(el.getAttribute('data-col')).parse(el.value).v || today();
      picker._for = el;
      try { picker.showPicker(); } catch (e) { /* typing still works */ }
    }

    tbody.addEventListener('input', function (e) {
      var el = e.target, tr = el.closest('tr'), key = el.getAttribute('data-col');
      if (!key) return;
      var c = col(key);
      el.classList.remove('is-bad');
      if (!c.carry && String(el.value).trim()) started(tr);
      if (pending.indexOf(tr) === -1 && !tr._r.sending) status(tr, '');
      if (o.suggest && (key === 'treatment' || key === 'bale' || key === 'date')) suggest(tr);
    });
    tbody.addEventListener('change', function (e) { if (e.target.tagName === 'SELECT') e.target.dispatchEvent(new Event('input', { bubbles: true })); });
    tbody.addEventListener('focusout', function (e) {
      var el = e.target, tr = el.closest && el.closest('tr');
      if (!tr || !el.getAttribute('data-col')) return;
      el._typed = '';
      commit(el);
      if (o.suggest) suggest(tr);
      setTimeout(function () { if (!tr.contains(document.activeElement)) save(tr); }, 0);
    });
    tbody.addEventListener('keydown', function (e) {
      var el = e.target, key = el.getAttribute && el.getAttribute('data-col');
      if (!key) return;
      var tr = el.closest('tr');
      if (e.key === 'Enter' || (e.key === 'ArrowDown' && !e.altKey)) { e.preventDefault(); commit(el); move(tr, key, 1); }
      else if (e.key === 'ArrowUp' && !e.altKey) { e.preventDefault(); commit(el); move(tr, key, -1); }
      else if (el.tagName === 'SELECT' && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') { e.preventDefault(); pickByWord(el, e.key); }
    });
    tbody.addEventListener('mousedown', function (e) { if (e.target.closest('[data-use]')) e.preventDefault(); });
    tbody.addEventListener('click', function (e) {
      var use = e.target.closest('[data-use]'), rm = e.target.closest('[data-rm]'), tr = e.target.closest('tr');
      var el = e.target.getAttribute && e.target.getAttribute('data-col') ? e.target : null;
      if (use) {
        var cell = input(tr, 'treatment');
        cell.value = use.getAttribute('data-text');
        started(tr); status(tr, ''); suggest(tr);
        cell.focus(); cell.setSelectionRange(cell.value.length, cell.value.length);
        return;
      }
      if (rm && tr._r && tr._r.id) {
        if (!window.confirm('Remove this row? It stays in the Sheet, marked removed.')) return;
        o.remove(tr._r.id).then(function () { tr.remove(); notice('Removed.', true); }, function (err) { notice(err.message); });
        return;
      }
      if (!el || o.readOnly) return;
      var c = col(el.getAttribute('data-col'));
      if (c.calendar) calendar(el);
      if (c.wheel && TOUCH) {
        held = tr;
        var b = o.wheelTitle ? o.wheelTitle(read(tr).vals) : '';
        openWheel(c.parse(el.value).v !== '' ? c.parse(el.value).v : (o.wheelStart ? o.wheelStart(read(tr).vals) : ''), (b ? b + ' · ' : '') + c.label, function (v) {
          held = null;
          if (v !== null) { el.value = c.show(v); el.dispatchEvent(new Event('input', { bubbles: true })); }
          el.focus();
        });
      }
    });

    return {
      // Draws the table: its rows, and a blank row at the bottom to type in.
      load: function (opts) {
        o = opts;
        tbody.innerHTML = o.rows.map(function (r) { return rowHtml(r.vals, r.id); }).join('');
        Array.prototype.forEach.call(tbody.rows, function (tr, i) { tr._r = { key: ++keys, id: o.rows[i].id, saved: o.rows[i].vals }; });
        if (o.readOnly) return null;
        Array.prototype.forEach.call(tbody.rows, suggest);
        return addBlank(tbody.lastElementChild);
      },
      // Puts in line any row still being typed in, as when leaving the table.
      flush: function () { if (o && !o.readOnly) Array.prototype.forEach.call(tbody.rows, save); },
      unsaved: function () {
        if (!o || o.readOnly) return false;
        if (pending.length || sending) return true;
        return Array.prototype.some.call(tbody.rows, function (tr) {
          var got = read(tr);
          return tr._r && !(tr._r.saved ? alike(got.vals, tr._r.saved) : o.empty(got.vals));
        });
      }
    };
  }
  function grid(id) { return state.grids.filter(function (g) { return g.id === id; })[0].grid; }

  /* ── Views ── */

  function show(id) {
    VIEWS.forEach(function (v) { $(v).hidden = v !== id; });
    document.body.classList.toggle('is-wide', WIDE.indexOf(id) !== -1);
    if ($('bale-dialog').open && id !== 'v-bale') $('bale-dialog').close();
    window.scrollTo(0, 0);
  }

  function route() {
    if (!state.data) return;
    state.grids.forEach(function (g) { g.grid.flush(); });
    var h = location.hash.replace(/^#\/?/, '').split('/');
    if (!gardens().length || h[0] === 'setup') return drawSetup(h[1] === 'new' || !gardens().length);
    if (h[0] === 'bale' && bale(h[1])) return drawBale(h[1]);
    if (h[0] === 'log') return drawLog(h[1] && bale(h[1]) ? h[1] : '');
    if (h[0] === 'plans') return drawPlans();
    if (h[0] === 'plan' && planById(h[1])) return drawPlan(h[1]);
    if (h[0] === 'all') return drawAll();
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
    $('setup-intro').textContent = g ? 'The garden\'s name and where it is. Bales are added one at a time, on the garden\'s page.'
      : 'Your bales, as they stand: how many rows, and how many bales in each row.';
    $('g-name').value = g ? g.name : '';
    $('g-place').value = g ? g.place : '';
    $('g-greenhouse').checked = g ? g.greenhouse : true;
    $('g-rows').value = g ? g.rows : 2;
    $('g-cols').value = g ? g.cols : 2;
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
    $('garden-sub').textContent = [g.place, bs.length + ' bale' + (bs.length === 1 ? '' : 's'), g.greenhouse ? 'In a greenhouse' : 'Outdoors'].filter(Boolean).join(' · ');
    var pick = $('garden-pick');
    pick.hidden = gardens().length < 2;
    pick.innerHTML = gardens().map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === g.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('');
    $('diagram').style.gridTemplateColumns = columns(widest(bs));
    $('add-form').hidden = true;
    $('add-open').hidden = false;
    $('diagram').innerHTML = bs.map(function (b) {
      var last = logOf(b).filter(function (r) { return r.temp !== ''; }).slice(-1)[0];
      return '<button type="button" class="bg-cell" data-bale="' + esc(b.id) + '"' + place(b) + '>' + art(stage(b)) +
        '<strong>' + esc(b.name) + '</strong>' +
        '<span class="bg-cell-line">' + esc(planLabel(b)) + '</span>' +
        '<span class="bg-cell-line">' + esc(dayLabel(b)) + '</span>' +
        (last ? '<span class="bg-cell-temp">' + esc(last.temp) + '°F · ' + esc(fmtDay(last.date)) + '</span>' : '') +
        '</button>';
    }).join('');
    // Today: each bale's step from its plan, and whether the log has today's row for it.
    $('today-list').innerHTML = bs.map(function (b) {
      var t = todayOf(b);
      return '<li><div><strong>' + esc(b.name) + '</strong><span>' + esc(t.line) + '</span></div>' + loggedMark(t) + '</li>';
    }).join('') || '<li class="muted">No bales yet.</li>';
    $('garden-chart').innerHTML = tempChart(g, bs, 'No temperatures yet. Add them in the log to see each bale\'s over time.');
    askWeather();
    var credit = state.data.settings.credit;
    $('credit').textContent = 'The book\'s plans: ' + (credit || 'its At-a-Glance Conditioning Summary Chart') + '. All amounts are per bale. The weather outside: Open-Meteo.';
    show('v-garden');
  }

  function drawBale(id) {
    var b = bale(id), g = gardenOf(b);
    if (state.baleId !== id) { state.face = 'Top'; state.spot = null; $('plant-form').hidden = true; }
    state.baleId = id; state.gardenId = g.id;
    $('bale-art').innerHTML = art(stage(b));
    $('bale-name').textContent = b.name;
    var det = detailsLine(b);
    $('bale-sub').innerHTML = esc(planLabel(b) + ' · ' + dayLabel(b)) + (det ? '<br><span class="bg-details-line">' + esc(det) + '</span>' : '');
    // Its diagram, for plantings (4).
    drawTop(b);
    $('bale-plantings').innerHTML = plantingsOf(b).map(function (p, i) {
      return '<li><span><strong>' + (i + 1) + '. ' + esc(p.what) + '</strong> · ' + esc(p.face) + ' · planted ' + esc(fmtDay(p.planted)) + (p.note ? '<br><span class="muted small">' + esc(p.note) + '</span>' : '') + '</span>' +
        '<button type="button" class="link-btn" data-remove="plantingRemove" data-id="' + esc(p.id) + '">Remove</button></li>';
    }).join('');
    // Its temperature.
    $('bale-chart').innerHTML = tempChart(g, [b], 'No temperatures yet. Add them in the log.');
    // Plan and record: today's step, then day by day; a record that matches the plan shows once (6 (a)).
    var t = todayOf(b);
    $('cond-today').innerHTML = t.day ? '<div class="bg-step"><span class="bg-step-day">Day ' + t.day + '</span><span>' + esc(stepsLine(stepsOn(b, t.day))) + '</span>' + loggedMark(t) + '</div>'
      : '<p class="' + (planOf(b) && startOf(b) ? '' : 'muted') + '">' + esc(t.line) + '</p>';
    var d = current(b), s0 = startOf(b), logs = logOf(b), items = '';
    if (s0) {
      var byDay = {}, ns = {};
      logs.forEach(function (r) { var n = dayNum(s0, r.date); (byDay[n] = byDay[n] || []).push(r); ns[n] = 1; });
      (planOf(b) ? planOf(b).steps : []).forEach(function (st) { ns[st.day] = 1; });
      Object.keys(ns).map(Number).sort(function (x, y) { return x - y; }).forEach(function (n) {
        var sts = n >= 1 ? stepsOn(b, n) : [], recs = byDay[n] || [], past = d >= n, offer = offerText(sts);
        var planned = sts.length && recs.length && recs.every(function (r) { return same(r.treatment, offer); });
        var body = planned
          ? '<span><span class="bg-kind is-ok">✓ As planned</span>' + esc(stepsLine(sts)) + '</span>' + (recordLine(recs, false) ? '<span class="muted small">' + esc(recordLine(recs, false)) + '</span>' : '')
          : (sts.length ? '<span><span class="bg-kind">Plan</span>' + esc(stepsLine(sts)) + '</span>' : '') +
            (recs.length ? '<span><span class="bg-kind">Record</span>' + esc(recordLine(recs)) + '</span>' : '');
        items += '<li class="' + (n === d ? 'is-today ' : '') + (recs.length ? 'is-done' : past && sts.length ? 'is-missed' : '') + '">' +
          '<span class="bg-day-n">' + (n >= 1 ? n : '–') + '</span><span class="bg-day-what">' + body +
          '<span class="muted small">' + esc(fmtDay(addDays(s0, n - 1), true)) + (n < 1 ? ', before day 1' : '') + '</span></span></li>';
      });
    } else {
      items = logs.map(function (r) {
        return '<li class="is-done"><span class="bg-day-n">·</span><span class="bg-day-what"><span><span class="bg-kind">Record</span>' + esc(recordLine([r])) + '</span>' +
          '<span class="muted small">' + esc(fmtDay(r.date, true)) + '</span></span></li>';
      }).join('');
    }
    $('cond-days').innerHTML = items;
    askWeather();
    ['p-err', 'b-err'].forEach(function (e) { $(e).textContent = ''; });
    show('v-bale');
  }
  // This bale, in its pop-up (5).
  function fillBaleForm(b) {
    $('b-name').value = b.name;
    $('b-plan').innerHTML = '<option value="">None yet</option>' + plans().map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.name) + (p.kind === 'Template' ? ' (template)' : '') + '</option>';
    }).join('');
    $('b-plan').value = planOf(b) ? b.plan : '';
    $('b-fname').value = b.fertilizerName || '';
    $('b-start').value = b.start || '';
    $('b-finished').value = b.finished || '';
    drawDetails(b);
    $('field-form').hidden = true;
    $('b-err').textContent = '';
  }
  function plantingsOf(b) {
    return state.data.plantings.filter(function (p) { return p.bale === b.id; }).sort(function (x, y) { return x.planted < y.planted ? -1 : x.planted > y.planted ? 1 : 0; });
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
    return { name: $('b-name').value, plan: $('b-plan').value, fertilizerName: $('b-fname').value, start: $('b-start').value, finished: $('b-finished').value, details: details };
  }
  function restoreDraft(d) {
    $('b-name').value = d.name; $('b-plan').value = d.plan; $('b-fname').value = d.fertilizerName; $('b-start').value = d.start; $('b-finished').value = d.finished;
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

  // Puts rows the backend saved into the page's data, in place of what it had.
  function mergeRows(list, rows, keep) {
    var ids = {};
    rows.forEach(function (r) { ids[r.id] = true; });
    return list.filter(function (r) { return !ids[r.id] && (!keep || keep(r)); }).concat(rows);
  }

  // The log: the garden's rows (or one bale's), oldest first, and a blank row at the bottom.
  function drawLog(only) {
    var g = garden(), bs = bales(g), ids = {};
    bs.forEach(function (b) { ids[b.id] = b; });
    if (only && !ids[only]) only = '';
    state.logBale = only;
    $('log-title').textContent = only ? 'The log · ' + ids[only].name : 'The log';
    // Which rows: every bale's, or one bale's (14).
    $('log-filter').innerHTML = '<button type="button" class="bg-chip" data-go="#/log" aria-pressed="' + !only + '">All bales</button>' + bs.map(function (b) {
      return '<button type="button" class="bg-chip" data-go="#/log/' + esc(b.id) + '" aria-pressed="' + (b.id === only) + '"><span style="background:' + colorOf(b) + '"></span>' + esc(b.name) + '</button>';
    }).join('');
    var blank = grid('log').load({
      cols: [
        { key: 'date', label: 'Date', cls: 'c-date', carry: true, calendar: true, parse: parseDay, show: fmtCellDay },
        { key: 'time', label: 'Time', cls: 'c-time', parse: parseClock, show: fmtClock },
        { key: 'bale', label: 'Bale', cls: 'c-bale', carry: !!only, blank: 'Bale…', options: function () { return bales(g).map(function (b) { return { id: b.id, name: b.name }; }); },
          parse: function (v) { return { v: v && ids[v] ? v : '' }; }, show: String },
        { key: 'temp', label: 'Temp °F', cls: 'c-temp', mode: 'decimal', wheel: true, parse: parseTemp, show: showTemp },
        { key: 'treatment', label: 'Treatment', cls: 'c-treat', spell: true, parse: plain, show: String },
        { key: 'notes', label: 'Notes', cls: 'c-notes', spell: true, parse: plain, show: String }
      ],
      rows: state.data.log.filter(function (r) { return only ? r.bale === only : ids[r.bale]; }).sort(byWhen).map(function (r) {
        return { id: r.id, vals: { date: r.date, time: r.time, bale: r.bale, temp: r.temp, treatment: r.treatment, notes: r.notes } };
      }),
      blank: function (prev) { return { date: prev && prev.date ? prev.date : today(), time: '', bale: only || '', temp: '', treatment: '', notes: '' }; },
      empty: function (v) { return v.temp === '' && !v.treatment && !v.notes && !v.time; },
      check: function (v) {
        if (!v.date) return { err: 'Each row needs a date.', col: 'date' };
        if (!v.bale) return { err: 'Which bale? Choose it in the Bale column.', col: 'bale' };
        if (v.temp === '' && !v.treatment && !v.notes) return { err: 'Add a temperature, a treatment or a note.', col: 'temp' };
        return null;
      },
      // The plan's step for that bale on that day, offered in Treatment.
      suggest: function (v) {
        var b = v.bale && bale(v.bale);
        if (!b || !v.date || !startOf(b)) return '';
        var n = dayNum(startOf(b), v.date);
        return n >= 1 ? offerText(stepsOn(b, n)) : '';
      },
      wheelTitle: function (v) { var b = v.bale && bale(v.bale); return b ? b.name : ''; },
      wheelStart: function (v) { return lastTemp(v.bale && bale(v.bale)); },
      saveMany: function (rows) { return api('logSaveMany', { rows: rows }); },
      merge: function (d) { state.data.log = mergeRows(state.data.log, d.log); },
      remove: function (id) { return write('logRemove', { id: id }); }
    });
    // The greenhouse's days (15 (a)), for a garden in one.
    $('gh-card').hidden = !g.greenhouse;
    if (g.greenhouse) {
      var temp = function (key, label) { return { key: key, label: label, cls: 'c-temp', mode: 'decimal', wheel: true, parse: parseTemp, show: showTemp }; };
      grid('gh').load({
        cols: [{ key: 'date', label: 'Date', cls: 'c-date', carry: true, calendar: true, parse: parseDay, show: fmtCellDay },
          temp('lo', 'Low °F'), temp('hi', 'High °F'),
          { key: 'notes', label: 'Notes', cls: 'c-notes', spell: true, parse: plain, show: String }],
        rows: (state.data.greenhouse || []).filter(function (r) { return r.garden === g.id; }).sort(byWhen).map(function (r) {
          return { id: r.id, vals: { date: r.date, lo: r.lo, hi: r.hi, notes: r.notes } };
        }),
        blank: function (prev) { return { date: prev && prev.date ? addDays(prev.date, 1) : today(), lo: '', hi: '', notes: '' }; },
        empty: function (v) { return v.lo === '' && v.hi === '' && !v.notes; },
        check: function (v) {
          if (!v.date) return { err: 'Each row needs a date.', col: 'date' };
          if (v.lo !== '' && v.hi !== '' && v.lo > v.hi) return { err: 'The low is above the high.', col: 'lo' };
          return null;
        },
        wheelTitle: function () { return 'Greenhouse'; },
        wheelStart: function () { return ''; },
        saveMany: function (rows) { return api('greenhouseSaveMany', { garden: g.id, rows: rows }); },
        merge: function (d) { state.data.greenhouse = (state.data.greenhouse || []).filter(function (r) { return r.garden !== g.id; }).concat(d.greenhouse); },
        remove: function (id) { return write('greenhouseRemove', { id: id }); }
      });
    }
    show('v-log');
    blank.scrollIntoView({ block: 'nearest' });
    if (!TOUCH) blank.querySelector(only ? '[data-col="time"]' : '[data-col="bale"]').focus();
  }

  // Plans: the templates, and your own.
  function drawPlans() {
    var bs = state.data.bales;
    var item = function (p) {
      var on = bs.filter(function (b) { return b.plan === p.id; }).map(function (b) { return b.name; });
      return '<li><span><strong>' + esc(p.name) + '</strong><br><span class="muted small">' + p.steps.length + ' step' + (p.steps.length === 1 ? '' : 's') +
        (on.length ? ' · ' + esc(on.join(', ')) : '') + '</span></span><button type="button" class="link-btn" data-go="#/plan/' + esc(p.id) + '">Open</button></li>';
    };
    $('plans-templates').innerHTML = plans().filter(function (p) { return p.kind === 'Template'; }).map(item).join('') || '<li class="muted">None.</li>';
    $('plans-mine').innerHTML = plans().filter(function (p) { return p.kind === 'Mine'; }).map(item).join('') ||
      '<li class="muted">None yet. Open a template, and make your own copy.</li>';
    show('v-plans');
  }

  // One plan: its steps by day. A template is read only; your own is typed into, like the log.
  function drawPlan(id) {
    var p = planById(id), mine = p.kind === 'Mine', from = planById(p.from);
    var on = state.data.bales.filter(function (b) { return b.plan === p.id; }).map(function (b) { return b.name; });
    state.planId = id;
    $('plan-name').textContent = p.name;
    $('plan-sub').textContent = (mine ? 'Your plan' + (from ? ', copied from ' + from.name : '') : 'A template, from the book\'s At-a-Glance Conditioning Summary Chart') +
      '. ' + (on.length ? 'Bales on it: ' + on.join(', ') + '.' : 'No bale is on it yet.');
    $('plan-rename').hidden = !mine;
    $('pl-name').value = p.name; $('pl-err').textContent = '';
    $('plan-help').textContent = mine ? 'Change any cell; each row saves in the background as you leave it. A new step goes in the blank row at the bottom.'
      : 'A template isn\'t changed here. Make your own copy, below, and change that.';
    $('c-name').value = p.name + ' (my copy)'; $('c-err').textContent = '';
    grid('plan').load({
      readOnly: !mine,
      cols: [
        { key: 'day', label: 'Day', cls: 'c-day', carry: true, mode: 'numeric', show: function (v) { return v === '' || v == null ? '' : String(v); },
          parse: function (s) {
            s = String(s || '').trim();
            if (!s) return { v: '' };
            var n = Number(s);
            return Math.floor(n) === n && n >= 1 && n <= 365 ? { v: n } : { err: 'Day? A whole number, like 3.' };
          } },
        { key: 'treatment', label: 'Treatment', cls: 'c-treat', spell: true, parse: plain, show: String },
        { key: 'water', label: 'Water', cls: 'c-water', spell: true, parse: plain, show: String },
        { key: 'note', label: 'Note', cls: 'c-notes', spell: true, parse: plain, show: String }
      ],
      rows: p.steps.map(function (st) { return { id: st.id, vals: { day: st.day, treatment: st.treatment, water: st.water, note: st.note } }; }),
      blank: function (prev) { return { day: prev && prev.day ? prev.day + 1 : 1, treatment: '', water: '', note: '' }; },
      empty: function (v) { return !v.treatment && !v.water && !v.note; },
      check: function (v) { return v.day === '' ? { err: 'Each step needs its day.', col: 'day' } : null; },
      saveMany: function (steps) { return api('planStepSaveMany', { plan: p.id, steps: steps }); },
      merge: function (d) { var pl = planById(p.id); if (pl) pl.steps = d.steps; },
      remove: function (sid) { return write('planStepRemove', { id: sid }); }
    });
    show('v-plan');
  }

  // Everything recorded, newest first.
  function drawAll() {
    var g = garden(), ids = {};
    bales(g).forEach(function (b) { ids[b.id] = b; });
    var items = [];
    state.data.log.forEach(function (r) { if (ids[r.bale]) items.push({ at: r.date + (r.time ? 'T' + r.time : ''), text: ids[r.bale].name + ': ' + recordLine([Object.assign({}, r, { time: '' })]), kind: 'Log', remove: 'logRemove', id: r.id }); });
    (state.data.greenhouse || []).forEach(function (r) {
      if (r.garden === g.id) items.push({ at: r.date, text: 'Greenhouse: ' + [r.lo !== '' ? 'low ' + r.lo + '°F' : '', r.hi !== '' ? 'high ' + r.hi + '°F' : '', r.notes].filter(Boolean).join(' · '), kind: 'Greenhouse', remove: 'greenhouseRemove', id: r.id });
    });
    state.data.plantings.forEach(function (p) { if (ids[p.bale]) items.push({ at: p.planted, text: ids[p.bale].name + ': planted ' + p.what + ' (' + p.face.toLowerCase() + ')' + (p.note ? ' · ' + p.note : ''), kind: 'Planting', remove: 'plantingRemove', id: p.id }); });
    state.data.notes.forEach(function (x) { if (x.garden === g.id) items.push({ at: x.at, text: (ids[x.bale] ? ids[x.bale].name + ': ' : '') + x.text, kind: 'Note', remove: 'noteRemove', id: x.id }); });
    items.sort(function (x, y) { return x.at < y.at ? 1 : x.at > y.at ? -1 : 0; });
    $('all-list').innerHTML = items.map(function (it) {
      return '<li><span><span class="bg-kind">' + esc(it.kind) + '</span> ' + esc(it.text) + '<br><span class="muted small">' + esc(fmtTime(it.at)) + '</span></span>' +
        (it.remove ? '<button type="button" class="link-btn" data-remove="' + it.remove + '" data-id="' + esc(it.id) + '">Remove</button>' : '') + '</li>';
    }).join('') || '<li class="muted">Nothing recorded yet.</li>';
    show('v-all');
  }

  /* ── What you press ── */

  function wire() {
    state.grids = [{ id: 'log', grid: makeGrid($('log-table')) }, { id: 'gh', grid: makeGrid($('gh-table')) }, { id: 'plan', grid: makeGrid($('plan-table')) }];
    window.addEventListener('hashchange', route);
    window.addEventListener('beforeunload', function (e) {
      if (state.grids.some(function (g) { return g.grid.unsaved(); })) { e.preventDefault(); e.returnValue = ''; }
    });
    document.querySelectorAll('[data-back]').forEach(function (btn) { btn.addEventListener('click', function () { go('#/garden'); }); });
    $('go-log').onclick = function () { go('#/log'); };
    $('go-plans').onclick = function () { go('#/plans'); };
    $('go-all').onclick = function () { go('#/all'); };
    $('go-settings').onclick = function () { go('#/setup'); };
    $('go-new-garden').onclick = function () { go('#/setup/new'); };
    $('bale-log').onclick = function () { go('#/log/' + state.baleId); };
    $('bale-edit').onclick = function () { fillBaleForm(bale(state.baleId)); $('bale-dialog').showModal(); };
    $('bale-dialog-close').onclick = function () { $('bale-dialog').close(); };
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
        fillBaleForm(bale(state.baleId)); restoreDraft(draft);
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
      var g = { id: state.setupFor || '', name: $('g-name').value, place: $('g-place').value, greenhouse: $('g-greenhouse').checked,
        rows: Number($('g-rows').value), cols: Number($('g-cols').value) };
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
      var to = e.target.closest('[data-go]');
      if (to) return go(to.getAttribute('data-go'));
      var rm = e.target.closest('[data-remove]');
      if (rm) {
        if (!window.confirm('Remove this? It stays in the Sheet, marked removed.')) return;
        return write(rm.getAttribute('data-remove'), { id: rm.getAttribute('data-id') }).then(function () {
          notice('Removed.', true); route();
        }, function (err) { notice(err.message); });
      }
      var face = e.target.closest('[data-face]');
      if (face) {
        state.face = face.getAttribute('data-face'); state.spot = null; $('plant-form').hidden = true;
        return drawTop(bale(state.baleId));
      }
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

    $('bale-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('b-err').textContent = '';
      var d = baleDraft();
      d.id = state.baleId;
      write('baleSave', { bale: d }).then(function () { $('bale-dialog').close(); notice('Saved.', true); route(); },
        function (err) { $('b-err').textContent = err.message; });
    });

    $('plan-rename').addEventListener('submit', function (e) {
      e.preventDefault();
      $('pl-err').textContent = '';
      write('planSave', { id: state.planId, name: $('pl-name').value }).then(function () { notice('Saved.', true); route(); },
        function (err) { $('pl-err').textContent = err.message; });
    });
    $('copy-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('c-err').textContent = '';
      write('planCopy', { from: state.planId, name: $('c-name').value }).then(function (d) {
        notice('Your copy is made. Change it as you go.', true);
        go('#/plan/' + d.id);
      }, function (err) { $('c-err').textContent = err.message; });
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
