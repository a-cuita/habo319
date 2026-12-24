/**
 * Volunteer hours from the Bale Gardener Class (S12-P3, round 2; plan items 7 to 9).
 *
 * Each day a gardener records anything for a bale (a row of the log, a planting, a note on that bale, or a day of its
 * plan ticked) counts 15 minutes for that bale, on the record's date (|Q1119, |Q1127): two bales tended on a day are
 * half an hour. Gardens kept by HABO's paid staff (Staff garden: Yes, in the Gardens tab) show in the Bale Class but
 * stay out of the hours (|Q1143). Count volunteer hours: No, in the Settings tab, turns the counting off at once (|Q1126).
 *
 * Once a month has ended, an admin looks it over on the Volunteer hours screen and presses Approve: the month goes to
 * the check-in Sheet as one event, "Bale Gardener Class" and the month, with each gardener checked in and their hours
 * in Adjusted hours (|Q1128), as |Q976 (a) settled for a litter cleanup. HABO Invoicing then counts it as a Volunteer
 * event like any other: a line on that month's invoice, and its thank-you emails. A month is sent once; the Hours sent
 * tab keeps what went, and a month already on an invoice comes off it with Counts toward the grant set to No there.
 */

var HOURS_PER_BALE_DAY = 0.25;
var SETTING_COUNT = 'Count volunteer hours';
// Testing: Yes lets an admin approve this month before it's over, to try the Approve in one sitting. No for real use.
var SETTING_APPROVE_NOW = 'Approve this month (testing)';
var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var BALE_EVENT = 'Bale Gardener Class';

function counting_() { return !/^(no|off|false|0)$/i.test(setting_(SETTING_COUNT)); }
function approveNow_() { return /^(yes|y|on|true|1)$/i.test(setting_(SETTING_APPROVE_NOW)); }
function isStaffGarden_(g) { return /^(yes|y|true|✓|1)$/i.test(String(g['Staff garden'] == null ? '' : g['Staff garden']).trim()); }
function monthLabel_(ym) { return MONTH_NAMES[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4); }
function today_() { return now_().slice(0, 10); }

// Every day with a record, for each gardener: { accountId: { ymd: { baleId: true } } }, staff gardens left out; and
// the staff gardens' names.
function baleDays_() {
  var gardens = {}, staff = [];
  rows_('gardens').forEach(function (g) {
    var owner = String(g.Owner || '').trim(), isStaff = isStaffGarden_(g);
    if (isStaff) staff.push(String(g.Name || g['Garden ID']));
    gardens[String(g['Garden ID'])] = { owner: owner, staff: isStaff };
  });
  var bales = {};
  rows_('bales').forEach(function (b) { var g = gardens[String(b['Garden ID'])]; if (g) bales[String(b['Bale ID'])] = g; });
  var days = {}, today = today_();
  var add = function (baleId, when) {
    var ymd = String(when == null ? '' : when).slice(0, 10), g = bales[String(baleId)];
    if (!g || !g.owner || g.staff || !/^\d{4}-\d{2}-\d{2}$/.test(ymd) || ymd > today) return;
    var mine = days[g.owner] = days[g.owner] || {};
    (mine[ymd] = mine[ymd] || {})[String(baleId)] = true;
  };
  var live = function (r) { return !String(r.Removed || '').trim(); };
  rows_('log').filter(live).forEach(function (r) { add(r['Bale ID'], r.Date); });
  rows_('plantings').filter(live).forEach(function (r) { add(r['Bale ID'], r.Planted); });
  rows_('notes').filter(live).forEach(function (r) { if (String(r['Bale ID'] || '').trim()) add(r['Bale ID'], r.At); });
  rows_('steps').forEach(function (r) { if (r.Done === true || String(r.Done).toUpperCase() === 'TRUE') add(r['Bale ID'], r.At); });
  return { days: days, staff: staff };
}

// The months, newest first: each gardener's hours, by day, and what's been sent of it.
function hoursMonths_() {
  var found = baleDays_(), accounts = {};
  rows_('accounts').forEach(function (a) { accounts[String(a['Account ID'])] = a; });
  var months = {};
  Object.keys(found.days).forEach(function (owner) {
    Object.keys(found.days[owner]).forEach(function (ymd) {
      var ym = ymd.slice(0, 7), n = Object.keys(found.days[owner][ymd]).length;
      var m = months[ym] = months[ym] || {};
      var g = m[owner] = m[owner] || { days: [] };
      g.days.push({ date: ymd, bales: n, hours: n * HOURS_PER_BALE_DAY });
    });
  });
  var sent = {};
  rows_('hoursSent').forEach(function (r) { sent[String(r.Month).slice(0, 7)] = { event: String(r['Event ID']), hours: Number(r.Hours) || 0, at: String(r.Sent), by: String(r.By) }; });
  Object.keys(sent).forEach(function (ym) { months[ym] = months[ym] || {}; });
  var thisMonth = today_().slice(0, 7), now = approveNow_();
  return Object.keys(months).sort().reverse().map(function (ym) {
    var people = Object.keys(months[ym]).map(function (owner) {
      var a = accounts[owner] || {}, g = months[ym][owner];
      g.days.sort(function (x, y) { return x.date < y.date ? -1 : 1; });
      var first = String(a['First name'] || '').trim(), last = String(a['Last name'] || '').trim();
      return { account: owner, name: (first + ' ' + last).trim() || String(a.Email || 'A gardener'), email: String(a.Email || ''),
        hours: g.days.reduce(function (t, d) { return t + d.hours; }, 0), days: g.days };
    }).sort(function (x, y) { return y.hours - x.hours || (x.name < y.name ? -1 : 1); });
    return { month: ym, label: monthLabel_(ym), ended: ym < thisMonth || (now && ym === thisMonth), gardeners: people,
      hours: people.reduce(function (t, p) { return t + p.hours; }, 0), sent: sent[ym] || null };
  });
}

function requireAdmin_() {
  if (!meOut_().admin) throw new Error('Only an admin can see the volunteer hours.');
}

/* ── Called from the page ── */

// The Volunteer hours screen (an admin's).
function hours_() {
  requireAdmin_();
  return { counting: counting_(), months: counting_() ? hoursMonths_() : [], staff: baleDays_().staff, approveNow: approveNow_() };
}

// Approve: a month that has ended goes to the check-in Sheet as one event, each gardener with their hours.
function hoursApprove_(req) {
  requireAdmin_();
  if (!counting_()) throw new Error('Counting is off: Count volunteer hours is No in the Settings tab.');
  var ym = String(req.month || '');
  if (!/^\d{4}-\d{2}$/.test(ym)) throw new Error('Pick a month.');
  var m = hoursMonths_().filter(function (x) { return x.month === ym; })[0];
  if (!m) throw new Error('There are no hours for ' + monthLabel_(ym) + '.');
  if (!m.ended) throw new Error(m.label + ' hasn\'t ended yet. Approve it once it has.');
  if (m.sent) throw new Error(m.label + ' was sent already, as ' + m.sent.event + '.');
  if (!m.hours) throw new Error('There are no hours for ' + m.label + '.');
  var eventId = sendMonth_(m);
  put_('hoursSent', { Month: ym, 'Event ID': eventId, Event: BALE_EVENT + ', ' + m.label, Hours: m.hours, Gardeners: m.gardeners.length,
    Sent: now_(), By: me_.account.Email });
  var out = hours_();
  out.done = m.label + ' sent: ' + hoursText_(m.hours) + ' for ' + m.gardeners.length + ' gardener' + (m.gardeners.length === 1 ? '' : 's') +
    ', as ' + eventId + ' in the check-in Sheet. HABO Invoicing has it as a Volunteer event.';
  return out;
}

function hoursText_(h) {
  var whole = Math.floor(h), mins = Math.round((h - whole) * 60);
  return (whole ? whole + ' hour' + (whole === 1 ? '' : 's') : '') + (whole && mins ? ' ' : '') + (mins ? mins + ' minutes' : '') || '0 hours';
}

/* ── Into the check-in Sheet ── */

// One event for the month and a check-in for each gardener, written the way the check-in's own admin tools write them:
// dates and times as the Sheet's serial numbers, ids one past the highest. Columns are found by their headers, and the
// ones its formulas fill (Hours, Event hours) are left to them.
function sendMonth_(m) {
  var book = checkinBook_();
  var events = tabOf_(book, 'Events'), vols = tabOf_(book, 'Volunteers'), checkins = tabOf_(book, 'Check-ins');
  var name = BALE_EVENT + ', ' + m.label, lastDay = lastDayOf_(m.month), now = new Date();
  var eventId = nextCiId_('E', events.rows.map(function (r) { return r['Event ID']; }));
  var er = events.next;
  setCells_(events, er, { 'Event ID': eventId, Name: name, Date: serialDate_(lastDay), Start: 0, End: 0, Location: 'Gardeners\' own bales',
    Created: now, Updated: now,
    Description: 'Volunteer hours from the Bale Gardener Class, ' + m.label + ': 15 minutes for each bale, for each day a gardener recorded anything for it. Sent by ' +
      me_.account.Email + ' from the Bale Class.' });
  var accounts = {};
  rows_('accounts').forEach(function (a) { accounts[String(a['Account ID'])] = a; });
  var cr = checkins.next, ids = checkins.rows.map(function (r) { return r['Check-in ID']; });
  m.gardeners.forEach(function (p) {
    var a = accounts[p.account] || {};
    var vid = volunteerFor_(vols, checkins, a, now);
    var cid = nextCiId_('C', ids);
    ids.push(cid);
    setCells_(checkins, cr++, { 'Check-in ID': cid, 'Checked in': now, 'Event ID': eventId, Event: name, 'Volunteer ID': vid, Name: p.name,
      Email: String(a.Email || ''), Method: 'Bale Class', 'Adjusted hours': p.hours });
  });
  return eventId;
}

// The gardener's volunteer id: from their workshop check-in, or their email in Volunteers, or a new row there.
function volunteerFor_(vols, checkins, a, now) {
  var cid = String(a['Check-in ID'] || '').trim(), email = String(a.Email || '').trim().toLowerCase();
  if (cid) {
    var hit = checkins.rows.filter(function (r) { return r['Check-in ID'] === cid && r['Volunteer ID']; })[0];
    if (hit) return hit['Volunteer ID'];
  }
  var byEmail = email && vols.rows.filter(function (r) { return String(r.Email).trim().toLowerCase() === email && r['Volunteer ID']; })[0];
  if (byEmail) return byEmail['Volunteer ID'];
  var id = nextCiId_('V', vols.rows.map(function (r) { return r['Volunteer ID']; }));
  setCells_(vols, vols.next, { 'Volunteer ID': id, 'First name': String(a['First name'] || ''), 'Last name': String(a['Last name'] || ''), Email: email,
    'First check-in': now, 'Last check-in': now });
  vols.rows.push({ 'Volunteer ID': id, Email: email });
  vols.next++;
  return id;
}

function checkinBook_() {
  var id = setting_(SETTING_CHECKIN) || DEFAULT_CHECKIN;
  var m = /\/d\/([A-Za-z0-9_-]{20,})/.exec(id);
  if (m) id = m[1];
  try { return SpreadsheetApp.openById(id); } catch (e) {
    console.error(e);
    throw new Error('The Bale Gardener Class can\'t open the check-in Sheet just now. Please try again in a few minutes.');
  }
}

// A tab of the check-in Sheet: its header, its rows keyed by the header, and the first row after the last one with an id.
function tabOf_(book, name) {
  var sh = book.getSheetByName(name);
  if (!sh) throw new Error('The check-in Sheet has no ' + name + ' tab.');
  var values = sh.getDataRange().getDisplayValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  var rows = [], next = 2;
  values.slice(1).forEach(function (row, i) {
    var o = {};
    head.forEach(function (h, j) { o[h] = String(row[j] == null ? '' : row[j]).trim(); });
    if (String(row[0] == null ? '' : row[0]).trim()) { rows.push(o); next = i + 3; }
  });
  // A column its formula fills shows its name in the header row from the formula ({"Hours"; ...}).
  var col = {};
  head.forEach(function (h, j) { var f = /^=\{"([^"]+)"/.exec(h); col[f ? f[1] : h] = j + 1; });
  return { sheet: sh, head: head, col: col, rows: rows, next: next };
}

function setCells_(tab, row, values) {
  Object.keys(values).forEach(function (h) {
    if (!tab.col[h]) return;
    tab.sheet.getRange(row, tab.col[h]).setValue(typeof values[h] === 'string' ? safeText_(values[h]) : values[h]);
  });
}

// Text that a Sheet won't read as a formula.
function safeText_(s) { return /^[=+\-@]/.test(s) ? '\'' + s : s; }

// E001, C001, V001: one past the highest, as the check-in's admin tools number them.
function nextCiId_(prefix, ids) {
  var max = 0, re = new RegExp('^' + prefix + '(\\d+)$');
  ids.forEach(function (id) { var m = re.exec(String(id || '')); if (m) max = Math.max(max, Number(m[1])); });
  var n = String(max + 1);
  while (n.length < 3) n = '0' + n;
  return prefix + n;
}

function lastDayOf_(ym) {
  var y = Number(ym.slice(0, 4)), mo = Number(ym.slice(5, 7));
  var d = new Date(Date.UTC(y, mo, 0));
  return d.toISOString().slice(0, 10);
}

// A date as the Sheet's serial number, as the check-in's admin tools write it.
function serialDate_(ymd) {
  var p = ymd.split('-').map(Number);
  return (Date.UTC(p[0], p[1] - 1, p[2]) - Date.UTC(1899, 11, 30)) / 86400000;
}
