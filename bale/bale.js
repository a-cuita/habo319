// HABO's Bale Gardener Class (S12-U1): one gardener's bale garden, drawn as a
// diagram of its bales in place of the litter page's map; each bale's plan,
// its steps by day, with the book's two charts as templates to copy (round 3);
// the log, one row for each bale on each day, typed into like a spreadsheet:
// the date, the time if noted, the bale, its temperature, what it got (the
// record) and notes; temperature graphs; plantings at a spot on a bale; notes;
// and everything recorded, newest first.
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

  var state = { data: null, gardenId: '', baleId: '', planId: '', spot: null, face: 'Top', logGrid: null, planGrid: null };
  // Each face of a bale, as drawn to tap: end to end by top to bottom, in proportion (|Q1114 (a)).
  var FACES = { 'Top': [360, 140], 'Front side': [360, 180], 'Back side': [360, 180], 'Left end': [140, 180], 'Right end': [140, 180] };
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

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
  function done(b, day) { return state.data.steps.some(function (s) { return s.bale === b.id && s.day === day; }); }
  function stepText(st) { return [st.treatment, st.water].filter(Boolean).join(' · ') + (st.note ? ' (' + st.note + ')' : ''); }
  function stepsLine(sts) { return sts.map(stepText).join('; '); }
  // The plan's step for a day, as offered in the log's Treatment: "½ cup; water to saturation".
  function offerText(sts) {
    return sts.map(function (st) {
      return [st.treatment, st.water ? st.water.charAt(0).toLowerCase() + st.water.slice(1) : ''].filter(Boolean).join('; ');
    }).join('; ');
  }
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
  // Today's line for a bale, and whether it has a step to tick off.
  function todayOf(b) {
    var d = current(b), sts = d >= 1 ? stepsOn(b, d) : [], pd = plantDay(b);
    if (stage(b) === 'spent') return { line: 'Finished for the season.' };
    if (!planOf(b)) return { line: 'Choose its plan to see its steps.' };
    if (!startOf(b)) return { line: 'Set its start date to see its steps.' };
    if (d < 1) return { line: 'Its plan starts ' + fmtDay(startOf(b), true) + '.' };
    if (sts.length) return { line: 'Day ' + d + ': ' + stepsLine(sts), day: d };
    if (pd && d < pd) return { line: 'Day ' + d + ': waiting to plant, ' + (pd - d) + ' more day' + (pd - d === 1 ? '' : 's') + '.' };
    if (d <= lastDay(b)) return { line: 'Day ' + d + ': nothing in its plan today.' };
    return { line: dayLabel(b) + '.' };
  }
  function tickBtn(b, day, small, disabled) {
    var ok = done(b, day);
    return '<button type="button" class="bg-tick' + (small ? ' small' : '') + '" data-tick="' + esc(b.id) + '" data-day="' + day + '" aria-pressed="' + ok + '"' +
      (disabled ? ' disabled' : '') + '>' + (ok ? (small ? '✓' : '✓ Done') : 'Done') + '</button>';
  }

  /* ── The log: one row for each bale on each day ── */

  function byWhen(x, y) {
    var a = x.date + (x.time || ''), c = y.date + (y.time || '');
    return a < c ? -1 : a > c ? 1 : (x.added < y.added ? -1 : x.added > y.added ? 1 : 0);
  }
  function logOf(b) { return state.data.log.filter(function (r) { return r.bale === b.id; }).sort(byWhen); }
  function recordLine(rs) {
    return rs.map(function (r) {
      return [fmtClock(r.time), r.temp !== '' ? r.temp + '°F' : '', r.treatment, r.notes].filter(Boolean).join(' · ');
    }).join('; ');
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
    if (!all.length) return '<p class="muted small">' + esc(empty || 'No temperatures yet.') + '</p>';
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
    return { name: b.name, color: COLORS[i % COLORS.length], points: logOf(b).filter(function (r) { return r.temp !== ''; })
      .map(function (r) { return { t: ms(r.date + 'T' + (r.time || '12:00')), v: r.temp }; }) };
  }

  /* ── Tables typed into like a spreadsheet: the log, and a plan's steps ──
     Tab moves along a row, Enter and the up and down arrows to the row above or below. A blank row
     waits at the bottom, carrying on from the row above it; typing in it adds another below. Each row
     saves as you leave it, and any cell can be changed later in place. */

  function makeGrid(table) {
    var tbody = table.tBodies[0], o = null;

    function input(tr, key) { return tr.querySelector('[data-col="' + key + '"]'); }
    function col(key) { return o.cols.filter(function (c) { return c.key === key; })[0]; }
    function rowHtml(vals, id) {
      if (o.readOnly) {
        return '<tr>' + o.cols.map(function (c) { return '<td class="ro ' + c.cls + '">' + esc(c.show(vals[c.key])) + '</td>'; }).join('') + '<td class="c-st"></td></tr>';
      }
      return '<tr' + (id ? ' data-id="' + esc(id) + '"' : ' class="is-blank"') + '>' + o.cols.map(function (c) {
        return '<td class="' + c.cls + '"><input data-col="' + c.key + '" value="' + esc(c.show(vals[c.key])) + '" autocomplete="off" spellcheck="' + (c.spell ? 'true' : 'false') + '"' +
          (c.mode ? ' inputmode="' + c.mode + '"' : '') + ' aria-label="' + esc(c.label) + '">' +
          (c.key === 'treatment' && o.suggest ? '<button type="button" class="bg-use" data-use tabindex="-1" hidden>Use plan</button>' : '') + '</td>';
      }).join('') + '<td class="c-st"><span class="bg-st"></span><button type="button" class="link-btn bg-rm" data-rm tabindex="-1"' + (id ? '' : ' hidden') + '>Remove</button></td></tr>';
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
    function same(a, b) { return o.cols.every(function (c) { return String(a[c.key]) === String(b[c.key]); }); }
    function status(tr, msg, kind) {
      var st = tr.querySelector('.bg-st');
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
      tr._r = { id: '', saved: null, saving: false, again: false };
      suggest(tr);
      return tr;
    }
    // A cell, as you leave it: read, and shown the way the table writes it.
    function commit(el) {
      var c = col(el.getAttribute('data-col')), p = c.parse(el.value);
      el.classList.toggle('is-bad', !!p.err);
      if (!p.err) el.value = c.show(p.v);
    }
    function save(tr) {
      var r = tr._r;
      if (!r || o.readOnly || !tr.parentNode) return;
      var got = read(tr, true);
      if (got.err) { status(tr, got.err, 'err'); notice(got.err); r.erred = true; return; }
      if (r.saved && same(got.vals, r.saved)) return;
      if (!r.id && o.empty(got.vals)) { status(tr, ''); return; }
      var miss = o.check(got.vals);
      if (miss) {
        input(tr, miss.col).classList.add('is-bad');
        status(tr, miss.err, 'err'); notice(miss.err); r.erred = true;
        return;
      }
      if (r.saving) { r.again = true; return; }
      r.saving = true;
      status(tr, 'Saving…');
      o.save(r.id, got.vals).then(function (id) {
        r.saving = false; r.id = id; r.saved = got.vals;
        tr.setAttribute('data-id', id); tr.classList.remove('is-blank');
        tr.querySelector('[data-rm]').hidden = false;
        status(tr, '✓ Saved', 'ok');
        if (r.erred) { r.erred = false; $('notice').hidden = true; }   // its error, now fixed
        if (r.again) { r.again = false; save(tr); }
      }, function (err) {
        r.saving = false;
        status(tr, err.message, 'err'); notice(err.message); r.erred = true;
        if (r.again) { r.again = false; save(tr); }
      });
    }
    function move(tr, key, dir) {
      var to = dir > 0 ? tr.nextElementSibling : tr.previousElementSibling;
      if (!to) return;
      var el = input(to, key);
      el.focus(); el.select();
    }
    // A bale fills in as you type its name (or a word of it).
    function complete(el) {
      var typed = el.value, low = typed.toLowerCase(), names = col(el.getAttribute('data-col')).names();
      if (!low || el.selectionStart !== typed.length) return;
      var hit = names.filter(function (n) { return n.toLowerCase().indexOf(low) === 0; })[0];
      if (hit && hit.length > typed.length) { el.value = hit; el.setSelectionRange(typed.length, hit.length); }
    }

    tbody.addEventListener('input', function (e) {
      var el = e.target, tr = el.closest('tr'), key = el.getAttribute('data-col');
      if (!key) return;
      var c = col(key);
      if (c.names && !/^delete/.test(e.inputType || '')) complete(el);
      el.classList.remove('is-bad');
      if (tr.classList.contains('is-blank') && !c.carry && el.value.trim()) { tr.classList.remove('is-blank'); addBlank(tr); }
      status(tr, '');
      if (o.suggest && (key === 'treatment' || key === 'bale' || key === 'date')) suggest(tr);
    });
    tbody.addEventListener('focusout', function (e) {
      var el = e.target, tr = el.closest && el.closest('tr');
      if (!tr || !el.getAttribute('data-col')) return;
      commit(el);
      if (o.suggest) suggest(tr);
      setTimeout(function () { if (!tr.contains(document.activeElement)) save(tr); }, 0);
    });
    tbody.addEventListener('keydown', function (e) {
      var el = e.target, key = el.getAttribute && el.getAttribute('data-col');
      if (!key) return;
      var tr = el.closest('tr');
      if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); commit(el); move(tr, key, 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); commit(el); move(tr, key, -1); }
    });
    tbody.addEventListener('mousedown', function (e) { if (e.target.closest('[data-use]')) e.preventDefault(); });
    tbody.addEventListener('click', function (e) {
      var use = e.target.closest('[data-use]'), rm = e.target.closest('[data-rm]'), tr = e.target.closest('tr');
      if (use) {
        var el = input(tr, 'treatment');
        el.value = use.getAttribute('data-text');
        if (tr.classList.contains('is-blank')) { tr.classList.remove('is-blank'); addBlank(tr); }
        status(tr, ''); suggest(tr);
        el.focus(); el.setSelectionRange(el.value.length, el.value.length);
        return;
      }
      if (rm && tr._r && tr._r.id) {
        if (!window.confirm('Remove this row? It stays in the Sheet, marked removed.')) return;
        o.remove(tr._r.id).then(function () { tr.remove(); notice('Removed.', true); }, function (err) { notice(err.message); });
      }
    });

    return {
      // Draws the table: its rows, and a blank row at the bottom to type in.
      load: function (opts) {
        o = opts;
        tbody.innerHTML = o.rows.map(function (r) { return rowHtml(r.vals, r.id); }).join('');
        Array.prototype.forEach.call(tbody.rows, function (tr, i) { tr._r = { id: o.rows[i].id, saved: o.rows[i].vals, saving: false, again: false }; });
        if (o.readOnly) return null;
        Array.prototype.forEach.call(tbody.rows, suggest);
        return addBlank(tbody.lastElementChild);
      },
      // Saves any row still being typed in, as when leaving the page.
      flush: function () { if (o && !o.readOnly) Array.prototype.forEach.call(tbody.rows, save); },
      unsaved: function () {
        if (!o || o.readOnly) return false;
        return Array.prototype.some.call(tbody.rows, function (tr) {
          var got = read(tr);
          return tr._r && !(tr._r.saved ? same(got.vals, tr._r.saved) : o.empty(got.vals));
        });
      }
    };
  }

  /* ── Views ── */

  function show(id) {
    VIEWS.forEach(function (v) { $(v).hidden = v !== id; });
    document.body.classList.toggle('is-wide', WIDE.indexOf(id) !== -1);
    window.scrollTo(0, 0);
  }

  function route() {
    if (!state.data) return;
    state.logGrid.flush(); state.planGrid.flush();
    var h = location.hash.replace(/^#\/?/, '').split('/');
    if (!gardens().length || h[0] === 'setup') return drawSetup(h[1] === 'new' || !gardens().length);
    if (h[0] === 'bale' && bale(h[1])) return drawBale(h[1]);
    if (h[0] === 'log') return drawLog();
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
    $('garden-sub').textContent = [g.place, bs.length + ' bale' + (bs.length === 1 ? '' : 's')].filter(Boolean).join(' · ');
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
    // Today: each bale's step from its plan, to tick off.
    $('today-list').innerHTML = bs.map(function (b) {
      var t = todayOf(b);
      return '<li><div><strong>' + esc(b.name) + '</strong><span>' + esc(t.line) + '</span></div>' + (t.day ? tickBtn(b, t.day) : '') + '</li>';
    }).join('') || '<li class="muted">No bales yet.</li>';
    $('garden-chart').innerHTML = chart(bs.map(seriesOf), 'No temperatures yet. Add them in the log to see each bale\'s over time.');
    var credit = state.data.settings.credit;
    $('credit').textContent = 'The book\'s plans: ' + (credit || 'its At-a-Glance Conditioning Summary Chart') + '. All amounts are per bale.';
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
    // Plan and record: today's step, then day by day, the plan beside what the log says it got.
    var t = todayOf(b);
    $('cond-today').innerHTML = t.day ? '<div class="bg-step"><span class="bg-step-day">Day ' + t.day + '</span><span>' + esc(stepsLine(stepsOn(b, t.day))) + '</span>' + tickBtn(b, t.day) + '</div>'
      : '<p class="' + (planOf(b) && startOf(b) ? '' : 'muted') + '">' + esc(t.line) + '</p>';
    var d = current(b), s0 = startOf(b), logs = logOf(b), items = '';
    if (s0) {
      var byDay = {}, ns = {};
      logs.forEach(function (r) { var n = dayNum(s0, r.date); (byDay[n] = byDay[n] || []).push(r); ns[n] = 1; });
      (planOf(b) ? planOf(b).steps : []).forEach(function (st) { ns[st.day] = 1; });
      Object.keys(ns).map(Number).sort(function (x, y) { return x - y; }).forEach(function (n) {
        var sts = n >= 1 ? stepsOn(b, n) : [], recs = byDay[n] || [], past = d >= n, ok = sts.length && done(b, n);
        items += '<li class="' + (n === d ? 'is-today ' : '') + (ok ? 'is-done' : past && sts.length && !recs.length ? 'is-missed' : '') + '">' +
          '<span class="bg-day-n">' + (n >= 1 ? n : '–') + '</span><span class="bg-day-what">' +
          (sts.length ? '<span><span class="bg-kind">Plan</span>' + esc(stepsLine(sts)) + '</span>' : '') +
          (recs.length ? '<span><span class="bg-kind">Record</span>' + esc(recordLine(recs)) + '</span>' : '') +
          '<span class="muted small">' + esc(fmtDay(addDays(s0, n - 1), true)) + (n < 1 ? ', before day 1' : '') + '</span></span>' +
          (sts.length ? tickBtn(b, n, true, !past) : '') + '</li>';
      });
    } else {
      items = logs.map(function (r) {
        return '<li><span class="bg-day-n">·</span><span class="bg-day-what"><span><span class="bg-kind">Record</span>' + esc(recordLine([r])) + '</span>' +
          '<span class="muted small">' + esc(fmtDay(r.date, true)) + '</span></span></li>';
      }).join('');
    }
    $('cond-days').innerHTML = items;
    // Temperature
    $('bale-chart').innerHTML = chart([seriesOf(b, 0)], 'No temperatures yet. Add them in the log.');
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
    $('b-plan').innerHTML = '<option value="">None yet</option>' + plans().map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.name) + (p.kind === 'Template' ? ' (template)' : '') + '</option>';
    }).join('');
    $('b-plan').value = planOf(b) ? b.plan : '';
    $('b-fname').value = b.fertilizerName || '';
    $('b-start').value = b.start || '';
    $('b-finished').value = b.finished || '';
    drawDetails(b);
    $('field-form').hidden = true;
    ['p-err', 'n-err', 'b-err'].forEach(function (e) { $(e).textContent = ''; });
    show('v-bale');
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

  // The log: the garden's rows, oldest first, and a blank row at the bottom carrying the last date.
  function drawLog() {
    var g = garden(), bs = bales(g), ids = {};
    bs.forEach(function (b) { ids[b.id] = b; });
    var names = function () { return bales(g).map(function (b) { return b.name; }); };
    var blank = state.logGrid.load({
      cols: [
        { key: 'date', label: 'Date', cls: 'c-date', carry: true, parse: parseDay, show: fmtCellDay },
        { key: 'time', label: 'Time', cls: 'c-time', parse: parseClock, show: fmtClock },
        { key: 'bale', label: 'Bale', cls: 'c-bale', names: names, show: function (id) { var b = id && bale(id); return b ? b.name : ''; },
          parse: function (s) {
            var t = String(s || '').trim().toLowerCase(), bs2 = bales(g);
            if (!t) return { v: '' };
            var hit = bs2.filter(function (b) { return b.name.toLowerCase() === t; });
            if (!hit.length) hit = bs2.filter(function (b) { return b.name.toLowerCase().indexOf(t) === 0; });
            if (!hit.length) hit = bs2.filter(function (b) { return b.name.toLowerCase().split(/\s+/).some(function (w) { return w.indexOf(t) === 0; }); });
            if (hit.length === 1) return { v: hit[0].id };
            return { err: hit.length ? 'Which bale? More than one fits "' + s.trim() + '".' : 'No bale here is named "' + s.trim() + '".' };
          } },
        { key: 'temp', label: 'Temperature °F', cls: 'c-temp', mode: 'decimal', parse: parseTemp, show: function (v) { return v === '' || v == null ? '' : String(v); } },
        { key: 'treatment', label: 'Treatment', cls: 'c-treat', spell: true, parse: function (s) { return { v: String(s || '').trim() }; }, show: String },
        { key: 'notes', label: 'Notes', cls: 'c-notes', spell: true, parse: function (s) { return { v: String(s || '').trim() }; }, show: String }
      ],
      rows: state.data.log.filter(function (r) { return ids[r.bale]; }).sort(byWhen).map(function (r) {
        return { id: r.id, vals: { date: r.date, time: r.time, bale: r.bale, temp: r.temp, treatment: r.treatment, notes: r.notes } };
      }),
      blank: function (prev) { return { date: prev && prev.date ? prev.date : today(), time: '', bale: '', temp: '', treatment: '', notes: '' }; },
      empty: function (v) { return !v.bale && v.temp === '' && !v.treatment && !v.notes && !v.time; },
      check: function (v) {
        if (!v.date) return { err: 'Each row needs a date.', col: 'date' };
        if (!v.bale) return { err: 'Which bale? Type its name.', col: 'bale' };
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
      save: function (id, v) {
        return write('logSave', { row: { id: id, date: v.date, time: v.time, bale: v.bale, temp: v.temp, treatment: v.treatment, notes: v.notes } })
          .then(function (d) { return d.id; });
      },
      remove: function (id) { return write('logRemove', { id: id }); }
    });
    show('v-log');
    blank.scrollIntoView({ block: 'nearest' });
    if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) blank.querySelector('[data-col="bale"]').focus();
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
    $('plan-help').textContent = mine ? 'Change any cell; each row saves as you leave it. A new step goes in the blank row at the bottom.'
      : 'A template isn\'t changed here. Make your own copy, below, and change that.';
    $('c-name').value = p.name + ' (my copy)'; $('c-err').textContent = '';
    var text = function (s) { return { v: String(s || '').trim() }; };
    state.planGrid.load({
      readOnly: !mine,
      cols: [
        { key: 'day', label: 'Day', cls: 'c-day', carry: true, mode: 'numeric', show: function (v) { return v === '' || v == null ? '' : String(v); },
          parse: function (s) {
            s = String(s || '').trim();
            if (!s) return { v: '' };
            var n = Number(s);
            return Math.floor(n) === n && n >= 1 && n <= 365 ? { v: n } : { err: 'Day? A whole number, like 3.' };
          } },
        { key: 'treatment', label: 'Treatment', cls: 'c-treat', spell: true, parse: text, show: String },
        { key: 'water', label: 'Water', cls: 'c-water', spell: true, parse: text, show: String },
        { key: 'note', label: 'Note', cls: 'c-notes', spell: true, parse: text, show: String }
      ],
      rows: p.steps.map(function (st) { return { id: st.id, vals: { day: st.day, treatment: st.treatment, water: st.water, note: st.note } }; }),
      blank: function (prev) { return { day: prev && prev.day ? prev.day + 1 : 1, treatment: '', water: '', note: '' }; },
      empty: function (v) { return !v.treatment && !v.water && !v.note; },
      check: function (v) { return v.day === '' ? { err: 'Each step needs its day.', col: 'day' } : null; },
      save: function (sid, v) {
        return write('planStepSave', { plan: p.id, step: { id: sid, day: v.day, treatment: v.treatment, water: v.water, note: v.note } }).then(function (d) { return d.id; });
      },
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
    state.data.plantings.forEach(function (p) { if (ids[p.bale]) items.push({ at: p.planted, text: ids[p.bale].name + ': planted ' + p.what + ' (' + p.face.toLowerCase() + ')' + (p.note ? ' · ' + p.note : ''), kind: 'Planting', remove: 'plantingRemove', id: p.id }); });
    state.data.notes.forEach(function (x) { if (x.garden === g.id) items.push({ at: x.at, text: (ids[x.bale] ? ids[x.bale].name + ': ' : '') + x.text, kind: 'Note', remove: 'noteRemove', id: x.id }); });
    state.data.steps.forEach(function (s) {
      var b = ids[s.bale];
      if (!b || !startOf(b)) return;
      var sts = stepsOn(b, s.day);
      items.push({ at: addDays(startOf(b), s.day - 1), text: b.name + ': day ' + s.day + ' done' + (sts.length ? ' (' + stepsLine(sts) + ')' : ''), kind: 'Plan' });
    });
    items.sort(function (x, y) { return x.at < y.at ? 1 : x.at > y.at ? -1 : 0; });
    $('all-list').innerHTML = items.map(function (it) {
      return '<li><span><span class="bg-kind">' + esc(it.kind) + '</span> ' + esc(it.text) + '<br><span class="muted small">' + esc(fmtTime(it.at)) + '</span></span>' +
        (it.remove ? '<button type="button" class="link-btn" data-remove="' + it.remove + '" data-id="' + esc(it.id) + '">Remove</button>' : '') + '</li>';
    }).join('') || '<li class="muted">Nothing recorded yet.</li>';
    show('v-all');
  }

  /* ── What you press ── */

  function wire() {
    state.logGrid = makeGrid($('log-table'));
    state.planGrid = makeGrid($('plan-table'));
    window.addEventListener('hashchange', route);
    window.addEventListener('beforeunload', function (e) {
      if (state.logGrid.unsaved() || state.planGrid.unsaved()) { e.preventDefault(); e.returnValue = ''; }
    });
    document.querySelectorAll('[data-back]').forEach(function (btn) { btn.addEventListener('click', function () { go('#/garden'); }); });
    $('go-log').onclick = function () { go('#/log'); };
    $('go-plans').onclick = function () { go('#/plans'); };
    $('go-all').onclick = function () { go('#/all'); };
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
      var g = { id: state.setupFor || '', name: $('g-name').value, place: $('g-place').value, rows: Number($('g-rows').value), cols: Number($('g-cols').value) };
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
