// The admins' forum in Admin Mode (S5-P28, |Q617 to |Q620, |Q626 to |Q630):
// topics of four kinds, newest activity first, each with its states, its
// replies and its history; votes on a Decision; a player's reports, from
// Report an Issue and Submit an Idea in the top menu; and a notice when
// someone replies in a topic you opened or replied in.
window.LitterForum = function (app) {
  'use strict';
  var $ = app.$;
  var list = null, topic = null, told = false;
  var CLOSED = ['Done', 'Passed', 'Failed', 'Withdrawn', 'No Action Taken', 'Approved', 'Declined', 'Closed'];
  var MOVE_WORDS = { Open: 'Reopen', Done: 'Mark Done', Voting: 'Put to a vote', Withdrawn: 'Withdraw', New: 'Mark New', Seen: 'Mark Seen',
    Planned: 'Mark Planned', Active: 'Mark Active', 'No Action Taken': 'Mark No Action Taken', Decision: 'Make it a Decision' };   // a report's six states (S7-P26, |Q1014)

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(label, cls, go) {
    var b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', go);
    return b;
  }
  function when(ms) {
    return new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function failed(err, where) {
    if (err.code === 'signed-out') return app.signedOut();
    $(where).textContent = err.message;
  }
  function kindWords(t) { return t.kind === 'Report' ? (t.of === 'Idea' ? 'Idea' : 'Issue') : t.kind; }

  /* ── The list ── */

  function open() {
    app.show('v-forum');
    $('forum-form').hidden = true;
    $('forum-list').textContent = '';
    $('forum-note').textContent = 'Loading the Forum…';
    return app.api('forumLoad', { token: app.myToken() }).then(function (d) { list = d; drawList(); }, function (err) { failed(err, 'forum-note'); });
  }
  function drawList() {
    var box = $('forum-list'), kind = $('forum-kind').value, closed = $('forum-closed').checked;
    box.textContent = '';
    var shown = list.topics.filter(function (t) { return (!kind || t.kind === kind) && (closed || CLOSED.indexOf(t.state) === -1); });
    var open = list.topics.filter(function (t) { return CLOSED.indexOf(t.state) === -1; }).length;
    $('forum-note').textContent = (open === 1 ? '1 topic is' : open + ' topics are') + ' still open. ' +
      (list.canVote ? 'As a ' + list.rank + ', you vote on Decisions and move players\' reports.' : 'As an ' + list.rank + ', you read and reply; a Builder or above votes and moves reports.');
    if (!shown.length) box.appendChild(el('p', 'card muted small', list.topics.length ? 'None to show: change what\'s shown above.' : 'No topics yet. Start one above.'));
    // The email digest (|Q635 (a)): asked the first time you open the Forum,
    // then changed here, under the topics (|Q638 (a)).
    var dg = digestBox();
    if (!list.digest || !list.digest.asked) box.appendChild(dg);
    shown.forEach(function (t) {
      var b = el('button', 'card lt-forum-row' + (t.unread || !t.seen ? ' lt-forum-new' : ''));
      b.type = 'button';
      b.dataset.id = t.id;
      var top = el('div', 'lt-forum-top');
      top.appendChild(el('span', 'lt-forum-kind lt-forum-kind-' + t.kind.toLowerCase(), kindWords(t)));
      top.appendChild(el('span', 'lt-forum-state', t.state));
      b.appendChild(top);
      b.appendChild(el('p', 'lt-forum-title', t.title));
      b.appendChild(el('p', 'muted small', 'By ' + t.by + ' · ' + (t.replies === 1 ? '1 reply' : t.replies + ' replies') + (t.unread ? ' · ' + t.unread + ' new' : !t.seen ? ' · new to you' : '') + ' · ' + when(t.active)));
      b.addEventListener('click', function () { openTopic(t.id); });
      box.appendChild(b);
    });
    if (list.digest && list.digest.asked) box.appendChild(dg);
  }
  function hourWords(h) { return h === 0 ? '12 AM' : h < 12 ? h + ' AM' : h === 12 ? '12 PM' : (h - 12) + ' PM'; }
  function digestBox() {
    var d = list.digest || { cadence: 'Off', asked: false, hour: 7 };
    var c = el('section', 'card lt-forum-digest' + (d.asked ? '' : ' lt-forum-ask'));
    c.id = 'forum-digest';
    c.appendChild(el('h3', 'lt-ft-sub', d.asked ? 'Your email digest' : 'Email you new replies in the Forum?'));
    c.appendChild(el('p', 'muted small', 'The new replies by others, in topics you haven\'t read since, grouped by topic with a link to each. Daily goes at ' + hourWords(d.hour) +
      '; Weekly, on Monday at ' + hourWords(d.hour) + '. Nothing new, no email.'));
    var row = el('div', 'lt-forum-cadence');
    ['Off', 'Daily', 'Weekly'].forEach(function (k) {
      var l = el('label');
      var r = el('input');
      r.type = 'radio'; r.name = 'forum-cadence'; r.value = k; r.checked = d.asked ? d.cadence === k : false;
      l.appendChild(r); l.appendChild(document.createTextNode(' ' + k));
      row.appendChild(l);
    });
    c.appendChild(row);
    if (d.asked && d.result) c.appendChild(el('p', 'muted small', 'Last: ' + d.result));
    var err = el('p', 'err');
    err.id = 'forum-digest-err';
    var save = el('button', 'btn btn-primary lt-forum-digest-save', 'Save');
    save.type = 'button';
    save.addEventListener('click', function () {
      var pick = c.querySelector('input[name="forum-cadence"]:checked');
      if (!pick) { err.textContent = 'Choose Off, Daily or Weekly.'; return; }
      app.busy(save, err.id, function () {
        return app.api('forumDigestSave', { token: app.myToken(), cadence: pick.value }).then(function (r) {
          list.digest = r.digest;
          drawList();
          app.notice(pick.value === 'Off' ? 'Your Forum digest is off.' : 'Your Forum digest: ' + pick.value + ', at ' + hourWords(r.digest.hour) + (pick.value === 'Weekly' ? ' on Mondays.' : '.'));
          // Its timer couldn't be made: said plainly, not hidden (S6-P16).
          if (r.timer && !r.timer.ok && pick.value !== 'Off') app.notice(r.timer.say, { key: 'digest-timer' });
        });
      });
    });
    c.appendChild(save);
    c.appendChild(err);
    return c;
  }
  function newForm(show) {
    $('forum-form').hidden = !show;
    $('forum-new').hidden = show;
    $('forum-err').textContent = '';
    if (show) { $('forum-title').value = ''; $('forum-text').value = ''; newKind(); $('forum-title').focus(); }
  }
  function newKind() {
    var k = document.querySelector('input[name="forum-new-kind"]:checked').value;
    $('forum-text-label').textContent = k === 'Decision' ? 'What you propose' : 'What it\'s about';
  }
  function create(e) {
    e.preventDefault();
    var k = document.querySelector('input[name="forum-new-kind"]:checked').value;
    app.busy($('forum-open'), 'forum-err', function () {
      return app.api('forumOpen', { token: app.myToken(), kind: k, title: $('forum-title').value, text: $('forum-text').value }).then(function (d) {
        newForm(false);
        drawTopic(d.topic);
      });
    });
  }

  /* ── A topic ── */

  function openTopic(id) {
    app.show('v-forum-topic');
    $('ft-head').textContent = 'Loading…';
    ['ft-vote', 'ft-moves'].forEach(function (x) { $(x).hidden = true; });
    $('ft-replies').textContent = '';
    return app.api('forumTopic', { token: app.myToken(), topicId: id }).then(function (d) { drawTopic(d.topic); }, function (err) { failed(err, 'ft-head'); });
  }
  function drawTopic(t) {
    topic = t;
    app.show('v-forum-topic');
    var head = $('ft-head');
    head.textContent = '';
    var top = el('div', 'lt-forum-top');
    top.appendChild(el('span', 'lt-forum-kind lt-forum-kind-' + t.kind.toLowerCase(), t.kind === 'Report' ? t.ofWords : t.kind));
    top.appendChild(el('span', 'lt-forum-state', t.state));
    head.appendChild(top);
    head.appendChild(el('h2', 'lt-ft-title', t.title));
    head.appendChild(el('p', 'muted small', 'Opened by ' + t.by + (t.byRank ? ' (' + t.byRank + ')' : '') + ' · ' + when(t.opened)));
    if (t.text) head.appendChild(el('p', 'lt-ft-text', t.text));
    // What the player sees of it (S7-P26, |Q1031 (a)): its state and your notes, not the replies here.
    if (t.kind === 'Report') head.appendChild(el('p', 'muted small', 'The player sees, in Your reports, its state and the note you move it with. Replies here are for admins; what the player adds shows here too.'));
    // Linked both ways: a review, the idea a Decision came from, the Decision an idea became.
    if (t.kind === 'Review') {
      head.appendChild(el('p', 'small', 'A review in Reviews: ' + (t.linkName || t.link) + '. It moves there; talk it through here.'));
      head.appendChild(button('Open in Reviews', 'btn btn-secondary lt-ft-link', function () { if (app.openReviews) app.openReviews(); }));
    }
    if (t.kind === 'Decision' && t.link) head.appendChild(button('From an idea: ' + (t.linkName || t.link), 'btn btn-secondary lt-ft-link', function () { openTopic(t.link); }));
    if (t.kind === 'Report' && t.decision) head.appendChild(button('Its Decision: ' + t.decisionName, 'btn btn-secondary lt-ft-link', function () { openTopic(t.decision); }));
    drawVote(t);
    drawMoves(t);
    var box = $('ft-replies');
    box.textContent = '';
    t.replies.forEach(function (r) {
      var c = el('section', 'card lt-ft-reply');
      c.appendChild(el('p', 'muted small', r.by + (r.rank ? ' (' + r.rank + ')' : '') + ' · ' + when(r.written) + (r.fromReport ? ' · added from Your reports' : '')));
      c.appendChild(el('p', 'lt-ft-text', r.text));
      box.appendChild(c);
    });
    $('ft-text').value = '';
    $('ft-err').textContent = '';
    var h = $('ft-history-list');
    h.textContent = '';
    t.history.forEach(function (x) {
      h.appendChild(el('p', 'small lt-ft-move', when(x.time) + ' · ' + x.by + ': ' + x.move + (x.from || x.to ? ' (' + (x.from ? x.from + ' to ' : '') + x.to + ')' : '') + (x.note ? '. ' + x.note : '')));
    });
  }
  // A Decision's vote: the count as it goes, and your vote if you may vote.
  function drawVote(t) {
    var box = $('ft-vote');
    box.textContent = '';
    box.hidden = t.kind !== 'Decision' || t.state === 'Discussing' || t.state === 'Withdrawn';
    if (box.hidden) return;
    var n = t.votes;
    box.appendChild(el('h3', 'lt-ft-sub', t.state === 'Voting' ? 'Voting until the end of ' + niceDay(t.closes) : 'The vote: ' + t.state));
    box.appendChild(el('p', 'lt-ft-count', 'Approve ' + n.Approve + ' · Reject ' + n.Reject + ' · Abstain ' + n.Abstain));
    box.appendChild(el('p', 'muted small', t.voted + ' of the ' + t.voters + ' who may vote ' + (t.voted === 1 ? 'has' : 'have') + ' voted. More Approve than Reject passes it; Abstain doesn\'t count.' +
      (t.state === 'Voting' ? ' It closes at the end of its day, or once everyone who may vote has.' : '')));
    if (t.state !== 'Voting') return;
    if (!t.canVote) { box.appendChild(el('p', 'small', 'A Builder or above votes; you read and reply.')); return; }
    box.appendChild(el('p', 'small lt-ft-mine', t.myVote ? 'Your vote: ' + t.myVote + '. You can change it until the vote closes.' : 'You haven\'t voted yet.'));
    var row = el('div', 'lt-ft-votes');
    ['Approve', 'Reject', 'Abstain'].forEach(function (v) {
      var b = button(v, 'btn ' + (t.myVote === v ? 'btn-primary' : 'btn-secondary') + ' lt-ft-vote', function () {
        app.busy(b, 'ft-err', function () {
          // The screen shows it: your vote, the count, and the result once it closes.
          return app.api('forumVote', { token: app.myToken(), topicId: t.id, vote: v }).then(function (d) { drawTopic(d.topic); });
        });
      });
      row.appendChild(b);
    });
    box.appendChild(row);
  }
  function niceDay(day) {
    var p = String(day || '').split('-');
    return p.length === 3 ? new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + '.' : day + '.';
  }
  function today(plus) {
    var d = new Date(Date.now() + (plus || 0) * 864e5);
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  // What you may do with it now: each a button, with a note if you like.
  function drawMoves(t) {
    var box = $('ft-moves');
    box.textContent = '';
    box.hidden = !t.can.length;
    if (box.hidden) return;
    var note = null, day = null;
    if (t.can.indexOf('Voting') !== -1) {
      var d = el('div', 'ig');
      var l = el('label', null, 'The vote closes at the end of');
      l.htmlFor = 'ft-closes';
      day = el('input');
      day.type = 'date'; day.id = 'ft-closes'; day.min = today(0); day.value = today(7);
      d.appendChild(l); d.appendChild(day);
      box.appendChild(d);
    }
    if (t.kind === 'Report' || t.kind === 'Discussion' || t.can.indexOf('Withdrawn') !== -1) {
      var n = el('div', 'ig');
      var nl = el('label', null, 'A note with it (optional)');
      nl.htmlFor = 'ft-note';
      note = el('input');
      note.id = 'ft-note'; note.maxLength = 500; note.autocomplete = 'off';
      n.appendChild(nl); n.appendChild(note);
      box.appendChild(n);
    }
    var row = el('div', 'lt-ft-movebtns');
    t.can.forEach(function (to) {
      var b = button(MOVE_WORDS[to] || to, 'btn btn-secondary lt-ft-moveto', function () {
        if (to === 'Withdrawn' && !window.confirm('Withdraw "' + t.title + '"? Its vote, if open, closes with it.')) return;
        app.busy(b, 'ft-err', function () {
          return app.api('forumMove', { token: app.myToken(), topicId: t.id, to: to, note: note ? note.value : '', closes: day ? day.value : '' }).then(function (d) { drawTopic(d.topic); });
        });
      });
      b.dataset.to = to;
      row.appendChild(b);
    });
    box.appendChild(row);
  }
  function reply() {
    var b = $('ft-send');
    app.busy(b, 'ft-err', function () {
      return app.api('forumReply', { token: app.myToken(), topicId: topic.id, text: $('ft-text').value }).then(function (d) { drawTopic(d.topic); });
    });
  }

  // A review's topic, from Reviews: made the first time it's asked for.
  function openReview(id, b) {
    return app.api('forumReview', { token: app.myToken(), reviewId: id }).then(function (d) { drawTopic(d.topic); }, function (err) {
      if (err.code === 'signed-out') return app.signedOut();
      app.notice(err.message);
    });
  }

  /* ── A player's report (|Q593) ── */

  var reportOf = 'Issue';
  function openReport(of) {
    reportOf = of;
    if (app.closePanel) app.closePanel();
    app.notice('');
    // A pop-up over the screen you were on (S6-P41), no longer a screen of its own.
    $('v-report').hidden = false;
    $('rp-title').textContent = of === 'Idea' ? 'Submit an Idea' : 'Report an Issue';
    $('rp-say').textContent = of === 'Idea' ? 'Your idea goes to the Admins, who talk it through.' : 'What went wrong goes to the Admins, who look into it.';
    $('rp-label').textContent = of === 'Idea' ? 'Your idea' : 'What happened? Say which screen you were on, and what you pressed.';
    $('rp-text').value = '';
    $('rp-err').textContent = '';
  }
  function sendReport(e) {
    e.preventDefault();
    app.busy($('rp-send'), 'rp-err', function () {
      return app.api('reportSend', { token: app.myToken(), of: reportOf, text: $('rp-text').value }).then(function () {
        $('v-report').hidden = true;
        app.notice(reportOf === 'Idea' ? 'Sent to the Admins. Thank you for the idea.' : 'Sent to the Admins. Thank you for telling us.');
      });
    });
  }

  /* ── In Admin Mode: the Forum button, and new replies as a notice (|Q620) ── */

  // A topic from the digest's link (?forum=T001): opened once you're signed in.
  var linked = (function () { try { return new URLSearchParams(location.search).get('forum') || ''; } catch (e) { return ''; } })();
  function fromLink() {
    var a = app.me && app.me();
    if (!linked || !a || !a.rank) return;
    var id = linked;
    linked = '';
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* the link stays in the bar */ }
    // The topic is an admin screen, shown only in Admin Mode (S6-P19): an
    // admin's link turns it on first, as the switch in the top panel would.
    if (!$('cl-sim').checked) { $('cl-sim').checked = true; $('cl-sim').dispatchEvent(new Event('change')); }
    openTopic(id);
  }
  function adminOn() { var a = app.me && app.me(); return !!(a && a.rank) && $('cl-sim').checked; }
  function sync() {
    fromLink();
    $('me-go-forum').hidden = !adminOn();
    if (!adminOn() || told) return;
    told = true;
    app.api('forumUnread', { token: app.myToken() }).then(function (d) {
      if (!d.replies) return;
      app.notice('Forum: ' + (d.replies === 1 ? '1 new reply' : d.replies + ' new replies') + ' in ' + (d.topics === 1 ? 'a topic' : d.topics + ' topics') + ' you opened or replied in.',
        { key: 'forum', buttons: [{ label: 'Open the Forum', go: open }] });
    }, function () { told = false; });
  }

  $('cl-sim').addEventListener('change', sync);
  $('me-go-forum').addEventListener('click', function () { if (app.closePanel) app.closePanel(); app.notice(''); open(); });
  $('forum-back').addEventListener('click', function () { if (app.back) app.back(); });
  $('ft-back').addEventListener('click', function () { open(); });
  $('forum-new').addEventListener('click', function () { newForm(true); });
  $('forum-cancel').addEventListener('click', function () { newForm(false); });
  $('forum-form').addEventListener('submit', create);
  Array.prototype.forEach.call(document.querySelectorAll('input[name="forum-new-kind"]'), function (r) { r.addEventListener('change', newKind); });
  $('forum-kind').addEventListener('change', function () { if (list) drawList(); });
  $('forum-closed').addEventListener('change', function () { if (list) drawList(); });
  $('ft-send').addEventListener('click', reply);
  $('me-report-issue').addEventListener('click', function () { openReport('Issue'); });
  $('me-report-idea').addEventListener('click', function () { openReport('Idea'); });
  /* ── Your reports (S7-P26, |Q983, |Q1000; its own screen, |Q1031 (a)) ──
   * Each one you've sent, open ones first (New, Seen, Planned, Active), then
   * closed ones, each newest first. Tap one for its whole text, each change with
   * its note and when, what you've added, and a box to add more: the admins see
   * it in the Forum, under your report. */
  var mine = null, mineOpen = '';
  function reportsScreen() {
    mine = null; mineOpen = '';
    app.show('v-reports');
    window.scrollTo(0, 0);
    drawMine();
    return app.api('reportsMine', { token: app.myToken() }).then(function (d) { mine = d.reports || []; drawMine(); }, function (err) { failed(err, 'yr-err'); });
  }
  function ofWord(r) { return r.of === 'Submit an Idea' ? 'Idea' : 'Issue'; }
  function drawMine() {
    var one = mine && mine.filter(function (r) { return r.id === mineOpen; })[0];
    $('yr-all').hidden = !!one;
    $('yr-one').hidden = !one;
    if (one) return drawOneReport(one);
    var open = $('yr-open'), closed = $('yr-closed');
    open.textContent = ''; closed.textContent = ''; $('yr-err').textContent = '';
    $('yr-none').hidden = !mine || mine.length > 0;
    $('yr-closed-head').hidden = !mine || !mine.some(function (r) { return r.closed; });
    if (!mine) { open.appendChild(el('p', 'muted small', 'Loading…')); return; }
    mine.forEach(function (r) {
      var b = button('', 'lt-forum-row lt-yr-row', function () { mineOpen = r.id; drawMine(); window.scrollTo(0, 0); });
      b.id = 'yr-row-' + r.id;
      var top = el('div', 'lt-forum-top');
      top.appendChild(el('span', 'lt-forum-kind lt-forum-kind-report', ofWord(r)));
      top.appendChild(el('span', 'lt-forum-state', r.state));
      b.appendChild(top);
      b.appendChild(el('div', 'lt-forum-title', r.title));
      b.appendChild(el('div', 'muted small', 'Sent ' + when(r.opened) + (r.updated > r.opened ? ' · last change ' + when(r.updated) : '')));
      (r.closed ? closed : open).appendChild(b);
    });
  }
  function drawOneReport(r) {
    $('yr-one-of').className = 'lt-forum-kind lt-forum-kind-report';
    $('yr-one-of').textContent = ofWord(r);
    $('yr-one-state').textContent = r.state;
    $('yr-one-title').textContent = r.title;
    $('yr-one-sent').textContent = 'You sent it ' + when(r.opened) + ', from ' + r.of + '.';
    $('yr-one-text').textContent = r.text;
    // Its story in order: sent, each change with its note, and what you added.
    var steps = [{ at: r.opened, what: 'You sent it' }].concat(r.moves.map(function (m) { return { at: m.at, what: m.to, text: m.note }; }))
      .concat(r.adds.map(function (x) { return { at: x.at, what: 'You added', text: x.text, mine: true }; }))
      .sort(function (a, b) { return a.at - b.at; });
    var ol = $('yr-one-steps');
    ol.textContent = '';
    steps.forEach(function (x) {
      var li = el('li', x.mine ? 'lt-yr-step-mine' : null);
      li.appendChild(el('div', 'lt-yr-step-when', when(x.at)));
      li.appendChild(el('div', 'lt-yr-step-what', x.what));
      if (x.text) li.appendChild(el('p', 'lt-ft-text', x.text));
      ol.appendChild(li);
    });
    $('yr-one-err').textContent = '';
  }
  $('me-reports').addEventListener('click', function () { if (app.closePanel) app.closePanel(); reportsScreen(); });
  $('yr-add-go').addEventListener('click', function () {
    var b = $('yr-add-go'), id = mineOpen;
    app.busy(b, 'yr-one-err', function () {
      return app.api('reportAdd', { token: app.myToken(), topicId: id, text: $('yr-add').value }).then(function (d) {
        mine = d.reports || [];
        $('yr-add').value = '';
        drawMine();
      });
    });
  });
  $('yr-back').addEventListener('click', function () {
    if (mineOpen) { mineOpen = ''; $('yr-add').value = ''; drawMine(); window.scrollTo(0, 0); return; }
    app.back();
  });
  $('v-report').addEventListener('submit', sendReport);
  $('rp-cancel').addEventListener('click', function () { $('v-report').hidden = true; });

  return { open: open, sync: sync, openReview: openReview, openTopic: openTopic, signedOut: function () { told = false; } };
};
