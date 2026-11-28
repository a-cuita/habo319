/**
 * Team mode (S6-P27, |Q667, |M962, |Q721 (a), |M1002): cleanups on assigned
 * segments. An admin makes a cleanup: its name, day and times, its segments,
 * and until when teams can register. Players register a team (its name and
 * a leader or more, by handle: one is enough, from |S6-U47) or join one, or ask to be placed. A team's
 * leaders assign each member to a segment. On the day, one member checks in
 * at the segment, unticking anyone who isn't there, and checks out with the
 * team's pounds. No GPX track: the check-out is kept as a collection whose one
 * weighing is the whole segment, so the segment's rate and its clock work as
 * for any walk (|Q721 (a)), with no Litter Index and no XP; its time is kept
 * as person-hours (members there × hours), shown on the cleanup on its own.
 */
var CLEANUP_COL = { id: 1, name: 2, day: 3, starts: 4, ends: 5, segments: 6, until: 7, state: 8, by: 9, made: 10, templates: 11, need: 12 };
var TEAM_COL = { id: 1, cleanup: 2, name: 3, leaders: 4, by: 5, made: 6, template: 7, need: 8,
  finished: 9, finishedBy: 10, pounds: 11, personHours: 12, summary: 13, review: 14, approvedBy: 15, approvedAt: 16, topic: 17 };
var PERSON_COL = { cleanup: 1, account: 2, team: 3, segment: 4, joined: 5, state: 6, note: 7, stateAt: 8, seen: 9, hoursTo: 10, hoursWhy: 11, minors: 12, roles: 13,
  milesTo: 14, milesDuring: 15, milesBack: 16, odometer: 17 };
// Roles a Team Leader gives (items 1, 4, 13): the pickup, who collects piles and weighs them; the Supply Mule.
// A member's roles (items 4 and 13), any or both: one person can drive the supplies and pick the piles up.
var CLEANUP_ROLES = ['Pickup', 'Supply Mule'];
var NEED_COL = { id: 1, cleanup: 2, team: 3, segment: 4, by: 5, at: 6, what: 7, note: 8, lat: 9, lon: 10, to: 11, as: 12, doneBy: 13, doneAt: 14 };
var CLEANUP_MULE_WORD = 'You\'re the Supply Mule: note your odometer before you set out, then when you arrive, when you leave, and when you\'re back. Or type your miles after.';
// A member's state set on the day (item 8): Not here today (the Team Leader's menu), Gone home
// (I'm leaving, or the leader), Unknown (the leader, with a note), Removed (from the team).
var CLEANUP_SET_STATES = ['Not here today', 'Gone home', 'Unknown', 'Removed'];
var CHECKIN_COL = { id: 1, cleanup: 2, team: 3, segment: 4, by: 5, inAt: 6, outAt: 7, there: 8, pounds: 9, collection: 10, withNext: 11, lat: 12, lon: 13 };
// S7-P14: a crew weighs on its segment as often as needed, all its bags together; a bag
// carried on is weighed whole, and what was weighed before is taken away (|Q891 (a)).
var WEIGH_COL = { id: 1, cleanup: 2, checkin: 3, team: 4, segment: 5, by: 6, at: 7, reading: 8, fresh: 9, pounds: 10 };
// Where a crew left its bags (item 4, |Q890): its pin, and why, like Grab a location's whys.
var BAG_COL = { id: 1, cleanup: 2, team: 3, segment: 4, by: 5, at: 6, lat: 7, lon: 8, why: 9, checkin: 10, photos: 11, note: 12, addedTo: 13,
  state: 14, pickedBy: 15, pickedAt: 16, pounds: 17, stateNote: 18 };
var PILE_NEAR_MI = 0.1;   // a pile this close is offered to add to; another segment's, this close, asks to keep apart (item 11)
var CLEANUP_BAG_WHYS = ['Left for pickup', 'In a bin', 'In a dumpster that was there'];
var CLEANUP_WEIGH_WORD = 'Weigh before you leave this segment: all the crew\'s bags together.';   // |M1215, item 6
var CLEANUP_PICKUP_WORD = 'Your team doesn\'t weigh: leave the bags with a pin and a photo, and the pickup weighs them.';   // Truck pickup, item 4
var CLEANUP_STATES = ['Open', 'Retired'];

// Templates (S7-P14 round 2, items 1 to 5, |Q985 (a), |Q992): how a team runs its day. An
// admin allows some when making a cleanup; each Team Leader picks one when registering.
// weighs: who weighs (the crew on its segment, the floating Team Leader for any of the
// team's segments, the pickup, or the leader at the table); checkin: each crew, or the
// table; need: whether its Need button starts on (|Q1021 (a)). The pickup and the Supply Mule (with
// the Supply Mule's miles) can be given in any template, as the Need button can be turned on in any (|Q987).
var CLEANUP_TEMPLATES = [
  { key: 'every-hand', name: 'Every hand a bag', weighs: 'crew', checkin: 'crew', need: false,
    says: 'Everyone carries a bag, and the Team Leader the scale. The crew weighs on each segment. No pickup.' },
  { key: 'leapfrog', name: 'Leapfrog', weighs: 'leader', checkin: 'crew', need: true,
    says: 'Pairs on neighbouring segments. The Team Leader floats with the scale and weighs for any of the team\'s segments, picking which.' },
  { key: 'truck', name: 'Truck pickup', weighs: 'pickup', checkin: 'crew', need: true,
    says: 'Crews don\'t weigh: they leave piles with a pin. The pickup, with no segment of their own, sees every pile not yet picked up, nearest first, and weighs each as they pick it up.' },
  { key: 'base-table', name: 'Base table', weighs: 'table', checkin: 'table', need: false,
    says: 'The Team Leader, at a table, checks each group in and out, and weighs their bags for their segment. A walk-in signs the waiver on the leader\'s phone.' }
];
var CLEANUP_TEMPLATE_KEYS = CLEANUP_TEMPLATES.map(function (t) { return t.key; });
// What Need can ask for (|Q1022 (a)): one list, in Settings; each template ticks which it offers.
var SETTING_CLEANUP_NEEDS = 'Cleanup needs';
var CLEANUP_NEEDS_SEED = ['Water', 'Gloves', 'Bags', 'First aid'];
function needsOfferedSetting_(t) { return 'Needs offered: ' + t.name; }
function cleanupTemplate_(key) { return CLEANUP_TEMPLATES.filter(function (t) { return t.key === key; })[0] || CLEANUP_TEMPLATES[0]; }
function cleanupNeeds_() { return String(getSetting_(SETTING_CLEANUP_NEEDS) || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(String); }
function needsOffered_(t) {
  var list = cleanupNeeds_();
  return String(getSetting_(needsOfferedSetting_(t)) || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x && list.indexOf(x) !== -1; });
}
// Whether a team's Need button is on: the Team Leader's switch on the day, else the cleanup's,
// else the template's (|Q1021 (a)).
function needOn_(c, t) {
  var v = (t && t.need) || c.need;
  return v === 'On' ? true : v === 'Off' ? false : cleanupTemplate_(t && t.template).need;
}

function cleanupTime_(day, hm) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{1,2}:\d{2}$/.test(hm)) return 0;
  return Utilities.parseDate(day + ' ' + hm, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm').getTime();
}
function cleanupDayOf_(ms) { return Utilities.formatDate(new Date(ms), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function idList_(v) { return String(v || '').split(/[\s,]+/).filter(String); }

function cleanupsAll_() {
  return readRows_(TABS.cleanups, CLEANUP_COL).map(function (r) {
    var day = r.get('day') instanceof Date ? cleanupDayOf_(r.get('day').getTime()) : String(r.get('day'));
    var u = r.get('until');
    var allowed = idList_(r.get('templates')).filter(function (k) { return CLEANUP_TEMPLATE_KEYS.indexOf(k) !== -1; });
    var c = { row: r.row, id: r.get('id'), name: r.get('name'), day: day, starts: String(r.get('starts')), ends: String(r.get('ends')),
      segments: idList_(r.get('segments')), until: u instanceof Date ? u.getTime() : 0, state: r.get('state') === 'Retired' ? 'Retired' : 'Open', by: r.get('by'),
      // A cleanup made before templates allows them all.
      templates: allowed.length ? allowed : CLEANUP_TEMPLATE_KEYS.slice(), need: /^(On|Off)$/.test(r.get('need')) ? r.get('need') : '' };
    c.startAt = cleanupTime_(c.day, c.starts); c.endAt = cleanupTime_(c.day, c.ends);
    return c;
  });
}
function cleanupTeamsAll_() {
  return readRows_(TABS.cleanupTeams, TEAM_COL).map(function (r) {
    var tk = String(r.get('template') || ''), t = function (k) { var v = r.get(k); return v instanceof Date ? v.getTime() : 0; };
    return { row: r.row, id: r.get('id'), cleanup: r.get('cleanup'), name: r.get('name'), leaders: idList_(r.get('leaders')),
      // A team registered before templates runs as Every hand a bag, as teams did.
      template: CLEANUP_TEMPLATE_KEYS.indexOf(tk) !== -1 ? tk : 'every-hand', need: /^(On|Off)$/.test(r.get('need')) ? r.get('need') : '',
      finished: t('finished'), finishedBy: String(r.get('finishedBy') || ''), pounds: milesCell_(r.get('pounds')), personHours: milesCell_(r.get('personHours')),
      summary: String(r.get('summary') || ''), review: /^(To review|Approved)$/.test(r.get('review')) ? r.get('review') : '',
      approvedBy: String(r.get('approvedBy') || ''), approvedAt: t('approvedAt'), topic: String(r.get('topic') || '') };
  });
}
function cleanupPeopleAll_() {
  return readRows_(TABS.cleanupPeople, PERSON_COL).map(function (r) {
    // A member can have several segments (S6-P27, |C1012): their ids, space-separated, in the order given.
    var segsOf = String(r.get('segment') || '').split(/\s+/).filter(String);
    var t = function (k) { var v = r.get(k); return v instanceof Date ? v.getTime() : 0; };
    var st = String(r.get('state') || '');
    return { row: r.row, cleanup: r.get('cleanup'), account: r.get('account'), team: r.get('team'), segments: segsOf, segment: segsOf[0] || '',
      state: CLEANUP_SET_STATES.indexOf(st) !== -1 ? st : '', note: String(r.get('note') || ''), stateAt: t('stateAt'), seen: t('seen'),
      hoursTo: t('hoursTo'), hoursWhy: String(r.get('hoursWhy') || ''), minors: Math.max(0, Math.round(Number(r.get('minors')) || 0)),
      roles: String(r.get('roles') || '').split(/\s*,\s*/).filter(function (x) { return CLEANUP_ROLES.indexOf(x) !== -1; }),
      miles: { to: milesCell_(r.get('milesTo')), during: milesCell_(r.get('milesDuring')), back: milesCell_(r.get('milesBack')),
        odometer: String(r.get('odometer') || '').split(/\s+/).filter(String).map(function (x) { return x === '-' ? null : Number(x); }) } };
  });
}
function cleanupCheckinsAll_() {
  return readRows_(TABS.cleanupCheckins, CHECKIN_COL).map(function (r) {
    var t = function (k) { var v = r.get(k); return v instanceof Date ? v.getTime() : 0; };
    return { row: r.row, id: r.get('id'), cleanup: r.get('cleanup'), team: r.get('team'), segment: r.get('segment'), by: r.get('by'),
      inAt: t('inAt'), outAt: t('outAt'), there: idList_(r.get('there')), pounds: r.get('pounds') === '' ? null : Number(r.get('pounds')), collection: r.get('collection'),
      withNext: String(r.get('withNext') || ''), lat: milesCell_(r.get('lat')), lon: milesCell_(r.get('lon')) };
  });
}
function cleanupWeighingsAll_() {
  return readRows_(TABS.cleanupWeighings, WEIGH_COL).map(function (r) {
    var at = r.get('at');
    return { row: r.row, id: r.get('id'), cleanup: r.get('cleanup'), checkin: r.get('checkin'), team: r.get('team'), segment: r.get('segment'), by: r.get('by'),
      at: at instanceof Date ? at.getTime() : 0, reading: Number(r.get('reading')) || 0, fresh: /^\s*y/i.test(r.get('fresh')), pounds: Number(r.get('pounds')) || 0 };
  }).filter(function (x) { return x.id; });
}
function cleanupBagsAll_() {
  return readRows_(TABS.cleanupBags, BAG_COL).map(function (r) {
    var at = r.get('at');
    var pa = r.get('pickedAt'), st = String(r.get('state') || '');
    return { row: r.row, id: r.get('id'), cleanup: r.get('cleanup'), team: r.get('team'), segment: r.get('segment'), by: r.get('by'),
      at: at instanceof Date ? at.getTime() : 0, lat: Number(r.get('lat')), lon: Number(r.get('lon')), why: String(r.get('why')),
      checkin: String(r.get('checkin') || ''), photos: idList_(r.get('photos')), note: String(r.get('note') || ''), addedTo: String(r.get('addedTo') || ''),
      state: /^(Picked up|Not found)$/.test(st) ? st : '', pickedBy: String(r.get('pickedBy') || ''), pickedAt: pa instanceof Date ? pa.getTime() : 0,
      pounds: r.get('pounds') === '' ? null : Number(r.get('pounds')), stateNote: String(r.get('stateNote') || '') };
  }).filter(function (x) { return x.id; });
}
function isCleanupAdmin_(account) { return !!account.rank && rankAtLeast_(account.rank, 'Builder'); }
function cleanupFind_(id) {
  var c = cleanupsAll_().filter(function (x) { return x.id === id; })[0];
  if (!c || c.state !== 'Open') throw new Error('That cleanup isn\'t here any more.');
  return c;
}

/* ── A member on the day (items 7 to 9) ── */

// A member's chip on the roster (item 8): set on the day (Gone home, Unknown, Not here today), or
// from the team's check-ins: Not here yet, On segment N, Checked in (between segments), Done.
function memberChip_(p, ins) {
  if (p.state === 'Removed') return null;
  if (p.state) return { chip: p.state, note: p.note, at: p.stateAt };
  var mine = ins.filter(function (k) { return k.team === p.team && k.there.indexOf(p.account) !== -1; });
  var open = mine.filter(function (k) { return !k.outAt; })[0];
  if (open) { var n = p.segments.indexOf(open.segment) + 1; return { chip: n ? 'On segment ' + n : 'Checked in' }; }
  if (!mine.length) return { chip: 'Not here yet' };
  var done = p.segments.length > 0 && p.segments.every(function (s) { return mine.some(function (k) { return k.segment === s && k.outAt; }); });
  return { chip: done ? 'Done' : 'Checked in' };
}
// A member's hours (item 8): on each segment from check-in to check-out (or now, while it's open),
// stopping when they went home; an Unknown member's stop when they were last seen in the app,
// unless an admin changed it, with a reason (|M1545).
function memberStop_(p) { return p.hoursTo || (p.state === 'Gone home' && p.stateAt) || (p.state === 'Unknown' && (p.seen || p.stateAt)) || 0; }
function memberHours_(p, ins, now) {
  var stop = memberStop_(p);
  return ins.filter(function (k) { return k.team === p.team && k.there.indexOf(p.account) !== -1; }).reduce(function (h, k) {
    var end = k.outAt || now;
    if (stop) end = Math.min(end, stop);
    return h + Math.max(0, end - k.inAt) / 3600000;
  }, 0);
}

/* ── What a player sees ── */

function cleanupView_(c, account, names, segs, teams, people, checkins, now) {
  var admin = isCleanupAdmin_(account);
  var mine = people.filter(function (p) { return p.cleanup === c.id && p.account === account.id; })[0] || null;
  var segName = function (id) { return segs[id] ? segs[id].name : id; };
  var who = function (id) { return { id: id, handle: names[id] || 'a volunteer' }; };
  var myTeams = teams.filter(function (t) { return t.cleanup === c.id; });
  var allBags = cleanupBagsAll_();
  var ins = checkins.filter(function (k) { return k.cleanup === c.id; });
  var view = { id: c.id, name: c.name, day: c.day, starts: c.starts, ends: c.ends, segments: c.segments, until: c.until, state: c.state,
    registerOpen: now < (c.until || c.endAt), joinOpen: now < c.endAt, past: now >= c.endAt, today: cleanupDayOf_(now) === c.day,
    myTeam: mine ? mine.team : '', placeMe: !!mine && !mine.team, mySegment: mine ? mine.segment : '', mySegments: mine ? mine.segments : [], admin: admin,
    templates: c.templates.map(function (k) { var t = cleanupTemplate_(k); return { key: t.key, name: t.name, says: t.says }; }), need: c.need,
    myChip: mine ? (memberChip_(mine, checkins.filter(function (k) { return k.cleanup === c.id; })) || {}).chip || '' : '' };
  view.teams = myTeams.map(function (t) {
    var lead = t.leaders.indexOf(account.id) !== -1;
    var members = people.filter(function (p) { return p.cleanup === c.id && p.team === t.id && p.state !== 'Removed'; }).map(function (p) {
      var w = who(p.account); w.segment = p.segment; w.segments = p.segments; w.segmentName = p.segments.map(segName).join(', '); w.leader = t.leaders.indexOf(p.account) !== -1;
      // Numbered, in the order they'll be done (item 6, |C1027); its chip and hours so far (item 8); under 18 with them (item 9).
      w.numbered = p.segments.map(function (s, i) { return { n: i + 1, id: s, name: segName(s) }; });
      var chip = memberChip_(p, ins);
      w.chip = chip ? chip.chip : ''; w.chipNote = chip && chip.note || ''; w.chipAt = chip && chip.at || 0;
      w.hours = round_(memberHours_(p, ins, now), 2); w.minors = p.minors; w.seen = p.seen;
      w.hoursTo = p.hoursTo; w.hoursWhy = p.hoursWhy; w.roles = p.roles;
      if (p.roles.indexOf('Supply Mule') !== -1) w.miles = p.miles;
      return w;
    });
    var tp = cleanupTemplate_(t.template);
    var out = { id: t.id, name: t.name, leaders: t.leaders.map(who), members: members, mine: !!mine && mine.team === t.id, lead: lead,
      template: tp.key, templateName: tp.name, weighs: tp.weighs, checkin: tp.checkin, needOn: needOn_(c, t), needSet: t.need, needs: needsOffered_(tp),
      // Finish (item 14) and the review (item 15).
      finished: t.finished, finishedBy: names[t.finishedBy] || '', review: t.review, approvedBy: names[t.approvedBy] || '', approvedAt: t.approvedAt,
      summary: t.summary, pounds: t.pounds, personHours: t.personHours };
    if ((lead || admin) && !t.finished) {
      var bl = finishBlocks_(c, t, people, checkins, allBags);
      out.finish = { checkins: bl.checkins.map(function (k) { return segName(k.segment); }), members: bl.members.map(function (m) { return { id: m.id, handle: names[m.id] || 'a volunteer', chip: m.chip }; }),
        piles: bl.piles, summary: summaryText_(t, teamSummary_(c, t, people, checkins, allBags, segs, now), names, segs) };
    }
    if (admin && t.finished) out.flags = reviewFlags_(c, t, checkins, allBags, people, segs);
    return out;
  });
  var leads = view.teams.some(function (t) { return t.lead; });
  view.lead = leads;
  // Players asking to be placed: for a team's leaders and admins, who place them.
  view.unplaced = admin || leads ? people.filter(function (p) { return p.cleanup === c.id && !p.team && p.state !== 'Removed'; }).map(function (p) { return who(p.account); }) : [];
  var ws = cleanupWeighingsAll_().filter(function (x) { return x.cleanup === c.id; });
  view.checkins = ins.map(function (k) {
    var mine = ws.filter(function (x) { return x.checkin === k.id; }).sort(function (a, b) { return a.at - b.at; });
    return { id: k.id, team: k.team, segment: k.segment, segmentName: segName(k.segment), by: names[k.by] || '', inAt: k.inAt, outAt: k.outAt,
      there: k.there.map(who), pounds: k.pounds, withNext: k.withNext,
      weighings: mine.map(function (x) { return { at: x.at, reading: x.reading, fresh: x.fresh, pounds: x.pounds, by: names[x.by] || '' }; }),
      weighed: round_(mine.reduce(function (t, x) { return t + x.pounds; }, 0), 2) };
  });
  // Piles (items 10 to 12): each pin, its photos and note, and what became of it; bags added to a
  // pile come under it. The team, its leaders and the admins see them all on the cleanup's map.
  var sees = admin || leads || !!(mine && mine.team && mine.state !== 'Removed');
  var bags = sees ? cleanupBagsAll_().filter(function (x) { return x.cleanup === c.id; }) : [];
  view.bags = bags.filter(function (x) { return !x.addedTo; }).map(function (x) {
    var adds = bags.filter(function (y) { return y.addedTo === x.id; });
    return { id: x.id, team: x.team, teamName: (myTeams.filter(function (t) { return t.id === x.team; })[0] || {}).name || '', segment: x.segment, segmentName: segName(x.segment),
      lat: x.lat, lon: x.lon, why: x.why, at: x.at, by: names[x.by] || '', checkin: x.checkin, photos: x.photos, note: x.note,
      added: adds.map(function (y) { return { id: y.id, segmentName: segName(y.segment), by: names[y.by] || '', at: y.at, photos: y.photos, note: y.note }; }),
      open: pileOpen_(x), state: x.state, pickedBy: names[x.pickedBy] || '', pickedAt: x.pickedAt, pounds: x.pounds, stateNote: x.stateNote };
  });
  // The pickup's list (item 4): every pile still to pick up; the page puts the nearest first.
  var meP = people.filter(function (p) { return p.cleanup === c.id && p.account === account.id && p.state !== 'Removed'; })[0];
  view.pickup = meP && meP.roles.indexOf('Pickup') !== -1 ? 'pickup' : admin ? 'admin' : leads ? 'leader' : '';
  view.pileNearMi = PILE_NEAR_MI;
  view.myRoles = meP ? meP.roles : [];
  view.myMiles = meP && meP.roles.indexOf('Supply Mule') !== -1 ? meP.miles : null;
  // Needs (|Q1023 (a)): a team's own, its leaders', the stops sent to you; every one for an admin.
  var leadOf = myTeams.filter(function (t) { return t.leaders.indexOf(account.id) !== -1; }).map(function (t) { return t.id; });
  view.needs = (sees ? cleanupNeedsAll_() : []).filter(function (n) {
    return n.cleanup === c.id && (admin || (meP && n.team === meP.team) || leadOf.indexOf(n.team) !== -1 || n.to.indexOf(account.id) !== -1);
  }).map(function (n) {
    return { id: n.id, team: n.team, teamName: (myTeams.filter(function (t) { return t.id === n.team; })[0] || {}).name || '', segment: n.segment, segmentName: segName(n.segment),
      by: names[n.by] || '', at: n.at, what: n.what, note: n.note, lat: n.lat, lon: n.lon, to: n.to.map(function (a) { return names[a] || a; }), as: n.as,
      done: !!n.doneAt, doneBy: names[n.doneBy] || '', doneAt: n.doneAt, mine: n.as === 'Stop' && n.to.indexOf(account.id) !== -1 && !n.doneAt };
  });
  view.weighWord = CLEANUP_WEIGH_WORD;
  view.bagWhys = CLEANUP_BAG_WHYS;
  // After (item 5): pounds by segment and by team, and each member's hours.
  var bySeg = {}, byTeam = {};
  ins.forEach(function (k) {
    if (!k.outAt || k.pounds == null) return;
    bySeg[k.segment] = (bySeg[k.segment] || 0) + k.pounds;
    byTeam[k.team] = (byTeam[k.team] || 0) + k.pounds;
  });
  // Hours (item 8): each member's, on closed check-ins, stopping where they went home or were last
  // seen; anyone under 18 with them counts their hours too, under the adult, unnamed (item 9).
  var hrs = people.filter(function (p) { return p.cleanup === c.id && p.team; }).map(function (p) {
    var h = memberHours_(p, ins.filter(function (k) { return k.outAt; }), now);
    return { id: p.account, handle: names[p.account] || 'a volunteer', hours: round_(h, 2), minors: p.minors, personHours: round_(h * (1 + p.minors), 2) };
  }).filter(function (x) { return x.hours > 0; });
  view.results = {
    bySegment: Object.keys(bySeg).map(function (s) { return { segment: s, name: segName(s), pounds: round_(bySeg[s], 2) }; }),
    byTeam: Object.keys(byTeam).map(function (t) { var x = myTeams.filter(function (y) { return y.id === t; })[0]; return { team: t, name: x ? x.name : t, pounds: round_(byTeam[t], 2) }; }),
    hours: hrs,
    personHours: round_(hrs.reduce(function (s, x) { return s + x.personHours; }, 0), 2),
    minors: hrs.reduce(function (s, x) { return s + x.minors; }, 0) };
  return view;
}

function cleanupsLoad_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  cleanupSeen_(account);
  return cleanupsFor_(account);
}
// When a member was last seen in the app on a cleanup's day (item 8): an Unknown member's hours stop there.
function cleanupSeen_(account) {
  var now = Date.now(), today = cleanupDayOf_(now);
  var open = cleanupsAll_().filter(function (c) { return c.state === 'Open' && c.day === today && now >= c.startAt - 3600000 && now <= c.endAt + 3 * 3600000; });
  if (!open.length) return;
  var ids = open.map(function (c) { return c.id; });
  var stale = cleanupPeopleAll_().filter(function (p) { return ids.indexOf(p.cleanup) !== -1 && p.account === account.id && p.team && now - p.seen > 5 * 60000; });
  if (!stale.length) return;
  withLock_(function () { stale.forEach(function (p) { cleanupPersonPut_(p, { seen: now }); }); });
  forgetReads_();
}
function cleanupsFor_(account) {
  var now = Date.now(), names = {};
  readAccounts_().forEach(function (a) { names[a.id] = a.handle; });
  var segs = {}, segList = [];
  segmentsAll_().filter(function (g) { return g.accepted; }).forEach(function (g) {
    segs[g.id] = g;
    segList.push({ id: g.id, name: g.name, kind: g.kind, squares: g.squares, outline: g.outline, miles: g.miles });
  });
  var teams = cleanupTeamsAll_(), people = cleanupPeopleAll_(), checkins = cleanupCheckinsAll_();
  // Open ones, and the last 30 days' for their results; soonest first, then the latest past.
  var list = cleanupsAll_().filter(function (c) { return c.state === 'Open' && c.endAt > now - 30 * DAY_MS; });
  list.sort(function (a, b) { var pa = a.endAt <= now, pb = b.endAt <= now; return pa !== pb ? (pa ? 1 : -1) : pa ? b.startAt - a.startAt : a.startAt - b.startAt; });
  var views = list.map(function (c) { return cleanupView_(c, account, names, segs, teams, people, checkins, now); });
  // Today's, for the main page (item 4): yours, with your segment, and its check-in.
  var today = null;
  views.forEach(function (v) {
    if (today || !v.today || v.past || !v.myTeam) return;
    // Whoever goes round (items 4, 13, |Q1023 (a)): the pickup's piles, the Supply Mule's stops and miles, a
    // floating Team Leader's stops. With no segment of their own, that's their card.
    var team0 = v.teams.filter(function (t) { return t.id === v.myTeam; })[0];
    var round = { pickup: v.pickup === 'pickup', mule: v.myRoles.indexOf('Supply Mule') !== -1, floats: !!team0 && team0.lead && team0.weighs === 'leader',
      pileCount: v.bags.filter(function (b) { return b.open; }).length, stops: v.needs.filter(function (n) { return n.mine; }), miles: v.myMiles, muleWord: CLEANUP_MULE_WORD,
      // The crew's Need button (|Q1021 (a)): what its template offers, and what it asked for that's not met yet.
      needOn: !!team0 && team0.needOn && team0.needs.length > 0, needs: team0 ? team0.needs : [],
      asked: v.needs.filter(function (n) { return n.team === v.myTeam && !n.done; }) };
    if (!v.mySegments.length) {
      if (!round.pickup && !round.mule && !round.floats) return;
      today = Object.assign({ cleanup: v.id, name: v.name, roleCard: true, chip: v.myChip, teamName: team0 ? team0.name : '' }, round);
      return;
    }
    // With several segments: the one your team is checked in on, else the next not done, else the last (S6-P27, |C1012).
    var mineK = v.checkins.filter(function (k) { return k.team === v.myTeam; });
    var isOpen = function (s) { return mineK.some(function (k) { return k.segment === s && !k.outAt; }); };
    var isDone = function (s) { return mineK.some(function (k) { return k.segment === s && k.outAt; }); };
    var seg = v.mySegments.filter(isOpen)[0] || v.mySegments.filter(function (s) { return !isDone(s); })[0] || v.mySegments[v.mySegments.length - 1];
    var open = mineK.filter(function (k) { return k.segment === seg && !k.outAt; })[0];
    var team = v.teams.filter(function (t) { return t.id === v.myTeam; })[0];
    var nameOf = function (s) { return segs[s] ? segs[s].name : s; };
    today = { cleanup: v.id, name: v.name, segment: seg, segmentName: nameOf(seg), chip: v.myChip,
      checkin: open ? open.id : '', inAt: open ? open.inAt : 0, done: isDone(seg),
      // Numbered, in the order they're done (S7-P14 item 7, |C1027).
      number: v.mySegments.indexOf(seg) + 1, of: v.mySegments.length,
      left: v.mySegments.map(function (s, i) { return { n: i + 1, s: s }; }).filter(function (x) { return x.s !== seg && !isDone(x.s); }).map(function (x) { return x.n + '. ' + nameOf(x.s); }),
      // The crew's weighings here (items 1, 2), and an earlier segment waiting to be weighed with this one (item 3).
      weighings: open ? open.weighings : [], weighed: open ? open.weighed : 0,
      withNext: mineK.some(function (k) { return k.withNext === 'Next'; }), word: team && team.weighs === 'pickup' ? CLEANUP_PICKUP_WORD : CLEANUP_WEIGH_WORD, bagWhys: CLEANUP_BAG_WHYS,
      weighs: team ? team.weighs : 'crew', nearMi: v.pileNearMi,
      // Piles near, to add to (item 11): open ones on this segment, for the page to show by distance.
      piles: v.bags.filter(function (b) { return b.open; }).map(function (b) { return { id: b.id, segment: b.segment, segmentName: b.segmentName, lat: b.lat, lon: b.lon, why: b.why, note: b.note }; }),
      members: team ? team.members.filter(function (m) { return m.segments.indexOf(seg) !== -1; }).map(function (m) { return { id: m.id, handle: m.handle }; }) : [] };
    Object.assign(today, round);
  });
  // For admins (items 15, 19): every finished team waiting for review, and the templates side by side.
  var adm = isCleanupAdmin_(account), allCs = adm ? cleanupsAll_() : [];
  var toReview = adm ? teams.filter(function (t) { return t.review === 'To review'; }).map(function (t) {
    var c = allCs.filter(function (x) { return x.id === t.cleanup; })[0];
    return { cleanup: t.cleanup, cleanupName: c ? c.name : t.cleanup, day: c ? c.day : '', team: t.id, teamName: t.name, finished: t.finished };
  }) : [];
  var side = adm ? sideBySide_(teams, people, checkins, cleanupBagsAll_(), segs, now) : [];
  return { cleanups: views, segments: segList, admin: isCleanupAdmin_(account), me: account.id, today: today, toReview: toReview, sideBySide: side,
    // Every template, for New cleanup's ticks (S7-P14 round 2, item 1).
    templates: CLEANUP_TEMPLATES.map(function (t) { return { key: t.key, name: t.name, says: t.says, need: t.need }; }) };
}

/* ── An admin's: making a cleanup ── */

function cleanupSave_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  if (!isCleanupAdmin_(account)) throw new Error('A Builder or above makes cleanups.');
  var x = req.cleanup || {};
  var name = clean_(x.name, 80), day = String(x.day || '').trim(), starts = String(x.starts || '').trim(), ends = String(x.ends || '').trim();
  if (!name) throw new Error('Give the cleanup a name.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Its day is a date, like 2026-11-21.');
  if (!/^\d{1,2}:\d{2}$/.test(starts) || !/^\d{1,2}:\d{2}$/.test(ends)) throw new Error('Give its start and end times.');
  var startAt = cleanupTime_(day, starts), endAt = cleanupTime_(day, ends);
  if (endAt <= startAt) throw new Error('It ends after it starts.');
  var until = 0, u = String(x.until || '').trim();
  if (u) {
    var m = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})$/.exec(u);
    if (!m) throw new Error('Teams can register until a date and time.');
    until = cleanupTime_(m[1], m[2]);
    if (until > endAt) throw new Error('Registering closes by the time the cleanup ends.');
  }
  var accepted = {};
  segmentsAll_().forEach(function (g) { if (g.accepted) accepted[g.id] = true; });
  var segments = (Array.isArray(x.segments) ? x.segments : []).map(String).filter(function (id, i, a) { return accepted[id] && a.indexOf(id) === i; });
  if (!segments.length) throw new Error('Pick its segments on the map.');
  // The templates its teams may pick (item 1), and its Need button (|Q1021 (a)): as each template has it, or on or off for all.
  var templates = (Array.isArray(x.templates) ? x.templates : CLEANUP_TEMPLATE_KEYS).map(String).filter(function (k, i, a) { return CLEANUP_TEMPLATE_KEYS.indexOf(k) !== -1 && a.indexOf(k) === i; });
  if (!templates.length) throw new Error('Allow at least one template.');
  var need = String(x.need || '');
  if (need && !/^(On|Off)$/.test(need)) throw new Error('The Need button is as each template has it, On, or Off.');
  return withLock_(function () {
    var sheet = getDb_().getSheetByName(TABS.cleanups.name), all = cleanupsAll_();
    var id = clean_(x.id, 20), had = id ? all.filter(function (c) { return c.id === id; })[0] : null;
    if (id && !had) throw new Error('That cleanup isn\'t here any more.');
    var row = had ? sheet.getRange(had.row, 1, 1, TABS.cleanups.header.length).getValues()[0] : blankRow_(TABS.cleanups);
    row[CLEANUP_COL.name - 1] = safeCell_(name); row[CLEANUP_COL.day - 1] = day; row[CLEANUP_COL.starts - 1] = starts; row[CLEANUP_COL.ends - 1] = ends;
    row[CLEANUP_COL.segments - 1] = segments.join(' '); row[CLEANUP_COL.until - 1] = until ? new Date(until) : '';
    row[CLEANUP_COL.templates - 1] = templates.join(' '); row[CLEANUP_COL.need - 1] = need;
    if (!had) {
      row[CLEANUP_COL.id - 1] = nextId_('CU', all.map(function (c) { return c.id; }));
      row[CLEANUP_COL.state - 1] = 'Open'; row[CLEANUP_COL.by - 1] = account.handle || account.email; row[CLEANUP_COL.made - 1] = new Date();
    }
    sheet.getRange(had ? had.row : lastRowWith_(sheet, CLEANUP_COL.id) + 1, 1, 1, row.length).setValues([row]);
    logChange_(account.email, 'Cleanup', row[CLEANUP_COL.id - 1], had ? 'Changed' : 'Made', had ? had.name : '', name + ', ' + day + ' ' + starts + ' to ' + ends + ', ' + segments.join(' ') +
      '; templates ' + templates.join(' ') + (need ? '; Need ' + need : ''));
    return cleanupsFor_(account);
  });
}
function cleanupRetire_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  if (!isCleanupAdmin_(account)) throw new Error('A Builder or above retires cleanups.');
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.id, 20));
    getDb_().getSheetByName(TABS.cleanups.name).getRange(c.row, CLEANUP_COL.state).setValue('Retired');
    logChange_(account.email, 'Cleanup', c.id, 'State', 'Open', 'Retired');
    return cleanupsFor_(account);
  });
}

/* ── A player's: registering a team, joining one ── */

// `segment`: their segments, a list or space-separated.
function cleanupPersonSet_(cleanupId, accountId, team, segment) {
  if (Array.isArray(segment)) segment = segment.join(' ');
  var sheet = getDb_().getSheetByName(TABS.cleanupPeople.name);
  var had = cleanupPeopleAll_().filter(function (p) { return p.cleanup === cleanupId && p.account === accountId; })[0];
  if (had) {
    sheet.getRange(had.row, PERSON_COL.team, 1, 2).setValues([[team, segment]]);
    // Removed from a team, then in one again (S7-P14 round 2, item 7): no longer Removed.
    if (had.state === 'Removed' && team) sheet.getRange(had.row, PERSON_COL.state, 1, 3).setValues([['', '', '']]);
    return;
  }
  var row = blankRow_(TABS.cleanupPeople);
  row[PERSON_COL.cleanup - 1] = cleanupId; row[PERSON_COL.account - 1] = accountId; row[PERSON_COL.team - 1] = team;
  row[PERSON_COL.segment - 1] = segment; row[PERSON_COL.joined - 1] = new Date();
  sheet.getRange(lastRowWith_(sheet, PERSON_COL.cleanup) + 1, 1, 1, row.length).setValues([row]);
}
function cleanupRegister_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var name = clean_(req.name, 60);
  if (!name) throw new Error('Give your team a name.');
  var handles = (Array.isArray(req.leaders) ? req.leaders : []).map(function (h) { return String(h || '').trim().replace(/^@/, ''); }).filter(String);
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20)), now = Date.now();
    if (now >= (c.until || c.endAt)) throw new Error('Registering for ' + c.name + ' has closed.');
    var accounts = readAccounts_(), leaders = [];
    handles.forEach(function (h) {
      var a = accounts.filter(function (x) { return x.handle && x.handle.toLowerCase() === h.toLowerCase(); })[0];
      if (!a) throw new Error('Nobody has the handle "' + h + '".');
      if (leaders.indexOf(a.id) === -1) leaders.push(a.id);
    });
    // One leader is enough (Jeremy, |S6-U47: there won't always be two).
    if (!leaders.length) throw new Error('A team needs a leader: give their handle.');
    // The template its Team Leader picks, from those the cleanup allows (item 1).
    var template = String(req.template || '') || c.templates[0];
    if (c.templates.indexOf(template) === -1) throw new Error('Pick one of ' + c.name + '\'s templates: ' + c.templates.map(function (k) { return cleanupTemplate_(k).name; }).join(', ') + '.');
    var teams = cleanupTeamsAll_().filter(function (t) { return t.cleanup === c.id; });
    if (teams.some(function (t) { return t.name.toLowerCase() === name.toLowerCase(); })) throw new Error('A team in this cleanup is called ' + name + ' already.');
    var busy = teams.filter(function (t) { return t.leaders.some(function (l) { return leaders.indexOf(l) !== -1; }); })[0];
    if (busy) throw new Error('One of those leaders leads ' + busy.name + ' already.');
    // Its Supply Mule and its pickup, named as it registers (S7-P14 round 3, |Q1036 (a)): each a handle,
    // on the team from now, with the role; both can change later from the roster.
    var named = [['mule', 'Supply Mule'], ['pickup', 'Pickup']].map(function (r) {
      var h = String(req[r[0]] || '').trim().replace(/^@/, '');
      if (!h) return null;
      var a = accounts.filter(function (x) { return x.handle && x.handle.toLowerCase() === h.toLowerCase(); })[0];
      if (!a) throw new Error('Nobody has the handle "' + h + '".');
      var elsewhere = cleanupPeopleAll_().filter(function (p) { return p.cleanup === c.id && p.account === a.id && p.team && p.state !== 'Removed'; })[0];
      var other = elsewhere && teams.filter(function (t) { return t.id === elsewhere.team; })[0];
      // A team's leaders are on it, so this covers anyone leading another team too.
      if (other) throw new Error(a.handle + ' is in ' + other.name + ' already: they can be ' + (r[1] === 'Pickup' ? 'its pickup' : 'its Supply Mule') + ' there.');
      return { account: a.id, role: r[1] };
    }).filter(Boolean);
    var sheet = getDb_().getSheetByName(TABS.cleanupTeams.name), row = blankRow_(TABS.cleanupTeams);
    var id = nextId_('TM', cleanupTeamsAll_().map(function (t) { return t.id; }));
    row[TEAM_COL.id - 1] = id; row[TEAM_COL.cleanup - 1] = c.id; row[TEAM_COL.name - 1] = safeCell_(name); row[TEAM_COL.leaders - 1] = leaders.join(' ');
    row[TEAM_COL.by - 1] = account.id; row[TEAM_COL.made - 1] = new Date(); row[TEAM_COL.template - 1] = template;
    sheet.getRange(lastRowWith_(sheet, TEAM_COL.id) + 1, 1, 1, row.length).setValues([row]);
    // Its leaders are its first members, and so is whoever registered it, its Supply Mule and its pickup.
    var members = leaders.concat(leaders.indexOf(account.id) === -1 ? [account.id] : []);
    named.forEach(function (n) { if (members.indexOf(n.account) === -1) members.push(n.account); });
    members.forEach(function (a) { cleanupPersonSet_(c.id, a, id, ''); });
    named.forEach(function (n) {
      var p = cleanupPeopleAll_().filter(function (x) { return x.cleanup === c.id && x.account === n.account; })[0];
      if (p && p.roles.indexOf(n.role) === -1) cleanupPersonPut_(p, { roles: p.roles.concat([n.role]) });
    });
    logChange_(account.email, 'Cleanup team', id, 'Registered', '', name + ' for ' + c.id + ', led by ' + leaders.join(' ') + ', ' + cleanupTemplate_(template).name +
      named.map(function (n) { return '; ' + n.role + ' ' + n.account; }).join(''));
    return cleanupsFor_(account);
  });
}
function cleanupJoin_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20));
    if (Date.now() >= c.endAt) throw new Error(c.name + ' is over.');
    var teams = cleanupTeamsAll_().filter(function (t) { return t.cleanup === c.id; });
    var leading = teams.filter(function (t) { return t.leaders.indexOf(account.id) !== -1; })[0];
    if (leading) throw new Error('You lead ' + leading.name + ', so you stay with it.');
    var teamId = clean_(req.teamId, 20);
    var team = teamId ? teams.filter(function (t) { return t.id === teamId; })[0] : null;
    if (teamId && !team) throw new Error('That team isn\'t here any more.');
    cleanupPersonSet_(c.id, account.id, team ? team.id : '', '');
    logChange_(account.email, 'Cleanup', c.id, 'Joined', '', team ? team.name : 'Asked to be placed');
    return cleanupsFor_(account);
  });
}

// A Team Leader turns the team's Need button on or off on the day; an admin can too (|Q1021 (a)).
function cleanupNeedSwitch_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20));
    var t = cleanupTeamsAll_().filter(function (x) { return x.id === clean_(req.teamId, 20) && x.cleanup === c.id; })[0];
    if (!t) throw new Error('That team isn\'t in this cleanup.');
    if (t.leaders.indexOf(account.id) === -1 && !isCleanupAdmin_(account)) throw new Error('Only ' + t.name + '\'s leaders turn its Need button on or off.');
    var v = req.on ? 'On' : 'Off';
    getDb_().getSheetByName(TABS.cleanupTeams.name).getRange(t.row, TEAM_COL.need).setValue(v);
    logChange_(account.email, 'Cleanup team', t.id, 'Need button', t.need || (needOn_(c, t) ? 'On' : 'Off'), v);
    forgetReads_();
    return cleanupsFor_(account);
  });
}

/* ── A Team Leader's menu for a member (item 7), and their state on the day (item 8) ── */

// Writes some of a member's columns: { state, note, stateAt, team, segments, hoursTo, hoursWhy, minors, seen, roles, milesTo, … }.
function cleanupPersonPut_(p, fields) {
  var sheet = getDb_().getSheetByName(TABS.cleanupPeople.name);
  Object.keys(fields).forEach(function (k) {
    var col = k === 'segments' ? PERSON_COL.segment : PERSON_COL[k], v = fields[k];
    if (k === 'segments') v = (v || []).join(' ');
    if (k === 'roles') v = (v || []).join(', ');
    if ((k === 'stateAt' || k === 'hoursTo' || k === 'seen') && v) v = new Date(v);
    sheet.getRange(p.row, col).setValue(v == null ? '' : v);
  });
}
var CLEANUP_MEMBER_ACTS = ['promote', 'stepDown', 'notHere', 'here', 'unknown', 'goneHome', 'remove', 'move', 'hoursTo', 'pickup', 'notPickup', 'mule', 'notMule'];
function cleanupMember_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var act = String(req.act || '');
  if (CLEANUP_MEMBER_ACTS.indexOf(act) === -1) throw new Error('That isn\'t something to do for a member.');
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20)), now = Date.now();
    var who = clean_(req.accountId, 20);
    var p = cleanupPeopleAll_().filter(function (x) { return x.cleanup === c.id && x.account === who && x.state !== 'Removed'; })[0];
    if (!p || !p.team) throw new Error('They aren\'t in a team in this cleanup.');
    var teams = cleanupTeamsAll_().filter(function (t) { return t.cleanup === c.id; });
    var t = teams.filter(function (x) { return x.id === p.team; })[0];
    var admin = isCleanupAdmin_(account), lead = t && t.leaders.indexOf(account.id) !== -1;
    // Changing an Unknown member's hours is an admin's, with a reason (|M1545); the rest, the team's leaders' or an admin's.
    if (act === 'hoursTo' ? !admin : (!lead && !admin)) throw new Error(act === 'hoursTo' ? 'Changing someone\'s hours is for HABO\'s admins.' : 'Only ' + t.name + '\'s leaders do that.');
    var isLeader = t.leaders.indexOf(who) !== -1, teamSheet = getDb_().getSheetByName(TABS.cleanupTeams.name);
    var name = (readAccounts_().filter(function (a) { return a.id === who; })[0] || {}).handle || who;
    var before = p.state || '', after = '';
    if (act === 'promote') {
      if (isLeader) throw new Error(name + ' leads ' + t.name + ' already.');
      teamSheet.getRange(t.row, TEAM_COL.leaders).setValue(t.leaders.concat([who]).join(' '));
      before = 'Member'; after = 'Team Leader';
    } else if (act === 'stepDown') {
      if (!isLeader) throw new Error(name + ' isn\'t one of ' + t.name + '\'s leaders.');
      if (t.leaders.length < 2) throw new Error(t.name + ' needs a leader: promote someone else first.');
      teamSheet.getRange(t.row, TEAM_COL.leaders).setValue(t.leaders.filter(function (x) { return x !== who; }).join(' '));
      before = 'Team Leader'; after = 'Member';
    } else if (act === 'notHere' || act === 'goneHome') {
      after = act === 'notHere' ? 'Not here today' : 'Gone home';
      cleanupPersonPut_(p, { state: after, note: clean_(req.note, 300), stateAt: now });
    } else if (act === 'unknown') {
      // Unknown asks for a note before it saves (item 8): what's known, so someone can follow up.
      var note = clean_(req.note, 300);
      if (!note) throw new Error('Say what you know before marking them Unknown: when and where they were last seen.');
      after = 'Unknown';
      cleanupPersonPut_(p, { state: after, note: note, stateAt: now });
    } else if (act === 'here') {
      cleanupPersonPut_(p, { state: '', note: '', stateAt: '' });
    } else if (act === 'remove' || act === 'move') {
      if (isLeader) throw new Error(name + ' leads ' + t.name + ': step them down first.');
      if (act === 'remove') {
        cleanupPersonPut_(p, { state: 'Removed', team: '', segments: [], stateAt: now });
        before = t.name; after = 'Removed';
      } else {
        var to = teams.filter(function (x) { return x.id === clean_(req.teamId, 20) && x.id !== t.id; })[0];
        if (!to) throw new Error('Pick another team in this cleanup.');
        cleanupPersonPut_(p, { team: to.id, segments: [], state: '', note: '', stateAt: '' });
        before = t.name; after = to.name;
      }
    } else if (act === 'pickup' || act === 'notPickup' || act === 'mule' || act === 'notMule') {
      // The pickup (item 4) collects the piles and weighs them; the Supply Mule (item 13) drives round with
      // supplies, and is told to note their odometer. Anyone on the team, as many as needed, either or both.
      var role = act === 'pickup' || act === 'notPickup' ? 'Pickup' : 'Supply Mule', on = act === 'pickup' || act === 'mule';
      var the = role === 'Pickup' ? 'the pickup' : 'the Supply Mule';
      if ((p.roles.indexOf(role) !== -1) === on) throw new Error(name + (on ? ' is ' + the + ' already.' : ' isn\'t ' + the + '.'));
      var roles = on ? p.roles.concat([role]) : p.roles.filter(function (x) { return x !== role; });
      cleanupPersonPut_(p, { roles: roles });
      before = p.roles.join(', ') || 'Member'; after = roles.join(', ') || 'Member';
    } else if (act === 'hoursTo') {
      var m = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})$/.exec(String(req.hoursTo || ''));
      var why = clean_(req.why, 300);
      if (!m) throw new Error('Give the time their hours stop, like ' + c.day + ' 11:30.');
      if (!why) throw new Error('Say why their hours stop then.');
      var stop = cleanupTime_(m[1], m[2]);
      cleanupPersonPut_(p, { hoursTo: stop, hoursWhy: why });
      before = p.hoursTo ? Utilities.formatDate(new Date(p.hoursTo), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm') : (memberStop_(p) ? 'last seen' : '');
      after = m[1] + ' ' + m[2] + ': ' + why;
    }
    logChange_(account.email, 'Cleanup member', c.id + ' ' + who, act === 'hoursTo' ? 'Hours to' : act === 'promote' || act === 'stepDown' || /^(pickup|notPickup|mule|notMule)$/.test(act) ? 'Role' : act === 'remove' || act === 'move' ? 'Team' : 'State', before, after);
    forgetReads_();
    return cleanupsFor_(account);
  });
}
// I'm leaving, on a member's own phone (item 8): Gone home, now.
function cleanupLeave_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20)), now = Date.now();
    var p = cleanupPeopleAll_().filter(function (x) { return x.cleanup === c.id && x.account === account.id && x.team && x.state !== 'Removed'; })[0];
    if (!p) throw new Error('You aren\'t in a team in ' + c.name + '.');
    cleanupPersonPut_(p, { state: 'Gone home', note: 'Said so in the app', stateAt: now });
    logChange_(account.email, 'Cleanup member', c.id + ' ' + account.id, 'State', p.state || '', 'Gone home');
    forgetReads_();
    return cleanupsFor_(account);
  });
}

/* ── A leader's: placing and assigning ── */

function cleanupAssign_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20));
    if (Date.now() >= c.endAt) throw new Error(c.name + ' is over.');
    var who = clean_(req.accountId, 20), teams = cleanupTeamsAll_().filter(function (t) { return t.cleanup === c.id; });
    var person = cleanupPeopleAll_().filter(function (p) { return p.cleanup === c.id && p.account === who; })[0];
    if (!person) throw new Error('They aren\'t in this cleanup.');
    // An admin can move someone to another team (S6-P27 item 1, |Q781 (a)); a leader places only the unplaced.
    var teamId = isCleanupAdmin_(account) && clean_(req.teamId, 20) ? clean_(req.teamId, 20) : person.team || clean_(req.teamId, 20);
    var team = teams.filter(function (t) { return t.id === teamId; })[0];
    if (!team) throw new Error('Place them in a team first.');
    if (team.leaders.indexOf(account.id) === -1 && !isCleanupAdmin_(account)) throw new Error('Only ' + team.name + '\'s leaders assign its members.');
    var seg = clean_(req.segmentId, 20);
    if (seg && c.segments.indexOf(seg) === -1) throw new Error('That segment isn\'t in this cleanup.');
    // Several segments each (S6-P27, |C1012): a segment tapped is added, or taken off if they have it; No segment clears them.
    // Moved to another team: that team's segment, or none yet.
    var list = team.id !== person.team ? (seg ? [seg] : []) : !seg ? []
      : person.segments.indexOf(seg) !== -1 ? person.segments.filter(function (s) { return s !== seg; }) : person.segments.concat([seg]);
    cleanupPersonSet_(c.id, who, team.id, list);
    logChange_(account.email, 'Cleanup', c.id, 'Assigned', who, (team.name) + (list.length ? ': ' + list.join(' ') : ''));
    return cleanupsFor_(account);
  });
}

/* ── On the day: checking in and out ── */

function cleanupCheckIn_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20)), now = Date.now();
    if (cleanupDayOf_(now) !== c.day) throw new Error('Check in on the day of ' + c.name + ', ' + c.day + '.');
    var people = cleanupPeopleAll_().filter(function (p) { return p.cleanup === c.id; });
    var me = people.filter(function (p) { return p.account === account.id; })[0];
    var forTeam = isCleanupAdmin_(account) && clean_(req.teamId, 20);
    var seg, crew;
    if (forTeam) {
      // An admin, for a team with no phone there (S6-P27 item 3, |Q781 (a)): any of its members, on any of the cleanup's segments.
      if (!cleanupTeamsAll_().some(function (t) { return t.id === forTeam && t.cleanup === c.id; })) throw new Error('That team isn\'t in this cleanup.');
      seg = clean_(req.segmentId, 20);
      if (c.segments.indexOf(seg) === -1) throw new Error('Choose one of the cleanup\'s segments.');
      me = { team: forTeam, segment: seg };
      crew = people.filter(function (p) { return p.team === forTeam; }).map(function (p) { return p.account; });
    } else {
      if (!me || !me.team || !me.segments.length) throw new Error('Your team\'s leaders haven\'t assigned you a segment yet.');
      seg = clean_(req.segmentId, 20) || me.segment;
      if (me.segments.indexOf(seg) === -1) throw new Error('That isn\'t one of your segments.');
      crew = people.filter(function (p) { return p.team === me.team && p.segments.indexOf(seg) !== -1 && p.state !== 'Removed'; }).map(function (p) { return p.account; });
    }
    var there = (Array.isArray(req.there) ? req.there : crew).map(String).filter(function (a, i, arr) { return crew.indexOf(a) !== -1 && arr.indexOf(a) === i; });
    if (!there.length) throw new Error('Tick who\'s there.');
    if (cleanupCheckinsAll_().some(function (k) { return k.cleanup === c.id && k.team === me.team && k.segment === seg && !k.outAt; })) throw new Error('Your team is checked in here already.');
    var tm = cleanupTeamsAll_().filter(function (x) { return x.id === me.team; })[0];
    if (tm && tm.finished) throw new Error(tm.name + ' finished its day.');
    var sheet = getDb_().getSheetByName(TABS.cleanupCheckins.name), row = blankRow_(TABS.cleanupCheckins);
    var id = nextId_('CK', cleanupCheckinsAll_().map(function (k) { return k.id; }));
    row[CHECKIN_COL.id - 1] = id; row[CHECKIN_COL.cleanup - 1] = c.id; row[CHECKIN_COL.team - 1] = me.team; row[CHECKIN_COL.segment - 1] = seg;
    row[CHECKIN_COL.by - 1] = account.id; row[CHECKIN_COL.inAt - 1] = new Date(now); row[CHECKIN_COL.there - 1] = there.join(' ');
    // Where the phone was, if it said: the review flags a check-in far from its segment (item 15).
    var la = Number(req.lat), lo = Number(req.lon);
    if (req.lat != null && req.lat !== '' && isFinite(la) && isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && (la || lo)) { row[CHECKIN_COL.lat - 1] = round_(la, 6); row[CHECKIN_COL.lon - 1] = round_(lo, 6); }
    sheet.getRange(lastRowWith_(sheet, CHECKIN_COL.id) + 1, 1, 1, row.length).setValues([row]);
    // They're on that segment now, with any others they had in that team.
    if (forTeam) there.forEach(function (a) {
      var p = people.filter(function (x) { return x.account === a; })[0], had = p && p.team === forTeam ? p.segments : [];
      cleanupPersonSet_(c.id, a, forTeam, had.indexOf(seg) === -1 ? had.concat([seg]) : had);
    });
    // Anyone under 18 with a member (item 9): a number beside each, counted under them.
    var minors = req.minors && typeof req.minors === 'object' ? req.minors : {};
    people.forEach(function (p) {
      if (there.indexOf(p.account) === -1) return;
      var fields = {};
      if (Object.prototype.hasOwnProperty.call(minors, p.account)) {
        var n = Math.round(Number(minors[p.account]));
        if (!(n >= 0 && n <= 30)) throw new Error('Under 18 with someone: a number from 0 to 30.');
        fields.minors = n;
      }
      // Ticked at check-in: here after all.
      if (p.state === 'Not here today' || p.state === 'Unknown') { fields.state = ''; fields.note = ''; fields.stateAt = ''; }
      if (Object.keys(fields).length) cleanupPersonPut_(p, fields);
    });
    logChange_(account.email, 'Cleanup check-in', id, 'In', '', c.id + ' ' + seg + ', ' + there.length + ' there' + (forTeam ? ', by an admin' : ''));
    return cleanupsFor_(account);
  });
}
// Check out: the segment's pounds are its weighings' (S7-P14 item 1); with none, it's
// weighed with the team's next segment, one reading for both, and neither gets a rate
// (item 3, |Q892 (a)). Pounds typed here still work, as before the weighings.
function cleanupCheckOut_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var typed = String(req.pounds == null ? '' : req.pounds).trim(), lbsTyped = Number(typed.replace(/[^\d.]/g, ''));
  if (typed !== '' && (!/\d/.test(typed) || !(lbsTyped >= 0) || lbsTyped > 2000)) throw new Error('Type the team\'s pounds for this segment, like 12.5.');
  return withLock_(function () {
    var all = cleanupCheckinsAll_(), k = all.filter(function (x) { return x.id === clean_(req.checkinId, 20); })[0];
    if (!k || k.outAt) throw new Error('That check-in isn\'t open any more.');
    var c = cleanupFind_(k.cleanup);
    var me = cleanupPeopleAll_().filter(function (p) { return p.cleanup === c.id && p.account === account.id; })[0];
    if ((!me || me.team !== k.team) && !isCleanupAdmin_(account)) throw new Error('Someone on the team checks out.');
    var now = Date.now(), sheet = getDb_().getSheetByName(TABS.cleanupCheckins.name);
    var ws = cleanupWeighingsAll_().filter(function (x) { return x.checkin === k.id; });
    if (!ws.length && typed === '' && pileWeighed_(k)) {
      var left = cleanupBagsAll_().filter(function (x) { return x.checkin === k.id && x.why === 'Left for pickup'; });
      if (!left.length) throw new Error('Leave the bags here first, with a pin and a photo, so the pickup can find them and weigh them.');
      sheet.getRange(k.row, CHECKIN_COL.outAt).setValue(new Date(now));
      sheet.getRange(k.row, CHECKIN_COL.withNext).setValue('Pickup');
      logChange_(account.email, 'Cleanup check-in', k.id, 'Out', '', 'no weighing: the pickup weighs its piles');
      forgetReads_();
      pileFinish_(account, c, k.id);
      return cleanupsFor_(account);
    }
    if (!ws.length && typed === '') {
      sheet.getRange(k.row, CHECKIN_COL.outAt).setValue(new Date(now));
      sheet.getRange(k.row, CHECKIN_COL.withNext).setValue('Next');
      logChange_(account.email, 'Cleanup check-in', k.id, 'Out', '', 'no weighing: with the next segment');
      forgetReads_();
      return cleanupsFor_(account);
    }
    var lbs = ws.length ? ws.reduce(function (t, x) { return t + x.pounds; }, 0) : lbsTyped;
    // Earlier segments of this team left without a weighing: in with this one.
    var waiting = all.filter(function (x) { return x.cleanup === c.id && x.team === k.team && x.outAt && x.withNext === 'Next'; });
    var segs = segmentsAll_(), segOf = function (id) { return segs.filter(function (x) { return x.id === id; })[0]; };
    var parts = waiting.concat([k]);
    // Kept as a collection whose one weighing covers its segments, for their rates (|Q721 (a)).
    var team = cleanupTeamsAll_().filter(function (t) { return t.id === k.team; })[0];
    var colId = cleanupCollection_(account, c, team, k, parts.map(function (x) { return segOf(x.segment); }).filter(Boolean), lbs, now, Math.min.apply(null, parts.map(function (x) { return x.inAt; })));
    sheet.getRange(k.row, CHECKIN_COL.outAt).setValue(new Date(now));
    sheet.getRange(k.row, CHECKIN_COL.pounds).setValue(round_(lbs, 2));
    sheet.getRange(k.row, CHECKIN_COL.collection).setValue(colId);
    waiting.forEach(function (x) { sheet.getRange(x.row, CHECKIN_COL.withNext).setValue(k.id); sheet.getRange(x.row, CHECKIN_COL.collection).setValue(colId); });
    logChange_(account.email, 'Cleanup check-in', k.id, 'Out', '', round_(lbs, 2) + ' lb, ' + colId + (waiting.length ? ', with ' + waiting.map(function (x) { return x.id; }).join(' ') : ''));
    forgetReads_();
    measureWorld_(false, '');
    return cleanupsFor_(account);
  });
}

// A weighing on the crew's open check-in (items 1 and 2): all its bags together. A
// bag carried on is weighed whole, and the team's last reading is taken away; New
// bags, since that reading, count whole.
function cleanupWeigh_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var reading = Number(String(req.reading == null ? '' : req.reading).replace(/[^\d.]/g, ''));
  if (String(req.reading == null ? '' : req.reading).trim() === '' || !(reading > 0) || reading > 2000) throw new Error('Type what the scale shows for all the crew\'s bags, like 12.5.');
  return withLock_(function () {
    var k = cleanupCheckinsAll_().filter(function (x) { return x.id === clean_(req.checkinId, 20); })[0];
    if (!k || k.outAt) throw new Error('Check in on the segment first.');
    var c = cleanupFind_(k.cleanup);
    var me = cleanupPeopleAll_().filter(function (p) { return p.cleanup === c.id && p.account === account.id; })[0];
    if ((!me || me.team !== k.team) && !isCleanupAdmin_(account)) throw new Error('Someone on the team weighs.');
    var fresh = !!req.fresh, before = cleanupWeighingsAll_().filter(function (x) { return x.cleanup === c.id && x.team === k.team; }).sort(function (a, b) { return a.at - b.at; }).pop();
    var lbs = fresh || !before ? reading : reading - before.reading;
    if (lbs < 0) throw new Error('Less than your last reading (' + before.reading + ' lb). Started new bags? Tick New bags since the last weighing.');
    var sheet = getDb_().getSheetByName(TABS.cleanupWeighings.name), row = blankRow_(TABS.cleanupWeighings), now = Date.now();
    var id = nextId_('CW', cleanupWeighingsAll_().map(function (x) { return x.id; }));
    row[WEIGH_COL.id - 1] = id; row[WEIGH_COL.cleanup - 1] = c.id; row[WEIGH_COL.checkin - 1] = k.id; row[WEIGH_COL.team - 1] = k.team; row[WEIGH_COL.segment - 1] = k.segment;
    row[WEIGH_COL.by - 1] = account.id; row[WEIGH_COL.at - 1] = new Date(now); row[WEIGH_COL.reading - 1] = round_(reading, 2); row[WEIGH_COL.fresh - 1] = fresh ? 'Yes' : ''; row[WEIGH_COL.pounds - 1] = round_(lbs, 2);
    sheet.getRange(lastRowWith_(sheet, WEIGH_COL.id) + 1, 1, 1, row.length).setValues([row]);
    logChange_(account.email, 'Cleanup weighing', id, 'Weighed', '', k.id + ' ' + round_(reading, 2) + ' lb read, ' + round_(lbs, 2) + ' lb new');
    forgetReads_();
    return cleanupsFor_(account);
  });
}

// Where the crew left its bags (item 4): a pin, and why, with a photo (S7-P14 round 2, item 10:
// the skills' place-and-photo pattern; more photos if they like). A pile already near is offered
// to add to (addTo); another segment's pile near asks the crew to keep theirs apart and say where,
// in a note that goes on the pin and the pickup's list (item 11, |Q953 (a), |Q988 (a)).
function pileMiles_(a, b) { return LitterGeo.dist(LitterGeo.xy(a.lat, a.lon), LitterGeo.xy(b.lat, b.lon)) / LitterGeo.MILE_M; }
function cleanupBag_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var why = String(req.why || ''), lat = Number(req.lat), lon = Number(req.lon), note = clean_(req.note, 300), addTo = clean_(req.addTo, 20);
  if (!addTo && CLEANUP_BAG_WHYS.indexOf(why) === -1) throw new Error('Pick where the bags are: ' + CLEANUP_BAG_WHYS.join(', ') + '.');
  if (!(isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon))) throw new Error('Add its place: press Use my location.');
  var okPhoto = function (p) { return p && p.length <= CHALLENGE_PHOTO_MAX && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p); };
  var photos = [String(req.photo || '')].concat(Array.isArray(req.photos) ? req.photos.slice(0, 3).map(String) : []).filter(String);
  if (!addTo && !okPhoto(photos[0])) throw new Error('Take a photo of the bags where you left them.');
  if (photos.some(function (p) { return !okPhoto(p); })) throw new Error('A photo didn\'t come through: take it again.');
  return withLock_(function () {
    var k = cleanupCheckinsAll_().filter(function (x) { return x.id === clean_(req.checkinId, 20); })[0];
    if (!k) throw new Error('That check-in isn\'t here any more.');
    var c = cleanupFind_(k.cleanup);
    var me = cleanupPeopleAll_().filter(function (p) { return p.cleanup === c.id && p.account === account.id; })[0];
    if ((!me || me.team !== k.team) && !isCleanupAdmin_(account)) throw new Error('Someone on the team marks where the bags are.');
    var piles = cleanupBagsAll_().filter(function (x) { return x.cleanup === c.id && pileOpen_(x); });
    var here = { lat: lat, lon: lon };
    var onto = addTo ? piles.filter(function (x) { return x.id === addTo; })[0] : null;
    if (addTo && !onto) throw new Error('That pile isn\'t there any more, or it\'s been picked up.');
    if (onto && onto.segment !== k.segment) throw new Error('That pile is ' + segName_(onto.segment) + '\'s: keep yours apart from it, and say where.');
    if (onto && pileMiles_(onto, here) > PILE_NEAR_MI) throw new Error('That pile is more than ' + PILE_NEAR_MI + ' mi from here.');
    // Another segment's pile near: keep yours apart, and say where (|Q988 (a)).
    var others = piles.filter(function (x) { return x.segment !== k.segment && x !== onto && pileMiles_(x, here) <= PILE_NEAR_MI; });
    if (others.length && !note && (onto || why === 'Left for pickup')) {
      var o = others[0];
      throw new Error('Another segment\'s bags are ' + round_(pileMiles_(o, here), 2) + ' mi from here (' + segName_(o.segment) + '). Keep yours apart, and say where they are, like "' + segName_(k.segment) + ' by the sidewalk".');
    }
    var fileIds = photos.map(function (p, i) {
      var type = /^data:image\/png/.test(p) ? 'image/png' : 'image/jpeg';
      var name = 'Cleanup ' + c.id + ' bags ' + segName_(k.segment) + (i ? ' ' + (i + 1) : '') + ' ' + (account.handle || account.id) + ' ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmm') + (type === 'image/png' ? '.png' : '.jpg');
      return challengePhotosFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(p.split(',')[1]), type, name)).getId();
    });
    var sheet = getDb_().getSheetByName(TABS.cleanupBags.name), row = blankRow_(TABS.cleanupBags);
    var id = nextId_('CB', cleanupBagsAll_().map(function (x) { return x.id; }));
    var put = function (key, v) { row[BAG_COL[key] - 1] = v; };
    put('id', id); put('cleanup', c.id); put('team', k.team); put('segment', k.segment); put('by', account.id); put('at', new Date());
    put('lat', round_(onto ? onto.lat : lat, 6)); put('lon', round_(onto ? onto.lon : lon, 6)); put('why', onto ? onto.why : why);
    put('checkin', k.id); put('photos', fileIds.join(' ')); put('note', safeCell_(note)); put('addedTo', onto ? onto.id : '');
    sheet.getRange(lastRowWith_(sheet, BAG_COL.id) + 1, 1, 1, row.length).setValues([row]);
    logChange_(account.email, 'Cleanup bags', id, onto ? 'Added to' : 'Left', onto ? onto.id : '', k.id + ': ' + (onto ? onto.why : why) + (note ? ', ' + note : '') + (fileIds.length ? ', ' + fileIds.length + ' photo' + (fileIds.length > 1 ? 's' : '') : ''));
    forgetReads_();
    return cleanupsFor_(account);
  });
}
// A pile still to pick up: bags left for pickup, not added to another, not picked up or marked not found.
function pileOpen_(x) { return x.why === 'Left for pickup' && !x.addedTo && !x.state; }
function segName_(id) { var g = segmentsAll_().filter(function (x) { return x.id === id; })[0]; return g ? g.name : id; }

// The pickup picks a pile up and weighs it (item 4, |Q956 (a)): the pickup, the team's leaders, or
// an admin. Bags added to it come with it. Where the crew didn't weigh (Truck pickup), the pounds
// count for the segment they came from: once all its piles are picked up (or not found) and the
// crew has checked out, the segment gets its collection, as a check-out would give it.
function cleanupPickup_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var t = String(req.pounds == null ? '' : req.pounds).trim(), lbs = Number(t.replace(/[^\d.]/g, ''));
  if (t === '' || !/\d/.test(t) || !(lbs >= 0) || lbs > 2000) throw new Error('Type what the scale shows for the pile, like 18.5.');
  return withLock_(function () {
    var all = cleanupBagsAll_(), pile = all.filter(function (x) { return x.id === clean_(req.bagId, 20) && !x.addedTo; })[0];
    if (!pile) throw new Error('That pile isn\'t here any more.');
    if (pile.state) throw new Error('That pile is ' + pile.state.toLowerCase() + ' already.');
    if (pile.why !== 'Left for pickup') throw new Error('Those bags went ' + pile.why.toLowerCase() + ': there\'s nothing to pick up.');
    var c = cleanupFind_(pile.cleanup);
    pileCan_(c, pile, account, true);
    var sheet = getDb_().getSheetByName(TABS.cleanupBags.name), now = Date.now();
    [pile].concat(all.filter(function (x) { return x.addedTo === pile.id; })).forEach(function (x, i) {
      sheet.getRange(x.row, BAG_COL.state, 1, 4).setValues([['Picked up', account.id, new Date(now), i ? '' : round_(lbs, 2)]]);
    });
    logChange_(account.email, 'Cleanup bags', pile.id, 'Picked up', '', round_(lbs, 2) + ' lb');
    pileCounts_(account, c, pile.checkin, lbs);
    forgetReads_();
    return cleanupsFor_(account);
  });
}
// A pile not there to pick up, with a note (item 12): a leader or an admin, at Finish.
function cleanupNotFound_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var note = clean_(req.note, 300);
  if (!note) throw new Error('Say what you found, or didn\'t, where the pile should be.');
  return withLock_(function () {
    var all = cleanupBagsAll_(), pile = all.filter(function (x) { return x.id === clean_(req.bagId, 20) && !x.addedTo; })[0];
    if (!pile) throw new Error('That pile isn\'t here any more.');
    if (pile.state) throw new Error('That pile is ' + pile.state.toLowerCase() + ' already.');
    if (pile.why !== 'Left for pickup') throw new Error('Those bags went ' + pile.why.toLowerCase() + ': there\'s nothing to pick up.');
    var c = cleanupFind_(pile.cleanup);
    pileCan_(c, pile, account, false);
    var sheet = getDb_().getSheetByName(TABS.cleanupBags.name);
    [pile].concat(all.filter(function (x) { return x.addedTo === pile.id; })).forEach(function (x) {
      sheet.getRange(x.row, BAG_COL.state).setValue('Not found');
      sheet.getRange(x.row, BAG_COL.pickedBy, 1, 2).setValues([[account.id, new Date()]]);
      sheet.getRange(x.row, BAG_COL.stateNote).setValue(safeCell_(note));
    });
    logChange_(account.email, 'Cleanup bags', pile.id, 'Not found', '', note);
    pileCounts_(account, c, pile.checkin, 0);
    forgetReads_();
    return cleanupsFor_(account);
  });
}
// A pile's photo (item 10): for anyone in the cleanup's teams, its leaders and admins, as its map shows the pile.
function cleanupPhoto_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var x = cleanupBagsAll_().filter(function (b) { return b.id === clean_(req.bagId, 20); })[0];
  var n = Math.max(0, Math.round(Number(req.n) || 0)), file = x && x.photos[n];
  if (!x || !file) throw new Error('That photo isn\'t here.');
  var me = cleanupPeopleAll_().filter(function (p) { return p.cleanup === x.cleanup && p.account === account.id && p.state !== 'Removed'; })[0];
  var leads = cleanupTeamsAll_().some(function (y) { return y.cleanup === x.cleanup && y.leaders.indexOf(account.id) !== -1; });
  if (!isCleanupAdmin_(account) && !(me && me.team) && !leads) throw new Error('That photo is for the cleanup\'s teams and admins.');
  var blob = DriveApp.getFileById(file).getBlob();
  return { photo: 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}
// Who may pick a pile up (the pickup, its team's leaders, an admin) or mark it not found (its team's leaders, an admin).
function pileCan_(c, pile, account, pickup) {
  if (isCleanupAdmin_(account)) return;
  var t = cleanupTeamsAll_().filter(function (x) { return x.id === pile.team; })[0];
  if (t && t.leaders.indexOf(account.id) !== -1) return;
  var me = cleanupPeopleAll_().filter(function (p) { return p.cleanup === c.id && p.account === account.id && p.state !== 'Removed'; })[0];
  if (pickup && me && me.roles.indexOf('Pickup') !== -1) return;
  throw new Error(pickup ? 'The pickup, the team\'s leaders or an admin picks a pile up.' : 'The team\'s leaders or an admin mark a pile not found.');
}
/* ── Finish, the review, and templates side by side (S7-P14 round 2, items 14, 15 and 19) ── */

// A team's day in numbers (items 14, 19): people, time on segment, person-hours, pounds, segments,
// piles, miles; the Supply Mule's miles; and anyone Unknown.
function teamSummary_(c, t, people, ins, bags, segs, now) {
  var mine = people.filter(function (p) { return p.cleanup === c.id && p.team === t.id && p.state !== 'Removed'; });
  var ks = ins.filter(function (k) { return k.cleanup === c.id && k.team === t.id; }), out = ks.filter(function (k) { return k.outAt; });
  var hrs = mine.map(function (p) { var h = memberHours_(p, out, now); return { p: p, h: h, ph: h * (1 + p.minors) }; }).filter(function (x) { return x.h > 0; });
  var segIds = [];
  out.forEach(function (k) { if (segIds.indexOf(k.segment) === -1) segIds.push(k.segment); });
  var pounds = out.reduce(function (s, k) { return s + (k.pounds || 0); }, 0);
  var onSeg = out.reduce(function (s, k) { return s + Math.max(0, k.outAt - k.inAt) / 3600000; }, 0);
  var miles = segIds.reduce(function (s, id) { return s + ((segs[id] || {}).miles || 0); }, 0);
  var piles = bags.filter(function (b) { return b.cleanup === c.id && b.team === t.id && !b.addedTo; });
  var left = piles.filter(function (b) { return b.why === 'Left for pickup'; });
  var mule = mine.filter(function (p) { return p.roles.indexOf('Supply Mule') !== -1; }).map(function (p) { return { id: p.account, miles: p.miles }; });
  var personHours = hrs.reduce(function (s, x) { return s + x.ph; }, 0);
  return { people: hrs.length, minors: hrs.reduce(function (s, x) { return s + x.p.minors; }, 0), personHours: round_(personHours, 2), onSegment: round_(onSeg, 2),
    pounds: round_(pounds, 2), segments: segIds, miles: round_(miles, 3),
    lbPerPersonHour: personHours ? round_(pounds / personHours, 2) : null, lbPerMile: miles ? round_(pounds / miles, 1) : null,
    piles: { all: piles.length, left: left.length, pickedUp: left.filter(function (b) { return b.state === 'Picked up'; }).length,
      notFound: left.filter(function (b) { return b.state === 'Not found'; }).length, open: left.filter(function (b) { return !b.state; }).length },
    mule: mule, unknown: mine.filter(function (p) { return p.state === 'Unknown'; }).map(function (p) { return { id: p.account, note: p.note }; }) };
}
function summaryText_(t, s, names, segs) {
  var name = function (id) { return names[id] || 'a volunteer'; };
  return t.name + ' (' + cleanupTemplate_(t.template).name + '): ' + s.people + (s.people === 1 ? ' person' : ' people') + (s.minors ? ' (+' + s.minors + ' under 18)' : '') +
    ', ' + s.personHours + ' person-hours, ' + s.pounds + ' lb on ' + s.segments.length + (s.segments.length === 1 ? ' segment' : ' segments') +
    (s.segments.length ? ' (' + s.segments.map(function (id) { return segs[id] ? segs[id].name : id; }).join(', ') + ')' : '') +
    (s.piles.left ? ', ' + s.piles.left + (s.piles.left === 1 ? ' pile' : ' piles') + ' (' + s.piles.pickedUp + ' picked up' + (s.piles.notFound ? ', ' + s.piles.notFound + ' not found' : '') + ')' : '') + '.' +
    s.mule.filter(function (m) { return MILE_LEGS.some(function (k) { return m.miles[k] != null; }); }).map(function (m) {
      return ' Supply Mule ' + name(m.id) + ': ' + MILE_LEGS.filter(function (k) { return m.miles[k] != null; }).map(function (k) { return m.miles[k] + ' mi ' + k; }).join(', ') + '.';
    }).join('') +
    (s.unknown.length ? ' Unknown: ' + s.unknown.map(function (u) { return name(u.id) + (u.note ? ' (' + u.note + ')' : ''); }).join('; ') + '.' : '');
}
// What stands before Finish (item 14): a crew still checked in, anyone not Done, Gone home, Not here today or
// Unknown (Unknown has its note), then any pile not picked up or marked not found.
function finishBlocks_(c, t, people, ins, bags) {
  var ks = ins.filter(function (k) { return k.cleanup === c.id && k.team === t.id; });
  return {
    checkins: ks.filter(function (k) { return !k.outAt; }).map(function (k) { return { id: k.id, segment: k.segment }; }),
    members: people.filter(function (p) { return p.cleanup === c.id && p.team === t.id && p.state !== 'Removed'; }).map(function (p) { return { p: p, chip: (memberChip_(p, ks) || {}).chip }; })
      .filter(function (x) { return ['Done', 'Gone home', 'Not here today', 'Unknown'].indexOf(x.chip) === -1; }).map(function (x) { return { id: x.p.account, chip: x.chip }; }),
    piles: bags.filter(function (b) { return b.cleanup === c.id && b.team === t.id && pileOpen_(b); }).map(function (b) { return b.id; }) };
}
function cleanupFinish_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20)), now = Date.now();
    var t = cleanupTeamsAll_().filter(function (x) { return x.id === clean_(req.teamId, 20) && x.cleanup === c.id; })[0];
    if (!t) throw new Error('That team isn\'t in this cleanup.');
    if (t.leaders.indexOf(account.id) === -1 && !isCleanupAdmin_(account)) throw new Error('Only ' + t.name + '\'s leaders finish its day.');
    if (t.finished) throw new Error(t.name + ' finished its day already.');
    if (cleanupDayOf_(now) < c.day) throw new Error('Finish on the day of ' + c.name + ', ' + c.day + ', or after.');
    var people = cleanupPeopleAll_(), ins = cleanupCheckinsAll_(), bags = cleanupBagsAll_(), names = handlesById_(), segs = {};
    segmentsAll_().forEach(function (g) { segs[g.id] = g; });
    var b = finishBlocks_(c, t, people, ins, bags);
    if (b.checkins.length) throw new Error('Check out first: ' + t.name + ' is checked in on ' + b.checkins.map(function (k) { return segs[k.segment] ? segs[k.segment].name : k.segment; }).join(', ') + '.');
    if (b.members.length) throw new Error('First, say where these are: ' + b.members.map(function (m) { return (names[m.id] || m.id) + ' (' + m.chip + ')'; }).join(', ') + '. Gone home, Not here today, or Unknown with a note.');
    if (b.piles.length) throw new Error('First, the piles not picked up: ' + b.piles.length + '. Pick each up, or mark it Not found with a note.');
    var s = teamSummary_(c, t, people, ins, bags, segs, now), text = summaryText_(t, s, names, segs);
    // One Forum topic for the cleanup, so it's in the admins' digest (|Q978 (a)); each team after the first replies in it.
    var topic = cleanupTeamsAll_().filter(function (x) { return x.cleanup === c.id && x.topic; }).map(function (x) { return x.topic; })[0];
    if (topic && forumTopics_().some(function (x) { return x.id === topic; })) {
      var rs = getDb_().getSheetByName(TABS.forumReplies.name);
      rs.getRange(lastRowWith_(rs, 1) + 1, 1, 1, 5).setValues([[nextId_('FR', forumReplies_().map(function (r) { return r.id; })), topic, account.id, new Date(now), safeCell_(text)]]);
      var tp = forumTopics_().filter(function (x) { return x.id === topic; })[0];
      topicSet_(tp, { updated: new Date(now) });
      if (tp.state === 'Done') { topicSet_(tp, { state: 'Open' }); forumHistoryAdd_(tp.id, account, 'Moved', 'Done', 'Open', t.name + ' finished'); }
    } else topic = topicNew_(account, 'Discussion', 'Cleanup finished: ' + c.name + ', to review', text, 'Open');
    var sheet = getDb_().getSheetByName(TABS.cleanupTeams.name);
    sheet.getRange(t.row, TEAM_COL.finished, 1, 9).setValues([[new Date(now), account.id, s.pounds, s.personHours, safeCell_(text), 'To review', '', '', topic]]);
    logChange_(account.email, 'Cleanup teams', t.id, 'Finished', '', text);
    forgetReads_();
    return cleanupsFor_(account);
  });
}
// The review (item 15): flags first, for each segment the team checked in on.
function reviewFlags_(c, t, ins, bags, people, segs) {
  var flags = [];
  var ks = ins.filter(function (k) { return k.cleanup === c.id && k.team === t.id; });
  ks.forEach(function (k) {
    var g = segs[k.segment], name = g ? g.name : k.segment;
    // No weighing: none at all, weighed with no later segment, or a Truck pickup crew's piles not all weighed (none found, or still out).
    if (k.pounds == null || k.withNext === 'Next' || k.withNext === 'None weighed' || (k.withNext === 'Pickup' && !k.collection)) flags.push({ checkin: k.id, segment: k.segment, flag: 'No weighing', say: name + ': no weighing' + (k.withNext === 'None weighed' ? ' (its piles weren\'t found)' : k.withNext === 'Next' ? ' (weighed with no later segment)' : k.withNext === 'Pickup' ? ' (its piles aren\'t all picked up)' : '') + '.' });
    bags.filter(function (b) { return b.checkin === k.id && b.state === 'Not found' && !b.addedTo; }).forEach(function (b) {
      flags.push({ checkin: k.id, segment: k.segment, flag: 'Pile not picked up', say: name + ': a pile not found: ' + b.stateNote });
    });
    // Far above the segment's usual: more than three times the middle of at least two earlier weighed check-ins there.
    var before = ins.filter(function (x) { return x.segment === k.segment && x.id !== k.id && x.inAt < k.inAt && x.pounds != null && x.outAt; }).map(function (x) { return x.pounds; });
    if (k.pounds != null && before.length >= 2) {
      var mid = median_(before);
      if (mid > 0 && k.pounds > 3 * mid) flags.push({ checkin: k.id, segment: k.segment, flag: 'Far above usual', say: name + ': ' + k.pounds + ' lb, more than three times its usual ' + round_(mid, 1) + ' lb.' });
    }
    // Checked in far from its segment: more than a quarter mile from its nearest square.
    if (k.lat != null && k.lon != null && g && g.squares && g.squares.length) {
      var here = LitterGeo.xy(k.lat, k.lon);
      var d = Math.min.apply(null, g.squares.map(function (q) { return LitterGeo.dist(here, LitterGeo.centerXY(q)); })) / LitterGeo.MILE_M;
      if (d > 0.25) flags.push({ checkin: k.id, segment: k.segment, flag: 'Far from its segment', say: name + ': checked in ' + round_(d, 2) + ' mi from it.' });
    }
  });
  people.filter(function (p) { return p.cleanup === c.id && p.team === t.id && p.state === 'Unknown'; }).forEach(function (p) {
    flags.push({ checkin: '', segment: '', flag: 'Unknown', account: p.account, say: 'Unknown: ' + (p.note || 'no note') + '.' });
  });
  return flags;
}
// Approve (item 15): an admin, once the team has finished. Its leaders get a Street Talk line; once every
// finished team in the cleanup is approved, its Forum topic is Done.
function cleanupApprove_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  if (!isCleanupAdmin_(account)) throw new Error('Approving a cleanup is for HABO\'s admins.');
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20)), now = Date.now();
    var teams = cleanupTeamsAll_().filter(function (x) { return x.cleanup === c.id; });
    var t = teams.filter(function (x) { return x.id === clean_(req.teamId, 20); })[0];
    if (!t) throw new Error('That team isn\'t in this cleanup.');
    if (!t.finished) throw new Error(t.name + ' hasn\'t finished its day yet.');
    if (t.review === 'Approved') throw new Error(t.name + '\'s day is approved already.');
    var segs = {};
    segmentsAll_().forEach(function (g) { segs[g.id] = g; });
    var s = teamSummary_(c, t, cleanupPeopleAll_(), cleanupCheckinsAll_(), cleanupBagsAll_(), segs, now);
    var sheet = getDb_().getSheetByName(TABS.cleanupTeams.name);
    sheet.getRange(t.row, TEAM_COL.pounds, 1, 2).setValues([[s.pounds, s.personHours]]);
    sheet.getRange(t.row, TEAM_COL.review, 1, 3).setValues([['Approved', account.id, new Date(now)]]);
    logChange_(account.email, 'Cleanup teams', t.id, 'Review', 'To review', 'Approved: ' + s.pounds + ' lb, ' + s.personHours + ' person-hours');
    var tp = t.topic && forumTopics_().filter(function (x) { return x.id === t.topic; })[0];
    var allDone = teams.filter(function (x) { return x.finished; }).every(function (x) { return x.id === t.id || x.review === 'Approved'; });
    if (tp && allDone && tp.state !== 'Done') { topicSet_(tp, { state: 'Done', updated: new Date(now) }); forumHistoryAdd_(tp.id, account, 'Moved', tp.state, 'Done', 'Approved'); }
    forgetReads_();
    return cleanupsFor_(account);
  });
}
// The templates side by side (item 19), for admins: every finished team's measures, by template.
function sideBySide_(teams, people, ins, bags, segs, now) {
  var all = cleanupsAll_();
  return CLEANUP_TEMPLATES.map(function (tp) {
    var ts = teams.filter(function (t) { return t.template === tp.key && t.finished; });
    var sum = { key: tp.key, name: tp.name, teams: ts.length, people: 0, onSegment: 0, personHours: 0, pounds: 0, miles: 0 };
    ts.forEach(function (t) {
      var c = all.filter(function (x) { return x.id === t.cleanup; })[0];
      if (!c) return;
      var s = teamSummary_(c, t, people, ins, bags, segs, now);
      sum.people += s.people + s.minors; sum.onSegment += s.onSegment; sum.personHours += s.personHours; sum.pounds += s.pounds; sum.miles += s.miles;
    });
    ['onSegment', 'personHours', 'pounds'].forEach(function (k) { sum[k] = round_(sum[k], 2); });
    sum.miles = round_(sum.miles, 3);
    sum.lbPerPersonHour = sum.personHours ? round_(sum.pounds / sum.personHours, 2) : null;
    sum.lbPerMile = sum.miles ? round_(sum.pounds / sum.miles, 1) : null;
    return sum;
  });
}

/* ── The Need button and the Supply Mule (S7-P14 round 2, items 13, |Q1021 to |Q1023) ── */

function milesCell_(v) { return v === '' || v == null || !isFinite(Number(v)) ? null : Number(v); }
function cleanupNeedsAll_() {
  return readRows_(TABS.cleanupNeeds, NEED_COL).map(function (r) {
    var t = function (k) { var v = r.get(k); return v instanceof Date ? v.getTime() : 0; };
    return { row: r.row, id: r.get('id'), cleanup: r.get('cleanup'), team: r.get('team'), segment: r.get('segment'), by: r.get('by'), at: t('at'),
      what: String(r.get('what') || '').split(/\s*,\s*/).filter(String), note: String(r.get('note') || ''),
      lat: milesCell_(r.get('lat')), lon: milesCell_(r.get('lon')), to: idList_(r.get('to')), as: String(r.get('as') || ''), doneBy: String(r.get('doneBy') || ''), doneAt: t('doneAt') };
  }).filter(function (x) { return x.id; });
}
// Who goes round to a team's crews (|Q1023 (a)): its Supply Mules who are out today, else, in a template
// where the Team Leader floats (Leapfrog), its leaders, each as a stop on their list. With no one going
// round, its leaders get a Street Talk line instead, so a need is never lost.
function needRoute_(c, t, people) {
  var out = function (p) { return p.cleanup === c.id && p.team === t.id && ['Removed', 'Gone home', 'Not here today'].indexOf(p.state) === -1; };
  var mules = people.filter(function (p) { return out(p) && p.roles.indexOf('Supply Mule') !== -1; }).map(function (p) { return p.account; });
  if (mules.length) return { to: mules, as: 'Stop' };
  if (cleanupTemplate_(t.template).weighs === 'leader') return { to: t.leaders, as: 'Stop' };
  return { to: t.leaders, as: 'Street Talk' };
}
// Need (|Q1022 (a)): one or more of what the team's template offers, and a note; where the crew is, if the phone says.
function cleanupNeed_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var what = (Array.isArray(req.what) ? req.what : []).map(function (x) { return clean_(x, 60); }).filter(String), note = clean_(req.note, 300);
  var lat = Number(req.lat), lon = Number(req.lon), placed = isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon) && req.lat !== '' && req.lat != null;
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20)), people = cleanupPeopleAll_();
    var me = people.filter(function (p) { return p.cleanup === c.id && p.account === account.id && p.team && p.state !== 'Removed'; })[0];
    if (!me) throw new Error('You aren\'t in a team in ' + c.name + '.');
    var t = cleanupTeamsAll_().filter(function (x) { return x.id === me.team; })[0];
    if (!needOn_(c, t)) throw new Error(t.name + '\'s Need button is off. Its leaders can turn it on.');
    var offered = needsOffered_(cleanupTemplate_(t.template));
    if (!what.length) throw new Error('Pick what your crew needs.');
    var odd = what.filter(function (x) { return offered.indexOf(x) === -1; })[0];
    if (odd) throw new Error(odd + ' isn\'t one of the things ' + t.name + ' can ask for: ' + offered.join(', ') + '.');
    var open = cleanupCheckinsAll_().filter(function (k) { return k.cleanup === c.id && k.team === t.id && !k.outAt && k.there.indexOf(account.id) !== -1; })[0];
    var seg = open ? open.segment : me.segment;
    var route = needRoute_(c, t, people);
    var sheet = getDb_().getSheetByName(TABS.cleanupNeeds.name), row = blankRow_(TABS.cleanupNeeds);
    var id = nextId_('CN', cleanupNeedsAll_().map(function (x) { return x.id; }));
    var put = function (k, v) { row[NEED_COL[k] - 1] = v; };
    put('id', id); put('cleanup', c.id); put('team', t.id); put('segment', seg); put('by', account.id); put('at', new Date());
    put('what', what.join(', ')); put('note', safeCell_(note)); put('lat', placed ? round_(lat, 6) : ''); put('lon', placed ? round_(lon, 6) : '');
    put('to', route.to.join(' ')); put('as', route.as);
    sheet.getRange(lastRowWith_(sheet, NEED_COL.id) + 1, 1, 1, row.length).setValues([row]);
    logChange_(account.email, 'Cleanup needs', id, 'Asked', '', t.name + ' ' + seg + ': ' + what.join(', ') + (note ? ', ' + note : '') + ' → ' + route.as);
    forgetReads_();
    return cleanupsFor_(account);
  });
}
// A stop made: whoever it went to, the team's leaders, or an admin.
function cleanupNeedDone_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  return withLock_(function () {
    var n = cleanupNeedsAll_().filter(function (x) { return x.id === clean_(req.needId, 20); })[0];
    if (!n) throw new Error('That need isn\'t here any more.');
    if (n.doneAt) throw new Error('That need was met already.');
    var c = cleanupFind_(n.cleanup), t = cleanupTeamsAll_().filter(function (x) { return x.id === n.team; })[0];
    if (n.to.indexOf(account.id) === -1 && !(t && t.leaders.indexOf(account.id) !== -1) && !isCleanupAdmin_(account)) throw new Error('Whoever it went to, the team\'s leaders or an admin mark a need met.');
    var sheet = getDb_().getSheetByName(TABS.cleanupNeeds.name);
    sheet.getRange(n.row, NEED_COL.doneBy, 1, 2).setValues([[account.id, new Date()]]);
    logChange_(account.email, 'Cleanup needs', n.id, 'Met', '', c.id);
    forgetReads_();
    return cleanupsFor_(account);
  });
}
// The Supply Mule's miles (item 13, |Q989 (a), |M1633): to the cleanup, during it, and back, each optional,
// typed in miles, or as odometer readings (leaving, arriving, leaving the cleanup, back) with the miles worked out.
var MILE_LEGS = ['to', 'during', 'back'];
function cleanupMiles_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  var num = function (v, max, what) {
    var t = String(v == null ? '' : v).trim();
    if (t === '') return null;
    var n = Number(t.replace(/,/g, ''));
    if (!isFinite(n) || n < 0 || n > max) throw new Error(what);
    return n;
  };
  return withLock_(function () {
    var c = cleanupFind_(clean_(req.cleanupId, 20)), who = clean_(req.accountId, 20) || account.id;
    if (who !== account.id && !isCleanupAdmin_(account)) throw new Error('Each Supply Mule gives their own miles; an admin can for them.');
    var p = cleanupPeopleAll_().filter(function (x) { return x.cleanup === c.id && x.account === who && x.state !== 'Removed'; })[0];
    if (!p || p.roles.indexOf('Supply Mule') === -1) throw new Error('Miles are the Supply Mule\'s: ask your Team Leader for the role.');
    var legs = {}, readings = [];
    if (req.mode === 'odometer') {
      var o = Array.isArray(req.odometer) ? req.odometer : [];
      readings = [0, 1, 2, 3].map(function (i) { return num(o[i], 9999999, 'An odometer reading is a number, like 48213.4.'); });
      var given = readings.filter(function (x) { return x != null; });
      given.forEach(function (x, i) { if (i && x < given[i - 1]) throw new Error('Each odometer reading is the same or more than the one before it.'); });
      MILE_LEGS.forEach(function (k, i) { legs[k] = readings[i] != null && readings[i + 1] != null ? round_(readings[i + 1] - readings[i], 1) : null; });
    } else {
      MILE_LEGS.forEach(function (k) { legs[k] = num((req.miles || {})[k], 500, 'Miles are a number from 0 to 500, like 6.2.'); });
    }
    MILE_LEGS.forEach(function (k) { if (legs[k] != null && legs[k] > 500) throw new Error('That\'s more than 500 miles for one leg: check the readings.'); });
    cleanupPersonPut_(p, { milesTo: legs.to == null ? '' : legs.to, milesDuring: legs.during == null ? '' : legs.during, milesBack: legs.back == null ? '' : legs.back,
      odometer: readings.some(function (x) { return x != null; }) ? readings.map(function (x) { return x == null ? '-' : x; }).join(' ') : '' });
    logChange_(account.email, 'Cleanup member', c.id + ' ' + who, 'Miles', '', MILE_LEGS.map(function (k) { return k + ' ' + (legs[k] == null ? '-' : legs[k]); }).join(', ') + (req.mode === 'odometer' ? ' (odometer)' : ''));
    forgetReads_();
    return cleanupsFor_(account);
  });
}
// A cleanup's lines to one player in Street Talk: a crew's need, sent to its leaders when no one goes round.
// And a team's Finish to its members ("Felder Four finished their cleanup: 31 lb."), its approval to its leaders (items 14, 15).
function cleanupLines_(accountId) {
  var needs = cleanupNeedsAll_().filter(function (n) { return n.as === 'Street Talk' && n.to.indexOf(accountId) !== -1; });
  var teams = cleanupTeamsAll_(), done = teams.filter(function (t) { return t.finished; });
  if (!needs.length && !done.length) return [];
  var inTeam = cleanupPeopleAll_().filter(function (p) { return p.account === accountId && p.team && p.state !== 'Removed'; }).map(function (p) { return p.team; });
  var lines = [], cs = done.length ? cleanupsAll_() : [];
  done.forEach(function (t) {
    if (inTeam.indexOf(t.id) !== -1 || t.leaders.indexOf(accountId) !== -1) lines.push({ at: t.finished, mine: true, kind: 'cleanup', text: t.name + ' finished their cleanup: ' + (t.pounds || 0) + ' lb.' });
    if (t.review === 'Approved' && t.leaders.indexOf(accountId) !== -1) {
      var c = cs.filter(function (x) { return x.id === t.cleanup; })[0];
      lines.push({ at: t.approvedAt, mine: true, kind: 'cleanup', text: 'Approved: ' + (c ? c.name : t.cleanup) + ', ' + (t.pounds || 0) + ' lb, ' + (t.personHours || 0) + ' person-hours.' });
    }
  });
  if (!needs.length) return lines;
  var names = handlesById_();
  return lines.concat(needs.map(function (n) {
    var t = teams.filter(function (x) { return x.id === n.team; })[0];
    return { at: n.at, mine: true, kind: 'cleanup', text: (t ? t.name : n.team) + ' on ' + segName_(n.segment) + ' needs ' + n.what.join(', ') + (n.note ? ': ' + n.note : '') +
      ' (' + (names[n.by] || 'a volunteer') + ')' + (n.doneAt ? '. Met.' : '') };
  }));
}

// A pile picked up (or not found) for a Truck pickup team's check-in the crew didn't weigh: its
// pounds are the segment's (item 4). Kept on the check-in as they come; once the crew is out and
// every pile from it is settled, its collection is made, as a check-out with a weighing makes it.
function pileCounts_(account, c, checkinId, lbs) {
  var k = cleanupCheckinsAll_().filter(function (x) { return x.id === checkinId; })[0];
  if (!k || k.collection || !pileWeighed_(k)) return;
  if (lbs) getDb_().getSheetByName(TABS.cleanupCheckins.name).getRange(k.row, CHECKIN_COL.pounds).setValue(round_((k.pounds || 0) + lbs, 2));
  forgetReads_();
  pileFinish_(account, c, k.id);
}
// Whether a check-in's pounds come from its piles: its team runs Truck pickup, and the crew didn't weigh.
function pileWeighed_(k) {
  var team = cleanupTeamsAll_().filter(function (t) { return t.id === k.team; })[0];
  return !!team && cleanupTemplate_(team.template).weighs === 'pickup' && !cleanupWeighingsAll_().some(function (x) { return x.checkin === k.id; });
}
// Once a Truck pickup crew is out and its piles are all settled: its collection, if any pile was weighed.
function pileFinish_(account, c, checkinId) {
  var k = cleanupCheckinsAll_().filter(function (x) { return x.id === checkinId; })[0];
  if (!k || !k.outAt || k.withNext !== 'Pickup' || k.collection) return;
  var mine = cleanupBagsAll_().filter(function (x) { return x.checkin === k.id && x.why === 'Left for pickup' && !x.addedTo; });
  if (mine.some(function (x) { return !x.state; })) return;
  var sheet = getDb_().getSheetByName(TABS.cleanupCheckins.name);
  // None weighed (all not found): no collection, so no rate from a guess; Finish shows it (item 15).
  if (!mine.some(function (x) { return x.state === 'Picked up'; })) { sheet.getRange(k.row, CHECKIN_COL.withNext).setValue('None weighed'); forgetReads_(); return; }
  var team = cleanupTeamsAll_().filter(function (t) { return t.id === k.team; })[0];
  var seg = segmentsAll_().filter(function (x) { return x.id === k.segment; })[0];
  var lbs = k.pounds || 0;
  // The collection is the crew's, as at a check-out: whoever checked them in.
  var crew = readAccounts_().filter(function (a) { return a.id === k.by; })[0] || account;
  var colId = cleanupCollection_(crew, c, team, k, seg ? [seg] : [], lbs, k.outAt, k.inAt);
  sheet.getRange(k.row, CHECKIN_COL.collection).setValue(colId);
  logChange_(account.email, 'Cleanup check-in', k.id, 'Picked up', '', round_(lbs, 2) + ' lb from its piles, ' + colId);
  forgetReads_();
  measureWorld_(false, '');
}
// An admin enters or fixes a team's pounds after the day (S6-P27 item 4, |Q781 (a)), from a weigh-in at the end:
// the check-in's pounds, and its collection's and weighing's, then the rates again.
function cleanupPounds_(req) {
  ensureSchema_();
  var account = requireAccount_(req.token);
  if (!isCleanupAdmin_(account)) throw new Error('Fixing a team\'s pounds is for HABO\'s admins.');
  var lbs = Number(String(req.pounds == null ? '' : req.pounds).replace(/[^\d.]/g, ''));
  if (String(req.pounds == null ? '' : req.pounds).trim() === '' || !(lbs >= 0) || lbs > 2000) throw new Error('Type the team\'s pounds for this segment, like 12.5.');
  return withLock_(function () {
    var k = cleanupCheckinsAll_().filter(function (x) { return x.id === clean_(req.checkinId, 20); })[0];
    if (!k) throw new Error('That check-in isn\'t there any more.');
    if (!k.outAt) throw new Error('Check it out first: Check out asks its pounds.');
    // Once its team has finished, a change is part of the review (item 15): with a reason, in the Changes tab.
    var tm = cleanupTeamsAll_().filter(function (x) { return x.id === k.team; })[0], why = clean_(req.why, 300);
    if (tm && tm.finished && !why) throw new Error('Say why the pounds change: it goes in the Changes tab with them.');
    getDb_().getSheetByName(TABS.cleanupCheckins.name).getRange(k.row, CHECKIN_COL.pounds).setValue(round_(lbs, 2));
    var q = readRows_(TABS.collections).filter(function (r) { return r.get('id') === k.collection; })[0];
    if (q) getDb_().getSheetByName(TABS.collections.name).getRange(q.row, COLLECTION_COL.pounds).setValue(round_(lbs, 2));
    var st = readRows_(TABS.stretches).filter(function (r) { return r.get('collection') === k.collection; })[0];
    if (st) getDb_().getSheetByName(TABS.stretches.name).getRange(st.row, STRETCH_COL.pounds).setValue(round_(lbs, 2));
    logChange_(account.email, 'Cleanup check-in', k.id, 'Pounds', k.pounds == null ? '' : String(k.pounds), String(round_(lbs, 2)) + (why ? ': ' + why : ''));
    forgetReads_();
    measureWorld_(false, '');
    return cleanupsFor_(account);
  });
}
function cleanupCollection_(account, c, team, k, g, lbs, now, from) {
  var gs = Array.isArray(g) ? g : (g ? [g] : []), inAt = from || k.inAt;
  var cols = getDb_().getSheetByName(TABS.collections.name);
  var id = nextId_('L', readRows_(TABS.collections).map(function (q) { return q.get('id'); }));
  var hours = Math.max(0, now - inAt) / 3600000, miles = gs.reduce(function (t, x) { return t + (x.miles || 0); }, 0);
  var cells = [];
  gs.forEach(function (x) { x.squares.forEach(function (q) { if (cells.indexOf(q) === -1) cells.push(q); }); });
  var row = blankRow_(TABS.collections), put = function (key, v) { row[COLLECTION_COL[key] - 1] = v; };
  put('id', id); put('account', account.id); put('handle', account.handle); put('started', new Date(inAt)); put('ended', new Date(now));
  put('status', 'Ended'); put('stretches', 1); put('pounds', round_(lbs, 2)); put('miles', round_(miles, 3));
  put('active', round_(hours * 60, 1)); put('hours', round_(hours, 2));
  put('hoursNote', 'Cleanup ' + c.id + ' (' + c.name + '), team ' + (team ? team.name : k.team) + ', ' + k.there.length + ' there: ' + round_(hours * k.there.length, 2) + ' person-hours');
  put('updated', new Date(now));
  cols.getRange(lastRowWith_(cols, COLLECTION_COL.id) + 1, 1, 1, row.length).setValues([row]);
  var st = getDb_().getSheetByName(TABS.stretches.name);
  var sid = nextId_('S', readRows_(TABS.stretches).map(function (q) { return q.get('id'); }));
  var s = blankRow_(TABS.stretches), sp = function (key, v) { s[STRETCH_COL[key] - 1] = v; };
  sp('id', sid); sp('collection', id); sp('account', account.id); sp('n', 1); sp('started', new Date(inAt)); sp('ended', new Date(now));
  sp('cells', squaresPack_(cells.join(' '))); sp('streetMi', round_(miles, 3)); sp('offMi', 0); sp('activeMin', round_(hours * 60, 1));
  sp('pounds', round_(lbs, 2)); sp('received', new Date(now));
  st.getRange(lastRowWith_(st, STRETCH_COL.id) + 1, 1, 1, s.length).setValues([s]);
  return id;
}
