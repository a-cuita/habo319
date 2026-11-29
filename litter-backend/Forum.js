/**
 * The admins' forum (S5-P28, |M664, |Q617 to |Q620, |Q626 to |Q630, Nov 5):
 * a Forum screen in Admin Mode, with topics and replies, seen by every admin,
 * Apprentice and up (|Q618 (a)). Four kinds of topic (|Q626 (a)), each with
 * its states, like cards on the Build Board:
 *   Discussion: Open, then Done.
 *   Decision: Discussing, then Voting until a set date, then Passed, Failed
 *     or Withdrawn.
 *   Report: a player's Report an Issue or Submit an Idea, from the top menu
 *     (|Q593): New, Seen, Planned, then Done or Won't do, moved by a Builder
 *     or above (|Q630 (a)). An Idea can become a Decision.
 *   Review: a segment submitted to be public, or a piece to add to one, from
 *     Reviews (S5-P19 B), linked both ways; its state is the review's.
 * Votes, as in MoCiSN (|M151 on S3-U2): Approve, Reject or Abstain, one for
 * each Builder or above (|Q627 (a)), changeable until the vote closes: on its
 * date, or once everyone who may vote has (|Q628 (a)). More Approve than
 * Reject passes it, Abstain not counting (|Q629 (a)).
 * Every topic keeps its history: who opened it, who moved it, and when. A
 * reply by someone else in a topic you opened or replied in is a notice in
 * Admin Mode (|Q620). The email digest waits for its questions' answers.
 */
var FORUM_KINDS = ['Discussion', 'Decision', 'Report', 'Review'];
var FORUM_STATES = {
  Discussion: ['Open', 'Done'],
  Decision: ['Discussing', 'Voting', 'Passed', 'Failed', 'Withdrawn'],
  // A player's report, its states the same words for admins and players (S7-P26, |Q1014): Won't do became No Action Taken.
  Report: ['New', 'Seen', 'Planned', 'Active', 'Done', 'No Action Taken']
};
var FORUM_VOTES = ['Approve', 'Reject', 'Abstain'];
// A topic needs no one once it's in one of these (a Review's state is its review's).
var FORUM_CLOSED = ['Done', 'Passed', 'Failed', 'Withdrawn', 'No Action Taken', 'Approved', 'Declined', 'Closed'];
// Topics you haven't opened that wait on you (S7-P26, the plan's item 1, |C1190's
// "if I hadn't read it"): someone else's, still open, until you open it; a
// closed one only if it's new since `since`. Your own, once, if new since `since` (|Q982).
function topicsUnopened_(account, topics, reads, since) {
  var reviews = null;
  return topics.filter(function (t) {
    if (t.by === account.id) return since != null && t.opened > since;
    if (reads[t.id] && reads[t.id].read >= t.opened) return false;
    if (since != null && t.opened > since) return true;
    var state = t.state;
    if (t.kind === 'Review') { reviews = reviews || reviewStates_(); state = (reviews[t.link] || {}).state || 'Closed'; }
    return FORUM_CLOSED.indexOf(state) === -1;
  });
}
var REPORT_OF = { Issue: 'Report an Issue', Idea: 'Submit an Idea' };
var TOPIC_COL = { id: 1, kind: 2, title: 3, state: 4, by: 5, opened: 6, updated: 7, text: 8, of: 9, link: 10, closes: 11 };
var FREPLY_COL = { id: 1, topic: 2, by: 3, written: 4, text: 5 };
var FVOTE_COL = { topic: 1, by: 2, vote: 3, voted: 4 };
var FHIST_COL = { time: 1, topic: 2, by: 3, move: 4, from: 5, to: 6, note: 7 };
var FREAD_COL = { by: 1, topic: 2, read: 3 };
var FORUM_TEXT_MAX = 4000, FORUM_TITLE_MAX = 100;

/* ── Reading ── */

function ms_(v) { return v instanceof Date ? v.getTime() : 0; }
function forumTopics_() {
  return readRows_(TABS.forumTopics, TOPIC_COL).map(function (r) {
    var state = r.get('state');
    if (r.get('kind') === 'Report' && state === 'Won\'t do') state = 'No Action Taken';   // S7-P26, |Q1014
    return { row: r.row, id: r.get('id'), kind: r.get('kind'), title: r.get('title'), state: state, by: r.get('by'), opened: ms_(r.get('opened')),
      updated: ms_(r.get('updated')), text: r.get('text'), of: r.get('of'), link: r.get('link'), closes: String(r.get('closes') instanceof Date ? dayOf_(r.get('closes')) : r.get('closes')) };
  });
}
function forumReplies_() {
  return readRows_(TABS.forumReplies, FREPLY_COL).map(function (r) {
    return { id: r.get('id'), topic: r.get('topic'), by: r.get('by'), written: ms_(r.get('written')), text: r.get('text') };
  });
}
function forumVotes_() {
  return readRows_(TABS.forumVotes, FVOTE_COL).map(function (r) {
    return { row: r.row, topic: r.get('topic'), by: r.get('by'), vote: r.get('vote'), voted: ms_(r.get('voted')) };
  });
}
function forumHistory_() {
  return readRows_(TABS.forumHistory, FHIST_COL).map(function (r) {
    return { time: ms_(r.get('time')), topic: r.get('topic'), by: r.get('by'), move: r.get('move'), from: r.get('from'), to: r.get('to'), note: r.get('note') };
  });
}
function forumReads_(accountId) {
  var out = {};
  readRows_(TABS.forumReads, FREAD_COL).forEach(function (r) { if (r.get('by') === accountId) out[r.get('topic')] = { row: r.row, read: ms_(r.get('read')) }; });
  return out;
}

// A date as the day it falls on here, like 2026-11-12.
function dayOf_(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }

// Who may vote: every Builder or above (|Q627 (a)).
function voters_() { return readAccounts_().filter(function (a) { return rankAtLeast_(a.rank, 'Builder'); }); }

function requireAdmin_(account) { if (!account.rank) throw new Error('The Forum is for HABO\'s admins.'); }

/* ── Writing ── */

function forumHistoryAdd_(topic, account, move, from, to, note) {
  var sheet = getDb_().getSheetByName(TABS.forumHistory.name), row = blankRow_(TABS.forumHistory);
  row[FHIST_COL.time - 1] = new Date(); row[FHIST_COL.topic - 1] = topic; row[FHIST_COL.by - 1] = account ? account.id : '';
  row[FHIST_COL.move - 1] = move; row[FHIST_COL.from - 1] = from || ''; row[FHIST_COL.to - 1] = to || ''; row[FHIST_COL.note - 1] = safeCell_(note || '');
  sheet.getRange(lastRowWith_(sheet, 1) + 1, 1, 1, row.length).setValues([row]);
}
function topicSet_(t, fields) {
  var sheet = getDb_().getSheetByName(TABS.forumTopics.name);
  Object.keys(fields).forEach(function (k) { sheet.getRange(t.row, TOPIC_COL[k]).setValue(fields[k]); t[k] = fields[k] instanceof Date ? fields[k].getTime() : fields[k]; });
}
function topicNew_(account, kind, title, text, state, of, link) {
  var sheet = getDb_().getSheetByName(TABS.forumTopics.name), now = new Date();
  var id = nextId_('T', forumTopics_().map(function (t) { return t.id; }));
  var row = blankRow_(TABS.forumTopics);
  row[TOPIC_COL.id - 1] = id; row[TOPIC_COL.kind - 1] = kind; row[TOPIC_COL.title - 1] = safeCell_(title); row[TOPIC_COL.state - 1] = state;
  row[TOPIC_COL.by - 1] = account.id; row[TOPIC_COL.opened - 1] = now; row[TOPIC_COL.updated - 1] = now; row[TOPIC_COL.text - 1] = safeCell_(text);
  row[TOPIC_COL.of - 1] = of || ''; row[TOPIC_COL.link - 1] = link || '';
  sheet.getRange(lastRowWith_(sheet, 1) + 1, 1, 1, row.length).setValues([row]);
  forumHistoryAdd_(id, account, 'Opened', '', state, kind === 'Report' ? REPORT_OF[of] : '');
  markRead_(account.id, id);
  return id;
}
// You've read a topic up to now: set when you open it, reply in it, or start it.
function markRead_(accountId, topicId) {
  var sheet = getDb_().getSheetByName(TABS.forumReads.name), had = forumReads_(accountId)[topicId];
  if (had) sheet.getRange(had.row, FREAD_COL.read).setValue(new Date());
  else sheet.getRange(lastRowWith_(sheet, 1) + 1, 1, 1, 3).setValues([[accountId, topicId, new Date()]]);
}
function textOf_(v, what) {
  var t = clean_(v, FORUM_TEXT_MAX);
  if (t.length < 2) throw new Error('Write ' + what + ' first.');
  return t;
}

// A vote closes on its date, or sooner once everyone who may vote has. Run
// whenever the forum is read, so no trigger is needed.
function closeVotes_() {
  var open = forumTopics_().filter(function (t) { return t.kind === 'Decision' && t.state === 'Voting'; });
  if (!open.length) return;
  var votes = forumVotes_(), who = voters_().map(function (a) { return a.id; }), today = dayOf_(new Date());
  open.forEach(function (t) {
    var mine = votes.filter(function (v) { return v.topic === t.id; });
    var all = who.length && who.every(function (id) { return mine.some(function (v) { return v.by === id; }); });
    if (!(t.closes && today > t.closes) && !all) return;
    var n = countVotes_(mine), to = n.Approve > n.Reject ? 'Passed' : 'Failed';
    topicSet_(t, { state: to, updated: new Date() });
    forumHistoryAdd_(t.id, null, 'Vote closed', 'Voting', to, (all ? 'Everyone who may vote has voted. ' : 'Its date passed. ') + voteWords_(n));
  });
}
function countVotes_(list) {
  var n = { Approve: 0, Reject: 0, Abstain: 0 };
  list.forEach(function (v) { if (n.hasOwnProperty(v.vote)) n[v.vote]++; });
  return n;
}
function voteWords_(n) { return 'Approve ' + n.Approve + ', Reject ' + n.Reject + ', Abstain ' + n.Abstain + '.'; }

/* ── What the page gets ── */

// A Review topic's state is its review's: New, Recommended, Approved, Declined.
function reviewStates_() {
  var out = {};
  reviewsView_({ rank: 'Apprentice' }).reviews.forEach(function (r) { out[r.id] = { state: r.state, name: r.name }; });
  segmentsAll_().forEach(function (g) { if (!out[g.id] && g.by) out[g.id] = { state: g.accepted ? 'Approved' : g.declined ? 'Declined' : 'New', name: g.name }; });
  return out;
}

// A reply that's news to this admin since `read`: someone else's, or a player's
// addition to their own report from Your reports (S7-P26, |Q1031 (a)), even when
// that player is this admin (|Q982: your own reach you too). A reply written in
// the Forum marks its topic read for its writer, so it never counts for them.
function replyNews_(account, t, r, read) {
  return r.written > read && (r.by !== account.id || (!!t && t.kind === 'Report' && r.by === t.by));
}
function forumView_(account) {
  closeVotes_();
  var people = {}, reads = forumReads_(account.id), replies = forumReplies_(), reviews = null;
  readAccounts_().forEach(function (a) { people[a.id] = a; });
  var list = forumTopics_().map(function (t) {
    var mine = replies.filter(function (r) { return r.topic === t.id; });
    var last = mine.reduce(function (m, r) { return Math.max(m, r.written); }, t.updated);
    var read = reads[t.id] ? reads[t.id].read : 0;
    var state = t.state;
    if (t.kind === 'Review') { reviews = reviews || reviewStates_(); state = (reviews[t.link] || {}).state || 'Closed'; }
    return { id: t.id, kind: t.kind, title: t.title, state: state, by: handleOf_(people[t.by], t.by), opened: t.opened, active: last, of: t.of, link: t.link,
      closes: t.closes, replies: mine.length, unread: mine.filter(function (r) { return replyNews_(account, t, r, read); }).length, seen: !!reads[t.id] };
  });
  list.sort(function (a, b) { return b.active - a.active; });
  return { topics: list, rank: account.rank, canVote: rankAtLeast_(account.rank, 'Builder'), canMove: rankAtLeast_(account.rank, 'Builder'), states: FORUM_STATES,
    digest: digestView_(account.id) };
}
function handleOf_(a, id) { return a ? (a.handle || a.first) : id; }

function topicView_(account, id) {
  var t = forumTopics_().filter(function (x) { return x.id === id; })[0];
  if (!t) throw new Error('That topic isn\'t here any more.');
  var people = {};
  readAccounts_().forEach(function (a) { people[a.id] = a; });
  var who = function (aid) { var a = people[aid]; return { name: handleOf_(a, aid), rank: a ? a.rank : '' }; };
  var out = { id: t.id, kind: t.kind, title: t.title, state: t.state, by: who(t.by).name, byRank: who(t.by).rank, mine: t.by === account.id,
    opened: t.opened, text: t.text, of: t.of, ofWords: REPORT_OF[t.of] || '', link: t.link, closes: t.closes,
    replies: forumReplies_().filter(function (r) { return r.topic === t.id; }).map(function (r) { var p = who(r.by); return { by: p.name, rank: p.rank, written: r.written, text: r.text,
      fromReport: t.kind === 'Report' && r.by === t.by }; }),
    history: forumHistory_().filter(function (h) { return h.topic === t.id; }).map(function (h) { return { time: h.time, by: h.by ? who(h.by).name : 'HABO', move: h.move, from: h.from, to: h.to, note: h.note }; }),
    canVote: rankAtLeast_(account.rank, 'Builder'), canMove: rankAtLeast_(account.rank, 'Builder') };
  if (t.kind === 'Review') {
    var rv = reviewStates_()[t.link] || { state: 'Closed', name: t.link };
    out.state = rv.state; out.linkName = rv.name;
  }
  if (t.kind === 'Decision') {
    var votes = forumVotes_().filter(function (v) { return v.topic === t.id; }), mineV = votes.filter(function (v) { return v.by === account.id; })[0];
    out.votes = countVotes_(votes);
    out.myVote = mineV ? mineV.vote : '';
    out.voters = voters_().length;
    out.voted = votes.length;
    if (t.link) { var from = forumTopics_().filter(function (x) { return x.id === t.link; })[0]; if (from) out.linkName = from.title; }
  }
  // An Idea made a Decision: its Decision.
  if (t.kind === 'Report') {
    var d = forumTopics_().filter(function (x) { return x.kind === 'Decision' && x.link === t.id; })[0];
    if (d) { out.decision = d.id; out.decisionName = d.title; }
  }
  // What this admin may do with it now.
  var opener = t.by === account.id, builder = rankAtLeast_(account.rank, 'Builder');
  out.can = [];
  if (t.kind === 'Discussion' && (opener || builder)) out.can.push(t.state === 'Done' ? 'Open' : 'Done');
  if (t.kind === 'Decision' && t.state === 'Discussing' && (opener || builder)) out.can.push('Voting');
  if (t.kind === 'Decision' && opener && (t.state === 'Discussing' || t.state === 'Voting')) out.can.push('Withdrawn');
  if (t.kind === 'Report' && builder) FORUM_STATES.Report.forEach(function (s) { if (s !== t.state) out.can.push(s); });
  if (t.kind === 'Report' && builder && t.of === 'Idea' && !out.decision) out.can.push('Decision');
  return out;
}

/* ── Called from the page ── */

function forumLoad_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  requireAdmin_(account);
  return forumLock_(function () { return forumView_(account); });
}

// One topic, in full; reading it marks it read.
function forumTopic_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  requireAdmin_(account);
  var id = clean_(req.topicId, 20);
  return forumLock_(function () {
    closeVotes_();
    // A player's report is Seen the first time an admin opens it (S7-P26): the player hears it in Street Talk.
    var t = forumTopics_().filter(function (x) { return x.id === id; })[0];
    if (t && t.kind === 'Report' && t.state === 'New') {
      topicSet_(t, { state: 'Seen', updated: new Date() });
      forumHistoryAdd_(t.id, account, 'Moved', 'New', 'Seen', '');
    }
    var out = topicView_(account, id);
    markRead_(account.id, id);
    return { topic: out };
  });
}

// A new Discussion or Decision, by any admin.
function forumOpen_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  requireAdmin_(account);
  var kind = String(req.kind || '');
  if (kind !== 'Discussion' && kind !== 'Decision') throw new Error('Choose Discussion or Decision.');
  var title = clean_(req.title, FORUM_TITLE_MAX);
  if (title.length < 2) throw new Error('Give it a title.');
  var text = textOf_(req.text, kind === 'Decision' ? 'what you propose' : 'what it\'s about');
  return forumLock_(function () {
    var id = topicNew_(account, kind, title, text, FORUM_STATES[kind][0]);
    return { topic: topicView_(account, id) };
  });
}

// One reply written under a topic, from the Forum or from Your reports.
function replyWrite_(t, account, text) {
  var sheet = getDb_().getSheetByName(TABS.forumReplies.name), now = new Date();
  var rid = nextId_('FR', forumReplies_().map(function (r) { return r.id; }));
  sheet.getRange(lastRowWith_(sheet, 1) + 1, 1, 1, 5).setValues([[rid, t.id, account.id, now, safeCell_(text)]]);
  topicSet_(t, { updated: now });
}
// A reply, by any admin, on any topic.
function forumReply_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  requireAdmin_(account);
  var text = textOf_(req.text, 'your reply');
  var id = clean_(req.topicId, 20);
  return forumLock_(function () {
    var t = forumTopics_().filter(function (x) { return x.id === id; })[0];
    if (!t) throw new Error('That topic isn\'t here any more.');
    replyWrite_(t, account, text);
    markRead_(account.id, t.id);
    return { topic: topicView_(account, t.id) };
  });
}

// A topic moved to another state, by whoever may (see topicView_'s `can`).
function forumMove_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  requireAdmin_(account);
  var id = clean_(req.topicId, 20), to = String(req.to || ''), note = clean_(req.note, 500);
  return forumLock_(function () {
    closeVotes_();
    var view = topicView_(account, id);
    if (view.can.indexOf(to) === -1) throw new Error(moveRefusal_(view, to));
    var t = forumTopics_().filter(function (x) { return x.id === id; })[0], from = t.state;
    if (to === 'Decision') {
      // An Idea made a Decision: a new Decision topic, linked to the Idea.
      var did = topicNew_(account, 'Decision', clean_('Idea: ' + t.title, FORUM_TITLE_MAX), t.text, 'Discussing', '', t.id);
      forumHistoryAdd_(t.id, account, 'Made a Decision', '', '', did);
      return { topic: topicView_(account, did) };
    }
    var fields = { state: to, updated: new Date() };
    if (to === 'Voting') {
      var day = String(req.closes || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Choose the day the vote closes.');
      if (day < dayOf_(new Date())) throw new Error('The vote can\'t close before today.');
      fields.closes = day;
      note = (note ? note + ' ' : '') + 'Closes at the end of ' + day + '.';
    }
    topicSet_(t, fields);
    forumHistoryAdd_(t.id, account, 'Moved', from, to, note);
    closeVotes_();
    return { topic: topicView_(account, t.id) };
  });
}
function moveRefusal_(view, to) {
  if (view.kind === 'Report') return 'A Builder or above moves a player\'s report.';
  if (view.kind === 'Decision' && to === 'Withdrawn') return 'Only the admin who opened it can withdraw it, before the vote closes.';
  if (view.kind === 'Decision' && to === 'Voting') return view.state === 'Discussing' ? 'The admin who opened it, or a Builder or above, puts it to a vote.' : 'It isn\'t being discussed any more.';
  if (view.kind === 'Review') return 'A review moves in Reviews.';
  return 'The admin who opened it, or a Builder or above, can do that.';
}

// A vote on a Decision, by a Builder or above, changeable until it closes.
function forumVote_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  requireAdmin_(account);
  if (!rankAtLeast_(account.rank, 'Builder')) throw new Error('A Builder or above votes; an Apprentice reads and replies.');
  var vote = String(req.vote || '');
  if (FORUM_VOTES.indexOf(vote) === -1) throw new Error('Vote Approve, Reject or Abstain.');
  var id = clean_(req.topicId, 20);
  return forumLock_(function () {
    closeVotes_();
    var t = forumTopics_().filter(function (x) { return x.id === id; })[0];
    if (!t || t.kind !== 'Decision') throw new Error('That isn\'t a Decision.');
    if (t.state !== 'Voting') throw new Error('Its vote isn\'t open.');
    var sheet = getDb_().getSheetByName(TABS.forumVotes.name);
    var had = forumVotes_().filter(function (v) { return v.topic === id && v.by === account.id; })[0];
    if (had) sheet.getRange(had.row, FVOTE_COL.vote, 1, 2).setValues([[vote, new Date()]]);
    else sheet.getRange(lastRowWith_(sheet, 1) + 1, 1, 1, 4).setValues([[id, account.id, vote, new Date()]]);
    topicSet_(t, { updated: new Date() });
    closeVotes_();
    return { topic: topicView_(account, id) };
  });
}

// The Forum topic for a review, made the first time it's asked for.
function forumReview_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  requireAdmin_(account);
  var rid = clean_(req.reviewId, 20);
  return forumLock_(function () {
    var had = forumTopics_().filter(function (t) { return t.kind === 'Review' && t.link === rid; })[0];
    if (had) return { topic: topicView_(account, had.id) };
    var rv = reviewStates_()[rid];
    if (!rv) throw new Error('That review isn\'t here any more.');
    var id = topicNew_(account, 'Review', clean_(rv.name, FORUM_TITLE_MAX), '', '', '', rid);
    return { topic: topicView_(account, id) };
  });
}

// A player's report, from the top menu: Report an Issue or Submit an Idea.
function reportSend_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var of = String(req.of || '');
  if (!REPORT_OF[of]) throw new Error('Choose Report an Issue or Submit an Idea.');
  var text = textOf_(req.text, of === 'Idea' ? 'your idea' : 'what happened');
  return forumLock_(function () {
    // At most 10 an hour from one account.
    var hour = Date.now() - 3600000;
    if (forumTopics_().filter(function (t) { return t.kind === 'Report' && t.by === account.id && t.opened > hour; }).length >= 10) throw new Error('That\'s 10 this hour. Try again later.');
    var first = text.split(/\r?\n/)[0];
    var title = first.length > 80 ? first.slice(0, 79).replace(/\s+\S*$/, '') + '…' : first;
    var id = topicNew_(account, 'Report', title, text, 'New', of);
    return { id: id };
  });
}

// New replies by others in the topics you opened or replied in, since you
// last read each: for the notice in Admin Mode.
function forumUnread_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  if (!account.rank) return { replies: 0, topics: 0 };
  var reads = forumReads_(account.id), replies = forumReplies_(), mine = {};
  forumTopics_().forEach(function (t) { if (t.by === account.id) mine[t.id] = true; });
  replies.forEach(function (r) { if (r.by === account.id) mine[r.topic] = true; });
  var news = replies.filter(function (r) { return mine[r.topic] && r.by !== account.id && r.written > (reads[r.topic] ? reads[r.topic].read : 0); });
  var topics = {};
  news.forEach(function (r) { topics[r.topic] = true; });
  return { replies: news.length, topics: Object.keys(topics).length, ids: Object.keys(topics) };
}

/* ── A player's reports (S7-P26) ──
 * Players have no Forum. Each report they send keeps a state they can see
 * (|Q983), from Your reports on the main page and `reports` in Street Talk
 * (|Q1000: both), and each change is a line to them in Street Talk, with the
 * admin's note if there is one (|Q1001 (a)). The lines come from the Forum's
 * own history, so nothing new is kept for them.
 */
function reportsOf_(accountId) {
  var hist = forumHistory_(), replies = forumReplies_();
  return forumTopics_().filter(function (t) { return t.kind === 'Report' && t.by === accountId; }).map(function (t) {
    var moves = hist.filter(function (h) { return h.topic === t.id && h.move === 'Moved' && h.to; });
    var last = moves[moves.length - 1];
    // Its whole text, and what they've added since from Your reports (|Q1031 (a)). Admins' replies stay in the Forum.
    return { id: t.id, of: REPORT_OF[t.of] || t.of, title: t.title, state: t.state, opened: t.opened, updated: t.updated, text: String(t.text || ''),
      closed: FORUM_CLOSED.indexOf(t.state) !== -1, note: last && last.note ? last.note : '',
      moves: moves.map(function (h) { return { at: h.time, to: h.to === 'Won\'t do' ? 'No Action Taken' : h.to, note: h.note || '' }; }),
      adds: replies.filter(function (r) { return r.topic === t.id && r.by === accountId; }).map(function (r) { return { at: r.written, text: r.text }; }) };
  }).sort(function (a, b) { return b.opened - a.opened; });
}
function reportsMine_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  return { reports: reportsOf_(account.id) };
}
// Adding to one of your reports (S7-P26, |Q1031 (a)): the admins see it in the
// Forum as your reply under it, and the Questmaster tells them in Street Talk.
// It doesn't mark the topic read, so if you're an admin too it reaches you there.
var REPORT_ADDS_AN_HOUR = 10;
function reportAdd_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var text = textOf_(req.text, 'what you want to add');
  var id = clean_(req.topicId, 20);
  return forumLock_(function () {
    var t = forumTopics_().filter(function (x) { return x.id === id; })[0];
    if (!t || t.kind !== 'Report' || t.by !== account.id) throw new Error('That isn\'t one of your reports.');
    var hour = Date.now() - 3600000, mine = {};
    forumTopics_().forEach(function (x) { if (x.kind === 'Report' && x.by === account.id) mine[x.id] = true; });
    if (forumReplies_().filter(function (r) { return mine[r.topic] && r.by === account.id && r.written > hour; }).length >= REPORT_ADDS_AN_HOUR) throw new Error('That\'s ' + REPORT_ADDS_AN_HOUR + ' this hour. Try again later.');
    replyWrite_(t, account, text);
    return { reports: reportsOf_(account.id) };
  });
}
// Street Talk's lines for one player: each change to a report of theirs.
function reportLines_(accountId) {
  var out = [];
  reportsOf_(accountId).forEach(function (r) {
    r.moves.forEach(function (m) {
      out.push({ at: m.at, mine: true, kind: 'report', text: 'Your report "' + r.title + '" is ' + m.to + (m.note ? ': ' + m.note : '.') });
    });
  });
  return out;
}
// A report coming in, in Street Talk for an admin in Admin Mode (|C1266): the
// Questmaster's line, with the Forum a tap away. The last fortnight's.
var REPORT_LINE_DAYS = 14;
function reportArrivedLines_(account, admin) {
  if (!admin || !account.rank) return [];
  var since = Date.now() - REPORT_LINE_DAYS * DAY_MS, names = handlesById_(), qm = qmName_();
  var topics = forumTopics_().filter(function (t) { return t.kind === 'Report'; }), byId = {};
  topics.forEach(function (t) { byId[t.id] = t; });
  var arrived = topics.filter(function (t) { return t.opened > since; }).map(function (t) {
    return { at: t.opened, kind: 'qm', who: qm, id: 'qm-report-' + t.id, mine: false,
      text: 'tells you, "A new report from ' + (names[t.by] || 'a player') + ': "' + t.title + '" (' + (REPORT_OF[t.of] || 'a report') + ')."', actions: [{ label: 'Forum', open: 'forum' }] };
  });
  // What a player adds to their report from Your reports (|Q1031 (a)).
  var added = forumReplies_().filter(function (r) { var t = byId[r.topic]; return t && r.by === t.by && r.written > since; }).map(function (r) {
    var t = byId[r.topic], say = r.text.length > 80 ? r.text.slice(0, 79).replace(/\s+\S*$/, '') + '…' : r.text;
    return { at: r.written, kind: 'qm', who: qm, id: 'qm-report-add-' + r.id, mine: false,
      text: 'tells you, "' + (names[r.by] || 'A player') + ' added to their report "' + t.title + '": ' + say + '"', actions: [{ label: 'Forum', open: 'forum' }] };
  });
  return arrived.concat(added);
}
// What waits on an admin, for the Questmaster's greeting when Admin Mode
// turns on (S7-P26, |Q984 (a)): topics not opened yet and new replies in the
// Forum, and what's open in Reviews. A report still New, which no admin has
// opened, waits on every admin, whoever sent it (|C1265).
function adminWaiting_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  if (!account.rank) throw new Error('This is for HABO\'s admins.');
  var reads = forumReads_(account.id), topics = forumTopics_();
  var ids = topicsUnopened_(account, topics, reads, null).map(function (t) { return t.id; });
  topics.forEach(function (t) { if (t.kind === 'Report' && t.state === 'New' && ids.indexOf(t.id) === -1) ids.push(t.id); });
  // A report its player has added to since you last read it (|Q1031 (a)), and new replies in your own topics: each topic once.
  var byId = {};
  topics.forEach(function (t) { byId[t.id] = t; });
  forumReplies_().forEach(function (r) {
    var t = byId[r.topic];
    if (t && t.kind === 'Report' && r.by === t.by && replyNews_(account, t, r, reads[t.id] ? reads[t.id].read : 0) && ids.indexOf(t.id) === -1) ids.push(t.id);
  });
  forumUnread_(req).ids.forEach(function (tid) { if (ids.indexOf(tid) === -1) ids.push(tid); });
  var reviews = 0;
  try { reviews = (reviewsView_(account).reviews || []).filter(function (r) { return r.open; }).length; } catch (e) { reviews = 0; }
  return { forum: ids.length, reviews: reviews, rank: account.rank };
}

/* ── The email digest (S5-P28 round 2, |Q634 to |Q638, all (a)) ──
 * Each admin's digest is Off, Daily or Weekly, asked the first time they
 * open the Forum, and changed there (no link in the email changes it, since
 * mail scanners open links). It holds the new replies by others (and what a
 * player adds to their report, the admin's own too), in topics the admin hasn't read since, grouped by topic with a link to each. It goes
 * at one hour of the day, set in Settings (Monday at that hour for Weekly),
 * from an hourly trigger you add once in the Apps Script editor. Coalition
 * Builder's advice (|M817): the cutoff moves only after a send that worked,
 * or a check that found nothing new; a missed hour catches up later that day.
 */
var DIGEST_COL = { by: 1, cadence: 2, asked: 3, since: 4, sent: 5, result: 6 };
var DIGEST_CADENCES = ['Off', 'Daily', 'Weekly'];
var SETTING_DIGEST_HOUR = 'Forum digest hour';

function digestRows_() {
  return readRows_(TABS.forumDigest, DIGEST_COL).map(function (r) {
    return { row: r.row, by: r.get('by'), cadence: DIGEST_CADENCES.indexOf(r.get('cadence')) >= 0 ? r.get('cadence') : 'Off', asked: ms_(r.get('asked')),
      since: ms_(r.get('since')), sent: ms_(r.get('sent')), result: r.get('result') };
  });
}
function digestOf_(accountId) { return digestRows_().filter(function (d) { return d.by === accountId; })[0] || null; }
function digestView_(accountId) {
  var d = digestOf_(accountId);
  return { cadence: d ? d.cadence : 'Off', asked: !!(d && d.asked), hour: digestHour_(), result: d ? d.result : '' };
}
function digestHour_() {
  var n = Number(getSetting_(SETTING_DIGEST_HOUR));
  return getSetting_(SETTING_DIGEST_HOUR).trim() !== '' && n >= 0 && n <= 23 ? Math.floor(n) : 7;
}
function digestWrite_(d, fields) {
  // Under the lock, so what was read before it is read again after (S6-P1).
  forumLock_(function () {
    var sheet = getDb_().getSheetByName(TABS.forumDigest.name);
    Object.keys(fields).forEach(function (k) { sheet.getRange(d.row, DIGEST_COL[k]).setValue(fields[k]); });
  });
}

// An admin's choice, from the Forum: Off, Daily or Weekly.
function forumDigestSave_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  requireAdmin_(account);
  var cadence = String(req.cadence || '');
  if (DIGEST_CADENCES.indexOf(cadence) === -1) throw new Error('Choose Off, Daily or Weekly.');
  return forumLock_(function () {
    var d = digestOf_(account.id), now = new Date();
    if (!d) {
      var sheet = getDb_().getSheetByName(TABS.forumDigest.name);
      // Last sent counts as now, so the first one goes at the next time it's due, not at once.
      sheet.getRange(lastRowWith_(sheet, 1) + 1, 1, 1, 6).setValues([[account.id, cadence, now, now, now, '']]);
    } else {
      var fields = { cadence: cadence, asked: d.asked ? new Date(d.asked) : now };
      // Changed: it goes at its next time, not at once. Turned on from Off:
      // only replies from now on. Daily to Weekly keeps what's waiting.
      if (d.cadence !== cadence) fields.sent = now;
      if (d.cadence === 'Off' && cadence !== 'Off') fields.since = now;
      digestWrite_(d, fields);
    }
    logChange_(account.email, 'Forum digest', account.id, 'Cadence', d ? d.cadence : '', cadence);
    // The digest's own timer (S6-P16): made when anyone's digest is on,
    // removed when every one is off. If Google hasn't allowed the app to make
    // it, the save says so, rather than "saved" with no timer (|M961, point 4).
    var timer = digestTimerSync_();
    return { digest: digestView_(account.id), timer: timer };
  });
}

/* ── The digest's own timer (S6-P16, Coalition Builder's |M961) ── */

// The app makes its hourly timer itself; nobody adds one in the editor. Any
// old one goes first, so there's only ever one. Making it needs Google's
// "script.scriptapp" allowance, given once by the owner.
var DIGEST_HANDLER = 'forumDigestTick';
function digestTriggers_() {
  return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === DIGEST_HANDLER; });
}
function digestTimerSync_() {
  try {
    var on = digestRows_().some(function (d) { return d.cadence === 'Daily' || d.cadence === 'Weekly'; });
    digestTriggers_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
    if (on) ScriptApp.newTrigger(DIGEST_HANDLER).timeBased().everyHours(1).create();
    return digestTimerState_(on);
  } catch (e) {
    return { ok: false, count: 0, say: 'The digest can\'t send yet: Google hasn\'t allowed the app to make its hourly timer (' + String(e && e.message || e).slice(0, 160) + ').' };
  }
}
// How many timers there are, in words: one is right; none while digests
// are on, or more than one, is a warning (|M961, point 4).
function digestTimerState_(on) {
  try {
    if (on === undefined) on = digestRows_().some(function (d) { return d.cadence === 'Daily' || d.cadence === 'Weekly'; });
    var n = digestTriggers_().length;
    if (n === 1) return { ok: true, count: 1, say: 'The digest\'s timer: 1, every hour.' };
    if (!n) return { ok: !on, count: 0, say: on ? 'The digest\'s timer: none, so no digest goes. Save anyone\'s digest choice in the Forum to make it.' : 'The digest\'s timer: none, since every digest is off.' };
    return { ok: false, count: n, say: 'The digest\'s timer: ' + n + ', where there should be 1. Save anyone\'s digest choice in the Forum to put it right.' };
  } catch (e) {
    return { ok: false, count: 0, say: 'The digest\'s timer can\'t be read: Google hasn\'t allowed the app to manage its timers yet.' };
  }
}
// Each run stays under the day's email allowance (|M961, point 4): free
// Gmail sends to about 100 people a day; the digest stops at 90.
var DIGEST_DAILY_CAP = 90;
function digestSentToday_(now) {
  var tz = Session.getScriptTimeZone(), today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  return digestRows_().filter(function (d) { return d.sent && /^Sent /.test(String(d.result || '')) && Utilities.formatDate(new Date(d.sent), tz, 'yyyy-MM-dd') === today; }).length;
}

// When this admin's digest was last due: today at the hour (Daily), or this
// week's Monday at the hour (Weekly). Null for Off.
function digestDueAt_(cadence, now, hour) {
  if (cadence !== 'Daily' && cadence !== 'Weekly') return null;
  var tz = Session.getScriptTimeZone();
  var day = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  if (cadence === 'Weekly') {
    // Back to this week's Monday, by the calendar date alone.
    var p = day.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    d = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY_MS);
    day = d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
  }
  return Utilities.parseDate(day + ' ' + ('0' + hour).slice(-2) + ':00', tz, 'yyyy-MM-dd HH:mm');
}

// What one admin's digest holds now: new replies by others, newer than both
// the cutoff and when the admin last read each topic, grouped by topic,
// the most recently active first.
function digestItems_(account, since, topics, replies, people) {
  var reads = forumReads_(account.id), byTopic = {};
  // Topics you haven't opened, your own new ones included (S7-P26, |Q982), listed first.
  var fresh = topicsUnopened_(account, topics, reads, since).map(function (t) {
    var p = people[t.by], text = String(t.text || '');
    return { id: t.id, title: t.title, kind: t.kind, last: t.opened, isNew: true, older: t.opened <= since, by: p ? (p.handle || p.first) : t.by, opened: t.opened,
      text: text.length > 300 ? text.slice(0, 299) + '…' : text, replies: [] };
  }).sort(function (a, b) { return b.last - a.last; });
  var topicOf = {};
  topics.forEach(function (t) { topicOf[t.id] = t; });
  replies.forEach(function (r) {
    var read = reads[r.topic] ? reads[r.topic].read : 0;
    if (r.written <= since || !replyNews_(account, topicOf[r.topic], r, read)) return;
    (byTopic[r.topic] = byTopic[r.topic] || []).push(r);
  });
  var olds = Object.keys(byTopic).map(function (id) {
    var t = topics.filter(function (x) { return x.id === id; })[0] || { id: id, title: id, kind: '' };
    var list = byTopic[id].sort(function (a, b) { return a.written - b.written; });
    return { id: id, title: t.title, kind: t.kind, last: list[list.length - 1].written,
      replies: list.map(function (r) { var p = people[r.by]; return { by: p ? (p.handle || p.first) : r.by, written: r.written, text: r.text.length > 300 ? r.text.slice(0, 299) + '…' : r.text }; }) };
  }).sort(function (a, b) { return b.last - a.last; });
  fresh.forEach(function (g) { var o = olds.filter(function (x) { return x.id === g.id; })[0]; if (o) g.replies = o.replies; });
  return fresh.concat(olds.filter(function (o) { return !fresh.some(function (g) { return g.id === o.id; }); }));
}

function digestMail_(account, groups) {
  var n = groups.reduce(function (t, g) { return t + g.replies.length; }, 0), fresh = groups.filter(function (g) { return g.isNew && !g.older; }).length,
    waiting = groups.filter(function (g) { return g.older; }).length;
  var url = String(getSetting_(SETTING_PUBLIC_URL) || DEFAULT_PUBLIC_URL).trim();
  var tz = Session.getScriptTimeZone();
  var when = function (ms) { return Utilities.formatDate(new Date(ms), tz, 'MMM d, h:mm a'); };
  var link = function (g) { return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'forum=' + encodeURIComponent(g.id); };
  var parts = [];
  if (fresh) parts.push(fresh === 1 ? '1 new topic' : fresh + ' new topics');
  if (waiting) parts.push((waiting === 1 ? '1 topic' : waiting + ' topics') + ' not opened yet');
  if (n) parts.push((n === 1 ? '1 new reply' : n + ' new replies') + (fresh || waiting ? '' : ' in ' + (groups.length === 1 ? '1 topic' : groups.length + ' topics')));
  var subject = 'HABO Forum: ' + (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0]);
  // Not "by others" since S7-P26 (|Q1031 (a)): what you add to your own report from Your reports comes too.
  var head = fresh || waiting ? 'New in the HABO Forum: topics you haven\'t opened, then new replies in topics you haven\'t read since.' : 'New replies in the HABO Forum, in topics you haven\'t read since.';
  var kindOf = function (g) { return (g.kind || 'topic').toLowerCase(); };
  var topicLine = function (g) { return !g.isNew ? '' : (g.older ? kindOf(g).charAt(0).toUpperCase() + kindOf(g).slice(1) : 'New ' + kindOf(g)) + ' by ' + g.by + ', ' + when(g.opened) + ': ' + g.text; };
  var tagOf = function (g) { return (g.older ? 'not opened yet' : 'new topic') + (g.replies.length ? ', ' + g.replies.length + ' new ' + (g.replies.length === 1 ? 'reply' : 'replies') : ''); };
  var foot = 'To change this email or turn it off, open the Forum in Admin Mode: Your email digest. Replying to this email doesn\'t post in the Forum.';
  var plain = [head, '']
    .concat([].concat.apply([], groups.map(function (g) {
      return [g.title + (g.isNew ? ' (' + tagOf(g) + ')' : ' (' + (g.replies.length === 1 ? '1 new' : g.replies.length + ' new') + ')'), link(g)].concat(g.isNew ? ['  ' + topicLine(g)] : [])
        .concat(g.replies.map(function (r) { return '  ' + r.by + ', ' + when(r.written) + ': ' + r.text; })).concat(['']);
    }))).concat([foot]).join('\n');
  var html = '<p>' + htmlEscape_(head) + '</p>' + groups.map(function (g) {
    var tag = g.isNew ? tagOf(g) : (g.replies.length === 1 ? '1 new' : g.replies.length + ' new');
    return '<h3 style="margin:16px 0 4px"><a href="' + htmlEscape_(link(g)) + '">' + htmlEscape_(g.title) + '</a> <span style="color:#666;font-weight:normal">(' + tag + ')</span></h3>' +
      (g.isNew ? '<p style="margin:4px 0 8px">' + htmlEscape_(topicLine(g)).replace(/\n/g, '<br>') + '</p>' : '') +
      g.replies.map(function (r) { return '<p style="margin:4px 0 8px"><b>' + htmlEscape_(r.by) + '</b>, ' + htmlEscape_(when(r.written)) + '<br>' + htmlEscape_(r.text).replace(/\n/g, '<br>') + '</p>'; }).join('');
  }).join('') + '<p style="color:#666;font-size:13px;margin-top:20px">' + htmlEscape_(foot) + '</p>';
  // sendMail_ answers { ok, why } rather than throwing: a failure keeps the cutoff.
  var r = sendMail_(account.email, subject, plain, html);
  if (!r.ok) throw new Error(r.why || 'the email didn\'t go');
  return n;
}

// Each hour, from the timer the app makes itself (S6-P16): each admin whose
// digest is due gets it, or nothing if nothing's new.
// The Forum's own writes, under the lock: they touch nothing kept_ keeps,
// so what's kept stays kept (S6-P1).
function forumLock_(fn) { return withLock_(fn, true); }

function forumDigestTick() {
  // A trigger starts here, not through dispatch_, so nothing kept is carried in (S6-P1).
  forgetReads_();
  ensureSchema_();
  // Gchat's old lines to cold storage, every hour too (S6-P50).
  try { withLock_(gchatColdMove_); } catch (e) { /* it tries again next hour, or at the next gchat line */ }
  var now = new Date(), hour = digestHour_();
  var due = digestRows_().filter(function (d) {
    var at = digestDueAt_(d.cadence, now, hour);
    return at && now.getTime() >= at.getTime() && d.sent < at.getTime();
  });
  if (!due.length) return 0;
  var people = {};
  readAccounts_().forEach(function (a) { people[a.id] = a; });
  var topics = forumTopics_(), replies = forumReplies_(), sent = 0, room = DIGEST_DAILY_CAP - digestSentToday_(now);
  due.forEach(function (d) {
    var account = people[d.by];
    if (room <= 0) { digestWrite_(d, { result: 'Not sent: the day\'s email allowance is used; it goes in the next one.' }); return; }
    if (!account || !account.rank || !account.email) { digestWrite_(d, { sent: now, result: 'Not an admin now: nothing sent.' }); return; }
    var groups = digestItems_(account, d.since, topics, replies, people);
    if (!groups.length) { digestWrite_(d, { sent: now, since: now, result: 'Nothing new: no email.' }); return; }
    try {
      var n = digestMail_(account, groups), fresh = groups.filter(function (g) { return g.isNew && !g.older; }).length, waiting = groups.filter(function (g) { return g.older; }).length;
      digestWrite_(d, { sent: now, since: now, result: 'Sent ' + Utilities.formatDate(now, Session.getScriptTimeZone(), 'MMM d, h:mm a') + ': ' + (fresh ? fresh + (fresh === 1 ? ' new topic, ' : ' new topics, ') : '') +
        (waiting ? waiting + ' not opened yet, ' : '') + n + (n === 1 ? ' reply.' : ' replies.') });
      sent++;
      room--;
    } catch (e) {
      // The cutoff stays, so these replies go in the next digest.
      digestWrite_(d, { result: 'Not sent: ' + String(e && e.message || e).slice(0, 200) });
    }
  });
  return sent;
}
