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
  var TOKEN_KEY = 'habo-bale-token';   // this phone's sign-in (S12-P3): its secret, kept only here
  var COLORS = ['#b45309', '#2563eb', '#2c8a3d', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#db2777'];
  var VIEWS = ['v-loading', 'v-soon', 'v-signin', 'v-setup', 'v-nogarden', 'v-garden', 'v-bale', 'v-log', 'v-greenhouse', 'v-plans', 'v-plan', 'v-all', 'v-hours', 'v-survey'];
  var WIDE = ['v-log', 'v-greenhouse', 'v-plan'];   // the tables get the width of a computer's screen
  // A phone or tablet: dates by calendar and temperatures by wheel, not typed (|S12-U1 round 4, 13 (a)).
  var TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

  var state = { token: '', email: '', data: null, gardenId: '', baleId: '', planId: '', logBale: '', spot: null, face: 'Top', grids: [], weatherAsked: false, surveyLater: false };
  // Each face of a bale, as drawn to tap: end to end by top to bottom, in proportion (|Q1114 (a)).
  var FACES = { 'Top': [360, 140], 'Front side': [360, 180], 'Back side': [360, 180], 'Left end': [140, 180], 'Right end': [140, 180] };
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  // A treatment that names an amount fed the bale: "½ cup", "1/2 cup MGpf", "3 cups with P and K",
  // or a fraction on its own, "~1/4 of MG".
  var FED = /(\d\s*\/\s*\d)|[½¼¾⅓⅔⅛]|(\d\s*(cups?|c\b|tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?|lbs?|pounds?|g\b|grams?|kg|ml|quarts?|qt|gallons?|gal|handfuls?|scoops?|shovels?))/i;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; }

  /* ── Backend ── */

  // Every call carries this phone's sign-in; one the backend no longer knows goes back to signing in.
  function ask(action, data) {
    var body = JSON.stringify(Object.assign({ action: action }, state.token ? { token: state.token } : {}, data || {}));
    var asked = inAppsScript
      ? new Promise(function (resolve, reject) {
        google.script.run.withSuccessHandler(function (s) { resolve(JSON.parse(s)); }).withFailureHandler(reject).api(body);
      })
      : fetch(config.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body })
        .then(function (res) {
          if (!res.ok) throw new Error('The HABO Bale Gardener server didn\'t answer (' + res.status + '). Please try again.');
          return res.json();
        });
    return asked.then(function (res) {
      if (res.success) return res.data;
      var e = new Error(res.error || 'Something went wrong. Please try again.');
      e.code = res.code || '';
      if (e.code === 'signed-out' && state.token) signedOut(e.message);
      throw e;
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
    // The tour's garden is for looking at (|Q1190 (a)).
    if (state.viewing) return Promise.reject(new Error('This garden is for looking at: it can\'t be changed here.'));
    return api(action, data).then(function (d) {
      state.data = d && d.data ? d.data : d;
      return d;
    });
  }

  // Every press that waits on HABO shows it at once (|C1438, |C1443): the whole screen dims and blurs, as the
  // litter page's does, with what's happening in the middle, wherever the press was; nothing can be pressed
  // until HABO answers. After 20 seconds presses work again, so a slow signal never leaves it stuck.
  var waits = 0, waitTimer = null, SAYINGS = [];
  function cover(label) {
    var box = $('working-box');
    waits++;
    box.querySelector('.bg-working-text').textContent = label || 'Working, please wait…';
    // |S12-P4 (|M2068): one of the litter page's sayings under it, as in the check-in and HABO Invoicing.
    if (!box.open) {
      var say = box.querySelector('.bg-working-saying');
      say.textContent = SAYINGS.length ? SAYINGS[Math.floor(Math.random() * SAYINGS.length)] : '';
      say.hidden = !SAYINGS.length;
    }
    if (!box.open) { try { box.showModal(); } catch (e) { box.setAttribute('open', ''); } }
    clearTimeout(waitTimer);
    waitTimer = setTimeout(function () { waits = 0; if (box.open) box.close(); }, 20000);
    return function () {
      waits = Math.max(0, waits - 1);
      if (!waits) { clearTimeout(waitTimer); if (box.open) box.close(); }
    };
  }
  function writing(label, action, data) {
    var done = cover(label);
    return write(action, data).then(function (d) { done(); return d; }, function (err) { done(); throw err; });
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
  // A month as its heading reads: December 2026.
  function monthName(ym) { return new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }); }
  // A time as the log's records show it (|C1667): 24 hours, two digits, like 09:00.
  function fmtClock24(hm) { return hm ? String(hm).slice(0, 5) : ''; }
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
  // A compost pile (S12-P19), kept as a bale is, in a garden with its bales.
  function isPile(b) { return !!b && b.kind === 'Pile'; }
  function pilesIn(bs) { return bs.filter(isPile).length; }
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
    if (isPile(b)) return [b.pileKind, b.size, p ? p.name : 'No plan yet'].filter(Boolean).join(' · ');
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
    if (stage(b) === 'spent') return (isPile(b) ? 'Ready ' : 'Finished ') + fmtDay(b.finished);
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
    if (stage(b) === 'spent') t = { line: isPile(b) ? 'Finished: ready to use.' : 'Finished for the season.' };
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
  // A pile's record (S12-P19) also says it was turned, and what went in.
  function recordLine(rs, withTreatment) {
    return rs.map(function (r) {
      return [fmtClock(r.time), r.temp !== '' ? r.temp + '°F' : '', withTreatment === false ? '' : r.treatment, r.turned ? 'Turned' : '',
        r.wentIn ? 'In: ' + itemsText(r.wentIn) : '', (r.observed || []).length ? 'Seen: ' + r.observed.map(function (x) { return x.name + ', ' + x.level.toLowerCase(); }).join('; ') : '', r.notes].filter(Boolean).join(' · ');
    }).join('; ');
  }
  function inLines(v) { return String(v || '').split(/\n/).map(function (x) { return x.trim(); }).filter(Boolean); }
  // A line of what went in, read for its weight where it has one (|M2188): "7.5 lbs vegetable scraps", "2 kg leaves".
  var WEIGHT = /^(\d+(?:\.\d+)?|\.\d+)\s*(lbs?|pounds?|kgs?|kilograms?|kilos?|oz|ounces?|g|grams?)\.?\s+(?:of\s+)?(.+)$/i;
  function inItem(line) {
    var m = WEIGHT.exec(line);
    if (!m) return { what: line, lbs: null };
    var n = Number(m[1]), u = m[2].toLowerCase();
    var lbs = /^k/.test(u) ? n * 2.20462 : /^(oz|ounce)/.test(u) ? n / 16 : /^g/.test(u) ? n / 453.592 : n;
    return { what: m[3].trim(), lbs: lbs };
  }
  // What's gone into a pile, all told: each kind, how often, and its weight where it was weighed.
  function wentInto(b) {
    var by = {}, order = [];
    logOf(b).forEach(function (r) {
      inLines(r.wentIn).forEach(function (line) {
        var it = inItem(line), k = it.what.toLowerCase();
        if (!by[k]) { by[k] = { what: it.what.charAt(0).toUpperCase() + it.what.slice(1), times: 0, lbs: 0, weighed: 0 }; order.push(k); }
        by[k].times++;
        if (it.lbs !== null) { by[k].lbs += it.lbs; by[k].weighed++; }
      });
    });
    return order.map(function (k) { return by[k]; });
  }
  function fmtLbs(n) { return (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '') + ' lbs'; }
  // What went in, as a record reads it: each thing, then its weight where there is one: "vegetable scraps (7.5 lbs), leaves".
  function itemsText(v) {
    return inLines(v).map(function (line) { var it = inItem(line); return it.lbs === null ? it.what : it.what + ' (' + fmtLbs(it.lbs) + ')'; }).join(', ');
  }
  // A row of What went in, in the record's form: what it is, its weight, and ✕.
  function itemRow(it) {
    var w = it.lbs === null || it.lbs === undefined ? '' : String(Math.round(it.lbs * 10) / 10);
    return '<div class="bg-item"><input class="bg-item-what" maxlength="80" autocomplete="off" spellcheck="true" aria-label="What went in" placeholder="e.g. vegetable scraps" value="' + esc(it.what) + '">' +
      '<input class="bg-item-lbs" type="number" min="0" step="any" inputmode="decimal" aria-label="Its weight, in pounds" value="' + esc(w) + '">' +
      '<button type="button" class="bg-item-x" aria-label="Take this row out">✕</button></div>';
  }
  function lastTemp(b) { var r = b ? logOf(b).filter(function (x) { return x.temp !== ''; }).slice(-1)[0] : null; return r ? r.temp : ''; }

  /* ── The bale art ── */

  // A cartoon sprout, its foot at 0,0: a stem and two leaves.
  var SPROUT = '<symbol id="sprout" viewBox="-15 -30 30 32"><path d="M0,1 C-1,-6 1,-12 0,-19" stroke="#2f6b2f" stroke-width="3.2" fill="none" stroke-linecap="round"/>' +
    '<path d="M0,-12 C-4,-21 -12,-22 -14,-16 C-10,-12 -5,-11 0,-12 Z" fill="#5cae4f" stroke="#2f6b2f" stroke-width="1.3"/>' +
    '<path d="M0,-18 C3,-27 11,-29 14,-23 C11,-18 5,-16 0,-18 Z" fill="#7cc46a" stroke="#2f6b2f" stroke-width="1.3"/></symbol>';
  function injectArt() {
    if (!window.BALE_ART || $('bale-art-defs')) return;
    var holder = document.createElement('div');
    holder.innerHTML = '<svg id="bale-art-defs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false">' + window.BALE_ART + SPROUT + plantSymbols() + '</svg>';
    document.body.insertBefore(holder.firstChild, document.body.firstChild);
  }

  /* ── The plants (S12-U18): a planting whose What names one shows that plant, at its stage ── */

  // Five stages each, from the ChatGPT pictures (plants.js): seedling, sprout, young, full grown, and wilted.
  var PLANTS = window.BALE_PLANTS || {};
  // Days to full grown, from common seed-packet guidance: a stage by days since planting, wilted once the bale's finished.
  var PLANT_DAYS = { 'pak choi': 45, kale: 60, romaine: 70 };
  var PLANT_WORDS = [[/pak\s*cho[iy]|bok\s*cho[iy]|pac\s*choi/i, 'pak choi'], [/kale/i, 'kale'], [/romaine|lettuce/i, 'romaine']];
  function plantSymbols() {
    return Object.keys(PLANTS).map(function (k) {
      return PLANTS[k].map(function (im, i) {
        return '<symbol id="plant-' + k.replace(/\s+/g, '') + '-' + (i + 1) + '" viewBox="0 0 ' + im.w + ' ' + im.h + '"><image href="' + im.src + '" width="' + im.w + '" height="' + im.h + '"/></symbol>';
      }).join('');
    }).join('');
  }
  function plantKind(p) { var hit = PLANT_WORDS.filter(function (x) { return x[0].test(p.what || ''); })[0]; return hit && PLANTS[hit[1]] ? hit[1] : ''; }
  // Its stage, 1 to 5: under a week, a seedling; then a sprout, young, and full grown by the plant's days; wilted on a finished bale.
  function plantStage(p, st) {
    if (st === 'spent' || p.wilted) return 5;
    var d = p.planted ? dayNum(p.planted, today()) - 1 : 0, full = PLANT_DAYS[plantKind(p)] || 60;
    return d < 7 ? 1 : d < full * 0.35 ? 2 : d < full * 0.75 ? 3 : 4;
  }
  // A planting drawn with its foot at x, y: its plant at its stage where there's one, else the sprout. scale: its height at full grown.
  // A planting's drawn size: its plant's at its stage, or the sprout's.
  // Each stage's height, by the bale's sprout: the seedling as it was, and full grown three times as tall as it was
  // (|C1867: "These should be much bigger.").
  var PLANT_H = [0.5, 1.1, 2, 3, 2.8];
  function plantSize(p, st, scale) {
    var k = plantKind(p);
    if (!k) return { w: scale, h: scale * 1.06 };
    var n = plantStage(p, st), im = PLANTS[k][n - 1], h = scale * PLANT_H[n - 1] * 1.6;
    return { w: h * im.w / im.h, h: h };
  }
  // How far above a picture's top its tallest plant reaches, so the picture grows taller to show it whole.
  function headroom(tops) { return tops.length ? Math.max(0, Math.ceil(4 - Math.min.apply(null, tops))) : 0; }
  function plantUse(p, st, x, y, scale) {
    var k = plantKind(p);
    if (!k) return '<use class="bg-sprout" href="#sprout" x="' + (x - scale * 0.5).toFixed(1) + '" y="' + (y - scale * 0.94).toFixed(1) + '" width="' + scale.toFixed(1) + '" height="' + (scale * 1.06).toFixed(1) + '"></use>';
    var sz = plantSize(p, st, scale), n = plantStage(p, st), h = sz.h, w = sz.w;
    return '<use class="bg-plant" data-plant="' + k + '-' + n + '" href="#plant-' + k.replace(/\s+/g, '') + '-' + n + '" x="' + (x - w / 2).toFixed(1) + '" y="' + (y - h * 0.93).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '"></use>';
  }
  // The cartoon's faces, as tools/bale_art.py draws each stage: the front's corners A (top left), B, C, D,
  // and A2, B2, C2 the same corners at the back.
  var STAGE_SHAPE = { fresh: { h: 1, spread: 0 }, cooking: { h: 0.93, spread: 6 }, spent: { h: 0.74, spread: 14 } };
  function lerp(p, q, t) { return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }
  function sproutAt(st, p) {
    var S = STAGE_SHAPE[st], height = 140 * S.h, DX = 84, DY = -54 * (0.9 + 0.1 * S.h);
    var A = [46 + S.spread * 0.4, 318 - height], B = [392 - S.spread * 0.2, 318 - height], C = [392 + S.spread * 0.5, 318], D = [46 - S.spread, 318];
    var A2 = [A[0] + DX, A[1] + DY], B2 = [B[0] + DX, B[1] + DY], C2 = [C[0] + DX + S.spread * 0.4, C[1] + DY], a = p.along, c = p.across;
    if (p.face === 'Top') return lerp(lerp(A2, B2, a), lerp(A, B, a), c);
    if (p.face === 'Front side') return lerp(lerp(A, B, a), lerp(D, C, a), c);
    if (p.face === 'Right end') return lerp(lerp(B, B2, a), lerp(C, C2, a), c);
    if (p.face === 'Back side') return lerp(A2, B2, 1 - a);   // out of sight: peeking over the back edge
    return lerp(A2, A, a);                                    // the left end, out of sight: peeking past its edge
  }
  // A compost pile's cartoon (S12-P19): an open pile, a bin of slats, or a tumbler on its stand, in the bale's
  // frame; steam while it's cooking, and dark and crumbly once it's finished.
  var PILE_BITS = [[150, 280], [200, 250], [260, 200], [320, 240], [380, 280], [240, 290], [300, 175], [190, 300], [340, 295], [420, 300], [110, 300], [270, 255], [220, 212], [355, 214]];
  var PILE_WORD = { fresh: 'new', cooking: 'cooking', spent: 'finished' };
  function pileBits(st, pts) {
    var colors = ['#5cae4f', '#e08a2e', '#f3ead8', '#a8742f', '#7cc46a'];
    return pts.map(function (q, i) {
      if (st === 'spent') return '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="' + (4 + i % 3) + '" fill="#2e1e12" fill-opacity="0.55"/>';
      return '<ellipse cx="' + q[0] + '" cy="' + q[1] + '" rx="' + (9 + i % 4 * 2) + '" ry="5" transform="rotate(' + ((i * 47) % 180 - 90) + ' ' + q[0] + ' ' + q[1] + ')" fill="' + colors[i % colors.length] + '" stroke="#3b2414" stroke-width="1.5"/>';
    }).join('');
  }
  function steam(xs, y) {
    return '<g class="bg-steam" stroke="#9aa3ad" stroke-width="6" fill="none" stroke-linecap="round" stroke-opacity="0.75">' + xs.map(function (x, i) {
      var top = y - 58 - (i % 2) * 12;
      return '<path d="M' + x + ',' + y + ' C' + (x - 15) + ',' + (y - 20) + ' ' + (x + 15) + ',' + (y - 36) + ' ' + x + ',' + top + '"/>';
    }).join('') + '</g>';
  }
  function pileArt(b) {
    var st = stage(b), kind = b.pileKind || 'Open pile';
    var body = { fresh: '#b98a4e', cooking: '#7a5230', spent: '#4a3220' }[st], out = '';
    var shadow = '<ellipse cx="260" cy="322" rx="220" ry="16" fill="#000" fill-opacity="0.12"/>';
    if (kind === 'Bin') {
      out = shadow + '<path d="M95,150 C140,100 250,70 330,80 C420,88 470,100 488,112 L430,150 Z" fill="' + body + '" stroke="#3b2414" stroke-width="4" stroke-linejoin="round"/>' +
        pileBits(st, [[200, 118], [260, 100], [330, 108], [400, 118], [150, 138]]) +
        '<rect x="90" y="150" width="340" height="168" fill="' + body + '"/>' +
        [152, 196, 240, 284].map(function (y) { return '<rect x="90" y="' + y + '" width="340" height="36" rx="4" fill="#c99556" stroke="#6b4520" stroke-width="3"/>'; }).join('') +
        '<polygon points="430,150 490,110 490,278 430,318" fill="#a8773f" stroke="#6b4520" stroke-width="3" stroke-linejoin="round"/>' +
        [194, 238, 282].map(function (y) { return '<line x1="430" y1="' + y + '" x2="490" y2="' + (y - 40) + '" stroke="#6b4520" stroke-width="3"/>'; }).join('') +
        (st === 'cooking' ? steam([220, 290, 360], 82) : '');
    } else if (kind === 'Tumbler') {
      out = shadow + '<g stroke="#555" stroke-width="10" stroke-linecap="round"><line x1="110" y1="185" x2="78" y2="318"/><line x1="110" y1="185" x2="142" y2="318"/>' +
        '<line x1="410" y1="185" x2="378" y2="318"/><line x1="410" y1="185" x2="442" y2="318"/></g>' +
        '<rect x="110" y="118" width="300" height="134" rx="52" fill="#2f5d46" stroke="#173326" stroke-width="5"/>' +
        '<line x1="180" y1="122" x2="180" y2="248" stroke="#4f8a6a" stroke-width="4"/><line x1="340" y1="122" x2="340" y2="248" stroke="#4f8a6a" stroke-width="4"/>' +
        '<rect x="214" y="136" width="92" height="66" rx="10" fill="' + body + '" stroke="#173326" stroke-width="4"/>' +
        pileBits(st, [[236, 160], [262, 182], [288, 156]]) +
        '<rect x="246" y="206" width="28" height="10" rx="4" fill="#9aa3ad" stroke="#173326" stroke-width="2"/>' +
        '<circle cx="110" cy="185" r="11" fill="#9aa3ad" stroke="#333" stroke-width="3"/><circle cx="410" cy="185" r="11" fill="#9aa3ad" stroke="#333" stroke-width="3"/>' +
        '<path d="M410,185 L452,158 L466,170" stroke="#333" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
        (st === 'cooking' ? steam([238, 282], 132) : '');
    } else {
      out = shadow + '<path d="M50,318 C90,250 150,150 250,128 C330,112 400,190 470,318 Z" fill="' + body + '" stroke="#3b2414" stroke-width="5" stroke-linejoin="round"/>' +
        pileBits(st, PILE_BITS) + (st === 'cooking' ? steam([210, 260, 310], 118) : '');
    }
    var obs = seenOn(b);
    return '<svg class="bg-art bg-pile-art" viewBox="0 0 520 360" role="img" aria-label="' + PILE_WORD[st] + ' compost ' + esc(kind.toLowerCase()) + esc(seenWords(obs)) + '">' + out + overlay(kind === 'Bin' || kind === 'Tumbler' ? kind : 'Open pile', st, obs) + '</svg>';
  }
  function artOf(b) { return isPile(b) ? pileArt(b) : art(stage(b), plantingsOf(b), seenOn(b), feedOn(b)); }

  /* ── What's on a bale's top (S12-U26): 10-10-10 pellets as they dissolve, and earthworm castings, spread evenly over
     the whole top, edge to edge (|Q1258), under its plants ── */

  var PELLETS_FEED = /\b10\s*-\s*10\s*-\s*10\b/;
  var CASTINGS_FEED = /\bEWC\b|\bcastings?\b/i;
  // The pellets' question: the common observation drawn as pellets, your own Not dissolved yet (|Q1277 (a)).
  function pelletsObs() { return observationList().filter(function (o) { return o.picture === 'pellets'; })[0] || null; }
  function pelletsGone(level) { return /^(dissolved|all dissolved|gone)$/i.test(String(level || '').trim()); }
  // How far along its pellets are, 0 fresh to 2 almost dissolved, from a level of the pellets' question; -1 once dissolved.
  function pelletStep(level) {
    var ob = pelletsObs(), nd = (ob ? ob.levels : []).filter(function (l) { return !pelletsGone(l); });
    if (pelletsGone(level)) return -1;
    var j = nd.indexOf(level);
    return j < 0 || nd.length < 2 ? 0 : Math.round(j * 2 / (nd.length - 1));
  }
  // From its log: pellets from the record whose Treatment says 10-10-10 (|Q1255), at the level its latest record after
  // that gives, fresh until one does; castings from the first record that says EWC, and they stay (|Q1256).
  function feedOn(b) {
    var rows = logOf(b), ob = pelletsObs(), fed = -1, step = -1;
    rows.forEach(function (r, i) { if (PELLETS_FEED.test(r.treatment || '')) fed = i; });
    var seen = function (r) { return ob ? (r.observed || []).filter(function (x) { return x.name === ob.name; })[0] : null; };
    if (fed >= 0) {
      step = 0;
      rows.slice(fed + 1).forEach(function (r) { var x = seen(r); if (x) step = pelletStep(x.level); });
    } else if (rows.length) {
      var x = seen(rows[rows.length - 1]);
      if (x) step = pelletStep(x.level);
    }
    return { pellets: step, castings: rows.some(function (r) { return CASTINGS_FEED.test(r.treatment || ''); }), fed: fed >= 0 ? rows[fed].date : '' };
  }
  // A new record's Still there? for the pellets: asked after a 10-10-10 until they're dissolved, at the last answer;
  // never once they are.
  function pelletsToAsk(b, lastObserved) {
    var ob = pelletsObs(), f = b && !isPile(b) ? feedOn(b) : null;
    if (!ob || !f || f.pellets < 0) return null;
    if ((lastObserved || []).some(function (x) { return x.name === ob.name; })) return null;
    return { name: ob.name, level: ob.levels[0] };
  }
  function topAt(K, u, v) { return lerp(lerp(K.A2, K.B2, u), lerp(K.A, K.B, u), v); }
  // Spots spread evenly over the whole top (|Q1258): a grid, each spot nudged so it doesn't look planted in rows.
  function evenSpots(r, n, cols) {
    var rows = Math.ceil(n / cols), out = [];
    for (var i = 0; i < rows; i++) for (var j = 0; j < cols && out.length < n; j++) out.push([0.03 + 0.94 * (j + 0.15 + r() * 0.7) / cols, 0.05 + 0.9 * (i + 0.15 + r() * 0.7) / rows]);
    return out;
  }
  var f1 = function (n) { return n.toFixed(1); };
  // The top's own outline, a little rough at its edges: the castings cover it, not an oval in its middle.
  function topOutline(K, r, inset) {
    var pts = [], lo = inset, hi = 1 - inset;
    var edge = function (at, n) { for (var i = 0; i < n; i++) pts.push(at(i / n, (r() - 0.5) * 0.02)); };
    edge(function (t, w) { return topAt(K, lo + (hi - lo) * t, lo + w); }, 14);
    edge(function (t, w) { return topAt(K, hi + w, lo + (hi - lo) * t); }, 5);
    edge(function (t, w) { return topAt(K, hi - (hi - lo) * t, hi + w); }, 14);
    edge(function (t, w) { return topAt(K, lo + w, hi - (hi - lo) * t); }, 5);
    return pts.map(function (p) { return f1(p[0]) + ',' + f1(p[1]); }).join(' ');
  }
  // One pellet, as they are (|F67): a white or cream bead, an angular pink chip, a charcoal-gray granule, now and then a brown one.
  function pelletSvg(kind, x, y, sz, r) {
    if (kind === 'white') return '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(sz) + '" fill="' + (r() < 0.5 ? '#fbf8ee' : '#f1e6c8') + '" stroke="#857a62" stroke-width="0.9"/>' +
      '<circle cx="' + f1(x - sz * 0.35) + '" cy="' + f1(y - sz * 0.35) + '" r="' + f1(sz * 0.32) + '" fill="#fff"/>';
    var n = kind === 'pink' ? 4 : 6, pts = [], rot = r() * Math.PI;
    for (var i = 0; i < n; i++) { var a = rot + i / n * Math.PI * 2, d = sz * (kind === 'pink' ? 0.75 + r() * 0.55 : 0.85 + r() * 0.3); pts.push(f1(x + Math.cos(a) * d) + ',' + f1(y + Math.sin(a) * d * 0.8)); }
    var fill = kind === 'pink' ? (r() < 0.5 ? '#ec8fae' : '#dc6f93') : kind === 'gray' ? (r() < 0.5 ? '#4b4f55' : '#2f3236') : '#8a5a32';
    return '<polygon points="' + pts.join(' ') + '" fill="' + fill + '" stroke="' + (kind === 'pink' ? '#8c3b57' : '#16181a') + '" stroke-width="0.9" stroke-linejoin="round"/>';
  }
  // The pellets at a step: 0 not dissolved at all, all three kinds, thick; 1 dissolving, the pink gone, fewer and
  // smaller, the top damp where they've washed in; 2 almost dissolved, a few white and gray specks.
  var feedSeq = 0;
  function pelletsSvg(st, step, onCastings) {
    var K = baleCorners(st), r = rng(53 + step * 7), out = '<g class="bg-feed-pellets" data-step="' + step + '">';
    var n = [80, 44, 14][step], size = [6.4, 5, 3.6][step], mix = step > 0 ? [['white', 0.5], ['gray', 0.46], ['brown', 0.04]] : [['white', 0.36], ['pink', 0.3], ['gray', 0.3], ['brown', 0.04]];
    if (step === 1 && !onCastings) {
      var id = 'bg-wet-' + (++feedSeq);
      out += '<defs><filter id="' + id + '" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="6"/></filter></defs>' +
        '<polygon points="' + topOutline(K, r, 0.06) + '" fill="#6b4a22" opacity="0.3" filter="url(#' + id + ')"/>';
    }
    var spots = [];
    evenSpots(r, n, [16, 11, 7][step]).forEach(function (uv) {
      var p = topAt(K, uv[0], uv[1]), q = r(), kind = mix[mix.length - 1][0], acc = 0;
      for (var j = 0; j < mix.length; j++) { acc += mix[j][1]; if (q < acc) { kind = mix[j][0]; break; } }
      spots.push({ p: p, kind: kind, s: size * (0.8 + 0.25 * uv[1]) * (0.85 + r() * 0.3) });
    });
    spots.sort(function (a, c) { return a.p[1] - c.p[1]; }).forEach(function (x) { out += pelletSvg(x.kind, x.p[0], x.p[1], x.s, r); });
    return out + '</g>';
  }
  // Earthworm castings (|F68): a dark brown, crumbly layer over the whole top, edge to edge.
  function castingsSvg(st) {
    var K = baleCorners(st), r = rng(97), out = '<g class="bg-feed-castings">';
    out += '<polygon points="' + topOutline(K, r, 0.02) + '" fill="#3e2a1b" stroke="#24170e" stroke-width="2" stroke-linejoin="round"/>';
    evenSpots(r, 110, 22).forEach(function (uv, k) {
      var q = topAt(K, uv[0], uv[1]), sz = 2.2 + r() * 3.4;
      out += '<ellipse cx="' + f1(q[0]) + '" cy="' + f1(q[1]) + '" rx="' + f1(sz) + '" ry="' + f1(sz * 0.6) + '" fill="' + ['#5a3f2a', '#2a1c12', '#4b3322', '#6a4b33'][k % 4] + '"/>';
    });
    return out + '</g>';
  }
  function feedSvg(st, feed) {
    if (!feed) return '';
    return (feed.castings ? castingsSvg(st) : '') + (feed.pellets >= 0 ? pelletsSvg(st, feed.pellets, feed.castings) : '');
  }
  function feedWords(feed) {
    if (!feed) return '';
    var w = [];
    if (feed.castings) w.push('earthworm castings on top');
    if (feed.pellets >= 0) w.push(['10-10-10 pellets, not dissolved', '10-10-10 pellets, dissolving', '10-10-10 pellets, almost dissolved'][feed.pellets]);
    return w.length ? ', ' + w.join(', ') : '';
  }

  /* ── What was seen (S12-U18): flies, a smell, fungus, drawn over a bale or a pile from its latest record ── */

  function observationList() { return (state.data && state.data.observations) || []; }
  function observationNamed(name) { var n = String(name || '').toLowerCase(); return observationList().filter(function (o) { return o.name.toLowerCase() === n; })[0] || null; }
  // The latest record's observations, each with its kind's picture and its level, 0 to 2 (|Q1244 (a): the latest record's).
  function seenOn(b) {
    var last = logOf(b).slice(-1)[0];
    return (last && last.observed || []).map(function (x) {
      var o = observationNamed(x.name), i = o ? o.levels.indexOf(x.level) : -1, n = o ? o.levels.length : 3;
      return Object.assign({}, x, { picture: o ? o.picture : '', step: i < 0 ? 0 : Math.round(i * 2 / Math.max(1, n - 1)), date: last.date });
    });
  }
  function seenWords(obs) { return (obs || []).length ? ', with ' + obs.map(function (x) { return x.name.toLowerCase() + ' (' + x.level.toLowerCase() + ')'; }).join(', ') : ''; }
  // A bale's corners at its stage, as tools/bale_art.py draws it (sproutAt's).
  function baleCorners(st) {
    var S = STAGE_SHAPE[st], height = 140 * S.h, DX = 84, DY = -54 * (0.9 + 0.1 * S.h);
    var A = [46 + S.spread * 0.4, 318 - height], B = [392 - S.spread * 0.2, 318 - height], C = [392 + S.spread * 0.5, 318], D = [46 - S.spread, 318];
    return { A: A, B: B, C: C, D: D, A2: [A[0] + DX, A[1] + DY], B2: [B[0] + DX, B[1] + DY], C2: [C[0] + DX + S.spread * 0.4, C[1] + DY] };
  }
  // Where each thing is drawn on each kind of picture: the flies' cloud, the gas, and where fungus can grow. On a bin or a
  // tumbler, fungus grows only on the compost you can see, never on the wood or the plastic (|C1849).
  function obsPlaces(subject, st) {
    if (subject === 'bale') {
      var K = baleCorners(st), front = function (u, v) { return lerp(lerp(K.A, K.B, u), lerp(K.D, K.C, u), v); },
        top = function (u, v) { return lerp(lerp(K.A2, K.B2, u), lerp(K.A, K.B, u), v); }, side = function (u, v) { return lerp(lerp(K.B, K.B2, u), lerp(K.C, K.C2, u), v); };
      return { flies: [(K.A2[0] + K.B[0]) / 2, K.A2[1] - 22], gasY: (K.A[1] + K.A2[1]) / 2, gasW: K.B[0] - K.A[0], gas: [0.2, 0.42, 0.64, 0.86].map(function (u) { return lerp(lerp(K.A2, K.B2, u), lerp(K.A, K.B, u), 0.5); }),
        spread: [front(0.2, 0.85), front(0.5, 0.9), top(0.3, 0.5), front(0.64, 0.55), top(0.7, 0.4), side(0.4, 0.7), front(0.1, 0.4), front(0.35, 0.6), top(0.5, 0.75), side(0.7, 0.4), front(0.9, 0.3), top(0.15, 0.3)],
        patches: [front(0.3, 0.4), front(0.7, 0.7), top(0.4, 0.5), side(0.5, 0.5), front(0.5, 0.15), top(0.8, 0.3), front(0.12, 0.75), side(0.3, 0.85)], spot: true };
    }
    var mound = function (u, v) { var y = 140 + v * 165, w = 205 * Math.sqrt((y - 124) / 194); return [258 + (2 * u - 1) * w * 0.82, y]; };
    var binTop = function (u, v) { return [125 + u * 345, 104 + v * 34 - Math.sin(u * Math.PI) * 18]; };
    var door = function (u, v) { return [222 + u * 76, 150 + v * 46]; };
    if (subject === 'Bin') return { flies: [290, 60], gasY: 100, gasW: 300, gas: [[200, 100], [290, 85], [380, 95]],
      spread: [binTop(0.2, 0.9), binTop(0.8, 0.8), binTop(0.5, 0.7), binTop(0.35, 0.4), binTop(0.65, 0.3), binTop(0.1, 0.7), binTop(0.9, 0.5), binTop(0.45, 0.2), binTop(0.28, 0.75), binTop(0.72, 0.6), binTop(0.58, 0.9), binTop(0.15, 0.35)],
      patches: [binTop(0.3, 0.6), binTop(0.7, 0.5), binTop(0.5, 0.3), binTop(0.15, 0.8)], small: 0.8, mould: 0.5 };
    if (subject === 'Tumbler') return { flies: [260, 125], gasY: 140, gasW: 140, gas: [[236, 140], [284, 140]],
      spread: [door(0.2, 0.9), door(0.75, 0.85), door(0.5, 0.95), door(0.1, 0.5), door(0.85, 0.45), door(0.4, 0.6), door(0.6, 0.3), door(0.25, 0.25), door(0.9, 0.9), door(0.5, 0.15), door(0.05, 0.85), door(0.7, 0.65)],
      patches: [door(0.3, 0.5), door(0.7, 0.4), door(0.5, 0.8)], small: 0.5, mould: 0.35 };
    return { flies: [255, 100], gasY: 150, gasW: 260, gas: [[200, 150], [255, 130], [315, 145]],
      spread: [mound(0.2, 0.9), mound(0.8, 0.85), mound(0.5, 0.95), mound(0.35, 0.5), mound(0.65, 0.4), mound(0.5, 0.15), mound(0.15, 0.7), mound(0.85, 0.65), mound(0.3, 0.3), mound(0.7, 0.25), mound(0.45, 0.7), mound(0.6, 0.8)],
      patches: [mound(0.3, 0.6), mound(0.7, 0.55), mound(0.5, 0.3), mound(0.2, 0.85), mound(0.8, 0.9), mound(0.5, 0.75)] };
  }
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var obsSeq = 0;
  // Flies: tiny black dots with wings, a few, then a cloud, then a swarm over all of it (|Q1241).
  function fliesSvg(c, step) {
    var r = rng(7 + step * 13), n = [6, 26, 80][step], rx = [85, 150, 245][step], ry = [38, 68, 150][step], dy = [0, 0, 70][step], out = '<g class="bg-ob-flies">';
    for (var i = 0; i < n; i++) {
      var a = r() * Math.PI * 2, d = Math.sqrt(r()), x = c[0] + Math.cos(a) * rx * d, y = c[1] + dy + Math.sin(a) * ry * d, sc = 1.1 + r() * 0.5, tilt = Math.round(r() * 60 - 30);
      out += '<g transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + tilt + ') scale(' + sc.toFixed(2) + ')"><ellipse cx="-3.5" cy="-4" rx="5" ry="3" transform="rotate(-30 -3.5 -4)" fill="#eef4f8" stroke="#5a6470" stroke-width="1"/>' +
        '<ellipse cx="3.5" cy="-4" rx="5" ry="3" transform="rotate(30 3.5 -4)" fill="#eef4f8" stroke="#5a6470" stroke-width="1"/><ellipse cx="0" cy="0" rx="4.6" ry="3.6" fill="#111"/></g>';
    }
    return out + '</g>';
  }
  // A smell: a see-through greenish-yellow gas off the top, wisps, then a cloud, then a cloud spilling down its sides (|C1848).
  function smellSvg(P, step) {
    var id = 'bg-gas-' + (++obsSeq), mx = P.gas.reduce(function (m, p) { return m + p[0]; }, 0) / P.gas.length, sh = '';
    if (step === 0) P.gas.forEach(function (p, i) { sh += '<ellipse cx="' + p[0].toFixed(1) + '" cy="' + (p[1] - 45 - (i % 2) * 12).toFixed(1) + '" rx="17" ry="44" opacity="0.6"/>'; });
    if (step === 1) {
      sh += '<ellipse cx="' + mx.toFixed(1) + '" cy="' + (P.gasY - 20).toFixed(1) + '" rx="' + (P.gasW / 2).toFixed(1) + '" ry="30" opacity="0.4"/>';
      P.gas.forEach(function (p, i) { sh += '<ellipse cx="' + p[0].toFixed(1) + '" cy="' + (p[1] - 60 - (i % 2) * 14).toFixed(1) + '" rx="34" ry="52" opacity="0.48"/>'; });
    }
    if (step === 2) {
      sh += '<ellipse cx="' + mx.toFixed(1) + '" cy="' + (P.gasY - 55).toFixed(1) + '" rx="' + (P.gasW / 2 + 60).toFixed(1) + '" ry="85" opacity="0.5"/>';
      P.gas.forEach(function (p, i) { sh += '<ellipse cx="' + p[0].toFixed(1) + '" cy="' + (p[1] - 95 - (i % 2) * 16).toFixed(1) + '" rx="46" ry="60" opacity="0.5"/>'; });
      sh += '<ellipse cx="' + (mx - P.gasW / 2 - 20).toFixed(1) + '" cy="' + (P.gasY + 70).toFixed(1) + '" rx="32" ry="95" opacity="0.42"/><ellipse cx="' + (mx + P.gasW / 2 + 20).toFixed(1) + '" cy="' + (P.gasY + 70).toFixed(1) + '" rx="32" ry="95" opacity="0.42"/>';
    }
    return '<defs><filter id="' + id + '" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="' + [7, 10, 13][step] + '"/></filter></defs><g class="bg-ob-smell" filter="url(#' + id + ')" fill="#c6d93a">' + sh + '</g>';
  }
  function mushroom(x, y, s) {
    var cx = x, cy = y - s * 1.1, f = function (n) { return n.toFixed(1); };
    return '<path d="M' + f(x) + ' ' + f(y) + 'q' + f(-s * 0.15) + ' ' + f(-s * 0.6) + ' 0 ' + f(-s * 1.1) + '" stroke="#4a2e0d" stroke-width="' + f(s * 0.55) + '" stroke-linecap="round" fill="none"/>' +
      '<path d="M' + f(x) + ' ' + f(y) + 'q' + f(-s * 0.15) + ' ' + f(-s * 0.6) + ' 0 ' + f(-s * 1.1) + '" stroke="#fbf4e6" stroke-width="' + f(s * 0.35) + '" stroke-linecap="round" fill="none"/>' +
      '<path d="M' + f(cx - s) + ' ' + f(cy + s * 0.1) + ' Q' + f(cx) + ' ' + f(cy - s * 1.1) + ' ' + f(cx + s) + ' ' + f(cy + s * 0.1) + ' Z" fill="#f1e3c8" stroke="#4a2e0d" stroke-width="1.6"/>' +
      '<path d="M' + f(cx - s * 0.9) + ' ' + f(cy + s * 0.08) + ' Q' + f(cx) + ' ' + f(cy + s * 0.35) + ' ' + f(cx + s * 0.9) + ' ' + f(cy + s * 0.08) + '" fill="none" stroke="#c9ad86" stroke-width="1.6"/>';
  }
  // Fungus: mushrooms, then more, then covering it with white mould between. On a bale, around where it was tapped (|Q1248).
  function fungusSvg(P, step, at) {
    var n = [3, 7, 12][step], sizes = [22, 17, 15, 20, 14], small = P.small || 1, pts;
    if (at) {
      var r = rng(31), rad = [18, 34, 60][step];
      pts = [at].concat(Array.apply(null, Array(n - 1)).map(function () { var a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad; return [at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d * 0.6]; }));
      if (step === 2) pts = pts.concat(P.spread.slice(0, 6));
    } else pts = P.spread.slice(0, n);
    var out = '<g class="bg-ob-fungus">', id = 'bg-mould-' + (++obsSeq);
    if (step === 2) out += '<defs><filter id="' + id + '" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter></defs><g filter="url(#' + id + ')" fill="#fff" opacity="0.8">' +
      P.patches.map(function (p, i) { return '<ellipse cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" rx="' + ((28 + (i % 3) * 8) * (P.mould || 1)).toFixed(1) + '" ry="' + ((14 + (i % 2) * 6) * (P.mould || 1)).toFixed(1) + '"/>'; }).join('') + '</g>';
    pts.map(function (p, i) { return [p, sizes[i % 5] * small]; }).sort(function (a, b) { return a[0][1] - b[0][1]; }).forEach(function (x) { out += mushroom(x[0][0], x[0][1], x[1]); });
    return out + '</g>';
  }
  // Each thing seen on the latest record, drawn over its picture: flies on top, then the gas, fungus underneath.
  function overlay(subject, st, obs) {
    if (!obs || !obs.length) return '';
    var P = obsPlaces(subject, st), max = function (pic) { return obs.filter(function (x) { return x.picture === pic; }).reduce(function (m, x) { return Math.max(m, x.step); }, -1); }, out = '';
    obs.filter(function (x) { return x.picture === 'fungus'; }).forEach(function (x) {
      out += fungusSvg(P, x.step, P.spot ? sproutAt(st, { face: x.face || 'Front side', along: x.face ? x.along : 0.75, across: x.face ? x.across : 0.85 }) : null);
    });
    if (max('smell') >= 0) out += smellSvg(P, max('smell'));
    if (max('flies') >= 0) out += fliesSvg(P.flies, max('flies'));
    return out;
  }
  // A planting the latest record says is wilting is drawn wilted (your words, Dec 30: "wilting should be an
  // observation by the plant").
  function wiltOf(plantings, obs) {
    var w = {};
    (obs || []).forEach(function (x) { if (x.plant && (observationNamed(x.name) || {}).picture === 'wilting') w[x.plant] = 1; });
    return (plantings || []).map(function (p) { return w[p.id] ? Object.assign({}, p, { wilted: true }) : p; });
  }
  // Its number on the bale, as the plantings list and the face show it.
  function plantNo(b, id) { var i = b ? plantingsOf(b).map(function (p) { return p.id; }).indexOf(id) : -1; return i < 0 ? '' : String(i + 1); }
  function art(st, plantings, obs, feed) {
    plantings = wiltOf(plantings, obs);
    var sprouts = (plantings || []).map(function (p) { return { p: p, q: sproutAt(st, p) }; }).sort(function (u, v) { return u.q[1] - v.q[1]; });
    var T = headroom(sprouts.map(function (x) { return x.q[1] + 2 - plantSize(x.p, st, 36).h * 0.93; }));
    return '<svg class="bg-art" viewBox="0 ' + (-T) + ' 520 ' + (360 + T) + '"' + (T ? ' style="aspect-ratio:520/' + (360 + T) + '"' : '') + ' role="img" aria-label="' + st + ' bale' + (sprouts.length ? ', with ' + sprouts.length + ' planted' : '') + esc(feedWords(feed)) + esc(seenWords((obs || []).filter(function (x) { return x.picture !== 'pellets'; }))) + '"><use href="#bale-' + st + '"></use>' + feedSvg(st, feed) +
      sprouts.map(function (x) { return plantUse(x.p, st, x.q[0], x.q[1] + 2, 36); }).join('') + overlay('bale', st, obs) + '</svg>';
  }

  /* ── Temperature over time (|C1428, |C1430: back to 2-D): outside's daily low to high shaded at the
     back, the greenhouse's over it, and a line for each bale in front. Days with no reading are crossed
     by a muted, dashed line; a mark along the bottom, in the bale's color, shows a day it was fed. ── */

  var chartSeq = 0;
  function chart2d(o) {
    var dayMs = function (d) { return Date.parse(d + 'T12:00:00Z'); };
    var W = 340, H = 210, L = 34, R = 10, T = 10, B = 28;
    var ts = [], vs = [];
    o.bales.forEach(function (b) { b.points.forEach(function (q) { ts.push(q.t); vs.push(q.v); }); });
    if (!ts.length) return '<p class="muted small">' + esc(o.empty) + '</p>';
    var bands = [];
    if (o.outside && o.outside.length) bands.push({ rows: o.outside, name: 'Outside (' + o.place + ')', color: '#8b97ad', cls: 'bg-band is-out' });
    if (o.greenhouse && o.greenhouse.length) bands.push({ rows: o.greenhouse, name: 'Greenhouse', color: '#4d9a63', cls: 'bg-band is-gh' });
    bands.forEach(function (bd) { bd.rows.forEach(function (r) { ts.push(dayMs(r.day)); vs.push(r.lo, r.hi); }); });
    var fc = (o.forecast || []).slice().sort(function (a, c) { return a.day < c.day ? -1 : 1; }), fid = 'bg-fc-' + (++chartSeq);
    fc.forEach(function (r) { ts.push(dayMs(r.day)); vs.push(r.lo, r.hi); });
    var t0 = Math.min.apply(null, ts), t1 = Math.max.apply(null, ts);
    if (t1 - t0 < 86400000) { t0 -= 43200000; t1 += 43200000; }
    var v0 = Math.min.apply(null, vs), v1 = Math.max.apply(null, vs), step = v1 - v0 > 60 ? 20 : 10;
    v0 = Math.floor((v0 - 2) / step) * step; v1 = Math.ceil((v1 + 2) / step) * step;
    var x = function (t) { return (L + (t - t0) / (t1 - t0) * (W - L - R)).toFixed(1); };
    var y = function (v) { return (T + (v1 - v) / (v1 - v0) * (H - T - B)).toFixed(1); };
    var out = '<div class="bg-chart-wrap"><svg class="bg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Temperature over time">';
    // |S12-U10: the forecast in the outside band's color, with dashed pinstripes in a darker shade of it.
    if (fc.length) out += '<defs><pattern id="' + fid + '" width="6" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect width="6" height="8" fill="#8b97ad" fill-opacity="0.24"/><line class="bg-fc-stripe" x1="2" y1="0" x2="2" y2="8" stroke="#5b6680" stroke-width="1.3" stroke-dasharray="3 1"/></pattern></defs>';
    for (var v = v0; v <= v1; v += step) {
      out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="bg-grid-line"/>' +
        '<text x="' + (L - 5) + '" y="' + (+y(v) + 4) + '" text-anchor="end" class="bg-axis">' + v + '°</text>';
    }
    var ticks = [t0];
    for (var w = t0 + 7 * 86400000; w < t1 - 3 * 86400000; w += 7 * 86400000) ticks.push(w);
    ticks.push(t1);
    ticks.forEach(function (t, i) {
      out += '<line x1="' + x(t) + '" x2="' + x(t) + '" y1="' + (H - B) + '" y2="' + (H - B + 4) + '" class="bg-floor-edge"/>' +
        '<text x="' + x(t) + '" y="' + (H - B + 16) + '" text-anchor="' + (i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle') + '" class="bg-axis">' +
        esc(new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })) + '</text>';
    });
    // The bands: runs of days in a row, each shaded from the day's low to its high, with no edge.
    bands.forEach(function (bd) {
      var runs = [], run = [];
      bd.rows.slice().sort(function (a, c) { return a.day < c.day ? -1 : 1; }).forEach(function (r) {
        if (run.length && dayMs(r.day) - dayMs(run[run.length - 1].day) > 86400000) { runs.push(run); run = []; }
        run.push(r);
      });
      if (run.length) runs.push(run);
      runs.forEach(function (rs) {
        var pts = rs.map(function (r) { return x(dayMs(r.day)) + ',' + y(r.hi); }).concat(rs.slice().reverse().map(function (r) { return x(dayMs(r.day)) + ',' + y(r.lo); }));
        out += '<polygon class="' + bd.cls + '" points="' + pts.join(' ') + '" fill="' + bd.color + '" fill-opacity="0.24"/>';
      });
    });
    if (fc.length) {
      // Joined to yesterday's outside low and high, when the band has them, so it reads as one band.
      var before = (o.outside || []).filter(function (r) { return r.day === addDays(fc[0].day, -1); })[0], run = (before ? [before] : []).concat(fc);
      var fpts = run.map(function (r) { return x(dayMs(r.day)) + ',' + y(r.hi); }).concat(run.slice().reverse().map(function (r) { return x(dayMs(r.day)) + ',' + y(r.lo); }));
      out += '<polygon class="bg-band is-fc" points="' + fpts.join(' ') + '" fill="url(#' + fid + ')"/>';
      var half = Math.max(4, (W - L - R) * 86400000 / (t1 - t0) / 2);
      fc.forEach(function (r) {
        var tip = 'Forecast, ' + new Date(dayMs(r.day)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) +
          ': low ' + Math.round(r.lo) + '°F, high ' + Math.round(r.hi) + '°F';
        out += '<rect class="bg-fc-hit" x="' + (+x(dayMs(r.day)) - half).toFixed(1) + '" y="' + T + '" width="' + (2 * half).toFixed(1) + '" height="' + (H - T - B) + '" data-day="' + r.day +
          '" data-tip="' + esc(tip) + '"><title>' + esc(tip) + '</title></rect>';
      });
    }
    o.bales.forEach(function (b, i) {
      var pts = b.points.slice().sort(function (a, c) { return a.t - c.t; });
      for (var j = 1; j < pts.length; j++) {
        var gap = Math.round((dayMs(pts[j].day) - dayMs(pts[j - 1].day)) / 86400000) > 1;
        out += '<line x1="' + x(pts[j - 1].t) + '" y1="' + y(pts[j - 1].v) + '" x2="' + x(pts[j].t) + '" y2="' + y(pts[j].v) + '" stroke="' + b.color + '" stroke-linecap="round"' +
          (gap ? ' class="bg-gap" stroke-width="1.6" stroke-opacity="0.45" stroke-dasharray="3 4"' : ' stroke-width="2.4"') + '/>';
      }
      pts.forEach(function (q) { out += '<circle cx="' + x(q.t) + '" cy="' + y(q.v) + '" r="3" fill="' + b.color + '"/>'; });
      // Fed: along the bottom, each bale's marks a little to one side, so two on one day both show.
      (b.fed || []).forEach(function (d) {
        var cx = +x(dayMs(d)) + (i - (o.bales.length - 1) / 2) * 4, cy = H - B;
        out += '<path class="bg-fed" d="M' + (cx - 4).toFixed(1) + ',' + cy + ' L' + cx.toFixed(1) + ',' + (cy - 7) + ' L' + (cx + 4).toFixed(1) + ',' + cy + ' Z" fill="' + b.color + '" stroke="#fff" stroke-width="0.8"/>';
      });
      // Turned (S12-P19): a pile's turns, a diamond along the bottom, the way Fed is marked.
      (b.turned || []).forEach(function (d) {
        var cx = +x(dayMs(d)) + (i - (o.bales.length - 1) / 2) * 4, cy = H - B;
        out += '<path class="bg-turned" d="M' + cx.toFixed(1) + ',' + (cy - 9) + ' L' + (cx + 4.5).toFixed(1) + ',' + (cy - 4.5) + ' L' + cx.toFixed(1) + ',' + cy + ' L' + (cx - 4.5).toFixed(1) + ',' + (cy - 4.5) + ' Z" fill="' + b.color + '" stroke="#fff" stroke-width="0.8"/>';
      });
    });
    out += '</svg><div class="bg-fc-tip" role="status" hidden></div></div><ul class="bg-key">' + o.bales.map(function (b) { return '<li><span style="background:' + b.color + '"></span>' + esc(b.name) + '</li>'; }).join('') +
      bands.slice().reverse().map(function (bd) { return '<li><span style="background:' + bd.color + ';opacity:0.5"></span>' + esc(bd.name) + ', low to high</li>'; }).join('') +
      (fc.length ? '<li class="bg-key-fc"><svg width="12" height="12" aria-hidden="true"><rect width="12" height="12" rx="3" fill="url(#' + fid + ')"/></svg>Forecast, low to high</li>' : '') +
      (o.bales.some(function (b) { return (b.fed || []).length; }) ? '<li><span class="bg-key-fed">▲</span>Fed</li>' : '') +
      (o.bales.some(function (b) { return (b.turned || []).length; }) ? '<li><span class="bg-key-fed">◆</span>Turned</li>' : '') + '</ul>';
    return out;
  }
  // The graph for a garden's bales (all, or one): with the greenhouse, if it's in one, and outside.
  function tempChart(g, bs, empty) {
    var series = bs.map(function (b) {
      var rows = logOf(b);
      return { name: b.name, color: colorOf(b),
        points: rows.filter(function (r) { return r.temp !== ''; }).map(function (r) { return { day: r.date, t: ms(r.date + 'T' + (r.time || '12:00')), v: r.temp }; }),
        fed: isPile(b) ? [] : rows.filter(function (r) { return FED.test(r.treatment); }).map(function (r) { return r.date; }),
        turned: isPile(b) ? rows.filter(function (r) { return r.turned; }).map(function (r) { return r.date; }) : [] };
    }).filter(function (s) { return s.points.length; });
    var days = [];
    series.forEach(function (s) { s.points.forEach(function (q) { days.push(q.day); }); });
    days.sort();
    var from = days.length ? addDays(days[0], -1) : '', to = days.length ? addDays(days[days.length - 1], 1) : '';
    // |S12-U10: with the forecast, the graph runs to 7 days past today, the outside band carrying on past the bales' lines.
    var fc = days.length ? (state.forecast || []).filter(function (r) { return r.day >= today(); }) : [];
    if (fc.length && fc[fc.length - 1].day > to) to = fc[fc.length - 1].day;
    var within = function (r) { return r.date >= from && r.date <= to; };
    var ghRows = g.greenhouse ? (state.data.greenhouse || []).filter(function (r) { return r.garden === g.id && r.lo !== '' && r.hi !== '' && within(r); }) : [];
    return chart2d({
      bales: series, empty: empty, place: (state.data.settings.weather || {}).place || 'outside',
      greenhouse: ghRows.map(function (r) { return { day: r.date, lo: r.lo, hi: r.hi }; }),
      outside: (state.data.weather || []).filter(within).map(function (r) { return { day: r.date, lo: r.lo, hi: r.hi }; }),
      forecast: fc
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
  // |S12-U10: the forecast low and high for today and the 7 days after, from Open-Meteo, at the place the
  // outside band uses. Asked once a visit and never kept in the Sheet: a forecast changes, and once a day
  // is past, the Weather tab gets what happened. If it can't be reached, the graphs go without it.
  function askForecast() {
    var w = state.data.settings.weather || {};
    if (!w.place || !isFinite(w.lat) || !isFinite(w.lon) || state.forecastAsked) return;
    state.forecastAsked = true;
    var from = today(), to = addDays(from, 7);
    fetch('https://api.open-meteo.com/v1/forecast?latitude=' + w.lat + '&longitude=' + w.lon + '&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit' +
      '&timezone=America%2FChicago&start_date=' + from + '&end_date=' + to).then(function (res) { if (!res.ok) throw new Error('forecast ' + res.status); return res.json(); }).then(function (j) {
      var dl = j && j.daily;
      if (!dl || !dl.time) return;
      state.forecast = dl.time.map(function (day, i) { return { day: day, lo: dl.temperature_2m_min[i], hi: dl.temperature_2m_max[i] }; })
        .filter(function (r) { return r.lo != null && r.hi != null && r.day >= from && r.day <= to; });
      var h = location.hash;
      if (state.forecast.length && (/^#?\/?(garden)?$/.test(h) || /bale\//.test(h))) route();
    }).catch(function (err) { if (window.console) console.warn('The forecast wasn\'t fetched: ' + (err && err.message)); });
  }
  // A tap on a forecast day (or the mouse over it) says its low and high, over the graph.
  function forecastTip(e) {
    var hit = e.target && e.target.closest ? e.target.closest('.bg-fc-hit') : null;
    Array.prototype.forEach.call(document.querySelectorAll('.bg-fc-tip'), function (t) { if (!hit || !t.parentNode.contains(hit)) t.hidden = true; });
    if (!hit) return;
    var wrap = hit.closest('.bg-chart-wrap'), tip = wrap.querySelector('.bg-fc-tip'), r = hit.getBoundingClientRect(), box = wrap.getBoundingClientRect();
    tip.textContent = hit.getAttribute('data-tip');
    tip.hidden = false;
    var left = r.left + r.width / 2 - box.left - tip.offsetWidth / 2;
    tip.style.left = Math.max(0, Math.min(box.width - tip.offsetWidth, left)) + 'px';
  }
  document.addEventListener('mouseover', forecastTip);
  document.addEventListener('click', forecastTip);

  /* ── The calendar for a date cell (|C1426): a month to tap a day in, on a laptop or a phone ── */

  var cal = null;
  function closeCalendar() { if (cal) cal.hidden = true; }
  function drawCalendar() {
    var m = cal._month, first = m + '-01', y = +m.slice(0, 4), mo = +m.slice(5, 7);
    var days = new Date(Date.UTC(y, mo, 0)).getUTCDate(), lead = new Date(Date.parse(first + 'T12:00:00Z')).getUTCDay(), cells = '';
    for (var i = 0; i < lead; i++) cells += '<span></span>';
    for (var d = 1; d <= days; d++) {
      var iso = m + '-' + pad(d);
      cells += '<button type="button" data-day="' + iso + '" class="' + (iso === cal._value ? 'is-picked ' : '') + (iso === today() ? 'is-today' : '') + '">' + d + '</button>';
    }
    cal.innerHTML = '<div class="bg-cal-head"><button type="button" data-month="-1" aria-label="The month before">‹</button><strong>' +
      esc(new Date(Date.parse(first + 'T12:00:00Z')).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })) +
      '</strong><button type="button" data-month="1" aria-label="The month after">›</button></div>' +
      '<div class="bg-cal-week"><span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span></div><div class="bg-cal-days">' + cells + '</div>' +
      '<button type="button" class="link-btn bg-cal-today" data-day="' + today() + '">Today</button>';
  }
  function openCalendar(anchor, value, done) {
    if (!cal) {
      cal = document.createElement('div');
      cal.className = 'bg-cal'; cal.id = 'calendar'; cal.hidden = true;
      cal.setAttribute('role', 'dialog'); cal.setAttribute('aria-label', 'Calendar');
      document.body.appendChild(cal);
      cal.addEventListener('mousedown', function (e) { e.preventDefault(); });   // the cell keeps its place
      cal.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-month')) {
          var m = new Date(Date.UTC(+cal._month.slice(0, 4), +cal._month.slice(5, 7) - 1 + Number(b.getAttribute('data-month')), 1));
          cal._month = m.getUTCFullYear() + '-' + pad(m.getUTCMonth() + 1);
          return drawCalendar();
        }
        closeCalendar();
        cal._done(b.getAttribute('data-day'));
      });
      document.addEventListener('mousedown', function (e) { if (!cal.hidden && !cal.contains(e.target) && e.target !== cal._anchor) closeCalendar(); }, true);
      document.addEventListener('keydown', function (e) { if (!cal.hidden && (e.key === 'Escape' || e.key === 'Tab' || e.key === 'Enter')) closeCalendar(); }, true);
      window.addEventListener('scroll', closeCalendar, true);
    }
    cal._anchor = anchor; cal._done = done; cal._value = value; cal._month = value.slice(0, 7);
    drawCalendar();
    cal.hidden = false;
    var a = anchor.getBoundingClientRect(), w = cal.offsetWidth, h = cal.offsetHeight;
    var top = a.bottom + 4 + h > window.innerHeight && a.top - 4 - h > 0 ? a.top - 4 - h : a.bottom + 4;
    cal.style.top = top + 'px';
    cal.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, a.left)) + 'px';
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

    function input(tr, key) { return tr.querySelector('[data-col="' + key + '"]'); }
    function col(key) { return o.cols.filter(function (c) { return c.key === key; })[0]; }
    function cellHtml(c, v) {
      if (c.options) {
        var opts = c.options();
        return '<td class="' + c.cls + '"><select data-col="' + c.key + '" aria-label="' + esc(c.label) + '"><option value="">' + esc(c.blank || '') + '</option>' +
          opts.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === v ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></td>';
      }
      var touchOnly = TOUCH && (c.wheel || c.calendar);
      return '<td class="' + c.cls + '"><input data-col="' + c.key + '" value="' + esc(c.show(v)) + '" autocomplete="off" spellcheck="' + (c.spell ? 'true' : 'false') + '"' +
        (c.mode ? ' inputmode="' + c.mode + '"' : '') + (touchOnly ? ' readonly inputmode="none"' : '') + ' aria-label="' + esc(c.label) + '">' +
        (c.key === 'treatment' && o.suggest ? '<button type="button" class="bg-use" data-use tabindex="-1" hidden>Use plan</button>' : '') + '</td>';
    }
    function rowHtml(vals, id) {
      if (o.readOnly || o.form) {
        // |C1668: no Edit on a record; a tap opens it, locked (the litter page's lock).
        return '<tr' + (id ? ' data-id="' + esc(id) + '"' : '') + '>' + o.cols.map(function (c) { return '<td class="ro ' + c.cls + '" data-label="' + esc(c.label) + '">' + esc(c.show(vals[c.key])) + '</td>'; }).join('') +
          (o.extra ? '<td class="ro c-extra">' + o.extra(vals) + '</td>' : '') + '<td class="c-st"></td></tr>';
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
      // "Is this a common observation?" under a plain note (S12-U18, |Q1247): its own walk-through, not the record.
      if (e.target.closest('[data-common]') && o.common && tr && tr._r && tr._r.id) { o.common(tr._r.id, rowVals(tr._r.id)); return; }
      // A record of a table entered by form opens with a tap anywhere on it, locked (|C1659, |C1668).
      if (o.form && !o.readOnly && tr && tr._r && tr._r.id) { recForm(o, tr._r.id, rowVals(tr._r.id)); return; }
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
      if (c.calendar) {
        openCalendar(el, c.parse(el.value).v || today(), function (d) { el.value = c.show(d); el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); });
      }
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

    function rowVals(id) { var r = o.rows.filter(function (x) { return x.id === id; })[0]; return r ? r.vals : o.blank(null); }

    return {
      // Draws the table: its rows, and a blank row at the bottom to type in. A table entered by form
      // (|S12-U7) only shows its rows, each with Edit.
      load: function (opts) {
        o = opts;
        table.classList.toggle('is-form', !!o.form);
        if (o.form) {
          // |C1667: each month gets a heading row; the month bar pins it while you scroll its records. Records take turns
          // in two light shades, easy on the eyes (|C1669).
          var html = '', month = '', n = 0;
          o.rows.forEach(function (r) {
            var m = String(r.vals.date || '').slice(0, 7);
            if (m && m !== month) { month = m; html += '<tr class="bg-month-row" data-month="' + esc(m) + '"><td colspan="' + (o.cols.length + 1) + '">' + esc(monthName(m)) + '</td></tr>'; }
            html += rowHtml(r.vals, r.id).replace('<tr', '<tr data-month="' + esc(m) + '" class="' + (n++ % 2 ? 'is-alt' : '') + '"');
          });
          tbody.innerHTML = html;
          var recs = tbody.querySelectorAll('tr[data-id]');
          Array.prototype.forEach.call(recs, function (tr, i) { tr._r = { key: ++keys, id: o.rows[i].id, saved: o.rows[i].vals }; });
          return null;
        }
        tbody.innerHTML = o.rows.map(function (r) { return rowHtml(r.vals, r.id); }).join('');
        Array.prototype.forEach.call(tbody.rows, function (tr, i) { tr._r = { key: ++keys, id: o.rows[i].id, saved: o.rows[i].vals }; });
        if (o.readOnly) return null;
        Array.prototype.forEach.call(tbody.rows, suggest);
        return addBlank(tbody.lastElementChild);
      },
      // A new row, in the form: its date today, not the row above's (|S12-U7).
      add: function () { if (o && o.form && !o.readOnly) recForm(o, '', o.blank(null)); },
      // Puts in line any row still being typed in, as when leaving the table.
      flush: function () { if (o && !o.readOnly && !o.form) Array.prototype.forEach.call(tbody.rows, save); },
      unsaved: function () {
        if (!o || o.readOnly || o.form) return false;
        if (pending.length || sending) return true;
        return Array.prototype.some.call(tbody.rows, function (tr) {
          var got = read(tr);
          return tr._r && !(tr._r.saved ? alike(got.vals, tr._r.saved) : o.empty(got.vals));
        });
      }
    };
  }
  function grid(id) { return state.grids.filter(function (g) { return g.id === id; })[0].grid; }

  /* ── |S12-U7: a record entered in a form, not typed into the table. Add opens it for a new one, its date
     today; Edit opens a saved one, with Remove. It saves when you press Save, the screen dimmed while it
     does (|S0-U40), never on clicking away. The date opens the calendar, and on a phone the temperatures
     open the wheel, as the table's cells did. ── */

  // |C1667: the month bar. While you scroll a month's records past its heading, the month rides in a bar under the
  // top bar; a tap on it goes back up to that month's heading. One for the log screen, its two tables both.
  function monthBar() {
    var bar = $('month-bar');
    if (!bar) return;
    var under = function () {
      return [$('me-bar'), $('view-band')].reduce(function (y, el) { if (!el || el.hidden) return y; var r = el.getBoundingClientRect(); return r.top <= 1 ? Math.max(y, r.bottom) : y; }, 0);
    };
    var heads = [], top = 0;
    // |S12-U17 (Dec 29): ↑ Top, once you've scrolled a screen or more down the log; a tap goes back to its top.
    var toTop = $('to-top');
    // On the log and the Greenhouse log both (|C1826).
    var showTop = function () { if (toTop) toTop.hidden = ($('v-log').hidden && (!$('v-greenhouse') || $('v-greenhouse').hidden)) || window.scrollY < window.innerHeight * 0.9; };
    var update = function () {
      showTop();
      // The log's screen, or the Greenhouse log's (|C1819), whichever is open.
      var screen = !$('v-log').hidden ? 'v-log' : $('v-greenhouse') && !$('v-greenhouse').hidden ? 'v-greenhouse' : '';
      if (!screen) { bar.hidden = true; return; }
      top = under();
      bar.style.top = top + 'px';
      var hit = null;
      heads = Array.prototype.slice.call(document.querySelectorAll('#' + screen + ' tr.bg-month-row'));
      heads.forEach(function (h) {
        var r = h.getBoundingClientRect(), table = h.closest('table'), last = table.tBodies[0].lastElementChild;
        var end = null;
        for (var n = h.nextElementSibling; n && !n.classList.contains('bg-month-row'); n = n.nextElementSibling) end = n;
        if (r.bottom < top + 2 && end && end.getBoundingClientRect().bottom > top + 40) hit = h;
      });
      bar.hidden = !hit;
      if (!hit) return;
      bar._to = hit;
      bar.querySelector('button').textContent = hit.textContent + ' ↑';
    };
    if (!bar._wired) {
      bar._wired = true;
      window.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update);
      if (toTop) toTop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
      bar.querySelector('button').addEventListener('click', function () {
        if (!bar._to) return;
        window.scrollTo({ top: window.scrollY + bar._to.getBoundingClientRect().top - under() - 4, behavior: 'smooth' });
      });
    }
    update();
  }

  var rec = null;
  function recForm(o, id, vals) {
    if (!rec) {
      rec = document.createElement('div');
      rec.className = 'bg-rec'; rec.id = 'rec'; rec.hidden = true;
      rec.innerHTML = '<div class="bg-rec-box" role="dialog" aria-modal="true" aria-labelledby="rec-title"><div class="bg-dialog-head"><h2 id="rec-title"></h2>' +
        '<button class="link-btn" type="button" id="rec-close">Close</button></div><form id="rec-form" novalidate><div id="rec-fields"></div><p class="err" id="rec-err"></p>' +
        '<div class="bg-rec-btns"><button class="btn btn-primary" type="submit" id="rec-save">Save</button><button class="btn btn-secondary" type="button" id="rec-remove">Remove</button></div>' +
        '<button type="button" class="bg-lockbar" id="rec-lock">🔒locked</button></form></div>';
      document.body.appendChild(rec);
      $('rec-close').onclick = function () { rec.hidden = true; closeCalendar(); };
    }
    var field = function (c) { return $('rec-' + c.key); };
    var read = function (mark) {
      var out = { vals: {}, err: '', bad: null };
      o.cols.forEach(function (c) {
        var el = field(c), p = c.parse(el.value);
        if (mark) el.classList.toggle('is-bad', !!p.err);
        if (p.err && !out.err) { out.err = p.err; out.bad = el; }
        out.vals[c.key] = p.err ? '' : p.v;
      });
      return out;
    };
    var plan = function () {
      var t = $('rec-treatment');
      if (!t || !o.suggest) return;
      var text = o.suggest(read().vals), use = $('rec-use');
      t.placeholder = text ? 'Plan: ' + text : '';
      // On the label's line, so showing it moves nothing below: a press on Save never misses.
      use.classList.toggle('is-off', !text || !!t.value.trim());
      use.setAttribute('data-text', text || '');
    };
    $('rec-err').textContent = '';
    $('rec-fields').innerHTML = o.cols.map(function (c) {
      var v = vals[c.key], f = 'rec-' + c.key, html;
      // A box whose answer is fixed here isn't shown: one bale's log, whose records are that bale's (|S12-U17, 2).
      if (c.fixed) return '<input type="hidden" id="' + f + '" value="' + esc(v || '') + '">';
      if (c.options) {
        html = '<select id="' + f + '" class="bg-select"><option value="">' + esc(c.blank || '') + '</option>' + c.options().map(function (x) {
          return '<option value="' + esc(x.id) + '"' + (x.id === v ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>';
      } else if (c.key === 'notes') {
        // Notes is the search for the common observations (S12-U18, |Q1247): the ones that match show under it.
        html = '<textarea id="' + f + '" maxlength="2000" spellcheck="true">' + esc(c.show(v)) + '</textarea>' + (o.obsMatch ? '<div class="bg-obs-suggest" id="rec-obs-suggest"></div>' : '');
      } else if (c.obs) {
        // What was seen on this record: a tag each, above Notes, that can be taken off; fungus on a bale asks where (|Q1248).
        html = '<input type="hidden" id="' + f + '" value="' + esc(JSON.stringify(v || [])) + '"><div class="bg-obs-tags" id="rec-obs-tags"></div>' +
          '<p class="muted small" id="rec-obs-hint">Type in Notes, and the common observations that match show under it.</p><div class="bg-obs-where" id="rec-obs-where" hidden></div>';
      } else if (c.items) {
        // What went into a pile (S12-P19): a row for each thing, what it is, and its weight beside it if it was weighed.
        // The rows are kept in a hidden box, a line for each, as the Sheet has them.
        var its = inLines(v).map(inItem);
        html = '<input type="hidden" id="' + f + '" value="' + esc(v || '') + '"><div class="bg-items" data-items="' + c.key + '">' +
          '<div class="bg-item-head" aria-hidden="true"><span>What</span><span>Weight (lbs)</span><span></span></div>' +
          (its.length ? its : [{ what: '', lbs: null }]).map(itemRow).join('') + '</div>' +
          '<button type="button" class="link-btn bg-item-more" data-more="' + c.key + '">+ Add another</button>';
      } else if (c.clock) {
        // The phone's own time picker, as Date opens a calendar (|S12-U17, 1): a new record starts at the time now; one
        // saved keeps its own, or none. Either can be changed or cleared.
        if (!id && !v) v = nowTime();
        html = '<input type="time" id="' + f + '" value="' + esc(c.show(v)) + '">';
      } else {
        var touchOnly = TOUCH && (c.wheel || c.calendar);
        html = '<input id="' + f + '" value="' + esc(c.show(v)) + '" autocomplete="off" spellcheck="' + (c.spell ? 'true' : 'false') + '"' + (c.mode ? ' inputmode="' + c.mode + '"' : '') +
          (touchOnly ? ' readonly inputmode="none"' : '') + (c.key === 'time' ? ' placeholder="Optional, e.g. 09:30"' : '') + '>';
      }
      return '<div class="ig"' + (c.only ? ' data-only="' + c.key + '"' : '') + '>' + (c.key === 'treatment' && o.suggest ? '<div class="bg-rec-label"><label for="' + f + '">' + esc(c.label) + '</label>' +
        '<button type="button" class="link-btn bg-rec-use is-off" id="rec-use">Use plan</button></div>' : '<label for="' + f + '">' + esc(c.formLabel || c.label) + '</label>') + html + '</div>';
    }).join('');
    // A row of What went in: its rows read back into the hidden box, a line for each ("7.5 lbs vegetable scraps").
    o.cols.forEach(function (c) {
      if (!c.items) return;
      var list = rec.querySelector('[data-items="' + c.key + '"]'), box = field(c);
      var sync = function () {
        box.value = [].map.call(list.querySelectorAll('.bg-item'), function (row) {
          var what = row.querySelector('.bg-item-what').value.trim(), w = row.querySelector('.bg-item-lbs').value.trim();
          return w ? w + ' lbs' + (what ? ' ' + what : '') : what;
        }).filter(Boolean).join('\n');
      };
      list.addEventListener('input', function (e) { e.target.classList.remove('is-bad'); if (/weight/.test($('rec-err').textContent)) $('rec-err').textContent = ''; sync(); });
      list.addEventListener('click', function (e) {
        var x = e.target.closest('.bg-item-x');
        if (!x) return;
        var row = x.closest('.bg-item');
        if (list.querySelectorAll('.bg-item').length > 1) row.parentNode.removeChild(row);
        else { row.querySelector('.bg-item-what').value = ''; row.querySelector('.bg-item-lbs').value = ''; }
        sync();
      });
      rec.querySelector('[data-more="' + c.key + '"]').onclick = function () {
        list.insertAdjacentHTML('beforeend', itemRow({ what: '', lbs: null }));
        list.lastElementChild.querySelector('.bg-item-what').focus();
      };
    });
    // The common observations (S12-U18): Notes is the search; a level tapped adds a tag; fungus on a bale asks where.
    o.cols.forEach(function (c) {
      if (!c.obs) return;
      var box = field(c), tags = $('rec-obs-tags'), sug = $('rec-obs-suggest'), where = $('rec-obs-where'), notes = $('rec-notes'), whereAt = -1, whereFace = 'Front side';
      var list = function () { try { return JSON.parse(box.value || '[]'); } catch (e) { return []; } };
      var baleNow = function () { var b = o.obsBale ? o.obsBale(read().vals) : null; return b && !isPile(b) ? b : null; };
      var picOf = function (name) { return (observationNamed(name) || {}).picture || ''; };
      // Where it is: fungus's spot on a face, or which plant is wilting.
      var whereWords = function (x) { var n = x.plant ? plantNo(baleNow(), x.plant) : ''; return x.face ? ' · ' + esc(x.face.toLowerCase()) : n ? ' · plant ' + n : ''; };
      var drawTags = function () {
        var l = list();
        tags.innerHTML = l.map(function (x, i) {
          // From the last record (|C1872): still there at its level unless Gone is tapped; a level tapped says so.
          if (x.carried) {
            var ob = observationNamed(x.name);
            return '<div class="bg-obs-carry" data-carry="' + i + '"><span class="bg-obs-name">' + esc(x.name) + whereWords(x) + '</span>' +
              '<span class="small">Still there?</span>' + (ob ? ob.levels : [x.level]).map(function (lv) {
                return '<button type="button" class="bg-chip" data-clevel="' + esc(lv) + '" aria-pressed="' + (lv === x.level) + '">' + esc(lv) + '</button>'; }).join('') +
              '<button type="button" class="bg-chip bg-chip-gone" data-gone="' + i + '">Gone</button></div>';
          }
          var placed = picOf(x.name) === 'fungus' || picOf(x.name) === 'wilting';
          return '<span class="bg-obs-tag"><button type="button" class="bg-obs-tag-name"' + (placed ? ' data-where="' + i + '"' : ' tabindex="-1"') + '>' + esc(x.name) + ' · ' + esc(x.level) +
            whereWords(x) + '</button><button type="button" class="bg-obs-x" data-untag="' + i + '" aria-label="Take off ' + esc(x.name) + '">✕</button></span>';
        }).join('');
        $('rec-obs-hint').hidden = !!l.length;
      };
      var drawWhere = function () {
        var l = list(), x = l[whereAt], b = baleNow();
        if (!x || !b) { where.hidden = true; whereAt = -1; return; }
        where.hidden = false;
        if (picOf(x.name) === 'wilting') {
          var ps = plantingsOf(b);
          where.innerHTML = ps.length ? '<p class="small">Which plant is wilting?</p><div class="bg-faces" role="group" aria-label="Which plant">' + ps.map(function (p, n) {
            return '<button type="button" class="choice" data-wplant="' + esc(p.id) + '" aria-pressed="' + (p.id === x.plant) + '">' + (n + 1) + ' · ' + esc(p.what || 'Planting') + '</button>'; }).join('') + '</div>'
            : '<p class="small muted">This bale has no plantings yet: add them on its page, under Plantings.</p>';
          return;
        }
        where.innerHTML = '<p class="small">Where is the fungus? Turn the bale to its face, then tap the spot.</p><div class="bg-faces" role="group" aria-label="Face of the bale">' +
          Object.keys(FACES).map(function (f) { return '<button type="button" class="choice" data-wface="' + f + '" aria-pressed="' + (f === whereFace) + '">' + f + '</button>'; }).join('') + '</div>' +
          '<div class="bg-top bg-top-where' + (/end$/.test(whereFace) ? ' is-end' : '') + '" role="button" tabindex="0" aria-label="The bale\'s ' + whereFace.toLowerCase() + ': tap where the fungus is">' +
          faceSvg(b, whereFace, x.face === whereFace ? { along: x.along, across: x.across } : null) + '</div>';
      };
      var set = function (l) { box.value = JSON.stringify(l); drawTags(); suggest(); };
      // A new record starts with what its bale's last record saw (|C1872): "flies and mushrooms shouldn't be gone
      // unless noted". Picking another bale in the garden's log carries that bale's instead.
      var carriedFor = null;
      var carry = function () {
        if (id) return;
        var b = o.obsBale ? o.obsBale(read().vals) : null;
        if (b === carriedFor) return;
        carriedFor = b;
        var mine = list().filter(function (x) { return !x.carried; }), have = {};
        mine.forEach(function (x) { have[x.name] = 1; });
        var last = b ? logOf(b).slice(-1)[0] : null, ob = pelletsObs();
        // The pellets (S12-U26): asked after a 10-10-10 until they're dissolved, at your last answer; once they are, not asked.
        var carried = (last && last.observed || []).filter(function (x) { return !have[x.name] && !(ob && x.name === ob.name && pelletsGone(x.level)); });
        var ask = pelletsToAsk(b, last && last.observed);
        if (ask && !have[ask.name]) carried.push(ask);
        box.value = JSON.stringify(carried.map(function (x) { return Object.assign({}, x, { carried: true }); }).concat(mine));
      };
      var baleBox = $('rec-bale');
      if (baleBox && baleBox.tagName === 'SELECT') baleBox.addEventListener('change', function () { carry(); whereAt = -1; where.hidden = true; drawTags(); suggest(); });
      var suggest = function () {
        if (!sug) return;
        var have = {}, words = (notes.value.toLowerCase().match(/[a-z]{3,}/g) || []);
        list().forEach(function (x) { have[x.name.toLowerCase()] = 1; });
        var subj = o.obsBale ? o.obsBale(read().vals) : null;
        // A compost pile has no plants to wilt.
        sug.innerHTML = o.obsMatch(words).filter(function (ob) { return !have[ob.name.toLowerCase()] && !(ob.picture === 'wilting' && subj && isPile(subj)); }).map(function (ob) {
          return '<div class="bg-obs-opt"><span class="bg-obs-name">' + esc(ob.name) + '</span>' + ob.levels.map(function (l) {
            return '<button type="button" class="bg-chip" data-obs="' + esc(ob.name) + '" data-level="' + esc(l) + '">' + esc(l) + '</button>'; }).join('') + '</div>';
        }).join('');
      };
      notes.addEventListener('input', suggest);
      if (sug) sug.addEventListener('click', function (e) {
        var t = e.target.closest('[data-obs]');
        if (!t) return;
        var name = t.getAttribute('data-obs'), l = list().filter(function (x) { return x.name !== name; });
        l.push({ name: name, level: t.getAttribute('data-level') });
        set(l);
        if ((picOf(name) === 'fungus' || picOf(name) === 'wilting') && baleNow()) { whereAt = l.length - 1; whereFace = 'Front side'; drawWhere(); }
      });
      tags.addEventListener('click', function (e) {
        var cl = e.target.closest('[data-clevel]'), gone = e.target.closest('[data-gone]');
        if (cl) {
          var at = Number(cl.closest('[data-carry]').getAttribute('data-carry')), lc = list();
          lc[at] = Object.assign({}, lc[at], { level: cl.getAttribute('data-clevel') });
          delete lc[at].carried;
          set(lc); return;
        }
        if (gone) { var lg = list(); lg.splice(Number(gone.getAttribute('data-gone')), 1); set(lg); return; }
        var x = e.target.closest('[data-untag]'), w = e.target.closest('[data-where]');
        if (x) { var l = list(); l.splice(Number(x.getAttribute('data-untag')), 1); whereAt = -1; where.hidden = true; set(l); return; }
        if (w && baleNow()) { whereAt = Number(w.getAttribute('data-where')); whereFace = list()[whereAt].face || 'Front side'; drawWhere(); }
      });
      where.addEventListener('click', function (e) {
        var wp = e.target.closest('[data-wplant]');
        if (wp && whereAt >= 0) {
          var lp = list();
          lp[whereAt] = Object.assign({}, lp[whereAt], { plant: wp.getAttribute('data-wplant') });
          box.value = JSON.stringify(lp); drawTags(); drawWhere(); return;
        }
        var f = e.target.closest('[data-wface]');
        if (f) { whereFace = f.getAttribute('data-wface'); drawWhere(); return; }
        var svg = e.target.closest('svg');
        if (!svg || whereAt < 0) return;
        var at = spotOf(svg, whereFace, e), l = list();
        l[whereAt] = Object.assign({}, l[whereAt], { face: whereFace, along: Math.round(at.along * 100) / 100, across: Math.round(at.across * 100) / 100 });
        box.value = JSON.stringify(l); drawTags(); drawWhere();
      });
      carry(); drawTags(); suggest();
    });
    // A box for some records only (S12-P19): a pile's Turned and What went in show once its record is a pile's.
    var only = function () {
      var now = read().vals;
      o.cols.forEach(function (c) { if (c.only) document.querySelector('#rec-fields [data-only="' + c.key + '"]').hidden = !c.only(now); });
    };
    o.cols.forEach(function (c) {
      var el = field(c);
      if (c.options) { el.addEventListener('change', function () { plan(); only(); }); return; }
      el.addEventListener('input', function () { el.classList.remove('is-bad'); if (c.key === 'treatment') plan(); });
      // As you leave it, a box reads as the table writes it: 12/15 becomes Dec 15.
      if (c.items) return;
      el.addEventListener('blur', function () { var p = c.parse(el.value); el.classList.toggle('is-bad', !!p.err); if (!p.err && c.key !== 'notes') el.value = c.show(p.v); if (c.key === 'date') plan(); });
      if (c.calendar) el.addEventListener('click', function () {
        openCalendar(el, c.parse(el.value).v || today(), function (d) { el.value = c.show(d); el.classList.remove('is-bad'); plan(); });
      });
      if (c.wheel && TOUCH) el.addEventListener('click', function () {
        var now = read().vals, b = o.wheelTitle ? o.wheelTitle(now) : '';
        openWheel(c.parse(el.value).v !== '' ? c.parse(el.value).v : (o.wheelStart ? o.wheelStart(now) : ''), (b ? b + ' · ' : '') + c.label, function (w) {
          if (w !== null) { el.value = c.show(w); el.classList.remove('is-bad'); }
        });
      });
    });
    if ($('rec-use')) $('rec-use').onclick = function () {
      var t = $('rec-treatment'), turned = $('rec-turned');
      t.value = this.getAttribute('data-text');
      // A pile's step to turn it: used, it's turned (S12-P19).
      if (turned && /^turn\b/i.test(t.value) && !document.querySelector('#rec-fields [data-only="turned"]').hidden) turned.value = 'Yes';
      plan(); t.focus();
    };
    plan();
    only();
    // |C1668: a saved record opens locked, as the litter page's Settings do: nothing in it can be changed until
    // the bar at its foot is pressed, "🔒locked" in blue, then "🔓UNLOCKED" in red, with Save and Remove. A new one opens unlocked.
    var lock = function (on) {
      rec.classList.toggle('is-locked', on);
      o.cols.forEach(function (c) { field(c).disabled = on; });
      rec.querySelectorAll('[data-items] input, [data-items] button, [data-more]').forEach(function (el) { el.disabled = on; });
      var bar = $('rec-lock');
      bar.hidden = !id;
      bar.classList.toggle('is-open', !on);
      bar.textContent = on ? '🔒locked' : '🔓UNLOCKED';
      bar.setAttribute('aria-pressed', String(!on));
      $('rec-save').hidden = on;
      $('rec-remove').hidden = on || !id;
      $('rec-title').textContent = id ? (on ? o.formTitle.charAt(0).toUpperCase() + o.formTitle.slice(1) : 'Change ' + o.formTitle) : 'Add ' + o.formTitle;
      if ($('rec-use')) $('rec-use').style.display = on ? 'none' : '';
    };
    $('rec-lock').onclick = function () { lock(!rec.classList.contains('is-locked') ? true : false); if (!rec.classList.contains('is-locked')) { var f = o.cols.filter(function (c) { return !c.options && !c.calendar && !(c.wheel && TOUCH); })[0]; if (f && !TOUCH) field(f).focus(); } };
    lock(!!id);
    $('rec-form').onsubmit = function (e) {
      e.preventDefault();
      var got = read(true), miss = got.err ? null : o.check(got.vals);
      if (got.err || miss) {
        var bad = got.err ? got.bad : $('rec-' + miss.col);
        $('rec-err').textContent = got.err || miss.err;
        bad.classList.add('is-bad');
        bad.focus();
        return;
      }
      var done = cover('Saving…');
      o.saveMany([Object.assign({ key: 'form', id: id || '' }, got.vals)]).then(function (d) {
        done();
        var res = (d.results || [])[0];
        if (res && res.error) { $('rec-err').textContent = res.error; return; }
        o.merge(d);
        rec.hidden = true;
        o.redraw();
        notice(id ? 'Saved.' : 'Added.', true);
      }, function (err) { done(); $('rec-err').textContent = err.message; });
    };
    $('rec-remove').onclick = function () {
      if (!window.confirm('Remove this ' + o.formTitle.replace(/^(a|an) /, '') + '? It stays in the Sheet, marked removed.')) return;
      o.remove(id).then(function () { o.drop(id); rec.hidden = true; o.redraw(); notice('Removed.', true); }, function (err) { $('rec-err').textContent = err.message; });
    };
    rec.hidden = false;
    // Ready to type: the bale, when it isn't picked yet; else the first box that's typed in. A locked record waits.
    var first = o.cols.filter(function (c) { return c.options && !c.nofocus && !vals[c.key]; })[0] ||
      o.cols.filter(function (c) { return !c.options && !c.calendar && c.key !== 'time' && !(c.wheel && TOUCH); })[0];
    if (!TOUCH && first && !id) field(first).focus();
  }

  /* ── Views ── */

  function show(id) {
    panel(false);
    VIEWS.forEach(function (v) { $(v).hidden = v !== id; });
    if ($('to-top')) $('to-top').hidden = true;   // until the log is scrolled a screen down again
    document.body.classList.toggle('is-wide', WIDE.indexOf(id) !== -1);
    if ($('bale-dialog').open && id !== 'v-bale') $('bale-dialog').close();
    closeCalendar();
    window.scrollTo(0, 0);
  }

  // The garden's screens in the menu (|S12-U17, |M2140), once there's a garden (the one looked at, too); the Greenhouse log
  // for one in a greenhouse.
  function menuGarden() {
    $('me-garden').hidden = !gardens().length;
    $('go-greenhouse').hidden = !(gardens().length && garden().greenhouse);
  }

  function route() {
    if (!state.data) return;
    state.grids.forEach(function (g) { g.grid.flush(); });
    var h = location.hash.replace(/^#\/?/, '').split('/');
    menuGarden();
    // No garden yet (|Q1191 (a)): a page to come back to, with Set up my garden for when the bales are home.
    if (h[0] === 'setup') return drawSetup(h[1] === 'new' || !gardens().length);
    if (!gardens().length) return drawNoGarden();
    if (h[0] === 'bale' && bale(h[1])) return drawBale(h[1]);
    if (h[0] === 'log') return drawLog(h[1] && bale(h[1]) ? h[1] : '');
    if (h[0] === 'greenhouse' && garden().greenhouse) return drawGreenhouse();
    if (h[0] === 'plans') return drawPlans();
    if (h[0] === 'plan' && planById(h[1])) return drawPlan(h[1]);
    if (h[0] === 'all') return drawAll();
    if (h[0] === 'hours' && state.data.me && state.data.me.admin) return drawHours();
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
    // A new garden is in a greenhouse for an admin (HABO's own); a workshop gardener's starts outdoors (|Q1187 (a)).
    $('g-greenhouse').checked = g ? g.greenhouse : !!(state.data && state.data.me && state.data.me.admin);
    // A new garden starts blank (|C1576): no bales drawn until rows and bales are typed.
    $('g-rows').value = g ? g.rows : '';
    $('g-cols').value = g ? g.cols : '';
    $('setup-cancel').hidden = !gardens().length;
    $('setup-grid').hidden = !!g;
    $('setup-err').textContent = '';
    drawPreview();
    show('v-setup');
    // From the tour: each box lit in turn, with a line on what it's for (|Q1191 (a)).
    if (state.setupHelp && !g) { state.setupHelp = false; spotStart(SETUP_SPOTS, null); }
  }
  function drawNoGarden() {
    show('v-nogarden');
  }
  function drawPreview() {
    var rv = parseInt($('g-rows').value, 10), cv = parseInt($('g-cols').value, 10);
    if (!(rv > 0) || !(cv > 0)) { $('setup-preview').innerHTML = ''; return; }
    var r = Math.min(12, Math.max(1, rv)), c = Math.min(12, Math.max(1, cv));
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
    var np = pilesIn(bs), nb = bs.length - np;
    $('garden-sub').textContent = [g.place, nb + ' bale' + (nb === 1 ? '' : 's'), np ? np + ' compost pile' + (np === 1 ? '' : 's') : '', g.greenhouse ? 'In a greenhouse' : 'Outdoors'].filter(Boolean).join(' · ');
    $('garden-legend').textContent = np ? 'Tap a bale or a pile to open it.' : 'Tap a bale to open it.';
    var pick = $('garden-pick');
    pick.hidden = gardens().length < 2;
    pick.innerHTML = gardens().map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === g.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('');
    $('diagram').style.gridTemplateColumns = columns(widest(bs));
    $('add-form').hidden = true;
    $('add-open').hidden = false; $('add-pile-open').hidden = false;
    $('diagram').innerHTML = bs.map(function (b) {
      var last = logOf(b).filter(function (r) { return r.temp !== ''; }).slice(-1)[0], t = todayOf(b);
      // Today, under each bale (|M2186): its step from its plan, and ✓ Logged once the log has today's row for it.
      return '<button type="button" class="bg-cell' + (isPile(b) ? ' is-pile' : '') + '" data-bale="' + esc(b.id) + '"' + place(b) + '>' + artOf(b) +
        '<strong>' + esc(b.name) + '</strong>' +
        '<span class="bg-cell-line">' + esc(planLabel(b)) + '</span>' +
        '<span class="bg-cell-line bg-cell-today">' + esc(t.line) + '</span>' +
        (t.logged ? '<span class="bg-cell-logged">✓ Logged</span>' : '') +
        (last ? '<span class="bg-cell-temp">' + esc(last.temp) + '°F · ' + esc(fmtDay(last.date)) + '</span>' : '') +
        '</button>';
    }).join('');
    $('garden-chart').innerHTML = tempChart(g, bs, np ? 'No temperatures yet. Add them in the log to see each bale\'s and pile\'s over time.' : 'No temperatures yet. Add them in the log to see each bale\'s over time.');
    askWeather();
    askForecast();
    var credit = state.data.settings.credit;
    $('credit').textContent = 'The book\'s plans: ' + (credit || 'its At-a-Glance Conditioning Summary Chart') + '. All amounts are per bale. The weather outside: Open-Meteo.';
    show('v-garden');
  }

  function drawBale(id) {
    var b = bale(id), g = gardenOf(b);
    if (state.baleId !== id) { state.face = 'Top'; state.spot = null; $('plant-form').hidden = true; }
    state.baleId = id; state.gardenId = g.id;
    $('bale-art').innerHTML = artOf(b);
    $('bale-name').textContent = b.name;
    // A compost pile (S12-P19): no plantings; what's gone into it in their place.
    var pile = isPile(b);
    $('bale-plant-card').hidden = pile;
    $('pile-in-card').hidden = !pile;
    if (pile) drawWentIn(b);
    var det = pile ? '' : detailsLine(b), seen = seenOn(b);
    // What was seen on its latest record, in words, the ones with no picture of their own too (S12-U18).
    $('bale-seen').hidden = !seen.length;
    $('bale-seen').textContent = seen.length ? 'Seen ' + fmtDay(seen[0].date) + ': ' + seen.map(function (x) {
      return x.name + ', ' + x.level.charAt(0).toLowerCase() + x.level.slice(1) + (x.plant && plantNo(b, x.plant) ? ' (plant ' + plantNo(b, x.plant) + ')' : ''); }).join(' · ') : '';
    $('bale-sub').innerHTML = esc(planLabel(b) + ' · ' + dayLabel(b)) + (det ? '<br><span class="bg-details-line">' + esc(det) + '</span>' : '');
    // Its diagram, for plantings (4).
    if (!pile) drawTop(b);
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
    askForecast();
    ['p-err', 'b-err'].forEach(function (e) { $(e).textContent = ''; });
    show('v-bale');
  }
  // What's gone into a pile, all told (S12-P19): each kind, how many times, and the weights that are there (|M2188).
  function drawWentIn(b) {
    var items = wentInto(b), total = items.reduce(function (m, it) { return m + it.lbs; }, 0), weighed = items.some(function (it) { return it.weighed; });
    $('pile-in').innerHTML = items.map(function (it) {
      return '<li><span><strong>' + esc(it.what) + '</strong><br><span class="muted small">' + it.times + ' time' + (it.times === 1 ? '' : 's') +
        (it.weighed ? ' · ' + fmtLbs(it.lbs) + (it.weighed < it.times ? ' over ' + it.weighed + ' of them' : '') : '') + '</span></span></li>';
    }).join('') || '<li class="muted">Nothing yet. Add it in the log, under What went in.</li>';
    $('pile-in-total').textContent = weighed ? 'Weighed, all told: ' + fmtLbs(total) + '.' : '';
  }
  // This bale, in its pop-up (5). A compost pile (S12-P19) keeps its kind and size in place of a fertilizer and details.
  function fillBaleForm(b) {
    var pile = isPile(b);
    $('bale-dialog-title').textContent = pile ? 'This pile' : 'This bale';
    ['b-fname-wrap', 'b-details-wrap'].forEach(function (id) { $(id).hidden = pile; });
    ['b-pkind-wrap', 'b-size-wrap'].forEach(function (id) { $(id).hidden = !pile; });
    ['field-open', 'fc-open'].forEach(function (id) { $(id).hidden = pile; });
    $('b-start-note').textContent = pile ? 'Its plan\'s day 1: the day you build it.' : 'Its plan\'s day 1, this bale\'s own.';
    $('b-finished-label').textContent = pile ? 'Finished: ready to use' : 'Finished for the season';
    $('b-finished-note').textContent = pile ? 'A finished pile is drawn dark and crumbly. Leave it blank while it\'s cooking.' : 'A finished bale is drawn spent. Leave it blank while the bale is in use.';
    $('b-pkind').value = b.pileKind || 'Open pile';
    $('b-size').value = b.size || '';
    $('b-name').value = b.name;
    // Its plans: a pile's for piles, a bale's for bales.
    $('b-plan').innerHTML = '<option value="">None yet</option>' + plans().filter(function (p) { return (p.for === 'Piles') === pile; }).map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.name) + (p.kind === 'Template' ? ' (template)' : '') + '</option>';
    }).join('');
    $('b-plan').value = planOf(b) ? b.plan : '';
    $('b-fname').value = b.fertilizerName || '';
    $('b-start').value = b.start || '';
    $('b-finished').value = b.finished || '';
    drawDetails(b);
    $('field-form').hidden = true; $('fc-form').hidden = true;
    $('b-err').textContent = '';
  }
  function plantingsOf(b) {
    return state.data.plantings.filter(function (p) { return p.bale === b.id; }).sort(function (x, y) { return x.planted < y.planted ? -1 : x.planted > y.planted ? 1 : 0; });
  }

  // One face of the bale, end to end across the page, in proportion: the top shows the cut ends,
  // the sides and ends show the twine. Its plantings are numbered dots; a dashed ring marks a new tap.
  function drawTop(b) {
    var face = state.face;
    $('bale-top').innerHTML = faceSvg(b, face, state.spot);
    $('bale-top').className = 'bg-top' + (/end$/.test(face) ? ' is-end' : '');
    $('bale-top').setAttribute('aria-label', 'The bale\'s ' + face.toLowerCase() + ': tap where you planted');
    document.querySelectorAll('[data-face]').forEach(function (btn) { btn.setAttribute('aria-pressed', String(btn.getAttribute('data-face') === face)); });
  }
  // One face of a bale, drawn to tap: its plantings, and a dashed ring at the spot tapped. The plantings' and the
  // fungus's "where" both use it (S12-U18, |Q1248: the plantings' pattern).
  function faceSvg(b, face, spot) {
    var W = FACES[face][0], H = FACES[face][1], P = 8, i;
    var fill = { fresh: '#f5d56e', cooking: '#d9ad58', spent: '#7d5c3a' }[stage(b)];
    // Room above the face for a tall plant near its top edge, and its number.
    var T = headroom(plantingsOf(b).filter(function (p) { return p.face === face; }).map(function (p) {
      return P + p.across * (H - 2 * P) + 3 - plantSize(p, stage(b), 34).h * 0.93 - 6;
    }));
    var out = '<svg viewBox="0 ' + (-T) + ' ' + W + ' ' + (H + T) + '" class="bg-top-svg"><rect x="' + P + '" y="' + P + '" width="' + (W - 2 * P) + '" height="' + (H - 2 * P) + '" rx="12" fill="' + fill + '" stroke="#55350f" stroke-width="3"/>';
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
    wiltOf(plantingsOf(b), seenOn(b)).forEach(function (p, n) {
      if (p.face !== face) return;
      var cx = P + p.along * (W - 2 * P), cy = P + p.across * (H - 2 * P);
      // A sprout, standing where it was planted, with its number.
      // Its number at the plant's top right, clear of its leaves.
      var sz = plantSize(p, stage(b), 34), bx = cx + Math.max(13, sz.w * 0.5 + 2), by = cy + 3 - sz.h * 0.93 + 4;
      out += plantUse(p, stage(b), cx, cy + 3, 34) +
        '<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="9" fill="#fff" stroke="#2f6b2f" stroke-width="2"/>' +
        '<text x="' + bx.toFixed(1) + '" y="' + (by + 4).toFixed(1) + '" text-anchor="middle" class="bg-dot-n">' + (n + 1) + '</text>';
    });
    if (spot) {
      var sx = P + spot.along * (W - 2 * P), sy = P + spot.across * (H - 2 * P);
      out += '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="12" fill="none" stroke="#2563eb" stroke-width="3" stroke-dasharray="4 3"/>';
    }
    return out + '</svg>';
  }
  // Where a tap on a face's picture falls, 0 to 1 along it and across it.
  // The picture's own frame counts the room above the face that a tall plant needs.
  function spotOf(svg, face, e) {
    var r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, W = FACES[face][0], H = FACES[face][1];
    var x = vb.x + (e.clientX - r.left) / r.width * vb.width, y = vb.y + (e.clientY - r.top) / r.height * vb.height;
    return { along: Math.min(1, Math.max(0, (x - 8) / (W - 16))), across: Math.min(1, Math.max(0, (y - 8) / (H - 16))) };
  }
  function drawDetails(b) {
    $('b-details').innerHTML = (state.data.fields || []).map(function (f, i) {
      var v = b.details ? b.details[f.name] : '';
      if (f.kind === 'Choice') {
        return '<div class="ig"><label for="bd-' + i + '">' + esc(f.name) + '</label><select id="bd-' + i + '" class="bg-select" data-detail="' + esc(f.name) + '" data-choice>' +
          '<option value="">Not set</option>' + (f.choices || []).map(function (c) { return '<option' + (c === v ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
          '<option value="__add">Add a choice…</option></select></div>';
      }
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
    var d = { name: $('b-name').value, plan: $('b-plan').value, fertilizerName: $('b-fname').value, start: $('b-start').value, finished: $('b-finished').value, details: details };
    if (isPile(bale(state.baleId))) { d.pileKind = $('b-pkind').value; d.size = $('b-size').value; d.fertilizerName = ''; d.details = {}; }
    return d;
  }
  function restoreDraft(d) {
    $('b-name').value = d.name; $('b-plan').value = d.plan; $('b-fname').value = d.fertilizerName; $('b-start').value = d.start; $('b-finished').value = d.finished;
    if (d.pileKind !== undefined) { $('b-pkind').value = d.pileKind; $('b-size').value = d.size; }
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

  // Words a gardener might type for the first three, beside their names and kinds (S12-U18).
  var OBS_WORDS = { flies: ['fly', 'flies', 'insect', 'bug', 'bugs'], ammonia: ['ammonia', 'smell', 'smelly', 'stink', 'stinky', 'odor', 'odour'],
    fungus: ['fungus', 'fungi', 'mushroom', 'mushrooms', 'mold', 'mould', 'moldy', 'mouldy', 'mycelium', 'toadstool'],
    wilting: ['wilt', 'wilts', 'wilted', 'wilting', 'droop', 'drooping', 'droopy', 'limp', 'sagging'] };
  // The common observations a note's words match: a word starting one of theirs, or theirs starting it (|Q1247).
  function obsMatch(words) {
    return observationList().filter(function (ob) {
      var ts = ((ob.name + ' ' + ob.kind).toLowerCase().match(/[a-z]{3,}/g) || []).concat(OBS_WORDS[ob.name.toLowerCase()] || []);
      return words.some(function (w) { return ts.some(function (t) { return t.indexOf(w) === 0 || w.indexOf(t) === 0; }); });
    });
  }
  // Making a plain note a common observation (|Q1247, |Q1251): its name, its kind (one of the list's, or a new one), its levels,
  // two to four, and this record's level. Then it's on everyone's list, and on this record.
  var commonBox = null;
  function commonForm(rid, vals, redraw) {
    if (!commonBox) {
      commonBox = document.createElement('div');
      commonBox.className = 'bg-rec'; commonBox.id = 'obs-new'; commonBox.hidden = true;
      commonBox.innerHTML = '<div class="bg-rec-box" role="dialog" aria-modal="true" aria-labelledby="on-title"><div class="bg-dialog-head"><h2 id="on-title">A common observation</h2>' +
        '<button class="link-btn" type="button" id="on-close">Close</button></div><form id="on-form" novalidate><p class="muted small" id="on-note"></p>' +
        '<div class="ig"><label for="on-name">Its name</label><input id="on-name" maxlength="40" placeholder="e.g. Gnats" autocomplete="off"></div>' +
        '<div class="ig"><label for="on-kind">Its kind</label><select id="on-kind" class="bg-select"></select></div>' +
        '<div class="ig" id="on-newkind-wrap" hidden><label for="on-newkind">The new kind</label><input id="on-newkind" maxlength="30" autocomplete="off"></div>' +
        '<div class="ig"><label for="on-l1">Its levels, two to four, a word or two each</label><div class="bg-on-levels">' +
        ['e.g. A few', 'e.g. Lots', 'Optional', 'Optional'].map(function (ph, i) { return '<input id="on-l' + (i + 1) + '" maxlength="40" placeholder="' + ph + '" autocomplete="off" aria-label="Level ' + (i + 1) + '">'; }).join('') + '</div></div>' +
        '<div class="ig"><label for="on-level">On this record</label><select id="on-level" class="bg-select"></select></div><p class="err" id="on-err"></p>' +
        '<div class="bg-rec-btns"><button class="btn btn-primary" type="submit" id="on-save">Save</button></div></form></div>';
      document.body.appendChild(commonBox);
      $('on-close').onclick = function () { commonBox.hidden = true; };
      $('on-kind').onchange = function () { $('on-newkind-wrap').hidden = this.value !== '__new'; };
      var levelsNow = function () { return [1, 2, 3, 4].map(function (i) { return $('on-l' + i).value.trim(); }).filter(Boolean); };
      commonBox.levelsNow = levelsNow;
      commonBox.querySelector('.bg-on-levels').addEventListener('input', function () {
        var was = $('on-level').value;
        $('on-level').innerHTML = levelsNow().map(function (l) { return '<option' + (l === was ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('');
      });
    }
    var kinds = [];
    observationList().forEach(function (o) { if (o.kind && kinds.indexOf(o.kind) === -1) kinds.push(o.kind); });
    $('on-kind').innerHTML = '<option value="">Choose one…</option>' + kinds.map(function (k) { return '<option>' + esc(k) + '</option>'; }).join('') + '<option value="__new">A new kind…</option>';
    $('on-newkind-wrap').hidden = true; $('on-newkind').value = ''; $('on-name').value = ''; $('on-err').textContent = '';
    [1, 2, 3, 4].forEach(function (i) { $('on-l' + i).value = ''; });
    $('on-level').innerHTML = '';
    $('on-note').textContent = 'Your note: "' + vals.notes + '"';
    $('on-form').onsubmit = function (e) {
      e.preventDefault();
      $('on-err').textContent = '';
      var kind = $('on-kind').value === '__new' ? $('on-newkind').value.trim() : $('on-kind').value, levels = commonBox.levelsNow(), name = $('on-name').value.trim(), level = $('on-level').value;
      if (!name) { $('on-err').textContent = 'Give it a name, like Gnats.'; $('on-name').focus(); return; }
      if (!kind) { $('on-err').textContent = 'Choose its kind, or type a new one.'; return; }
      if (levels.length < 2) { $('on-err').textContent = 'Give it two levels at least, a word or two each.'; $('on-l1').focus(); return; }
      writing('Saving…', 'observationAdd', { name: name, kind: kind, levels: levels }).then(function () {
        var done = cover('Saving…'), row = Object.assign({ key: 'common', id: rid }, vals, { observed: (vals.observed || []).concat([{ name: name, level: level || levels[0] }]) });
        return api('logSaveMany', { rows: [row] }).then(function (d) {
          done();
          var res = (d.results || [])[0];
          if (res && res.error) throw new Error(res.error);
          state.data.log = mergeRows(state.data.log, d.log);
          commonBox.hidden = true; redraw();
          notice(name + ' is a common observation now, and on this record.', true);
        }, function (err) { done(); throw err; });
      }).catch(function (err) { $('on-err').textContent = err.message; });
    };
    commonBox.hidden = false;
    if (!TOUCH) $('on-name').focus();
  }

  // The log: the garden's rows (or one bale's), oldest first, and a blank row at the bottom.
  function drawLog(only) {
    var g = garden(), bs = bales(g), ids = {};
    bs.forEach(function (b) { ids[b.id] = b; });
    if (only && !ids[only]) only = '';
    state.logBale = only;
    $('log-title').textContent = only ? 'The log · ' + ids[only].name : 'The log';
    // Which rows: every bale's, or one bale's (14).
    var piles = pilesIn(bs) > 0;
    $('log-filter').innerHTML = '<button type="button" class="bg-chip" data-go="#/log" aria-pressed="' + !only + '">' + (piles ? 'All' : 'All bales') + '</button>' + bs.map(function (b) {
      return '<button type="button" class="bg-chip" data-go="#/log/' + esc(b.id) + '" aria-pressed="' + (b.id === only) + '"><span style="background:' + colorOf(b) + '"></span>' + esc(b.name) + '</button>';
    }).join('');
    $('log-add').hidden = !!state.viewing;
    $('log-add').onclick = function () { grid('log').add(); };
    // After a save, the log is drawn again where you were on it.
    var redraw = function () { var y = window.scrollY; drawLog(state.logBale); window.scrollTo(0, y); };
    // A garden with compost piles (S12-P19): Turned and What went in, for a pile's records.
    var pileOnly = function (v) { return isPile(ids[v.bale]); };
    var cols = [
        { key: 'date', label: 'Date', cls: 'c-date', carry: true, calendar: true, parse: parseDay, show: fmtCellDay },
        // The phone's own time picker in the form, a new record starting at the time now (|S12-U17, 1).
        { key: 'time', label: 'Time', cls: 'c-time', clock: true, parse: parseClock, show: fmtClock24 },
        { key: 'bale', label: piles ? 'Bale or pile' : 'Bale', cls: 'c-bale', carry: !!only, fixed: !!only, blank: piles ? 'Bale or pile…' : 'Bale…', options: function () { return bales(g).map(function (b) { return { id: b.id, name: b.name }; }); },
          // Shown by its name, the one you know it by, never its id (|C1660).
          parse: function (v) { return { v: v && ids[v] ? v : '' }; }, show: function (v) { return v && ids[v] ? ids[v].name : ''; } },
        { key: 'temp', label: 'Temp °F', cls: 'c-temp', mode: 'decimal', wheel: true, parse: parseTemp, show: showTemp },
        { key: 'treatment', label: 'Treatment', cls: 'c-treat', spell: true, parse: plain, show: String }
      ];
    if (piles) cols.push(
        { key: 'turned', label: 'Turned', cls: 'c-turned', only: pileOnly, nofocus: true, blank: 'No', options: function () { return [{ id: 'Yes', name: 'Yes, turned' }]; },
          parse: function (v) { return { v: v === 'Yes' ? 'Yes' : '' }; }, show: function (v) { return v === 'Yes' ? 'Turned' : ''; } },
        { key: 'wentIn', label: 'What went in', cls: 'c-in', only: pileOnly, items: true,
          parse: function (v) {
            var s = String(v || '').trim();
            return inLines(s).some(function (x) { return /^[\d.]+ lbs$/.test(x); }) ? { err: 'What went in: say what each weight is.' } : { v: s };
          }, show: itemsText });
    // What was seen (S12-U18): a tag each above Notes; Notes is the search.
    cols.push({ key: 'observed', label: 'Seen', formLabel: 'Common observations', cls: 'c-obs', obs: true,
      parse: function (v) {
        try { var l = typeof v === 'string' ? JSON.parse(v || '[]') : (v || []); } catch (e) { return { v: [] }; }
        // A carried one is saved as it stands, without its mark.
        return { v: Array.isArray(l) ? l.map(function (x) { var y = Object.assign({}, x); delete y.carried; return y; }) : [] };
      },
      show: function (v) { return (v || []).map(function (x) { return x.name + ' · ' + x.level; }).join(', '); } });
    cols.push({ key: 'notes', label: 'Notes', cls: 'c-notes', spell: true, parse: plain, show: String });
    $('log-table').tHead.innerHTML = '<tr>' + cols.map(function (c) { return '<th class="' + c.cls + '">' + esc(c.label) + '</th>'; }).join('') +
      '<th class="c-extra"><span class="sr">Common observation</span></th><th class="c-st"><span class="sr">Edit</span></th></tr>';
    var blank = grid('log').load({
      readOnly: !!state.viewing,
      // In one bale's log, a record is that bale's: its form has no Bale box (|S12-U17, 2).
      form: true, formTitle: only ? 'a log record for ' + ids[only].name : 'a log record', redraw: redraw,
      drop: function (id) { state.data.log = state.data.log.filter(function (r) { return r.id !== id; }); },
      cols: cols,
      rows: state.data.log.filter(function (r) { return only ? r.bale === only : ids[r.bale]; }).sort(byWhen).map(function (r) {
        return { id: r.id, vals: { date: r.date, time: r.time, bale: r.bale, temp: r.temp, treatment: r.treatment, notes: r.notes, turned: r.turned ? 'Yes' : '', wentIn: r.wentIn || '', observed: r.observed || [] } };
      }),
      blank: function (prev) { return { date: prev && prev.date ? prev.date : today(), time: '', bale: only || '', temp: '', treatment: '', notes: '', turned: '', wentIn: '', observed: [] }; },
      empty: function (v) { return v.temp === '' && !v.treatment && !v.notes && !v.time && !v.turned && !v.wentIn && !(v.observed || []).length; },
      // The common observations (S12-U18): the ones a note's words match; the record's bale, for fungus's where.
      obsMatch: obsMatch,
      obsBale: function (v) { return v.bale ? ids[v.bale] || null : null; },
      // A plain note gets "Is this a common observation?" under it (|Q1247).
      extra: function (v) { return v.notes && !(v.observed || []).length && !state.viewing ? '<button type="button" class="link-btn bg-common" data-common>Is this a common observation?</button>' : ''; },
      common: function (rid, v) { commonForm(rid, v, redraw); },
      check: function (v) {
        if (!v.date) return { err: 'Each row needs a date.', col: 'date' };
        if (!v.bale) return { err: piles ? 'Which bale or pile? Choose one in Bale or pile.' : 'Which bale? Choose one in Bale.', col: 'bale' };
        var pile = isPile(ids[v.bale]);
        if (v.temp === '' && !v.treatment && !v.notes && !(v.observed || []).length && !(pile && (v.turned || v.wentIn))) {
          return { err: pile ? 'Add a temperature, what went in, a turn or a note.' : 'Add a temperature, a treatment or a note.', col: 'temp' };
        }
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
      saveMany: function (rows) {
        return api('logSaveMany', { rows: rows.map(function (r) { return isPile(ids[r.bale]) ? r : Object.assign({}, r, { turned: '', wentIn: '' }); }) });
      },
      merge: function (d) { state.data.log = mergeRows(state.data.log, d.log); },
      remove: function (id) { return writing('Removing…', 'logRemove', { id: id }); }
    });
    show('v-log');
    monthBar();
    if (!blank) return;
    blank.scrollIntoView({ block: 'nearest' });
    if (!TOUCH) blank.querySelector(only ? '[data-col="time"]' : '[data-col="bale"]').focus();
  }

  // The greenhouse's days (15 (a)), for a garden in one: a screen of its own, from the menu (|S12-U17, |M2140).
  function drawGreenhouse() {
    var g = garden();
    $('gh-add').hidden = !!state.viewing;
    $('gh-add').onclick = function () { grid('gh').add(); };
    var redraw = function () { var y = window.scrollY; drawGreenhouse(); window.scrollTo(0, y); };
    var temp = function (key, label) { return { key: key, label: label, cls: 'c-temp', mode: 'decimal', wheel: true, parse: parseTemp, show: showTemp }; };
    grid('gh').load({
      readOnly: !!state.viewing,
      form: true, formTitle: 'a greenhouse day', redraw: redraw,
      drop: function (id) { state.data.greenhouse = (state.data.greenhouse || []).filter(function (r) { return r.id !== id; }); },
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
      remove: function (id) { return writing('Removing…', 'greenhouseRemove', { id: id }); }
    });
    show('v-greenhouse');
    monthBar();
  }

  // Plans: the templates, and your own.
  function drawPlans() {
    var bs = state.data.bales;
    var item = function (p) {
      var on = bs.filter(function (b) { return b.plan === p.id; }).map(function (b) { return b.name; });
      return '<li><span><strong>' + esc(p.name) + '</strong><br><span class="muted small">' + (p.for === 'Piles' ? 'For compost piles · ' : '') + p.steps.length + ' step' + (p.steps.length === 1 ? '' : 's') +
        (on.length ? ' · ' + esc(on.join(', ')) : '') + '</span></span><button type="button" class="link-btn" data-go="#/plan/' + esc(p.id) + '">Open</button></li>';
    };
    $('plans-templates').innerHTML = plans().filter(function (p) { return p.kind === 'Template'; }).map(item).join('') || '<li class="muted">None.</li>';
    $('plans-mine').innerHTML = plans().filter(function (p) { return p.kind === 'Mine'; }).map(item).join('') ||
      '<li class="muted">None yet. Open a template, and make your own copy.</li>';
    show('v-plans');
  }

  // One plan: its steps by day, a list you scroll, each day its own card in alternating light colors, as the log's records
  // are (|C1841). A template is read only; your own plan's days open with a tap, locked, as the log's do, and Add a step adds one.
  function drawPlan(id) {
    var p = planById(id), mine = p.kind === 'Mine', from = planById(p.from);
    var on = state.data.bales.filter(function (b) { return b.plan === p.id; }).map(function (b) { return b.name; });
    state.planId = id;
    $('plan-name').textContent = p.name;
    var piles = p.for === 'Piles';
    $('plan-sub').textContent = (mine ? 'Your plan' + (piles ? ' for compost piles' : '') + (from ? ', copied from ' + from.name : '')
      : piles ? 'A template for compost piles, from common hot-compost guidance' : 'A template, from the book\'s At-a-Glance Conditioning Summary Chart') +
      '. ' + (on.length ? (piles ? 'Piles on it: ' : 'Bales on it: ') + on.join(', ') + '.' : piles ? 'No pile is on it yet.' : 'No bale is on it yet.');
    $('plan-rename').hidden = !mine;
    $('pl-name').value = p.name; $('pl-err').textContent = '';
    $('plan-help').textContent = mine ? 'Tap a day to open it, and unlock it to change it. Add a step for a new one.'
      : 'A template isn\'t changed here. Make your own copy, below, and change that.';
    $('plan-add').hidden = !mine;
    $('plan-add').onclick = function () { grid('plan').add(); };
    var redraw = function () { var y = window.scrollY; drawPlan(id); window.scrollTo(0, y); };
    $('c-name').value = p.name + ' (my copy)'; $('c-err').textContent = '';
    grid('plan').load({
      readOnly: !mine, form: true, formTitle: 'a step of ' + p.name, redraw: redraw,
      drop: function (sid) { var pl = planById(p.id); if (pl) pl.steps = pl.steps.filter(function (s) { return s.id !== sid; }); },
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
      // A new step: the day after the plan's last.
      blank: function () { var last = p.steps[p.steps.length - 1]; return { day: last ? last.day + 1 : 1, treatment: '', water: '', note: '' }; },
      empty: function (v) { return !v.treatment && !v.water && !v.note; },
      check: function (v) { return v.day === '' ? { err: 'Each step needs its day.', col: 'day' } : null; },
      saveMany: function (steps) { return api('planStepSaveMany', { plan: p.id, steps: steps }); },
      merge: function (d) { var pl = planById(p.id); if (pl) pl.steps = d.steps; },
      remove: function (sid) { return writing('Removing…', 'planStepRemove', { id: sid }); }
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

  /* ── The follow-up survey (S12-P3 round 2): HABO Invoicing makes its link and emails it; it shows here too ── */

  function surveyWords(s) {
    return s.kind === '90-day' ? 'A few questions about the workshop, and what\'s happened since: about two minutes.'
      : 'A few questions about your bale garden since your first planting, and how it\'s going: about two minutes.';
  }
  function drawSurvey() {
    var s = state.data.survey, first = String((state.data.me && state.data.me.label) || '').split(' ')[0];
    $('survey-title').textContent = 'How\'s it going' + (first && !/@/.test(first) ? ', ' + first : '') + '?';
    $('survey-text').textContent = surveyWords(s) + ' It\'s the survey in your email too: answer it once, here or there.';
    $('survey-go').href = s.url;
    show('v-survey');
  }
  function drawSurveyCard() {
    var s = state.data && state.data.survey;
    $('survey-card').hidden = !s;
    if (!s) return;
    $('survey-card-why').textContent = surveyWords(s);
    $('survey-card-go').href = s.url;
  }

  /* ── Volunteer hours (S12-P3 round 2): an admin's ── */

  function hoursWords(h) {
    var whole = Math.floor(h + 1e-9), mins = Math.round((h - whole) * 60);
    return [whole ? whole + ' hour' + (whole === 1 ? '' : 's') : '', mins ? mins + ' minutes' : ''].filter(Boolean).join(' ') || '0 hours';
  }
  function drawHours() {
    show('v-hours');
    $('hours-list').innerHTML = '<p class="muted bg-loading"><span class="bg-spin" aria-hidden="true"></span>Loading the volunteer hours…</p>';
    var done = cover('Loading the volunteer hours…');
    ask('hours').then(function (d) { done(); hoursList(d); }, function (err) { done(); $('hours-list').innerHTML = '<p class="err">' + esc(err.message) + '</p>'; });
  }
  function hoursList(d) {
    var out = '';
    if (!d.counting) {
      out = '<p class="bg-hours-off"><b>Counting is off.</b> Count volunteer hours is No in the Bale Gardener Class Sheet\'s Settings tab: nothing is counted or sent until it\'s Yes.</p>';
    } else if (!d.months.length) {
      out = '<p class="muted">No hours yet: they count once gardeners record something for a bale.</p>';
    }
    if (d.counting) out += d.months.map(function (m) {
      var head = '<h3>' + esc(m.label) + '</h3><p class="small">' + esc(hoursWords(m.hours)) + ' · ' + m.gardeners.length + ' gardener' + (m.gardeners.length === 1 ? '' : 's') + '</p>';
      var status;
      if (m.sent) {
        status = '<p class="bg-sent small">Sent as ' + esc(m.sent.event) + ', ' + esc(fmtTime(m.sent.at)) + ', ' + esc(hoursWords(m.sent.hours)) + '.' +
          (Math.abs(m.sent.hours - m.hours) > 1e-9 ? ' Now ' + esc(hoursWords(m.hours)) + ', with records added or removed since.' : '') + '</p>';
      } else if (!m.ended) {
        status = '<p class="muted small">So far: Approve it once the month is over.</p>';
      } else if (!m.hours) {
        status = '<p class="muted small">No hours to send.</p>';
      } else {
        status = '<button class="btn btn-primary" type="button" data-approve="' + esc(m.month) + '">Approve ' + esc(m.label) + '</button>';
      }
      var people = m.gardeners.map(function (p) {
        return '<details class="bg-gardener"><summary><span>' + esc(p.name) + '</span><span>' + esc(hoursWords(p.hours)) + '</span></summary><ul>' +
          p.days.map(function (x) { return '<li>' + esc(fmtDay(x.date, true)) + ' · ' + x.bales + ' bale' + (x.bales === 1 ? '' : 's') + ' · ' + esc(hoursWords(x.hours)) + '</li>'; }).join('') +
          '</ul></details>';
      }).join('');
      return '<div class="bg-month" data-month="' + esc(m.month) + '">' + head + status + people + '</div>';
    }).join('');
    if (d.counting && d.approveNow) out += '<p class="bg-hours-off small bg-hours-testing"><b>Testing:</b> Approve this month (testing) is Yes in the Bale Gardener Class Sheet\'s Settings tab, so this month can be approved before it\'s over. Set it back to No after.</p>';
    if (d.counting && d.staff.length) out += '<p class="muted small">Left out, as gardens kept by HABO\'s staff (Staff garden: Yes, in the Gardens tab): ' + esc(d.staff.join(', ')) + '.</p>';
    $('hours-list').innerHTML = out;
    Array.prototype.forEach.call($('hours-list').querySelectorAll('[data-approve]'), function (b) {
      b.onclick = function () {
        var m = d.months.filter(function (x) { return x.month === b.dataset.approve; })[0];
        if (!window.confirm('Send ' + m.label + ' to the check-in Sheet as one Volunteer event: ' + hoursWords(m.hours) + ' for ' + m.gardeners.length +
          ' gardener' + (m.gardeners.length === 1 ? '' : 's') + '? It goes once.')) return;
        var done = cover('Sending ' + m.label + '…');
        ask('hoursApprove', { month: m.month }).then(function (r) { done(); hoursList(r); notice(r.done, true); }, function (err) { done(); notice(err.message); });
      };
    });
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
    $('go-greenhouse').onclick = function () { go('#/greenhouse'); };
    $('go-plans').onclick = function () { go('#/plans'); };
    $('go-all').onclick = function () { go('#/all'); };
    $('go-settings').onclick = function () { go('#/setup'); };
    $('go-hours').onclick = function () { panel(false); go('#/hours'); };
    wireMe();
    wireTour();
    $('survey-later').onclick = function () { state.surveyLater = true; route(); };
    $('go-new-garden').onclick = function () { go('#/setup/new'); };
    $('bale-log').onclick = function () { go('#/log/' + state.baleId); };
    $('bale-edit').onclick = function () { fillBaleForm(bale(state.baleId)); $('bale-dialog').showModal(); };
    $('bale-dialog-close').onclick = function () { $('bale-dialog').close(); };
    // Add a bale, or a compost pile (S12-P19), in the same rows: at the end of one, or in a new row.
    var addKind = 'Bale';
    var openAdd = function (kind) {
      addKind = kind;
      var bs = bales(), n = lastRow(bs), opts = '', pile = kind === 'Pile';
      for (var r = 1; r <= n; r++) {
        var inRow = bs.filter(function (b) { return b.row === r; }), np = pilesIn(inRow), nb = inRow.length - np;
        var what = [nb ? nb + ' bale' + (nb === 1 ? '' : 's') : '', np ? np + ' pile' + (np === 1 ? '' : 's') : ''].filter(Boolean).join(', ');
        opts += '<option value="' + r + '">At the end of row ' + r + ' (' + what + ')</option>';
      }
      $('add-row').innerHTML = opts + '<option value="new">In a new row</option>';
      // A pile goes in a row of its own unless you say: compost often stands to one side.
      $('add-row').value = n && !pile ? String(n) : 'new';
      $('add-kind-wrap').hidden = !pile;
      $('add-kind').value = 'Open pile';
      $('add-go').textContent = pile ? 'Add the pile' : 'Add the bale';
      $('add-err').textContent = '';
      $('add-form').hidden = false; $('add-open').hidden = true; $('add-pile-open').hidden = true;
    };
    $('add-open').onclick = function () { openAdd('Bale'); };
    $('add-pile-open').onclick = function () { openAdd('Pile'); };
    $('add-cancel').onclick = function () { $('add-form').hidden = true; $('add-open').hidden = false; $('add-pile-open').hidden = false; };
    $('add-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var row = $('add-row').value, pile = addKind === 'Pile', req = { garden: garden().id, row: row === 'new' ? 'new' : Number(row) };
      if (pile) { req.kind = 'Pile'; req.pileKind = $('add-kind').value; }
      writing(pile ? 'Adding the pile…' : 'Adding the bale…', 'baleAdd', req).then(function (d) {
        var b = bale(d.id);
        drawGarden();
        notice(b.name + ' added to row ' + b.row + '.', true);
      }, function (err) { $('add-err').textContent = err.message; });
    });
    $('field-open').onclick = function () { $('f-name').value = ''; $('f-choices').value = ''; $('f-err').textContent = ''; $('field-form').hidden = false; $('fc-form').hidden = true; $('f-name').focus(); };
    $('field-cancel').onclick = function () { $('field-form').hidden = true; };
    $('f-kind').onchange = function () { $('f-choices-wrap').hidden = this.value !== 'Choice'; };
    // Changing a detail: its kind, and for a list, its choices; what bales already have is kept.
    var fcFill = function () {
      var f = (state.data.fields || []).filter(function (x) { return x.name === $('fc-name').value; })[0];
      if (!f) return;
      $('fc-kind').value = f.kind;
      var inUse = state.data.bales.map(function (x) { return x.details && x.details[f.name]; }).filter(function (v) { return v !== '' && v != null; }).map(String);
      $('fc-choices').value = (f.choices || []).concat(inUse).filter(function (c, i, a) { return a.indexOf(c) === i; }).join(', ');
      $('fc-choices-wrap').hidden = $('fc-kind').value !== 'Choice';
    };
    $('fc-open').onclick = function () {
      $('fc-name').innerHTML = (state.data.fields || []).map(function (f) { return '<option>' + esc(f.name) + '</option>'; }).join('');
      $('fc-err').textContent = ''; fcFill(); $('fc-form').hidden = false; $('field-form').hidden = true;
    };
    $('fc-name').onchange = fcFill;
    $('fc-kind').onchange = function () { $('fc-choices-wrap').hidden = this.value !== 'Choice'; };
    $('fc-cancel').onclick = function () { $('fc-form').hidden = true; };
    $('fc-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var draft = baleDraft(), name = $('fc-name').value;
      writing('Changing the detail…', 'fieldChange', { name: name, kind: $('fc-kind').value, choices: $('fc-choices').value }).then(function () {
        fillBaleForm(bale(state.baleId)); restoreDraft(draft);
        notice(name + ' is changed, for every bale.', true);
      }, function (err) { $('fc-err').textContent = err.message; });
    });
    // A list grows as you go: "Add a choice…" at the bottom of it.
    $('b-details').addEventListener('focusin', function (e) { if (e.target.hasAttribute('data-choice')) e.target._was = e.target.value; });
    $('b-details').addEventListener('change', function (e) {
      var el = e.target;
      if (!el.hasAttribute('data-choice') || el.value !== '__add') return;
      var name = el.getAttribute('data-detail'), choice = (window.prompt('A new choice for ' + name + ':') || '').trim();
      el.value = el._was || '';
      if (!choice) return;
      var draft = baleDraft();
      draft.details[name] = choice;
      writing('Adding ' + choice + '…', 'fieldChoiceAdd', { name: name, choice: choice }).then(function () {
        fillBaleForm(bale(state.baleId)); restoreDraft(draft);
        notice(choice + ' is on the list for ' + name + '.', true);
      }, function (err) { notice(err.message); });
    });
    $('field-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = $('f-name').value.trim();
      if (!name) { $('f-err').textContent = 'Name the detail first.'; return; }
      var draft = baleDraft();
      writing('Adding the detail…', 'fieldAdd', { name: name, kind: $('f-kind').value, choices: $('f-choices').value }).then(function () {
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
      if (!state.setupFor && (!(g.rows > 0) || !(g.cols > 0))) { $('setup-err').textContent = 'Say how many rows of bales, and how many bales in each row.'; return; }
      var before = gardens().map(function (x) { return x.id; });
      writing('Saving…', 'gardenSave', { garden: g }).then(function () {
        var made = gardens().filter(function (x) { return before.indexOf(x.id) === -1; })[0];
        if (made) state.gardenId = made.id;
        notice(made ? 'Your garden is set up.' : 'Saved.', true);
        go('#/garden');
        // Its own garden, once it's made: the look around, if the tour had no garden to show.
        if (made && state.spotAfterSetup) { state.spotAfterSetup = false; setTimeout(function () { spotStart(GARDEN_SPOTS, null); }, 200); }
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
        return writing('Removing…', rm.getAttribute('data-remove'), { id: rm.getAttribute('data-id') }).then(function () {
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
      var at = spotOf(svg, state.face, e);
      pickSpot(at.along, at.across);
    });
    top.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickSpot(0.5, 0.5); } });
    $('p-cancel').onclick = function () { state.spot = null; $('plant-form').hidden = true; drawTop(bale(state.baleId)); };
    $('plant-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('p-err').textContent = '';
      if (!state.spot) { $('p-err').textContent = 'Tap the bale where you planted.'; return; }
      if (!$('p-what').value.trim()) { $('p-err').textContent = 'Say what you planted.'; return; }
      writing('Saving the planting…', 'plantingAdd', { bale: state.baleId, what: $('p-what').value, planted: $('p-day').value, along: state.spot.along, across: state.spot.across, face: state.face, note: $('p-note').value })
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
      writing('Saving…', 'baleSave', { bale: d }).then(function () { $('bale-dialog').close(); notice('Saved.', true); route(); },
        function (err) { $('b-err').textContent = err.message; });
    });

    $('plan-rename').addEventListener('submit', function (e) {
      e.preventDefault();
      $('pl-err').textContent = '';
      writing('Saving…', 'planSave', { id: state.planId, name: $('pl-name').value }).then(function () { notice('Saved.', true); route(); },
        function (err) { $('pl-err').textContent = err.message; });
    });
    $('copy-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('c-err').textContent = '';
      writing('Making the copy…', 'planCopy', { from: state.planId, name: $('c-name').value }).then(function (d) {
        notice('Your copy is made. Change it as you go.', true);
        go('#/plan/' + d.id);
      }, function (err) { $('c-err').textContent = err.message; });
    });
  }

  /* ── Start ── */

  // The page's address: on the public site its own; on the web app's link, the one Apps Script was opened with.
  function params(cb) {
    if (inAppsScript && google.script.url) return google.script.url.getLocation(function (loc) { cb((loc && loc.parameter) || {}); });
    var out = {};
    location.search.replace(/^\?/, '').split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (kv) out[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = decodeURIComponent(i < 0 ? '' : kv.slice(i + 1).replace(/\+/g, ' '));
    });
    cb(out);
  }
  // The survey's link is used once here, then taken off the address, so a reload or a bookmark doesn't carry it.
  function dropPass() {
    try {
      if (inAppsScript && google.script.history) google.script.history.replace(null, {}, '');
      else history.replaceState(null, '', location.pathname + location.hash);
    } catch (e) { /* the address keeps it: harmless */ }
  }

  /* ── Signing in (S12-P3): the after survey's link, or email and a code, as the Litter Class does ── */

  function signedIn(d) {
    state.token = d.token;
    store(TOKEN_KEY, d.token);
    loaded(d.data);
  }
  function loaded(d) {
    state.data = d;
    drawMe();
    drawSurveyCard();
    // The follow-up survey, when it's due: shown first, the next time they sign on (|Q1135), until Later.
    if (d.survey && !state.surveyLater) return drawSurvey();
    route();
    // The first-open tour (|C1466), once for each gardener: Take the tour again, in your bar, shows it any time.
    if (d.me && !d.me.tourSeen && !state.tourShown) { state.tourShown = true; tourStart(); }
  }
  function signedOut(why) {
    state.token = '';
    state.data = null;
    store(TOKEN_KEY, '');
    drawMe();
    showSignIn();
    if (why) notice(why);
  }

  /* ── Your bar (|C1467): as the Litter Class's, your name on every screen; its panel has your details and Sign out ── */

  function drawMe() {
    var me = state.data && state.data.me;
    $('me-bar').hidden = !me;
    if (!me) { panel(false); return; }
    $('me-public').textContent = me.name || me.email;
    $('me-name').textContent = me.name || me.email;
    $('me-email').textContent = me.email;
    $('me-admin').hidden = !me.admin;
    // Every gardener's bales keep the same details (|Q1146 (a)): only admins add one or change its kind.
    $('field-open').hidden = !me.admin;
    $('fc-open').hidden = !me.admin;
  }
  function panel(open) {
    if (!$('me-panel')) return;
    $('me-panel').hidden = !open;
    $('me-toggle').setAttribute('aria-expanded', open ? 'true' : 'false');
    $('me-caret').textContent = open ? '▴' : '▾';
    if (!open) { $('me-form').hidden = true; $('me-view').hidden = false; }
  }
  function wireMe() {
    $('me-toggle').onclick = function () { panel($('me-panel').hidden); };
    $('me-edit').onclick = function () {
      var me = state.data.me;
      $('me-first').value = me.first || '';
      $('me-last').value = me.last || '';
      $('me-err').textContent = '';
      $('me-view').hidden = true;
      $('me-form').hidden = false;
      $('me-first').focus();
    };
    $('me-cancel').onclick = function () { $('me-form').hidden = true; $('me-view').hidden = false; };
    $('me-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('me-err').textContent = '';
      var done = cover('Saving your details…');
      ask('meSave', { first: $('me-first').value, last: $('me-last').value }).then(function (r) {
        done();
        state.data.me = r.me;
        drawMe();
        $('me-form').hidden = true;
        $('me-view').hidden = false;
        notice('Your details are saved.', true);
      }, function (err) { done(); $('me-err').textContent = err.message; });
    });
    $('me-tour').onclick = function () { panel(false); endViewing(); tourStart(); };
    $('ng-setup').onclick = function () { go('#/setup'); };
    $('ng-look').onclick = function () {
      viewTourGarden(function (shown) { if (!shown) notice('HABO hasn\'t picked a garden to show yet.'); });
    };
    document.addEventListener('click', function (e) {
      if (!$('me-panel').hidden && !e.target.closest('#me-bar')) panel(false);
    });
  }

  /* ── The first-open tour (|C1466, round 3): the workshop in a minute, a look around a real garden (|Q1190 (a)), then
        setting up, a box at a time, or Not yet (|Q1191 (a)). DRAFT words, for Jeremy to reword. ── */

  var TOUR = [
    { mark: '🌾', title: 'Welcome to HABO Bale Gardener', text: 'This is your helper for the bale garden you build at home, after the workshop. First, the workshop in a minute; then a look around a real garden.' },
    { mark: '💧', title: '1. Condition your bales', text: 'Before anything is planted, each bale is fed and watered on a set schedule, so it starts to compost inside: day by day, from the book\'s chart (Straw Bale Solutions, page 20). Each bale\'s plan shows what to do today.' },
    { mark: '🌡️', title: '2. Watch it warm, then cool', text: 'As a bale conditions, its inside warms up, then cools again. Take its temperature and record it: the graph shows each bale\'s rise and fall, beside the weather.' },
    { mark: '🌱', title: '3. Plant', text: 'On planting day (day 12 on the book\'s traditional plan, day 17 on its organic one), plant in the top of the bale, or in its sides. Record each planting where you put it: turn the bale to that face, and tap the spot.' },
    { mark: '📓', title: '4. Keep the log', text: 'Water, feed, temperatures and notes, day by day. Each day you record something for a bale also counts as 15 minutes of volunteer time with HABO.' },
    { mark: '🏡', title: 'A real garden', text: 'Next, a look around a real one, with its bales, its records and its plantings. You can look at everything, and change nothing.' }
  ];
  // The look around: a garden's parts, each lit in turn.
  var GARDEN_SPOTS = [
    { el: 'diagram', box: 'card', title: 'The bales', text: 'Each bale, as it stands in the garden, with what it needs today from its plan, and ✓ Logged once today\'s record is in. Tap one to open it: its plan, its temperatures and its plantings.' },
    { el: 'garden-chart', box: 'card', title: 'Temperatures', text: 'Every bale\'s temperatures as they\'re recorded, with the day\'s weather.' },
    { el: 'me-toggle', box: 'self', title: 'The menu', text: 'Tap your name for the garden\'s log, its greenhouse log, its plans, everything recorded and its settings; and for your details, the tour again, and Sign out on this device.' }
  ];
  // Setting up, a box at a time (|Q1191 (a)).
  var SETUP_SPOTS = [
    { el: 'g-name', box: 'field', title: 'Your garden\'s name', text: 'Whatever you call it: Back yard, say, or By the fence.' },
    { el: 'g-place', box: 'field', title: 'Where it is', text: 'If you like: a word or two to know it by. You can leave it blank.' },
    { el: 'g-greenhouse', box: 'row', title: 'In a greenhouse?', text: 'Tick it only if your bales are in a greenhouse: then the log keeps the greenhouse\'s low and high each day.' },
    { el: 'g-rows', box: 'pair', title: 'How your bales stand', text: 'How many rows of bales, and how many bales in each row. They\'re drawn below as you type. You can add bales one at a time later.' },
    { el: 'setup-save', box: 'self', title: 'Save', text: 'Your garden is ready. Each bale then gets its own plan and start date, on its page.' }
  ];

  function tourStart() {
    state.tourStep = 0;
    drawTour();
    var t = $('tour');
    if (!t.open) { try { t.showModal(); } catch (e) { t.setAttribute('open', ''); } }
  }
  function drawTour() {
    var i = state.tourStep, turn = i === 'turn', s = turn ? null : TOUR[i], last = !turn && i === TOUR.length - 1;
    $('tour-mark').textContent = turn ? '🪴' : s.mark;
    $('tour-title').textContent = turn ? 'Your turn' : s.title;
    $('tour-text').textContent = turn ? 'When you have your bales, set up your garden: how many rows, and how many bales in each row. Not yet? Come back whenever you\'re ready: HABO Bale Gardener keeps your place.' : s.text;
    $('tour-dots').innerHTML = turn ? '' : TOUR.map(function (x, j) { return '<span' + (j === i ? ' class="on"' : '') + '></span>'; }).join('');
    $('tour-back').style.visibility = !turn && i ? 'visible' : 'hidden';
    $('tour-next').textContent = turn ? 'Set up my garden' : last ? 'Show me' : 'Next';
    $('tour-alt').hidden = !turn;
    $('tour-skip').hidden = turn;
  }
  function tourSeen() {
    var me = state.data && state.data.me;
    if (!me || me.tourSeen) return;
    me.tourSeen = true;
    if (state.own && state.own.me) state.own.me.tourSeen = true;
    ask('tourDone').then(function () {}, function () {});   // nothing to wait for: it's only remembered
  }
  function closeTour() { var t = $('tour'); if (t.open) t.close(); }
  // Show me: the garden the tour shows, look only; with none picked, the gardener's own.
  function tourShowMe() {
    closeTour();
    tourSeen();
    viewTourGarden(function (shown) {
      if (shown) return spotStart(GARDEN_SPOTS, afterLookAround);
      if (gardens().length) return spotStart(GARDEN_SPOTS, null);
      yourTurn();
    });
  }
  function afterLookAround() {
    endViewing();
    if (!gardens().length) yourTurn();
  }
  function yourTurn() {
    state.tourStep = 'turn';
    drawTour();
    var t = $('tour');
    if (!t.open) { try { t.showModal(); } catch (e) { t.setAttribute('open', ''); } }
  }

  /* ── Looking at the tour's garden (|Q1190 (a)): its records, as its owner keeps them; nothing can be changed ── */

  function viewTourGarden(then) {
    if (state.viewing) return then(true);
    var done = cover('Opening the garden…');
    ask('tourLoad').then(function (d) {
      done();
      if (!d || !d.viewing) return then(false);
      state.own = state.data;
      state.ownGardenId = state.gardenId;
      state.data = d;
      state.viewing = d.viewing;
      state.gardenId = d.viewing.garden;
      document.body.classList.add('is-viewing');
      $('view-band-text').textContent = 'Looking at ' + d.viewing.whose + ' garden, ' + d.viewing.name + ': look only.';
      $('view-band').hidden = false;
      menuGarden();
      drawGarden();
      then(true);
    }, function (err) { done(); notice(err.message); then(false); });
  }
  function endViewing() {
    if (!state.viewing) return;
    spotEnd();
    state.data = state.own;
    state.own = null;
    state.viewing = null;
    state.gardenId = state.ownGardenId || '';
    document.body.classList.remove('is-viewing');
    $('view-band').hidden = true;
    drawMe();
    route();
  }

  /* ── Spotlights: each part lit in turn, with a line on it ── */

  function spotStart(list, after) {
    state.spots = list;
    state.spotAfter = after || null;
    state.tourSpot = 0;
    if (list === GARDEN_SPOTS && $('v-garden').hidden) drawGarden();
    setTimeout(drawSpot, 60);
  }
  function spotTarget(s) {
    var el = $(s.el);
    if (!el) return null;
    if (s.box === 'card') return el.closest('.card') || el;
    if (s.box === 'field') return el.closest('.ig') || el;
    if (s.box === 'row') return el.closest('label') || el;
    if (s.box === 'pair') return el.closest('.row2') || el;
    return el;
  }
  function drawSpot() {
    var s = state.spots[state.tourSpot], target = spotTarget(s);
    if (!target || !target.offsetParent && s.el !== 'me-toggle') return spotEnd(true);
    $('spot').hidden = false;
    $('spot-title').textContent = s.title;
    $('spot-text').textContent = s.text;
    $('spot-next').textContent = state.tourSpot === state.spots.length - 1 ? 'Done' : 'Next';
    target.scrollIntoView({ block: 'center' });
    setTimeout(function () {
      var r = target.getBoundingClientRect(), pad = 6, hole = $('spot-hole'), card = $('spot-card');
      hole.style.left = (r.left - pad) + 'px'; hole.style.top = (r.top - pad) + 'px';
      hole.style.width = (r.width + pad * 2) + 'px'; hole.style.height = (r.height + pad * 2) + 'px';
      var below = r.bottom + 14, h = card.offsetHeight || 160;
      card.style.top = (below + h < window.innerHeight ? below : Math.max(12, r.top - h - 14)) + 'px';
    }, 120);
  }
  function spotEnd(finished) {
    var was = !$('spot').hidden, after = state.spotAfter;
    $('spot').hidden = true;
    state.spotAfter = null;
    if (was && after) after(finished);
  }
  function wireTour() {
    $('tour-next').onclick = function () {
      if (state.tourStep === 'turn') { closeTour(); state.setupHelp = true; return go('#/setup'); }
      if (state.tourStep < TOUR.length - 1) { state.tourStep++; drawTour(); } else tourShowMe();
    };
    $('tour-back').onclick = function () { if (typeof state.tourStep === 'number' && state.tourStep) { state.tourStep--; drawTour(); } };
    $('tour-alt').onclick = function () { closeTour(); go('#/garden'); };
    $('tour-skip').onclick = function () { closeTour(); tourSeen(); };
    $('tour').addEventListener('cancel', function (e) { e.preventDefault(); closeTour(); tourSeen(); });
    $('spot-next').onclick = function () { if (state.tourSpot < state.spots.length - 1) { state.tourSpot++; drawSpot(); } else spotEnd(true); };
    $('spot-skip').onclick = function () { spotEnd(false); };
    $('view-back').onclick = endViewing;
    window.addEventListener('resize', function () { if (!$('spot').hidden) drawSpot(); });
  }
  function showSignIn() {
    $('signin-email').hidden = false;
    $('signin-code').hidden = true;
    $('si-err').textContent = '';
    show('v-signin');
  }
  function sendCode(resend) {
    var err = resend ? $('si-code-err') : $('si-err');
    err.textContent = '';
    var done = cover('Sending the code…');
    return ask('signInStart', { email: resend ? state.email : $('si-email').value }).then(function (d) {
      done();
      if (!resend) state.email = $('si-email').value.trim();
      $('si-sent').textContent = 'We sent a code to ' + d.sentTo + '. It works for ' + d.minutes + ' minutes.';
      $('signin-email').hidden = true;
      $('signin-code').hidden = false;
      $('si-code').value = '';
      $('si-code').focus();
      if (resend) notice('A new code is on its way.', true);
    }, function (e) { done(); err.textContent = e.message; });
  }
  function wireSignIn() {
    $('signin-email').addEventListener('submit', function (e) { e.preventDefault(); sendCode(false); });
    $('si-resend').onclick = function () { sendCode(true); };
    $('si-other').onclick = function () { state.email = ''; showSignIn(); $('si-email').focus(); };
    $('signin-code').addEventListener('submit', function (e) {
      e.preventDefault();
      $('si-code-err').textContent = '';
      var done = cover('Signing in…');
      ask('signInCode', { email: state.email, code: $('si-code').value }).then(function (d) {
        done();
        signedIn(d);
        notice('Signed in.', true);
      }, function (err) { done(); $('si-code-err').textContent = err.message; });
    });
    $('sign-out').onclick = function () {
      if (state.grids.some(function (g) { return g.grid.unsaved(); }) && !window.confirm('Some rows aren\'t saved yet. Sign out anyway?')) return;
      var done = cover('Signing out…'), token = state.token;
      ask('signOut', { token: token }).then(function () { done(); signedOut(); notice('You\'re signed out on this device.', true); },
        function () { done(); signedOut(); });
    };
  }

  function start() {
    injectArt();
    wire();
    wireSignIn();
    $('working-box').addEventListener('cancel', function (e) { e.preventDefault(); });   // Escape doesn't hide a wait
    if (!inAppsScript && !config.API_URL) return show('v-soon');
    state.gardenId = store(GARDEN_KEY) || '';
    state.token = store(TOKEN_KEY) || '';
    params(function (p) {
      var pass = String(p.pass || '').trim();
      if (pass) {
        dropPass();
        // Dec 25 (|C1627): no message on signing in from the email's link, as with the emailed code; signing in shows it.
        return api('passIn', { pass: pass }).then(function (d) {
          signedIn(d);
        }, function (err) {
          if (state.token) { notice(err.message); return loadMine(); }
          showSignIn();
          notice(err.message);
        });
      }
      if (!state.token) return showSignIn();
      loadMine();
    });
  }
  function loadMine() {
    api('sayings').then(function (d) { SAYINGS = (d && d.sayings) || []; }, function () {});
    api('load').then(loaded, function (err) {
      if (err.code === 'signed-out') return;   // signedOut() has shown signing in
      show('v-soon');
      notice(err.message);
    });
  }
  start();
})();
