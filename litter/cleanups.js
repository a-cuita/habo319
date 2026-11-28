/**
 * Team mode (S6-P27, |Q667, |M962, |Q721 (a), |M1002): Cleanups in the top
 * panel. In Admin Mode, an admin makes one: its name, day and times, until
 * when teams can register, and its segments, tapped on a map. Players see
 * the upcoming ones; open one for its map, its teams, Register a team (its
 * name and its leader, or two, by handle; |S6-U47) and Join a team, or Place me. A leader taps
 * a member, then a segment, to assign them. On the day, the main page shows
 * your segment with Check in (your segment's members, all ticked; untick who
 * isn't there), then Check out with the team's pounds. After: pounds by
 * segment and team, and each member's hours.
 */
window.LitterCleanups = function (app) {
  var $ = app.$, G = window.LitterGeo;
  var data = null, openId = '', editing = null, picked = [], pick = '';
  var maps = {}, layers = {};

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function day(s) { return s ? new Date(s + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
  function time(hm) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(hm || '');
    if (!m) return hm || '';
    var h = Number(m[1]);
    return (h % 12 || 12) + ':' + m[2] + ' ' + (h < 12 ? 'AM' : 'PM');
  }
  function when(c) { return day(c.day) + ', ' + time(c.starts) + ' to ' + time(c.ends); }
  function clock(ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  // Admin Mode on, for a Builder or above: making cleanups shows.
  function admin() { var a = app.me && app.me(); return !!(a && a.rank && $('cl-sim').checked && data && data.admin); }
  function seg(id) { return ((data && data.segments) || []).filter(function (g) { return g.id === id; })[0] || null; }
  function segName(id) { var g = seg(id); return g ? g.name : id; }
  function failed(err, box) {
    if (err.code === 'signed-out') return app.signedOut();
    $(box).textContent = err.message;
  }
  function load() { return app.api('cleanupsLoad', { token: app.myToken() }).then(function (d) { data = d; return d; }); }
  // A request; `after` runs only when it worked (busy shows the error otherwise).
  function send(action, body, btn, errBox, after) {
    $(errBox).textContent = '';
    return app.busy(btn, errBox, function () {
      return app.api(action, Object.assign({ token: app.myToken() }, body)).then(function (d) {
        data = d;
        if (after) after(d);
        if (!$('v-cleanups').hidden) draw();
        today(d);
      });
    });
  }

  /* ── A map of segments ── */

  function drawMap(key, boxId, ids, style, onTap) {
    if (!window.L) return;
    if (!maps[key]) {
      maps[key] = L.map(boxId, { zoomControl: true, attributionControl: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(maps[key]);
      layers[key] = [];
    }
    var m = maps[key];
    layers[key].forEach(function (l) { m.removeLayer(l); });
    layers[key] = [];
    var all = [];
    ids.forEach(function (id) {
      var g = seg(id);
      if (!g) return;
      var pts = g.squares.map(function (x) { var p = G.cellCenter(x); return [p.lat, p.lon]; });
      all = all.concat(pts);
      var s = style(g);
      var shape = g.kind === 'Field' && g.outline && g.outline.length > 2
        ? L.polygon(g.outline, { color: s.color, weight: s.on ? 5 : 3, fillOpacity: s.on ? 0.35 : 0.12 })
        : L.polyline(pts, { color: s.color, weight: s.on ? 10 : 7, opacity: s.on ? 0.9 : 0.55 });
      shape.bindTooltip(g.name);
      if (onTap) shape.on('click', function () { onTap(g.id); });
      shape.addTo(m);
      layers[key].push(shape);
    });
    // Fitted to its segments when they change or it's opened anew; a tap keeps your zoom and where you are (|C1270).
    var sig = ids.join(',');
    setTimeout(function () {
      m.invalidateSize();
      if (m._ltFit === sig) return;
      m._ltFit = sig;
      if (all.length) m.fitBounds(all, { padding: [16, 16], maxZoom: 17 });
      else m.setView([32.3668, -86.3000], 13);
    }, 0);
  }
  function refit(key) { if (maps[key]) maps[key]._ltFit = ''; }
  var shownOne = '';

  /* ── The list ── */

  function open() {
    if (app.closePanel) app.closePanel();
    openId = '';
    app.show('v-cleanups');
    $('cu-note').textContent = 'Loading…';
    $('cu-list').textContent = '';
    $('cu-one').hidden = true;
    $('cu-form').hidden = true;
    return load().then(draw, function (err) { failed(err, 'cu-note'); });
  }
  function draw() {
    if (!data) return;
    $('cu-new').hidden = !admin();
    if (openId) return drawOne();
    shownOne = '';
    $('cu-one').hidden = true;
    $('cu-top').hidden = false;
    var list = $('cu-list');
    minis.forEach(function (m) { m.remove(); });
    minis = [];
    list.textContent = '';
    $('cu-note').textContent = data.cleanups.length ? 'Open one for its map and its teams.' : 'No cleanups coming up.';
    drawToReview();
    data.cleanups.forEach(function (c) {
      var b = button('lt-cu-item', null, function () { openId = c.id; drawOne(); window.scrollTo(0, 0); });
      b.id = 'cu-go-' + c.id;
      b.appendChild(el('span', 'lt-cu-name', c.name));
      b.appendChild(el('span', 'lt-cu-when', when(c) + (c.past ? ' · done' : '')));
      var mine = c.teams.filter(function (t) { return t.mine; })[0];
      if (mine) b.appendChild(el('span', 'lt-cu-mine', 'Your team: ' + mine.name + (c.mySegment ? ', on ' + segName(c.mySegment) : '')));
      else if (c.placeMe) b.appendChild(el('span', 'lt-cu-mine', 'You asked to be placed in a team.'));
      // A small map of its area (item 2): its segments, not to be moved.
      var mini = el('div', 'lt-cu-mini');
      mini.id = 'cu-mini-' + c.id;
      b.appendChild(mini);
      list.appendChild(b);
      miniMap(mini, c.segments);
    });
  }
  var minis = [];
  function miniMap(box, ids) {
    if (!window.L) return;
    var m = L.map(box, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(m);
    var all = [];
    ids.forEach(function (id) {
      var g = seg(id);
      if (!g) return;
      var pts = g.squares.map(function (x) { var p = G.cellCenter(x); return [p.lat, p.lon]; });
      all = all.concat(pts);
      (g.kind === 'Field' && g.outline && g.outline.length > 2 ? L.polygon(g.outline, { color: '#15803d', weight: 3, fillOpacity: 0.25, interactive: false })
        : L.polyline(pts, { color: '#15803d', weight: 6, opacity: 0.85, interactive: false })).addTo(m);
    });
    minis.push(m);
    setTimeout(function () { m.invalidateSize(); if (all.length) m.fitBounds(all, { padding: [8, 8], maxZoom: 16 }); else m.setView([32.3668, -86.3000], 12); }, 0);
  }

  /* ── One cleanup ── */

  function current() { return data && data.cleanups.filter(function (c) { return c.id === openId; })[0]; }
  function drawOne() {
    var c = current();
    if (!c) { openId = ''; return draw(); }
    if (shownOne !== c.id) { refit('one'); shownOne = c.id; }
    $('cu-top').hidden = true;
    $('cu-form').hidden = true;
    $('cu-one').hidden = false;
    $('cu-one-name').textContent = c.name;
    $('cu-one-when').textContent = when(c) + (c.registerOpen && c.until ? '. Teams register until ' + new Date(c.until).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '.' : '');
    $('cu-one-err').textContent = '';
    var mine = c.teams.filter(function (t) { return t.mine; })[0];
    var leadOf = c.teams.filter(function (t) { return t.lead; })[0];
    // Its map: your segment, and the one you're assigning, stand out.
    var assigned = {};
    c.teams.forEach(function (t) { t.members.forEach(function (m) { (m.segments || []).forEach(function (s) { assigned[s] = true; }); }); });
    var isMine = function (id) { return (c.mySegments || []).indexOf(id) !== -1; };
    drawMap('one', 'cu-one-map', c.segments, function (g) {
      var on = isMine(g.id) || (pick && assigned[g.id]);
      return { color: isMine(g.id) ? '#b45309' : assigned[g.id] ? '#15803d' : '#64748b', on: on };
    }, pick ? function (id) { assign(pick, id); } : null);
    drawPiles(c);
    drawNeeds(c);
    // The teams, each with its members and their segments.
    var box = $('cu-teams');
    box.textContent = '';
    if (!c.teams.length) box.appendChild(el('p', 'muted small', 'No teams yet.'));
    c.teams.forEach(function (t) {
      var card = el('div', 'lt-cu-team' + (t.mine ? ' mine' : ''));
      card.appendChild(el('p', 'lt-cu-team-name', t.name + (t.mine ? ' (your team)' : '')));
      card.appendChild(el('p', 'muted small', 'Leaders: ' + t.leaders.map(function (l) { return l.handle; }).join(', ')));
      // Its template (item 1), and its Need button: its leaders turn it on or off on the day (|Q1021 (a)).
      var tp = el('p', 'muted small lt-cu-template');
      tp.appendChild(document.createTextNode('Template: ' + t.templateName + ' · Need button: ' + (t.needOn ? 'On' : 'Off')));
      if ((t.lead || admin()) && !c.past) {
        var sw = button('link-btn lt-cu-need', t.needOn ? 'Turn it off' : 'Turn it on', function () {
          send('cleanupNeedSwitch', { cleanupId: c.id, teamId: t.id, on: !t.needOn }, sw, 'cu-one-err');
        });
        sw.id = 'cu-need-' + t.id;
        tp.appendChild(document.createTextNode(' '));
        tp.appendChild(sw);
      }
      card.appendChild(tp);
      // Finish (item 14): the Team Leader closes the day; then the review (item 15).
      if (t.finished) {
        var fl = el('p', 'small lt-cu-finished', 'Finished at ' + clock(t.finished) + (t.finishedBy ? ' by ' + t.finishedBy : '') + ': ' +
          (t.review === 'Approved' ? 'approved' + (t.approvedBy ? ' by ' + t.approvedBy : '') + '.' : 'to review.'));
        fl.id = 'cu-finished-' + t.id;
        card.appendChild(fl);
      } else if (t.finish && (c.today || c.past)) {
        var fb = button('btn btn-secondary lt-cu-finish', 'Finish the day', function () { finish(c, t); });
        fb.id = 'cu-finish-' + t.id;
        card.appendChild(fb);
      }
      var ul = el('ul', 'lt-cu-members');
      t.members.forEach(function (m) {
        var li = el('li', 'lt-cu-mrow');
        var canLead = (t.lead || admin()) && !c.past;
        // Tap a member's name for their menu (S7-P14 round 2, item 7).
        var nameEl = canLead ? button('lt-cu-member' + (pick === m.id ? ' on' : ''), m.handle + (m.leader ? ' ★' : ''), function () { memberMenu(c, t, m); })
          : el('span', 'lt-cu-mname', m.handle + (m.leader ? ' ★' : ''));
        nameEl.id = 'cu-member-' + m.id;
        li.appendChild(nameEl);
        // Their chip (item 8), and anyone under 18 with them (item 9).
        if (m.chip) { var ch = el('span', 'lt-cu-chip lt-cu-chip-' + m.chip.replace(/[^a-z0-9]+/gi, '-').toLowerCase(), m.chip); ch.id = 'cu-chip-' + m.id; li.appendChild(ch); }
        if (m.minors) li.appendChild(el('span', 'muted small lt-cu-minors', '+' + m.minors + ' under 18'));
        (m.roles || []).forEach(function (r) { li.appendChild(el('span', 'lt-cu-role', r)); });
        // Their segments, numbered in the order they'll be done, each with × (item 6); a list to add one.
        var segRow = el('div', 'lt-cu-msegs');
        (m.numbered || []).forEach(function (x) {
          var chip = el('span', 'lt-cu-seg', x.n + '. ' + x.name);
          if (canLead) {
            var rm = button('lt-cu-seg-x', '×', function () { assign(m.id, x.id, true, rm); });
            rm.id = 'cu-segx-' + m.id + '-' + x.id; rm.setAttribute('aria-label', 'Take ' + x.name + ' off ' + m.handle);
            chip.appendChild(rm);
          }
          segRow.appendChild(chip);
        });
        if (canLead) {
          var sel = el('select', 'lt-select lt-cu-addseg');
          sel.id = 'cu-addseg-' + m.id; sel.setAttribute('aria-label', 'Assigned segment for ' + m.handle);
          var o0 = el('option', null, (m.numbered || []).length ? 'Add a segment…' : 'None assigned yet');
          o0.value = ''; sel.appendChild(o0);
          c.segments.forEach(function (sid) { if ((m.segments || []).indexOf(sid) === -1) { var o = el('option', null, segName(sid)); o.value = sid; sel.appendChild(o); } });
          sel.addEventListener('change', function () { if (sel.value) assign(m.id, sel.value, true, sel); });
          segRow.appendChild(sel);
        } else if (!(m.numbered || []).length) segRow.appendChild(el('span', 'muted small', 'None assigned yet'));
        li.appendChild(segRow);
        if (m.chipNote && (m.chip === 'Unknown' || m.chip === 'Not here today')) li.appendChild(el('p', 'small lt-cu-chipnote', m.chipNote));
        ul.appendChild(li);
      });
      card.appendChild(ul);
      box.appendChild(card);
    });
    // A leader assigning: tap a member, then a segment (on the map, or here).
    $('cu-assign').hidden = !pick;
    if (pick) {
      var who = c.teams.reduce(function (f, t) { return f || t.members.filter(function (m) { return m.id === pick; })[0]; }, null);
      // Several segments each (|C1012): a tap adds one, or takes it off; ticked ones are theirs. Done when they're set.
      $('cu-assign-say').textContent = 'Tap the segments for ' + (who ? who.handle : 'them') + ', on the map or here: each tap adds one, or takes it off. Press Done when they\'re set.';
      var segs = $('cu-assign-segs'), has = (who && who.segments) || [];
      segs.textContent = '';
      c.segments.forEach(function (id) {
        var on = has.indexOf(id) !== -1;
        var b = button('btn btn-secondary lt-cu-segpick' + (on ? ' on' : ''), (on ? '✓ ' : '') + segName(id), function () { assign(pick, id, true); });
        b.id = 'cu-seg-' + id; b.setAttribute('aria-pressed', String(on)); segs.appendChild(b);
      });
      segs.appendChild(button('btn btn-secondary', 'No segment', function () { assign(pick, '', true); }));
      var done = button('btn btn-primary', 'Done', function () { pick = ''; drawOne(); });
      done.id = 'cu-assign-done'; segs.appendChild(done);
    }
    // Players asking to be placed: a leader places them in their team.
    $('cu-unplaced').hidden = !c.unplaced.length;
    var up = $('cu-unplaced-list');
    up.textContent = '';
    c.unplaced.forEach(function (p) {
      var li = el('li');
      li.appendChild(el('span', null, p.handle + ' '));
      if (leadOf && !c.past) { var b = button('btn btn-secondary', 'Place in ' + leadOf.name, function () { place(p.id, leadOf.id, b); }); b.id = 'cu-place-' + p.id; li.appendChild(b); }
      else if (admin() && !c.past && c.teams.length) li.appendChild(moveSelect(c, p.id, ''));
      up.appendChild(li);
    });
    // Register a team, or join one (both open until the cleanup ends; registering until its time).
    // In Admin Mode, a player's actions as well as an admin's tools (|C968): Cleanups is
    // Admin Mode's only for now, so an admin can play a team through it (S7-P14, |M1221).
    $('cu-register').hidden = !c.registerOpen || !!leadOf;
    // The templates this cleanup allows: the Team Leader picks one (item 1).
    var ts = $('cu-reg-template'), keep = ts.value;
    ts.textContent = '';
    (c.templates || []).forEach(function (t) { var o = el('option', null, t.name); o.value = t.key; ts.appendChild(o); });
    if (keep && (c.templates || []).some(function (t) { return t.key === keep; })) ts.value = keep;
    // What it is, and for Truck pickup the pickup's box (|Q1036 (a)).
    var says = function () {
      var t = (c.templates || []).filter(function (x) { return x.key === ts.value; })[0];
      $('cu-reg-template-says').textContent = t ? t.says : '';
      $('cu-reg-pickup-row').hidden = !t || t.key !== 'truck';
    };
    ts.onchange = says;
    says();
    var me = app.me && app.me();
    if (me && !$('cu-reg-l1').value) $('cu-reg-l1').value = me.handle || '';   // you, to start
    $('cu-join').hidden = !c.joinOpen || !!leadOf;
    var sel = $('cu-join-team');
    sel.textContent = '';
    c.teams.forEach(function (t) { var o = el('option', null, t.name); o.value = t.id; if (t.mine) o.selected = true; sel.appendChild(o); });
    $('cu-join-go').hidden = !c.teams.length;
    $('cu-join-say').textContent = mine ? 'You\'re in ' + mine.name + '. You can move to another team.' : c.placeMe ? 'You asked to be placed: a team\'s leaders will place you.' : 'Join a team, or ask to be placed in one.';
    // After: pounds by segment and by team, and each member's hours.
    var r = c.results, res = $('cu-results');
    res.hidden = !r.bySegment.length;
    $('cu-res-segs').textContent = r.bySegment.map(function (x) { return x.name + ': ' + x.pounds + ' lb'; }).join(' · ');
    $('cu-res-teams').textContent = r.byTeam.map(function (x) { return x.name + ': ' + x.pounds + ' lb'; }).join(' · ');
    $('cu-res-hours').textContent = r.hours.map(function (x) { return x.handle + ': ' + x.hours + ' h' + (x.minors ? ' (+' + x.minors + ' under 18)' : ''); }).join(' · ') +
      (r.hours.length ? ' (' + r.personHours + ' person-hours in all' + (r.minors ? ', ' + r.minors + ' of them under 18' : '') + ')' : '');
    // An admin's: change or retire it, at the top; and the tools below.
    $('cu-admin').hidden = !admin();
    drawAdmin(c);
    drawReview(c);
  }

  /* ── An admin's tools for one cleanup (S6-P27, |Q781 (a)): moving people,
     checking a team in or out for them, pounds after the day, results. ── */

  function moveSelect(c, accountId, fromTeam) {
    var sel = el('select', 'lt-select lt-cu-move');
    sel.id = 'cu-move-' + accountId;
    sel.setAttribute('aria-label', fromTeam ? 'Move to another team' : 'Place in a team');
    var first = el('option', null, fromTeam ? 'Move to…' : 'Place in…');
    first.value = '';
    sel.appendChild(first);
    c.teams.forEach(function (t) { if (t.id !== fromTeam) { var o = el('option', null, t.name); o.value = t.id; sel.appendChild(o); } });
    sel.addEventListener('change', function () {
      if (!sel.value) return;
      send('cleanupAssign', { cleanupId: c.id, accountId: accountId, teamId: sel.value, segmentId: '' }, sel, 'cu-one-err');
    });
    return sel;
  }
  function stamp(ms) { return ms ? new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''; }
  function drawAdmin(c) {
    var box = $('cu-adm');
    box.textContent = '';
    box.hidden = !admin();
    if (!admin()) return;
    box.appendChild(el('h3', null, 'Admin'));
    // Check a team in for them, on the day (item 3): its members who are there, on one of the segments.
    if (c.today && !c.past && c.teams.length) {
      var ci = el('div', 'lt-cu-adm-part');
      ci.appendChild(el('p', 'lt-label', 'Check a team in for them'));
      var team = el('select', 'lt-select'); team.id = 'cu-adm-team';
      c.teams.forEach(function (t) { var o = el('option', null, t.name); o.value = t.id; team.appendChild(o); });
      var seg = el('select', 'lt-select'); seg.id = 'cu-adm-seg';
      c.segments.forEach(function (id) { var o = el('option', null, segName(id)); o.value = id; seg.appendChild(o); });
      var ticks = el('div', 'lt-cu-ticks'); ticks.id = 'cu-adm-there';
      var fill = function () {
        ticks.textContent = '';
        var t = c.teams.filter(function (x) { return x.id === team.value; })[0];
        (t ? t.members : []).forEach(function (m) {
          var l = el('label', 'choice-row'), cb = el('input');
          cb.type = 'checkbox'; cb.value = m.id; cb.checked = true;
          l.appendChild(cb); l.appendChild(document.createTextNode(' ' + m.handle));
          ticks.appendChild(l);
        });
        if (!t || !t.members.length) ticks.appendChild(el('p', 'muted small', 'Nobody in this team yet.'));
      };
      team.addEventListener('change', fill);
      fill();
      ci.appendChild(team); ci.appendChild(seg); ci.appendChild(ticks);
      var go = button('btn btn-primary', 'Check in for them', function () {
        var there = Array.prototype.map.call(ticks.querySelectorAll('input:checked'), function (x) { return x.value; });
        send('cleanupCheckIn', { cleanupId: c.id, teamId: team.value, segmentId: seg.value, there: there }, go, 'cu-one-err');
      });
      go.id = 'cu-adm-in';
      ci.appendChild(go);
      box.appendChild(ci);
    }
    // Check-ins: open ones checked out for them, with the team's pounds (item 3); done ones' pounds fixed after (item 4).
    if (c.checkins.length) {
      var list = el('div', 'lt-cu-adm-part');
      list.appendChild(el('p', 'lt-label', 'Check-ins'));
      c.checkins.forEach(function (k) {
        var t = c.teams.filter(function (x) { return x.id === k.team; })[0];
        var row = el('div', 'lt-cu-adm-row');
        row.id = 'cu-adm-k-' + k.id;
        row.appendChild(el('p', null, (t ? t.name : k.team) + ' · ' + k.segmentName + ' · in ' + stamp(k.inAt) + (k.outAt ? ', out ' + stamp(k.outAt) : '') + ' · ' + k.there.length + ' there'));
        // Once its team has finished, its pounds change in the review, with a reason (item 15).
        if (t && t.finished) { row.appendChild(el('p', 'muted small', (k.pounds != null ? k.pounds + ' lb. ' : '') + 'Its team has finished: change its pounds in the review below, with a reason.')); list.appendChild(row); return; }
        var lb = el('input'); lb.inputMode = 'decimal'; lb.placeholder = 'Pounds'; lb.value = k.pounds != null ? String(k.pounds) : '';
        lb.setAttribute('aria-label', 'The team\'s pounds');
        row.appendChild(lb);
        var b = k.outAt
          ? button('btn btn-secondary', 'Save pounds', function () { send('cleanupPounds', { checkinId: k.id, pounds: lb.value }, b, 'cu-one-err'); })
          : button('btn btn-primary', 'Check out for them', function () { send('cleanupCheckOut', { checkinId: k.id, pounds: lb.value }, b, 'cu-one-err'); });
        row.appendChild(b);
        list.appendChild(row);
      });
      box.appendChild(list);
    }
    // Results for the grant (item 8): a file to download.
    if (c.checkins.length) {
      var dl = button('btn btn-secondary', 'Download results', function () { download(c); });
      dl.id = 'cu-adm-csv';
      box.appendChild(dl);
    }
  }
  function csvCell(v) { var t = String(v == null ? '' : v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }
  function resultsCsv(c) {
    var name = function (id) { var t = c.teams.filter(function (x) { return x.id === id; })[0]; return t ? t.name : id; };
    var rows = [['Cleanup', 'Day', 'Team', 'Segment', 'Checked in', 'Checked out', 'People there', 'Hours', 'Person-hours', 'Pounds']];
    c.checkins.forEach(function (k) {
      var h = k.outAt ? Math.max(0, k.outAt - k.inAt) / 3600000 : 0;
      rows.push([c.name, c.day, name(k.team), k.segmentName, stamp(k.inAt), stamp(k.outAt), k.there.map(function (p) { return p.handle; }).join('; '),
        k.outAt ? h.toFixed(2) : '', k.outAt ? (h * k.there.length).toFixed(2) : '', k.pounds != null ? k.pounds : '']);
    });
    rows.push([]);
    rows.push(['Person', 'Hours']);
    c.results.hours.forEach(function (x) { rows.push([x.handle, x.hours]); });
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }
  function download(c) {
    var url = URL.createObjectURL(new Blob([resultsCsv(c)], { type: 'text/csv' }));
    var a = el('a');
    a.href = url;
    a.download = 'cleanup-' + c.day + '-' + c.name.replace(/[^\w-]+/g, '-').toLowerCase() + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }
  // keep: stay on this member, to tap more segments (|C1012).
  function assign(accountId, segmentId, keep, btn) {
    var c = current();
    if (!keep) pick = '';
    return send('cleanupAssign', { cleanupId: c.id, accountId: accountId, segmentId: segmentId }, btn || $('cu-assign-segs').firstChild, 'cu-one-err');
  }

  /* ── Finish, the review, and the templates side by side (S7-P14 round 2, items 14, 15 and 19) ── */

  var finTeam = null;
  // Finish: a crew still checked in, anyone to say where they are, the piles to settle; then the summary.
  function finish(c, t) {
    finTeam = { c: c, t: t };
    var f = t.finish || {}, box = $('cu-fin-first');
    $('cu-fin-title').textContent = 'Finish the day: ' + t.name;
    box.textContent = '';
    if ((f.checkins || []).length) box.appendChild(el('p', 'lt-cu-fin-line', 'Check out first: still checked in on ' + f.checkins.join(', ') + '.'));
    if ((f.members || []).length) {
      box.appendChild(el('p', 'lt-label', 'Say where they are: Gone home, Not here today, or Unknown with a note'));
      f.members.forEach(function (x) {
        var line = el('div', 'lt-cu-fin-line');
        line.appendChild(el('span', null, x.handle + ' · ' + x.chip));
        var m = t.members.filter(function (y) { return y.id === x.id; })[0];
        var b = button('btn btn-secondary', 'Choose…', function () { $('cu-fin').hidden = true; if (m) memberMenu(c, t, m); });
        b.id = 'cu-fin-m-' + x.id;
        line.appendChild(b);
        box.appendChild(line);
      });
    }
    if ((f.piles || []).length) {
      var pl = el('div', 'lt-cu-fin-line');
      pl.appendChild(el('span', null, f.piles.length + (f.piles.length === 1 ? ' pile' : ' piles') + ' not picked up: pick each up, or mark it Not found with a note.'));
      var go = button('btn btn-secondary', 'Go to the piles', function () { $('cu-fin').hidden = true; $('cu-piles').scrollIntoView(); });
      go.id = 'cu-fin-piles';
      pl.appendChild(go);
      box.appendChild(pl);
    }
    var ready = !(f.checkins || []).length && !(f.members || []).length && !(f.piles || []).length;
    if (ready) box.appendChild(el('p', 'small', 'Everyone is placed, and every pile is settled.'));
    $('cu-fin-summary').textContent = f.summary || '';
    $('cu-fin-go').disabled = !ready;
    $('cu-fin-err').textContent = '';
    $('cu-fin').hidden = false;
  }
  $('cu-fin-cancel').addEventListener('click', function () { $('cu-fin').hidden = true; });
  $('cu-fin-go').addEventListener('click', function () {
    var x = finTeam;
    return send('cleanupFinish', { cleanupId: x.c.id, teamId: x.t.id }, $('cu-fin-go'), 'cu-fin-err', function () {
      $('cu-fin').hidden = true;
      if (app.notice) app.notice('Sent to admins: ' + x.t.name + '\'s day, to review.');
    });
  });
  // The review, for admins (item 15): each finished team, its flags first, its pounds changed with a reason, then Approve.
  function drawReview(c) {
    var box = $('cu-review'), done = c.teams.filter(function (t) { return t.finished; });
    box.textContent = '';
    box.hidden = !admin() || !done.length;
    if (box.hidden) return;
    box.appendChild(el('h3', null, 'Review'));
    var err = el('p', 'err'); err.id = 'cu-review-err'; err.setAttribute('role', 'alert');
    box.appendChild(err);
    done.forEach(function (t) {
      var part = el('div', 'lt-cu-rteam');
      part.id = 'cu-review-' + t.id;
      part.appendChild(el('p', 'lt-cu-team-name', t.name + ': ' + (t.review === 'Approved' ? 'approved' + (t.approvedBy ? ' by ' + t.approvedBy : '') : 'to review')));
      (t.flags || []).forEach(function (f) { part.appendChild(el('p', 'small lt-cu-flag', f.say)); });
      if (!(t.flags || []).length) part.appendChild(el('p', 'muted small', 'No flags.'));
      part.appendChild(el('p', 'small lt-cu-summary', t.summary));
      c.checkins.filter(function (k) { return k.team === t.id && k.outAt; }).forEach(function (k) {
        var fx = el('div', 'lt-cu-fix');
        fx.appendChild(el('span', null, k.segmentName + ':'));
        var lb = el('input', 'lb'); lb.inputMode = 'decimal'; lb.value = k.pounds != null ? String(k.pounds) : ''; lb.placeholder = 'Pounds'; lb.id = 'cu-fix-lb-' + k.id;
        lb.setAttribute('aria-label', k.segmentName + '\'s pounds');
        var why = el('input', 'why'); why.placeholder = 'Why it changes'; why.maxLength = 300; why.id = 'cu-fix-why-' + k.id;
        why.setAttribute('aria-label', 'Why ' + k.segmentName + '\'s pounds change');
        var sv = button('btn btn-secondary', 'Save', function () { send('cleanupPounds', { checkinId: k.id, pounds: lb.value, why: why.value }, sv, 'cu-review-err'); });
        sv.id = 'cu-fix-go-' + k.id;
        fx.appendChild(lb); fx.appendChild(why); fx.appendChild(sv);
        part.appendChild(fx);
      });
      if (t.review !== 'Approved') {
        var ap = button('btn btn-primary', 'Approve', function () { send('cleanupApprove', { cleanupId: c.id, teamId: t.id }, ap, 'cu-review-err'); });
        ap.id = 'cu-approve-' + t.id;
        part.appendChild(ap);
      }
      box.appendChild(part);
    });
  }
  // On the list, for admins: what waits for review, and the templates side by side (item 19).
  function drawToReview() {
    var box = $('cu-toreview'), list = (data && data.toReview) || [], on = admin();
    box.textContent = '';
    box.hidden = !on || !list.length;
    if (!box.hidden) {
      box.appendChild(el('p', 'lt-label', 'To review (' + list.length + ')'));
      list.forEach(function (x) {
        var b = button('link-btn', x.cleanupName + ' · ' + x.teamName + ' · finished ' + day(x.day), function () {
          openId = x.cleanup; drawOne();
          if (!$('cu-review').hidden) $('cu-review').scrollIntoView();
        });
        b.id = 'cu-toreview-' + x.team;
        box.appendChild(el('div')).appendChild(b);
      });
    }
    var side = (data && data.sideBySide) || [];
    $('cu-side-open').hidden = !on || !side.some(function (x) { return x.teams; });
    if ($('cu-side-open').hidden) $('cu-side').hidden = true;
  }
  $('cu-side-open').addEventListener('click', function () {
    var box = $('cu-side'), side = (data && data.sideBySide) || [];
    if (!box.hidden) { box.hidden = true; return; }
    box.textContent = '';
    var n = function (v, unit) { return (v == null ? '—' : v) + ' ' + unit; };
    side.forEach(function (x) {
      var d = el('div');
      d.id = 'cu-side-' + x.key;
      d.appendChild(el('p', 'lt-cu-team-name', x.name));
      if (!x.teams) { d.appendChild(el('p', 'muted small', 'No team has finished one yet.')); box.appendChild(d); return; }
      [x.teams + (x.teams === 1 ? ' team' : ' teams'), x.people + (x.people === 1 ? ' person' : ' people'), n(x.onSegment, 'h on segments'), n(x.personHours, 'person-hours'), n(x.pounds, 'lb'),
        n(x.lbPerPersonHour, 'lb a person-hour'), n(x.lbPerMile, 'lb a mile')].forEach(function (t) { d.appendChild(el('p', 'small', t)); });
      box.appendChild(d);
    });
    box.hidden = false;
  });

  /* ── Piles: the map, and the pickup's list (S7-P14 round 2, items 4, 10 to 12) ── */

  var here = null, finding = false;
  function pileSay(p) { return [p.segmentName, p.teamName, p.why].filter(String).join(' · '); }
  function drawPiles(c) {
    var piles = c.bags || [], box = $('cu-piles'), list = $('cu-piles-list');
    // Every pile on the cleanup's map: to pick up, picked up, not found, or in a bin.
    if (maps.one && window.L) piles.forEach(function (p) {
      var col = p.state === 'Picked up' ? '#15803d' : p.state === 'Not found' ? '#78716c' : p.open ? '#c2410c' : '#2563eb';
      var mk = L.circleMarker([p.lat, p.lon], { radius: 8, color: '#ffffff', weight: 2, fillColor: col, fillOpacity: 0.95 });
      mk.bindTooltip(pileSay(p) + (p.state ? ' · ' + p.state : '') + (p.by ? ' · ' + p.by : ''));
      mk.addTo(maps.one); layers.one.push(mk);
    });
    box.hidden = !piles.length && c.pickup !== 'pickup';
    if (box.hidden) return;
    var open = piles.filter(function (p) { return p.open; }), dist = function (p) { return here ? mi(p, here) : 0; };
    $('cu-piles-title').textContent = 'Piles' + (open.length ? ' (' + open.length + ' to pick up)' : '');
    $('cu-piles-say').textContent = c.pickup === 'pickup' ? 'You\'re the pickup: fetch each pile, weigh it, and press Picked up with what the scale shows.'
      : c.pickup ? 'Picked up takes a pile\'s weight. A pile that isn\'t there: Not found, with a note.' : 'Where each crew left its bags.';
    $('cu-piles-near').hidden = !open.length || !c.pickup;
    // The pickup's list, nearest first once you're found (item 4); then the rest, as they were left.
    if (c.pickup === 'pickup' && open.length && !here && !finding) findMe();
    var order = open.slice().sort(function (x, y) { return here ? dist(x) - dist(y) : x.at - y.at; })
      .concat(piles.filter(function (p) { return !p.open; }).sort(function (x, y) { return x.at - y.at; }));
    list.textContent = '';
    order.forEach(function (p) {
      var row = el('div', 'lt-cu-pile' + (p.open ? '' : ' done'));
      row.id = 'cu-pile-' + p.id;
      row.appendChild(el('p', 'lt-cu-pile-head', pileSay(p) + (here && p.open ? ' · ' + miles(dist(p)) + ' away' : '')));
      row.appendChild(el('p', 'muted small', 'Left ' + clock(p.at) + (p.by ? ' by ' + p.by : '') +
        (p.added.length ? '; added to by ' + p.added.map(function (x) { return x.by || 'a volunteer'; }).join(', ') : '') + '.'));
      [p].concat(p.added).forEach(function (x) { if (x.note) row.appendChild(el('p', 'small lt-cu-pile-note', x.note)); });
      if (p.state) row.appendChild(el('p', 'small lt-cu-pile-state', p.state === 'Picked up'
        ? 'Picked up ' + clock(p.pickedAt) + (p.pickedBy ? ' by ' + p.pickedBy : '') + ': ' + p.pounds + ' lb.'
        : 'Not found' + (p.pickedBy ? ', said ' + p.pickedBy : '') + ': ' + p.stateNote));
      // Its photos, one press away (item 10).
      var shots = [];
      [p].concat(p.added).forEach(function (x) { x.photos.forEach(function (f, n) { shots.push({ id: x.id, n: n }); }); });
      if (shots.length) {
        var pb = button('link-btn', shots.length > 1 ? 'See its photos (' + shots.length + ')' : 'See its photo', function () {
          pb.disabled = true;
          Promise.all(shots.map(function (s) { return app.api('cleanupPhoto', { token: app.myToken(), bagId: s.id, n: s.n }); })).then(function (rs) {
            pb.hidden = true;
            rs.forEach(function (r) { var im = el('img'); im.src = r.photo; im.alt = 'A photo of the pile'; row.appendChild(im); });
          }, function (err) { pb.disabled = false; $('cu-piles-err').textContent = err.message; });
        });
        pb.id = 'cu-pile-photo-' + p.id;
        row.appendChild(pb);
      }
      // Picked up, with its weight: the pickup, its team's leaders, an admin. Not found, with a note: its leaders or an admin (item 12).
      var team = c.teams.filter(function (x) { return x.id === p.team; })[0], leads = admin() || !!(team && team.lead);
      if (p.open && (c.pickup === 'pickup' || leads)) {
        var acts = el('div', 'lt-cu-pile-acts');
        var lb = el('input'); lb.inputMode = 'decimal'; lb.placeholder = 'Pounds'; lb.id = 'cu-pile-lb-' + p.id;
        lb.setAttribute('aria-label', 'What the scale shows for this pile');
        var up = button('btn btn-primary', 'Picked up', function () { send('cleanupPickup', { bagId: p.id, pounds: lb.value }, up, 'cu-piles-err'); });
        up.id = 'cu-pile-up-' + p.id;
        acts.appendChild(lb); acts.appendChild(up);
        if (leads) {
          var nf = button('btn btn-secondary', 'Not found…', function () { nf.hidden = true; nfNote.hidden = false; nfGo.hidden = false; nfNote.focus(); });
          nf.id = 'cu-pile-nf-' + p.id;
          var nfNote = el('input', 'lt-cu-nf-note'); nfNote.hidden = true; nfNote.maxLength = 300; nfNote.id = 'cu-pile-nfnote-' + p.id;
          nfNote.placeholder = 'What you found there'; nfNote.setAttribute('aria-label', 'What you found where the pile should be');
          var nfGo = button('btn btn-secondary', 'Mark not found', function () { send('cleanupNotFound', { bagId: p.id, note: nfNote.value }, nfGo, 'cu-piles-err'); });
          nfGo.hidden = true; nfGo.id = 'cu-pile-nfgo-' + p.id;
          acts.appendChild(nf); acts.appendChild(nfNote); acts.appendChild(nfGo);
        }
        row.appendChild(acts);
      }
      list.appendChild(row);
    });
  }
  // Needs (|Q1023 (a)): each crew's, where it went, and Met for whoever it went to, its leaders or an admin.
  function drawNeeds(c) {
    var ns = c.needs || [], list = $('cu-needs-list');
    $('cu-needs').hidden = !ns.length;
    list.textContent = '';
    var open = ns.filter(function (n) { return !n.done; });
    $('cu-needs-title').textContent = 'Needs' + (open.length ? ' (' + open.length + ' open)' : '');
    open.concat(ns.filter(function (n) { return n.done; })).forEach(function (n) {
      var row = el('div', 'lt-cu-stop');
      row.id = 'cu-need-row-' + n.id;
      row.appendChild(el('p', null, n.teamName + ' · ' + n.segmentName + ' · ' + n.what.join(', ') + (n.note ? ' · ' + n.note : '') + ' · ' + clock(n.at) +
        (n.by ? ', ' + n.by : '') + ' → ' + (n.as === 'Stop' ? n.to.join(' and ') + '\'s list' : n.to.join(' and ') + ' in Street Talk') +
        (n.done ? '. Met' + (n.doneBy ? ', ' + n.doneBy : '') + ' at ' + clock(n.doneAt) + '.' : '')));
      var team = c.teams.filter(function (x) { return x.id === n.team; })[0];
      if (!n.done && (n.mine || admin() || (team && team.lead))) {
        var b = button('btn btn-secondary', 'Met', function () { send('cleanupNeedDone', { needId: n.id }, b, 'cu-needs-err'); });
        b.id = 'cu-need-met-' + n.id;
        row.appendChild(b);
      }
      list.appendChild(row);
    });
  }
  function findMe() {
    if (!navigator.geolocation) return;
    finding = true;
    $('cu-piles-near').disabled = true; $('cu-piles-near').textContent = 'Finding where you are…';
    navigator.geolocation.getCurrentPosition(function (p) {
      finding = false; here = { lat: p.coords.latitude, lon: p.coords.longitude };
      $('cu-piles-near').disabled = false; $('cu-piles-near').textContent = 'Nearest first';
      if (current()) drawOne();
    }, function () {
      finding = false;
      $('cu-piles-near').disabled = false; $('cu-piles-near').textContent = 'Nearest first';
      $('cu-piles-err').textContent = 'Your location couldn\'t be found, so the piles are in the order they were left.';
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }
  $('cu-piles-near').addEventListener('click', function () { $('cu-piles-err').textContent = ''; findMe(); });
  // From today's card, the pickup's list.
  $('cu-today-piles').addEventListener('click', function () {
    var t = day0;
    if (!t) return;
    return open().then(function () { openId = t.cleanup; drawOne(); $('cu-piles').scrollIntoView(); });
  });

  /* ── A Team Leader's menu for a member (S7-P14 round 2, items 7 and 8) ── */

  var mm = null;
  function memberMenu(c, t, m) {
    mm = { c: c, t: t, m: m };
    $('cu-mm-title').textContent = m.handle + (m.leader ? ', Team Leader' : '') + (m.chip ? ': ' + m.chip : '');
    $('cu-mm-say').textContent = m.chipNote ? m.chipNote : (m.numbered || []).length ? 'Segments: ' + m.numbered.map(function (x) { return x.n + '. ' + x.name; }).join(', ') + '.' : 'No segment yet.';
    var acts = $('cu-mm-acts');
    acts.textContent = '';
    ['cu-mm-unknown', 'cu-mm-move', 'cu-mm-hours'].forEach(function (k) { $(k).hidden = true; });
    $('cu-mm-err').textContent = '';
    var act = function (label, key, cls, extra) {
      var b = button('btn ' + (cls || 'btn-secondary'), label, function () {
        return app.busy(b, 'cu-mm-err', function () {
          return app.api('cleanupMember', Object.assign({ token: app.myToken(), cleanupId: c.id, accountId: m.id, act: key }, extra || {})).then(function (d) {
            data = d; $('cu-mm').hidden = true; drawOne(); today(d);
          });
        });
      });
      b.id = 'cu-mm-' + key; acts.appendChild(b); return b;
    };
    var setBy = ['Not here today', 'Gone home', 'Unknown'].indexOf(m.chip) !== -1;
    if (m.leader) act('Step down', 'stepDown'); else act('Promote to Team Leader', 'promote');
    if (setBy) act('Here after all', 'here');
    if (m.chip !== 'Not here today') act('Not here today', 'notHere');
    if (m.chip !== 'Gone home') act('Gone home', 'goneHome');
    // The pickup (item 4): collects the piles and weighs them.
    var has = function (r) { return (m.roles || []).indexOf(r) !== -1; };
    if (has('Pickup')) act('Not the pickup', 'notPickup'); else act('Make them the pickup', 'pickup');
    // The Supply Mule (item 13): drives round with supplies; told to note their odometer.
    if (has('Supply Mule')) act('Not the Supply Mule', 'notMule'); else act('Make them the Supply Mule', 'mule');
    if (m.chip !== 'Unknown') { var u = button('btn btn-secondary', 'Unknown…', function () { $('cu-mm-unknown').hidden = false; $('cu-mm-note').focus(); }); u.id = 'cu-mm-unknown-open'; acts.appendChild(u); }
    if (!m.leader && c.teams.length > 1) {
      var mv = button('btn btn-secondary', 'Move to another team', function () {
        var s = $('cu-mm-team'); s.textContent = '';
        c.teams.forEach(function (x) { if (x.id !== t.id) { var o = el('option', null, x.name); o.value = x.id; s.appendChild(o); } });
        $('cu-mm-move').hidden = false;
      });
      mv.id = 'cu-mm-move-open'; acts.appendChild(mv);
    }
    if (!m.leader) act('Remove from the team', 'remove', 'btn-secondary lt-cu-remove');
    // On the map: tap their segments there (S6-P27's way, kept).
    var onMap = button('btn btn-secondary', 'Assign on the map', function () { pick = m.id; $('cu-mm').hidden = true; drawOne(); });
    onMap.id = 'cu-mm-map'; acts.appendChild(onMap);
    // An admin changes an Unknown or gone-home member's hours, with a reason (|M1545).
    if (admin() && (m.chip === 'Unknown' || m.chip === 'Gone home')) {
      var hb = button('btn btn-secondary', 'Change their hours…', function () {
        var at = m.hoursTo || m.seen || m.chipAt, d = at ? new Date(at) : null, two = function (n) { return (n < 10 ? '0' : '') + n; };
        $('cu-mm-hours-to').value = d ? two(d.getHours()) + ':' + two(d.getMinutes()) : '';
        $('cu-mm-hours-why').value = m.hoursWhy || '';
        $('cu-mm-hours').hidden = false;
      });
      hb.id = 'cu-mm-hours-open'; acts.appendChild(hb);
    }
    $('cu-mm').hidden = false;
  }
  function mmSend(key, extra, btn) {
    var c = mm.c, m = mm.m;
    return app.busy(btn, 'cu-mm-err', function () {
      return app.api('cleanupMember', Object.assign({ token: app.myToken(), cleanupId: c.id, accountId: m.id, act: key }, extra)).then(function (d) {
        data = d; $('cu-mm').hidden = true; drawOne(); today(d);
      });
    });
  }
  $('cu-mm-unknown-go').addEventListener('click', function () { mmSend('unknown', { note: $('cu-mm-note').value }, $('cu-mm-unknown-go')); });
  $('cu-mm-move-go').addEventListener('click', function () { mmSend('move', { teamId: $('cu-mm-team').value }, $('cu-mm-move-go')); });
  $('cu-mm-hours-go').addEventListener('click', function () {
    mmSend('hoursTo', { hoursTo: mm.c.day + 'T' + $('cu-mm-hours-to').value, why: $('cu-mm-hours-why').value }, $('cu-mm-hours-go'));
  });
  $('cu-mm-close').addEventListener('click', function () { $('cu-mm').hidden = true; });
  function place(accountId, teamId, b) {
    var c = current();
    return send('cleanupAssign', { cleanupId: c.id, accountId: accountId, teamId: teamId, segmentId: '' }, b, 'cu-one-err');
  }
  $('cu-reg-go').addEventListener('click', function () {
    var c = current();
    var truck = !$('cu-reg-pickup-row').hidden;
    return send('cleanupRegister', { cleanupId: c.id, name: $('cu-reg-name').value, leaders: [$('cu-reg-l1').value, $('cu-reg-l2').value], template: $('cu-reg-template').value,
      mule: $('cu-reg-mule').value, pickup: truck ? $('cu-reg-pickup').value : '' }, $('cu-reg-go'), 'cu-one-err',
      function () { $('cu-reg-name').value = ''; $('cu-reg-l2').value = ''; $('cu-reg-mule').value = ''; $('cu-reg-pickup').value = ''; });
  });
  $('cu-join-go').addEventListener('click', function () { var c = current(); return send('cleanupJoin', { cleanupId: c.id, teamId: $('cu-join-team').value }, $('cu-join-go'), 'cu-one-err'); });
  $('cu-place-me').addEventListener('click', function () { var c = current(); return send('cleanupJoin', { cleanupId: c.id, teamId: '' }, $('cu-place-me'), 'cu-one-err'); });
  $('cu-one-back').addEventListener('click', function () { openId = ''; pick = ''; draw(); window.scrollTo(0, 0); });

  /* ── An admin's: New cleanup, Change, Retire ── */

  function edit(c) {
    editing = c || null;
    refit('pick');
    $('cu-top').hidden = true;
    $('cu-one').hidden = true;
    $('cu-form').hidden = false;
    $('cu-form-title').textContent = c ? 'Change ' + c.name : 'New cleanup';
    $('cu-f-name').value = c ? c.name : ''; $('cu-f-day').value = c ? c.day : '';
    $('cu-f-starts').value = c ? c.starts : '09:00'; $('cu-f-ends').value = c ? c.ends : '11:00';
    var u = c && c.until ? new Date(c.until) : null, two = function (n) { return (n < 10 ? '0' : '') + n; };
    $('cu-f-until').value = u ? u.getFullYear() + '-' + two(u.getMonth() + 1) + '-' + two(u.getDate()) + 'T' + two(u.getHours()) + ':' + two(u.getMinutes()) : '';
    $('cu-f-err').textContent = '';
    picked = c ? c.segments.slice() : [];
    $('cu-f-find').value = '';
    $('cu-f-matches').hidden = true;
    step(1);
    // Its templates: all ticked for a new cleanup (item 1); its Need button (|Q1021 (a)).
    var box = $('cu-f-templates'), allowed = c ? (c.templates || []).map(function (t) { return t.key; }) : null;
    box.textContent = '';
    (data.templates || []).forEach(function (t) {
      var lab = el('label', 'choice-row lt-cu-tpl'), cb = el('input');
      cb.type = 'checkbox'; cb.value = t.key; cb.checked = !allowed || allowed.indexOf(t.key) !== -1;
      lab.appendChild(cb);
      var words = el('span');
      words.appendChild(el('b', null, t.name));
      words.appendChild(document.createTextNode(' (Need button ' + (t.need ? 'on' : 'off') + '): ' + t.says));
      lab.appendChild(words);
      box.appendChild(lab);
    });
    $('cu-f-need').value = c ? (c.need || '') : '';
  }
  // New cleanup's three steps (S7-P14 round 3, |Q1035 (a)): When, How teams run it, Where. Next checks
  // the step it leaves; the map is drawn when Where opens, so it has its size.
  var STEPS = ['When', 'How teams run it', 'Where'], atStep = 1;
  function step(n) {
    atStep = n;
    [1, 2, 3].forEach(function (k) { $('cu-f-step' + k).hidden = k !== n; });
    $('cu-f-step-say').textContent = 'Step ' + n + ' of 3: ' + STEPS[n - 1];
    $('cu-f-back').hidden = n === 1;
    $('cu-f-next').hidden = n === 3;
    $('cu-f-save').hidden = n !== 3;
    $('cu-f-err').textContent = '';
    if (n === 3) drawPicker();
    if (n === 1) $('cu-f-name').focus();
  }
  function stepProblem(n) {
    if (n === 1) {
      if (!$('cu-f-name').value.trim()) return 'Give it a name.';
      if (!$('cu-f-day').value) return 'Pick its day.';
      if (!$('cu-f-starts').value || !$('cu-f-ends').value) return 'Give it a start and an end.';
      if ($('cu-f-ends').value <= $('cu-f-starts').value) return 'It ends after it starts.';
    }
    if (n === 2 && !$('cu-f-templates').querySelector('input:checked')) return 'Tick at least one template.';
    return '';
  }
  $('cu-f-next').addEventListener('click', function () {
    var p = stepProblem(atStep);
    if (p) { $('cu-f-err').textContent = p; return; }
    step(atStep + 1);
  });
  $('cu-f-back').addEventListener('click', function () { step(atStep - 1); });
  function drawPicker() {
    var all = data.segments.map(function (g) { return g.id; });
    drawMap('pick', 'cu-f-map', all, function (g) { var on = picked.indexOf(g.id) !== -1; return { color: on ? '#b45309' : '#64748b', on: on }; }, toggle);
    // The ones ticked, as chips with × (|Q1034 (a)), in the order they were added.
    var box = $('cu-f-segs');
    box.textContent = '';
    if (!picked.length) box.appendChild(el('p', 'muted small', 'None yet: find one above, or tap one on the map.'));
    picked.forEach(function (id) {
      var g = seg(id);
      if (!g) return;
      var chip = el('span', 'lt-cu-seg', g.name);
      chip.id = 'cu-f-chip-' + id;
      var x = button('lt-cu-seg-x', '×', function () { toggle(id); });
      x.setAttribute('aria-label', 'Take ' + g.name + ' off');
      chip.appendChild(x);
      box.appendChild(chip);
    });
  }
  function toggle(id) { var i = picked.indexOf(id); if (i === -1) picked.push(id); else picked.splice(i, 1); drawPicker(); }
  // Find a segment (|Q1033 (a)): its name or a street in it; picking one ticks it and takes the map to it.
  function findMatches(text) {
    var words = String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(String);
    if (!words.length) return [];
    return data.segments.filter(function (g) { var n = g.name.toLowerCase(); return words.every(function (w) { return n.indexOf(w) !== -1; }); }).slice(0, 8);
  }
  $('cu-f-find').addEventListener('input', function () {
    var box = $('cu-f-matches'), found = findMatches(this.value);
    box.textContent = '';
    box.hidden = !this.value.trim();
    if (box.hidden) return;
    if (!found.length) { box.appendChild(el('p', 'muted small', 'No segment\'s name has that. Try a street, like Felder.')); return; }
    found.forEach(function (g) {
      var on = picked.indexOf(g.id) !== -1;
      var b = button('lt-cu-match', g.name + (on ? ' · added' : ''), function () {
        if (picked.indexOf(g.id) === -1) picked.push(g.id);
        $('cu-f-find').value = '';
        box.hidden = true;
        drawPicker();
        var m = maps.pick, pts = g.squares.map(function (x) { var p = G.cellCenter(x); return [p.lat, p.lon]; });
        if (m && pts.length) m.fitBounds(pts, { padding: [24, 24], maxZoom: 17 });
      });
      b.id = 'cu-f-match-' + g.id;
      box.appendChild(b);
    });
  });
  $('cu-new').addEventListener('click', function () { edit(null); });
  $('cu-change').addEventListener('click', function () { edit(current()); });
  $('cu-retire').addEventListener('click', function () {
    var c = current();
    if (!window.confirm('Retire ' + c.name + '? It leaves the list for everyone.')) return;
    return send('cleanupRetire', { id: c.id }, $('cu-retire'), 'cu-one-err', function () { openId = ''; });
  });
  $('cu-f-cancel').addEventListener('click', function () { $('cu-form').hidden = true; if (editing) drawOne(); else draw(); });
  $('cu-f-save').addEventListener('click', function () {
    var was = editing;
    return send('cleanupSave', { cleanup: { id: was ? was.id : '', name: $('cu-f-name').value, day: $('cu-f-day').value, starts: $('cu-f-starts').value,
      ends: $('cu-f-ends').value, until: $('cu-f-until').value, segments: picked,
      templates: Array.prototype.filter.call($('cu-f-templates').querySelectorAll('input'), function (x) { return x.checked; }).map(function (x) { return x.value; }),
      need: $('cu-f-need').value } }, $('cu-f-save'), 'cu-f-err', function () {
      editing = null;
      $('cu-form').hidden = true;
      if (was) openId = was.id;
    });
  });
  $('cu-back').addEventListener('click', function () { openId = ''; app.back(); });

  /* ── On the day, on the main page ── */

  var day0 = null;
  function today(d) {
    day0 = d && d.today;
    var t = day0, box = $('cu-today');
    // In Admin Mode only, until team mode's workflows are worked out (S7-P14, |M1221).
    box.hidden = !t || !$('cl-sim').checked;
    if (box.hidden) return;
    // Whoever goes round (S7-P14 round 2, items 4 and 13, |Q1023 (a)): the pickup's piles, the stops, the Supply Mule's miles.
    goesRound(t);
    if (t.roleCard) {
      var who = [t.pickup ? 'the pickup' : '', t.mule ? 'the Supply Mule' : '', t.floats && !t.pickup && !t.mule ? t.teamName + '\'s Team Leader' : ''].filter(String);
      $('cu-today-title').textContent = 'Your cleanup: ' + who.join(' and ');
      $('cu-today-say').textContent = t.name + '.' + (t.pickup ? ' ' + (t.pileCount ? t.pileCount + (t.pileCount === 1 ? ' pile' : ' piles') + ' to pick up.' : 'No piles to pick up yet.') : '') +
        (t.mule || t.floats ? ' ' + (t.stops.length ? t.stops.length + (t.stops.length === 1 ? ' stop' : ' stops') + ' to make.' : 'No stops yet.') : '');
      ['cu-today-word', 'cu-today-weighed', 'cu-today-weigh', 'cu-today-bag', 'cu-today-in', 'cu-today-out', 'cu-today-need', 'cu-today-asked'].forEach(function (k) { $(k).hidden = true; });
      $('cu-today-leave').hidden = t.chip === 'Gone home';
      return;
    }
    // Numbered, in the order they're done (S7-P14 item 7, |C1027).
    $('cu-today-title').textContent = 'Your cleanup: ' + (t.of > 1 ? t.number + '. ' : '') + t.segmentName;
    var next = t.left && t.left.length ? ' Then: ' + t.left.join(', ') + '.' : '';
    $('cu-today-say').textContent = t.done ? 'Checked out. Thank you: your team\'s pounds are in.' + next
      : t.checkin ? 'Checked in at ' + clock(t.inAt) + (t.weighs === 'pickup' ? '. Leave the bags with a pin and a photo as you go: the pickup weighs them. Check out at its end.' : '. Weigh as you go, and check out at its end.') + next
      : t.name + '. Check in when your team starts on ' + t.segmentName + '.' + next;
    $('cu-today-in').hidden = !!t.checkin || t.done;
    $('cu-today-out').hidden = !t.checkin;
    // Going home, on your own phone (item 8): Gone home, and your hours stop now.
    var gone = t.chip === 'Gone home';
    $('cu-today-leave').hidden = gone || t.chip === 'Not here yet' || t.chip === 'Not here today';
    if (gone) { $('cu-today-say').textContent = 'You\'ve gone home. Thank you!'; $('cu-today-in').hidden = true; }
    // Checked in: the word to the crew (item 6), its weighings (items 1, 2), Weigh, and the bags (item 4).
    var on = !!t.checkin, ws = t.weighings || [];
    $('cu-today-word').hidden = !on; $('cu-today-word').textContent = t.word || '';
    $('cu-today-weigh').hidden = !on || t.weighs === 'pickup'; $('cu-today-bag').hidden = !on;
    $('cu-today-weighed').hidden = !on || (!ws.length && !t.withNext);
    $('cu-today-weighed').textContent = (ws.length ? 'Weighed here: ' + t.weighed + ' lb, from ' + ws.length + (ws.length === 1 ? ' weighing.' : ' weighings.') : '') +
      (t.withNext ? (ws.length ? ' ' : '') + 'Your last segment had no weighing: its pounds go in with this one\'s, and neither gets a rate.' : '');
    // The Need button (|Q1021 (a)), and what the crew asked for that isn't met yet.
    $('cu-today-need').hidden = !t.needOn || t.done || gone;
    var asked = $('cu-today-asked');
    asked.textContent = '';
    (t.asked || []).forEach(function (n) {
      asked.appendChild(el('p', null, 'Asked for ' + n.what.join(', ') + ' at ' + clock(n.at) + ': ' +
        (n.as === 'Stop' ? 'on ' + n.to.join(' and ') + '\'s list.' : 'sent to ' + n.to.join(' and ') + ' in Street Talk.')));
    });
    asked.hidden = !asked.childNodes.length;
  }
  // The stops for whoever goes round (|Q1023 (a)), each with Met; the Supply Mule's word and miles (item 13).
  function goesRound(t) {
    var box = $('cu-today-stops'), stops = t.stops || [];
    $('cu-today-piles').hidden = !t.pickup;
    box.textContent = '';
    if (stops.length) box.appendChild(el('p', 'lt-label', 'Stops'));
    stops.forEach(function (n) {
      var row = el('div', 'lt-cu-stop');
      row.id = 'cu-stop-' + n.id;
      row.appendChild(el('p', null, n.teamName + ' · ' + n.segmentName + ' · ' + n.what.join(', ') + (n.note ? ' · ' + n.note : '') + ' · ' + clock(n.at) + (n.by ? ', ' + n.by : '')));
      var b = button('btn btn-secondary', 'Met', function () { send('cleanupNeedDone', { needId: n.id }, b, 'cu-today-say'); });
      b.id = 'cu-stop-met-' + n.id;
      row.appendChild(b);
      box.appendChild(row);
    });
    box.hidden = !stops.length;
    $('cu-today-mule').hidden = !t.mule; $('cu-today-mule').textContent = t.mule ? t.muleWord : '';
    $('cu-today-miles').hidden = !t.mule;
    if (t.mule) {
      var m = t.miles || {}, legs = ['to', 'during', 'back'].filter(function (k) { return m[k] != null; });
      $('cu-today-miles').textContent = legs.length ? 'Your miles: ' + legs.map(function (k) { return m[k] + ' ' + { to: 'to', during: 'during', back: 'back' }[k]; }).join(', ') : 'Your miles';
    }
  }
  /* ── Need (|Q1022 (a)): what the template offers, a note, and where the crew is if the phone says ── */
  $('cu-today-need').addEventListener('click', function () {
    var t = day0, box = $('cu-need-list');
    if (!t) return;
    box.textContent = '';
    (t.needs || []).forEach(function (x, i) {
      var lab = el('label', 'choice-row'), cb = el('input');
      cb.type = 'checkbox'; cb.value = x; cb.id = 'cu-need-' + i;
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + x)); box.appendChild(lab);
    });
    $('cu-need-note').value = ''; $('cu-need-err').textContent = '';
    $('cu-need').hidden = false;
  });
  $('cu-need-cancel').addEventListener('click', function () { $('cu-need').hidden = true; });
  $('cu-need-go').addEventListener('click', function () {
    var t = day0, go = $('cu-need-go');
    var what = Array.prototype.filter.call($('cu-need-list').querySelectorAll('input'), function (x) { return x.checked; }).map(function (x) { return x.value; });
    if (!what.length) { $('cu-need-err').textContent = 'Pick what your crew needs.'; return; }
    var sendIt = function (pos) {
      return send('cleanupNeed', { cleanupId: t.cleanup, what: what, note: $('cu-need-note').value, lat: pos ? pos.coords.latitude : '', lon: pos ? pos.coords.longitude : '' }, go, 'cu-need-err', function (d) {
        $('cu-need').hidden = true;
        var n = ((d.today || {}).asked || []).slice(-1)[0];
        if (app.notice && n) app.notice('Sent: ' + n.what.join(', ') + (n.as === 'Stop' ? ', on ' + n.to.join(' and ') + '\'s list.' : ', to ' + n.to.join(' and ') + ' in Street Talk.'));
      });
    };
    // Where you are helps whoever drives round; without it, the need goes with your segment.
    if (!navigator.geolocation) return sendIt(null);
    go.disabled = true;
    navigator.geolocation.getCurrentPosition(function (p) { go.disabled = false; sendIt(p); }, function () { go.disabled = false; sendIt(null); }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
  });
  /* ── The Supply Mule's miles (item 13, |Q989 (a)) ── */
  function miMode() { var odo = $('cu-mi-mode-odo').checked; $('cu-mi-odo').hidden = !odo; $('cu-mi-miles').hidden = odo; miSum(); }
  function miSum() {
    var r = [0, 1, 2, 3].map(function (i) { var v = $('cu-mi-o' + i).value.trim().replace(/,/g, ''); return v === '' || isNaN(Number(v)) ? null : Number(v); });
    var legs = [['To the cleanup', 0], ['During it', 1], ['Back', 2]].filter(function (x) { return r[x[1]] != null && r[x[1] + 1] != null; })
      .map(function (x) { return x[0] + ': ' + Math.round((r[x[1] + 1] - r[x[1]]) * 10) / 10 + ' mi'; });
    $('cu-mi-sum').textContent = legs.join(' · ');
  }
  $('cu-mi-mode-miles').addEventListener('change', miMode);
  $('cu-mi-mode-odo').addEventListener('change', miMode);
  [0, 1, 2, 3].forEach(function (i) { $('cu-mi-o' + i).addEventListener('input', miSum); });
  $('cu-today-miles').addEventListener('click', function () {
    var t = day0, m = (t && t.miles) || {}, o = m.odometer || [];
    if (!t) return;
    $('cu-mi-to').value = m.to != null ? m.to : ''; $('cu-mi-during').value = m.during != null ? m.during : ''; $('cu-mi-back').value = m.back != null ? m.back : '';
    [0, 1, 2, 3].forEach(function (i) { $('cu-mi-o' + i).value = o[i] != null ? o[i] : ''; });
    $('cu-mi-mode-odo').checked = o.some(function (x) { return x != null; }); $('cu-mi-mode-miles').checked = !$('cu-mi-mode-odo').checked;
    $('cu-mi-err').textContent = '';
    miMode();
    $('cu-mi').hidden = false;
  });
  $('cu-mi-cancel').addEventListener('click', function () { $('cu-mi').hidden = true; });
  $('cu-mi-go').addEventListener('click', function () {
    var t = day0, odo = $('cu-mi-mode-odo').checked;
    return send('cleanupMiles', { cleanupId: t.cleanup, mode: odo ? 'odometer' : 'miles',
      miles: { to: $('cu-mi-to').value, during: $('cu-mi-during').value, back: $('cu-mi-back').value },
      odometer: [0, 1, 2, 3].map(function (i) { return $('cu-mi-o' + i).value; }) }, $('cu-mi-go'), 'cu-mi-err', function () { $('cu-mi').hidden = true; });
  });
  function last(t) { var ws = (t && t.weighings) || []; return ws.length ? ws[ws.length - 1] : null; }
  $('cu-today-weigh').addEventListener('click', function () {
    var t = day0, l = last(t);
    if (!t) return;
    $('cu-w-title').textContent = 'Weigh: ' + t.segmentName;
    $('cu-w-reading').value = ''; $('cu-w-fresh').checked = false; $('cu-w-err').textContent = '';
    $('cu-w-hint').textContent = l ? 'Your last reading: ' + l.reading + ' lb. Bags carried on are weighed whole; the page takes that away.' : 'Weigh all the crew\'s bags together.';
    $('cu-w').hidden = false;
    $('cu-w-reading').focus();
  });
  $('cu-w-cancel').addEventListener('click', function () { $('cu-w').hidden = true; });
  $('cu-w-go').addEventListener('click', function () {
    var t = day0;
    return send('cleanupWeigh', { checkinId: t.checkin, reading: $('cu-w-reading').value, fresh: $('cu-w-fresh').checked }, $('cu-w-go'), 'cu-w-err', function () { $('cu-w').hidden = true; });
  });
  /* ── Leave the bags here (item 4; round 2, items 10 and 11) ── */
  // Where you are is found first, so a pile near is offered: one on your segment to add to, and
  // another segment's to keep yours apart from, saying where yours are. A new pile takes a photo,
  // the skills' way, and more if you like. One press of Save, one pin (|C1171).
  var bag = null;
  function mi(a, b) { return G.dist(G.xy(a.lat, a.lon), G.xy(b.lat, b.lon)) / G.MILE_M; }
  function miles(x) { return x < 0.01 ? 'under 0.01 mi' : x.toFixed(2) + ' mi'; }
  $('cu-today-bag').addEventListener('click', function () {
    var t = day0, box = $('cu-b-whys');
    if (!t) return;
    bag = { pos: null, photos: [] };
    box.textContent = '';
    (t.bagWhys || []).forEach(function (w, i) {
      var lab = el('label', 'choice-row'), r = el('input');
      r.type = 'radio'; r.name = 'cu-b-why'; r.value = w; r.id = 'cu-b-why-' + i;
      r.addEventListener('change', bagMode);
      lab.appendChild(r); lab.appendChild(document.createTextNode(' ' + w)); box.appendChild(lab);
    });
    $('cu-b-near').textContent = ''; $('cu-b-near').hidden = true;
    $('cu-b-apart').hidden = true; $('cu-b-note').value = '';
    $('cu-b-photo').setAttribute('capture', 'environment');
    $('cu-b-err').textContent = '';
    bagShots();
    $('cu-b').hidden = false;
    bagFind();
  });
  function bagFind() {
    var go = $('cu-b-go');
    go.disabled = true; $('cu-b-find').hidden = true;
    if (!navigator.geolocation) { $('cu-b-where').textContent = 'This phone can\'t give its location.'; return; }
    $('cu-b-where').textContent = 'Finding where you are…';
    navigator.geolocation.getCurrentPosition(function (p) {
      if (!bag) return;
      bag.pos = { lat: p.coords.latitude, lon: p.coords.longitude };
      $('cu-b-where').textContent = 'Found you' + (p.coords.accuracy ? ', within ' + Math.round(p.coords.accuracy) + ' m' : '') + ': the pin goes here.';
      $('cu-b-find').hidden = false;
      go.disabled = false;
      bagNear();
    }, function () {
      if (!bag) return;
      $('cu-b-where').textContent = 'Your location couldn\'t be found. Check that this page may use it, and try again outside.';
      $('cu-b-find').hidden = false;
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }
  $('cu-b-find').addEventListener('click', bagFind);
  // Piles near (item 11): your segment's, to add to; another segment's, to keep apart from.
  function bagNear() {
    var t = day0, here = bag.pos, lim = t.nearMi || 0.1, near = $('cu-b-near');
    var piles = (t.piles || []).map(function (p) { return Object.assign({ d: mi(p, here) }, p); }).filter(function (p) { return p.d <= lim; }).sort(function (x, y) { return x.d - y.d; });
    var mine = piles.filter(function (p) { return p.segment === t.segment; });
    bag.other = piles.filter(function (p) { return p.segment !== t.segment; })[0] || null;
    near.textContent = '';
    near.hidden = !mine.length;
    if (mine.length) {
      near.appendChild(el('p', 'lt-label', 'Bags left near here on ' + t.segmentName + '. Add yours to them?'));
      mine.forEach(function (p) {
        var lab = el('label', 'choice-row'), r = el('input');
        r.type = 'radio'; r.name = 'cu-b-to'; r.value = p.id; r.id = 'cu-b-to-' + p.id;
        r.addEventListener('change', bagMode);
        lab.appendChild(r); lab.appendChild(document.createTextNode(' Bags left ' + miles(p.d) + ' away · ' + p.why + ' · ' + p.segmentName + (p.note ? ' · ' + p.note : '')));
        near.appendChild(lab);
      });
      var lab0 = el('label', 'choice-row'), r0 = el('input');
      r0.type = 'radio'; r0.name = 'cu-b-to'; r0.value = ''; r0.id = 'cu-b-to-new'; r0.checked = true;
      r0.addEventListener('change', bagMode);
      lab0.appendChild(r0); lab0.appendChild(document.createTextNode(' A new pile here'));
      near.appendChild(lab0);
    }
    bagMode();
  }
  function bagTo() { var r = document.querySelector('input[name="cu-b-to"]:checked'); return r ? r.value : ''; }
  function bagWhy() { var r = document.querySelector('input[name="cu-b-why"]:checked'); return r ? r.value : ''; }
  // Adding to a pile takes its why, and a photo only if you like; another segment's pile near, bags
  // left for pickup: keep them apart, and say where yours are (|Q988 (a)).
  function bagMode() {
    if (!bag) return;
    var t = day0, to = bagTo(), why = bagWhy(), o = bag.other;
    $('cu-b-whys').hidden = !!to;
    var apart = !!o && (!!to || !why || why === 'Left for pickup');
    $('cu-b-apart').hidden = !apart;
    if (apart) $('cu-b-apart').textContent = o.segmentName + '\'s bags are ' + miles(o.d) + ' from here. Keep yours apart, and say where yours are, like "' + t.segmentName + ' by the sidewalk".';
    $('cu-b-note-label').textContent = apart ? 'Where yours are (it goes on your pin and the pickup\'s list)' : 'Where exactly, if it helps';
    var lab = $('cu-b-photo-btn');
    lab.textContent = bag.photos.length ? 'Add another photo' : to ? 'Take a photo, if you like' : 'Take its photo';
    lab.hidden = bag.photos.length >= 4;
  }
  function bagShots() {
    var box = $('cu-b-shots');
    box.textContent = '';
    bag.photos.forEach(function (url, i) {
      var sh = el('div', 'lt-cu-shot'), im = el('img');
      im.src = url; im.alt = i ? 'Another photo' : 'The bags where you left them';
      var x = button('lt-cu-seg-x', '×', function () { bag.photos.splice(i, 1); bagShots(); });
      x.setAttribute('aria-label', 'Take this photo off');
      sh.appendChild(im); sh.appendChild(x); box.appendChild(sh);
    });
    bagMode();
  }
  // More photos if you like (item 10): a selfie, or something you ran into, so the phone offers its choice after the first.
  $('cu-b-photo').addEventListener('change', function () {
    var f = this.files && this.files[0], inp = this;
    if (!f || !bag) return;
    app.shrinkPhoto(f).then(function (url) {
      bag.photos.push(url); inp.value = ''; inp.removeAttribute('capture');
      $('cu-b-err').textContent = '';
      bagShots();
    }, function () { inp.value = ''; $('cu-b-err').textContent = 'That photo couldn\'t be read. Take it again.'; });
  });
  $('cu-b-cancel').addEventListener('click', function () { $('cu-b').hidden = true; bag = null; });
  $('cu-b-go').addEventListener('click', function () {
    var t = day0, go = $('cu-b-go'), to = bagTo(), why = bagWhy(), note = $('cu-b-note').value.trim();
    if (!bag || !bag.pos) { $('cu-b-err').textContent = 'Wait until you\'re found: the pin goes where you are.'; return; }
    if (!to && !why) { $('cu-b-err').textContent = 'Pick where the bags are.'; return; }
    if (!to && !bag.photos.length) { $('cu-b-err').textContent = 'Take a photo of the bags where you left them.'; return; }
    if (!$('cu-b-apart').hidden && !note) { $('cu-b-err').textContent = 'Say where yours are, so they\'re kept apart.'; return; }
    return send('cleanupBag', { checkinId: t.checkin, lat: bag.pos.lat, lon: bag.pos.lon, why: to ? '' : why, addTo: to, note: note,
      photo: bag.photos[0] || '', photos: bag.photos.slice(1) }, go, 'cu-b-err', function () {
      $('cu-b').hidden = true; bag = null;
      if (app.notice) app.notice(to ? 'Saved: your bags, added to the pile there.' : 'Saved: where the bags are, ' + why.toLowerCase() + '.');
    });
  });
  // Only in Admin Mode (S7-P2, item 12, with |S7-P14): players' pages don't ask.
  var asked = false;
  function onAccount() {
    asked = false;
    if (!app.myToken()) return;
    if (!$('cl-sim').checked) { $('cu-today').hidden = true; return; }
    asked = true;
    load().then(today, function () { $('cu-today').hidden = true; });
  }
  $('cu-today-in').addEventListener('click', function () {
    var t = day0;
    if (!t) return;
    $('cu-in-title').textContent = 'Check in: ' + t.segmentName;
    var list = $('cu-in-list');
    list.textContent = '';
    t.members.forEach(function (m) {
      var line = el('div', 'lt-cu-inrow');
      var lab = el('label', 'choice-row'), cb = el('input');
      cb.type = 'checkbox'; cb.checked = true; cb.value = m.id;
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + m.handle));
      line.appendChild(lab);
      // "+6 under 18, with me" (item 9): counted under them, unnamed.
      var kids = el('label', 'lt-cu-kids');
      var n = el('input'); n.type = 'number'; n.min = '0'; n.max = '30'; n.inputMode = 'numeric'; n.value = ''; n.placeholder = '0';
      n.className = 'lt-cu-kids-n'; n.setAttribute('data-id', m.id); n.setAttribute('aria-label', 'Under 18 with ' + m.handle);
      kids.appendChild(document.createTextNode('+ '));
      kids.appendChild(n);
      kids.appendChild(document.createTextNode(' under 18'));
      line.appendChild(kids);
      list.appendChild(line);
    });
    $('cu-in-err').textContent = '';
    $('cu-in').hidden = false;
  });
  $('cu-in-cancel').addEventListener('click', function () { $('cu-in').hidden = true; });
  $('cu-in-go').addEventListener('click', function () {
    var t = day0, there = Array.prototype.map.call($('cu-in-list').querySelectorAll('input[type=checkbox]:checked'), function (i) { return i.value; });
    var minors = {};
    Array.prototype.forEach.call($('cu-in-list').querySelectorAll('.lt-cu-kids-n'), function (i) { if (i.value !== '') minors[i.getAttribute('data-id')] = Number(i.value); });
    // Where the phone is, if it says quickly: the review flags a check-in far from its segment (S7-P14 round 2, item 15).
    var go = $('cu-in-go'), sendIt = function (p) {
      go.disabled = false;
      return send('cleanupCheckIn', { cleanupId: t.cleanup, segmentId: t.segment, there: there, minors: minors, lat: p ? p.coords.latitude : '', lon: p ? p.coords.longitude : '' }, go, 'cu-in-err', function () {
        $('cu-in').hidden = true;
      });
    };
    if (!navigator.geolocation) return sendIt(null);
    go.disabled = true;
    navigator.geolocation.getCurrentPosition(sendIt, function () { sendIt(null); }, { enableHighAccuracy: false, timeout: 4000, maximumAge: 60000 });
  });
  $('cu-today-leave').addEventListener('click', function () {
    var t = day0;
    if (!t || !window.confirm('Leaving now? Your team sees you\'ve gone home, and your hours stop now.')) return;
    return send('cleanupLeave', { cleanupId: t.cleanup }, $('cu-today-leave'), 'cu-today-say');
  });
  $('cu-today-out').addEventListener('click', function () {
    var t = day0;
    if (!t) return;
    $('cu-out-title').textContent = 'Check out: ' + t.segmentName;
    // Its pounds are its weighings' (item 1); with none, it's weighed with the next segment (item 3, |Q892 (a)).
    var ws = t.weighings || [];
    var byPickup = t.weighs === 'pickup' && !ws.length;
    $('cu-out-say').textContent = ws.length ? 'This segment: ' + t.weighed + ' lb, from ' + ws.length + (ws.length === 1 ? ' weighing.' : ' weighings.')
      : byPickup ? 'Your team doesn\'t weigh: the pickup weighs your piles, and their pounds count for ' + t.segmentName + '.'
      : 'No weighing here yet. Weigh before you leave this segment. Check out without one, and its pounds go in with your next segment\'s weighing, and neither gets a rate.';
    $('cu-out-go').textContent = ws.length || byPickup ? 'Check out' : 'Check out without weighing';
    $('cu-out-err').textContent = '';
    $('cu-out').hidden = false;
  });
  $('cu-out-cancel').addEventListener('click', function () { $('cu-out').hidden = true; });
  $('cu-out-go').addEventListener('click', function () {
    var t = day0;
    return send('cleanupCheckOut', { checkinId: t.checkin }, $('cu-out-go'), 'cu-out-err', function () {
      $('cu-out').hidden = true;
    });
  });

  $('me-go-cleanups').addEventListener('click', open);
  // Cleanups in the top panel, and Your cleanup on the main page, only while
  // Admin Mode is on (S7-P14, |M1221).
  function sync() {
    $('me-go-cleanups').hidden = !$('cl-sim').checked;
    if ($('cl-sim').checked && !asked && app.myToken && app.myToken()) return onAccount();
    today(day0 ? { today: day0 } : null);
  }
  $('cl-sim').addEventListener('change', sync);
  sync();
  return { open: open, onAccount: onAccount, sync: sync };
};
