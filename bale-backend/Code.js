/**
 * Backend for HABO's Bale Gardener Class (S12-U1): an Apps Script web app bound
 * to its own Google Sheet, "Bale Gardener Class", which holds all of the data so
 * it can be read, audited and hand-edited directly, as the litter page's does.
 *
 * The page on GitHub Pages (bale/) POSTs JSON (sent as text/plain) and gets back
 * { success: true, data } or { success: false, error }. Opened on the web app's
 * own link (its dev link, while it's tried), the same page is served here
 * (Page.html, built by tools/build-bale-page.py) and calls api() through
 * google.script.run.
 *
 * Dates are kept as text, as the page sends them: a day as 2026-12-20, a time
 * as 2026-12-20T09:30 (or, in the log, 09:30 on its own), so the Sheet never
 * shifts them by a time zone.
 *
 * Round 3 (Dec 21): the log, one row for each bale on each day, typed into like
 * a spreadsheet, in place of entering readings one by one; and plans, each
 * bale's steps by day, with the book's two charts as templates to copy. Each
 * bale has its own plan and start date; the garden's start date is no longer
 * used. The first time round 3 runs on a Sheet, upgrade_() makes the
 * templates, gives each bale the template for the fertilizer it had, and copies
 * its readings into the log. The Readings tab and the gardens' Start date
 * column stay in the Sheet as they were.
 *
 * Round 4 (Dec 21): rows of the log, a plan's steps and the greenhouse's
 * readings are saved in batches (logSaveMany and the like), each answer
 * carrying back only what was saved, so typing never waits; the Sheet's setup
 * is checked once in a while, not on every request. Montgomery's daily low and
 * high (the page fetches them from Open-Meteo) are kept in a Weather tab, and
 * a garden in a greenhouse keeps the greenhouse's daily low and high, read off
 * its thermostat, in a Greenhouse tab.
 */

var SERVICE_NAME = 'HABO Bale Gardener';

// The sign-in app's Sheet, where the Bale Class reads the after survey (S12-P3).
var DEFAULT_CHECKIN = '1aWB5Foa0fZ6qTAGdW8yU6SmKLHeiC7OabZv_zrKnNhY';

// Tabs the backend keeps in the Sheet, created on first use. Columns are found
// by their header, so a column added by hand doesn't break anything. `text`
// lists the columns kept as plain text (dates and times).
var TABS = {
  // Owner is the gardener's Account ID (S12-P3): each gardener sees only their own gardens.
  // Staff garden (round 2): Yes for a garden kept by HABO's paid staff, which stays out of the volunteer hours (|Q1143).
  // Shown in the tour (|Q1190 (a)): Yes on the garden the first-open tour lets everyone look at, and not change.
  gardens: { name: 'Gardens', head: ['Garden ID', 'Name', 'Place', 'Rows', 'Columns', 'Start date', 'Created', 'Updated', 'Greenhouse', 'Owner', 'Staff garden', 'Shown in the tour'],
    text: ['Start date', 'Created', 'Updated', 'Greenhouse', 'Owner', 'Staff garden', 'Shown in the tour'] },
  // Compost piles (S12-P19) stand in a garden with its bales (|Q1249 (a)): Kind is Pile for one (blank is a bale),
  // with its Pile kind (an open pile, a bin or a tumbler) and its Size, as the gardener puts it.
  bales: { name: 'Bales', head: ['Bale ID', 'Garden ID', 'Name', 'Row', 'Column', 'Fertilizer', 'Fertilizer name', 'Start date', 'Finished', 'Created', 'Updated', 'Plan ID',
    'Kind', 'Pile kind', 'Size'],
    text: ['Start date', 'Finished', 'Created', 'Updated', 'Plan ID', 'Kind', 'Pile kind', 'Size'] },
  // The book's At-a-Glance Conditioning Summary Chart, per bale (Jeremy's photo, Dec 20; day 7 confirmed as ¼ cup).
  schedule: { name: 'Schedule', head: ['Day', 'Traditional', 'Organic', 'Water'], text: ['Traditional', 'Organic', 'Water'],
    seed: [
      [1, '½ cup', '3 cups', 'Water to saturation'],
      [2, 'Skip', 'Skip', 'Water to saturation'],
      [3, '½ cup', '3 cups', 'Water to wash in fertilizer'],
      [4, 'Skip', 'Skip', 'Water to saturation'],
      [5, '½ cup', '3 cups', 'Water (warm is best)'],
      [6, 'Skip', 'Skip', 'Water (warm is best)'],
      [7, '¼ cup', '1½ cups', 'Water (warm is best)'],
      [8, '¼ cup', '1½ cups', 'Water (warm is best)'],
      [9, '¼ cup', '1½ cups', 'Water (warm is best)'],
      [10, '1 cup 10-10-10', '3 cups with P and K', 'Water to wash in fertilizer'],
      [11, 'Skip', 'Skip', 'Keep moist until planting'],
      [12, 'Plant today', 'Wait 5 more days', 'Water any new plantings']
    ] },
  steps: { name: 'Steps', head: ['Bale ID', 'Day', 'Done', 'At', 'Note'], text: ['At'] },
  readings: { name: 'Readings', head: ['Reading ID', 'Bale ID', 'Taken', 'Temperature (°F)', 'Note', 'Added', 'Removed'],
    text: ['Taken', 'Added', 'Removed'] },
  // A planting at a spot on one face of a bale (|Q1114 (a)): Along and Across run 0 to 1 over that face.
  plantings: { name: 'Plantings', head: ['Planting ID', 'Bale ID', 'What', 'Planted', 'Along', 'Across', 'Note', 'Added', 'Removed', 'Face'],
    text: ['Planted', 'Added', 'Removed', 'Face'] },
  // The details each bale keeps, beyond its fertilizer and dates (|Q1116): one row for each, and a
  // column of the same name in Bales. More can be added from the page, or here by hand with its column.
  // A Choice detail keeps its list in Choices, separated by commas (|C1432): "Grass, Wheat, Oat".
  fields: { name: 'Bale fields', head: ['Field', 'Kind', 'Order', 'Choices'], text: ['Field', 'Kind', 'Choices'],
    seed: [
      ['Came from', 'Text', 1, ''],
      ['Cost', 'Money', 2, ''],
      ['Watering', 'Text', 3, '']
    ] },
  notes: { name: 'Notes', head: ['Note ID', 'Garden ID', 'Bale ID', 'At', 'Text', 'Added', 'Removed'], text: ['At', 'Added', 'Removed'] },
  // Plans: a bale's steps by day. A Template (the book's two charts, for now) is copied, never
  // changed on the page; Mine is a copy to change, like a water soak before the book's steps.
  // A plan of Kind Mine is its Owner's alone; a Template is everyone's. For is Piles for a compost pile's plan
  // (S12-P19); blank is a bale's.
  plans: { name: 'Plans', head: ['Plan ID', 'Name', 'Kind', 'Copied from', 'Created', 'Updated', 'Removed', 'Owner', 'For'],
    text: ['Plan ID', 'Name', 'Kind', 'Copied from', 'Created', 'Updated', 'Removed', 'Owner', 'For'] },
  planSteps: { name: 'Plan steps', head: ['Step ID', 'Plan ID', 'Day', 'Treatment', 'Water', 'Note', 'Added', 'Updated', 'Removed'],
    text: ['Step ID', 'Plan ID', 'Treatment', 'Water', 'Note', 'Added', 'Updated', 'Removed'] },
  // The log: one row for each bale on each day, as written on the cardboard: the date, the time
  // if it was noted, the bale, its temperature, what it got (the record), and notes. Bale is its
  // name, for reading here; Bale ID is what the page goes by. A compost pile's row (S12-P19) can also say it was
  // Turned (Yes), and what Went in: one line for each kind, with its weight if it was weighed, "7.5 lbs vegetable scraps".
  // Observed (S12-U18): what was seen, one line each, its name and level, "Flies: Lots"; fungus on a bale also where,
  // the way a planting is, "Fungus: A few @ Top 0.42 0.61" (the face, then along and across it, 0 to 1).
  log: { name: 'Log', head: ['Date', 'Time', 'Bale', 'Temperature (°F)', 'Treatment', 'Notes', 'Log ID', 'Bale ID', 'Added', 'Updated', 'Removed', 'Turned', 'Went in', 'Observed'],
    text: ['Date', 'Time', 'Bale', 'Treatment', 'Notes', 'Log ID', 'Bale ID', 'Added', 'Updated', 'Removed', 'Turned', 'Went in', 'Observed'] },
  // The common observations (S12-U18, |Q1244, |Q1246, |Q1251): one list for every gardener, growing as they add to it.
  // Levels: two to four, separated by |. Picture: which of the page's drawings shows it (flies, smell, fungus, wilting or pellets), or
  // blank for one shown in words until it has its own. Any smell is drawn as Smell's gas (|C1848).
  observations: { name: 'Observations', head: ['Observation ID', 'Name', 'Kind', 'Levels', 'Picture', 'Added', 'By', 'Removed'],
    text: ['Observation ID', 'Name', 'Kind', 'Levels', 'Picture', 'Added', 'By', 'Removed'],
    seed: [
      ['O-flies', 'Flies', 'Insects', 'A few|Lots|Out of control: action taken', 'flies', '', '', ''],
      ['O-ammonia', 'Ammonia', 'Smell', 'Faint|Strong|Overpowering: action taken', 'smell', '', '', ''],
      ['O-fungus', 'Fungus', 'Growth', 'A few|Lots|Covering it', 'fungus', '', '', ''],
      // On a plant, not the whole bale (your words, Dec 30: "wilting should be an observation by the plant"): its line
      // names the planting, "Wilting: The whole plant @ plant P39e9411471".
      ['O-wilting', 'Wilting', 'Growth', 'Some leaves|The whole plant', 'wilting', '', '', '']
    ] },
  // The greenhouse's daily low and high, read off its thermostat, for a garden in a greenhouse.
  greenhouse: { name: 'Greenhouse', head: ['Date', 'Low (°F)', 'High (°F)', 'Notes', 'Row ID', 'Garden ID', 'Added', 'Updated', 'Removed'],
    text: ['Date', 'Notes', 'Row ID', 'Garden ID', 'Added', 'Updated', 'Removed'] },
  // The day's low and high outside, at the place in Settings, from Open-Meteo (open-meteo.com).
  weather: { name: 'Weather', head: ['Date', 'Low (°F)', 'High (°F)', 'Place', 'Source', 'Added'], text: ['Date', 'Place', 'Source', 'Added'] },
  // Gardeners (Accounts.js): one row each, made when they first sign in. A date in Removed closes one.
  // Tour seen (round 2, |C1466): when the gardener finished or skipped the first-open tour; blank shows it.
  accounts: { name: 'Accounts', head: ['Account ID', 'Email', 'First name', 'Last name', 'Came by', 'Check-in ID', 'Created', 'Removed', 'Tour seen'],
    text: ['Account ID', 'Email', 'First name', 'Last name', 'Came by', 'Check-in ID', 'Created', 'Removed', 'Tour seen'] },
  // Signed-in phones: each keeps a secret, and this keeps only its fingerprint. A date in Ended signs one out.
  devices: { name: 'Devices', head: ['Device ID', 'Account ID', 'Fingerprint', 'Signed in', 'Last used', 'How', 'Ended'],
    text: ['Device ID', 'Account ID', 'Fingerprint', 'Signed in', 'Last used', 'How', 'Ended'] },
  // Each month of volunteer hours sent to the check-in Sheet (Hours.js): one row each, so a month goes once.
  hoursSent: { name: 'Hours sent', head: ['Month', 'Event ID', 'Event', 'Hours', 'Gardeners', 'Sent', 'By'], text: ['Month', 'Event ID', 'Event', 'Sent', 'By'] },
  settings: { name: 'Settings', head: ['Setting', 'Value'],
    seed: [
      ['Traditional planting day', 12],
      ['Organic planting day', 17],
      ['Book credit', 'Joel Karsten\'s Straw Bale Solutions, page 20, its At-a-Glance Conditioning Summary Chart'],
      ['Weather place', 'Montgomery, AL'],
      ['Weather latitude', 32.3668],
      ['Weather longitude', -86.2999],
      // Sign-in (S12-P3): codes are emailed from this address, one of the owner's Gmail "Send mail as"
      // addresses; the after survey is read from the check-in Sheet. Admin emails is added once, with the owner's.
      ['Emails from', ''],
      ['Check-in Sheet', DEFAULT_CHECKIN],
      // Volunteer hours (Hours.js): No turns the counting off at once (|Q1126).
      ['Count volunteer hours', 'Yes'],
      // For trying the monthly Approve before a month is over (Yes lets this month be approved now). No for real use.
      ['Approve this month (testing)', 'No'],
      // Who can make an account (|Q1192 (a)): No keeps it to people who came to a workshop; Yes lets anyone sign up with their email.
      ['Open to people who didn\'t come to a workshop', 'No']
    ] }
};

// The book's two charts, as templates (made by upgrade_ from the Schedule tab).
var TEMPLATES = [
  { id: 'T-traditional', name: 'The book\'s traditional', column: 'Traditional', plantDay: 'Traditional planting day' },
  { id: 'T-organic', name: 'The book\'s organic', column: 'Organic', plantDay: 'Organic planting day' }
];
// A hot compost pile's build and turns (S12-P19), from common hot-compost guidance (|Q1250 (b)), for the Program
// to correct: made once, as a template for piles. Each step is its day, what to do, the water and a note.
var COMPOST = { id: 'T-compost', name: 'Hot compost, about three weeks', steps: [
  [1, 'Build it: about 2 parts browns to 1 part greens, in layers', 'Damp like a wrung-out sponge',
    'Browns: dry leaves, shredded cardboard, wood chips. Greens: vegetable scraps, coffee grounds, fresh grass clippings. About 3 feet each way holds the heat.'],
  [4, 'Turn it', 'Water if it\'s dry', 'It should be hot in the middle by now, about 130 to 160°F. Turn it when the heat starts to drop.'],
  [7, 'Turn it', 'Water if it\'s dry', ''],
  [10, 'Turn it', 'Water if it\'s dry', ''],
  [14, 'Turn it', 'Water if it\'s dry', ''],
  [18, 'Turn it', 'Water if it\'s dry', ''],
  [21, 'Check it: dark, crumbly, and smells like earth', '', 'Not there yet? Keep turning it every few days, or let it sit and finish.']
] };
var PILE_KINDS = ['Open pile', 'Bin', 'Tumbler'];
var MAX_DAY = 365;   // the last day a plan's step can fall on
var SCHEMA = 'r16';   // checked in full once in a while (see ensureSchema_); change it when TABS or what the full check upgrades change (r16: the pellets' levels, Dec 31)
var MAX_BATCH = 200; // rows in one save
var FACES = ['Top', 'Front side', 'Back side', 'Left end', 'Right end'];
var KINDS = ['Text', 'Number', 'Money', 'Date', 'Choice'];
var MAX_GRID = 12;   // rows or bales in a row, when a garden is first set up
var MAX_PLACE = 60;  // rows, or bales in one row, as bales are added over time

/* ── The web app ── */

// The web app's own link opens the page (how it's tried on the dev link);
// ?health=1 runs the health check, which also sets up the Sheet.
function doGet(e) {
  if (e && e.parameter && e.parameter.health) return json_({ success: true, data: health_() });
  ensureSchema_();
  return HtmlService.createHtmlOutputFromFile('Page')
    .setTitle('HABO Bale Gardener')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ success: false, error: 'Request body must be JSON' });
  }
  return json_(dispatch_(req));
}

// The same actions for the page when it's served here, through
// google.script.run, which hands back a string.
function api(body) {
  var req;
  try {
    req = JSON.parse(String(body || ''));
  } catch (err) {
    return JSON.stringify({ success: false, error: 'Request body must be JSON' });
  }
  return JSON.stringify(dispatch_(req));
}

function dispatch_(req) {
  var action = req && req.action;
  var actions = actions_();
  if (!Object.prototype.hasOwnProperty.call(actions, action)) return { success: false, error: 'Unknown action: ' + action };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  me_ = null;
  try {
    ensureSchema_();
    // Every action but signing in and out is for the account this phone is signed in to (Accounts.js).
    if (!OPEN_ACTIONS[action]) requireAccount_(req.token);
    return { success: true, data: actions[action](req) };
  } catch (err) {
    console.error(err);
    var out = { success: false, error: err.message || String(err) };
    if (err.code) out.code = err.code;
    return out;
  } finally {
    lock.releaseLock();
  }
}

function actions_() {
  return {
    passIn: passIn_,
    signInStart: signInStart_,
    signInCode: signInCode_,
    signOut: signOut_,
    load: load_,
    gardenSave: gardenSave_,
    baleSave: baleSave_,
    baleAdd: baleAdd_,
    fieldAdd: fieldAdd_,
    fieldChange: fieldChange_,
    fieldChoiceAdd: fieldChoiceAdd_,
    stepSet: stepSet_,
    logSave: logSave_,
    logSaveMany: logSaveMany_,
    observationAdd: observationAdd_,
    logRemove: function (req) { return remove_('log', 'Log ID', req.id); },
    greenhouseSaveMany: greenhouseSaveMany_,
    greenhouseRemove: function (req) { return remove_('greenhouse', 'Row ID', req.id); },
    weatherSave: weatherSave_,
    planCopy: planCopy_,
    planSave: planSave_,
    planStepSave: planStepSave_,
    planStepSaveMany: planStepSaveMany_,
    planStepRemove: planStepRemove_,
    plantingAdd: plantingAdd_,
    plantingRemove: function (req) { return remove_('plantings', 'Planting ID', req.id); },
    noteAdd: noteAdd_,
    noteRemove: function (req) { return remove_('notes', 'Note ID', req.id); },
    hours: hours_,
    hoursApprove: hoursApprove_,
    meSave: meSave_,
    tourDone: tourDone_,
    tourLoad: tourLoad_,
    sayings: function () { return { sayings: sayings_() }; }
  };
}

// |S12-P4 (|M2068, |Q1224): the litter page's sayings, under every wait. One list, in the litter Sheet's Settings
// (Sayings while a collection starts), found through the check-in Sheet's Settings, "Sayings: the litter page
// Sheet", so its id stays out of this code. Kept for 6 hours; none if it can't be read.
// Kept under the litter Sheet's own id (Dec 27, |C1696): a link put in, or changed, is read at once, and with no
// link there's nothing to keep. A read that finds none is asked again in a minute.
var SAYINGS_CACHE = 'litter-sayings-2:';
function sayings_() {
  var list = [], cache = null, key = '';
  try {
    var link = '';
    checkinBook_().getSheetByName('Settings').getDataRange().getDisplayValues().forEach(function (r) { if (!link && String(r[0]).trim() === 'Sayings: the litter page Sheet') link = String(r[1]).trim(); });
    var m = /\/d\/([\w-]{20,})/.exec(link) || /^([\w-]{20,})$/.exec(link);
    if (!m) return [];
    key = SAYINGS_CACHE + m[1];
    try { cache = CacheService.getScriptCache(); var got = cache.get(key); if (got) return JSON.parse(got); } catch (e) { cache = null; }
    var sh = SpreadsheetApp.openById(m[1]).getSheetByName('Settings');
    (sh ? sh.getDataRange().getDisplayValues() : []).forEach(function (r) {
      if (!list.length && String(r[0]).trim() === 'Sayings while a collection starts') list = String(r[1]).split(/\r?\n/).map(function (t) { return t.trim(); }).filter(String).slice(0, 50);
    });
  } catch (e) { console.error(e); list = []; }
  if (cache && key) cache.put(key, JSON.stringify(list), list.length ? 21600 : 60);
  return list;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function health_() {
  ensureSchema_();
  var out = { service: SERVICE_NAME, tabs: {} };
  Object.keys(TABS).forEach(function (k) { out.tabs[TABS[k].name] = Math.max(0, sheet_(k).getLastRow() - 1); });
  return out;
}

/* ── The Sheet ── */

function book_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(key) {
  return book_().getSheetByName(TABS[key].name);
}

// Creates any tab that's missing, with its header, its text columns and its
// seed rows; adds any header column that's missing at the end of the row.
function ensureSchema_() {
  var b = book_();
  // Checked in full once every few hours: in between, only that every tab is still there.
  var cache = CacheService.getScriptCache(), names = b.getSheets().map(function (sh) { return sh.getName(); });
  var all = Object.keys(TABS).every(function (k) { return names.indexOf(TABS[k].name) !== -1; });
  if (all && cache.get('schema') === SCHEMA) return;
  var round3 = !b.getSheetByName(TABS.plans.name), newLog = !b.getSheetByName(TABS.log.name);
  Object.keys(TABS).forEach(function (key) {
    var t = TABS[key];
    var sh = b.getSheetByName(t.name);
    if (!sh) {
      sh = b.insertSheet(t.name);
      sh.getRange(1, 1, 1, t.head.length).setValues([t.head]);
      sh.setFrozenRows(1);
      (t.text || []).forEach(function (h) {
        sh.getRange(1, t.head.indexOf(h) + 1, sh.getMaxRows(), 1).setNumberFormat('@');
      });
      if (t.seed) sh.getRange(2, 1, t.seed.length, t.head.length).setValues(t.seed);
      return;
    }
    var have = header_(sh);
    t.head.forEach(function (h) {
      if (have.indexOf(h) === -1) {
        sh.getRange(1, have.length + 1).setValue(h);
        have.push(h);
      }
    });
  });
  if (round3) upgrade_(newLog);
  compost_();
  // Common observations added in a later round (Wilting, Dec 30), for a Sheet that had the list already; never one
  // whose name a gardener has given one of their own.
  var obsHave = rows_('observations');
  TABS.observations.seed.forEach(function (row) {
    if (obsHave.some(function (r) { return String(r['Observation ID']) === row[0] || String(r.Name).trim().toLowerCase() === row[1].toLowerCase(); })) return;
    var o = {};
    TABS.observations.head.forEach(function (h, i) { o[h] = row[i]; });
    put_('observations', o);
  });
  // The pellets' question (S12-U26, your answer on |Q1277 (a)): your own observation, Not dissolved yet, draws the
  // 10-10-10 pellets on a bale's top, with the two levels it was missing, Dissolving and Dissolved, in their place. A
  // Sheet without it gets it, by that name. Once one is the pellets' picture, it's left as it is.
  var obsNow = rows_('observations').filter(function (r) { return !r.Removed; });
  if (!obsNow.some(function (r) { return String(r.Picture || '').trim() === 'pellets'; })) {
    var mine = obsNow.filter(function (r) { return /^not dissolved yet$/i.test(String(r.Name).trim()); })[0];
    if (mine) put_('observations', { Levels: pelletLevels_(String(mine.Levels || '')), Picture: 'pellets' }, mine._row);
    else put_('observations', { 'Observation ID': 'O-pellets', Name: 'Not dissolved yet', Kind: 'Feed', Levels: PELLET_LEVELS.join('|'), Picture: 'pellets', Added: now_(), By: '', Removed: '' });
  }
  // Settings added in a later round, for a Sheet that had its Settings tab already.
  var have = rows_('settings');
  TABS.settings.seed.forEach(function (row) {
    var hit = have.filter(function (r) { return String(r.Setting) === row[0]; })[0];
    if (!hit) put_('settings', { Setting: row[0], Value: row[1] });
    // The book, named Dec 21: filled in where blank, and page 19 corrected to page 20 (|M1868: "page 20, not 19").
    else if (row[0] === 'Book credit' && (String(hit.Value).trim() === '' || /page 19, its At-a-Glance/.test(String(hit.Value)))) put_('settings', { Value: row[1] }, hit._row);
  });
  // The first admin is the script's owner, added once: more can be added beside it, separated by commas.
  if (!have.some(function (r) { return String(r.Setting) === SETTING_ADMINS; })) put_('settings', { Setting: SETTING_ADMINS, Value: ownerEmail_() });
  cache.put('schema', SCHEMA, 21600);
}

// Once, the first time round 3 runs on a Sheet: the book's two charts become templates; each
// bale that had Traditional or Organic gets that template as its plan; and, when the Log tab is
// new, each reading not removed is copied into it. Nothing is removed: Readings stays as it was.
function upgrade_(newLog) {
  var settings = {};
  rows_('settings').forEach(function (r) { settings[r.Setting] = r.Value; });
  var chart = rows_('schedule').filter(function (r) { return Number(r.Day) > 0; }).sort(function (a, b) { return Number(a.Day) - Number(b.Day); });
  TEMPLATES.forEach(function (t) {
    if (find_('plans', 'Plan ID', t.id)) return;
    put_('plans', { 'Plan ID': t.id, Name: t.name, Kind: 'Template', 'Copied from': '', Created: now_(), Updated: now_(), Removed: '' });
    var plantDay = Number(settings[t.plantDay]) || 0, last = 0;
    chart.forEach(function (r) {
      var day = Number(r.Day), what = String(r[t.column]).trim();
      last = Math.max(last, day);
      put_('planSteps', { 'Step ID': newId_('S'), 'Plan ID': t.id, Day: day, Treatment: /^skip$/i.test(what) ? 'No fertilizer' : what,
        Water: String(r.Water || '').trim(), Note: '', Added: now_(), Updated: '', Removed: '' });
    });
    if (plantDay > last) {
      put_('planSteps', { 'Step ID': newId_('S'), 'Plan ID': t.id, Day: plantDay, Treatment: 'Plant today', Water: '', Note: '', Added: now_(), Updated: '', Removed: '' });
    }
  });
  rows_('bales').forEach(function (b) {
    if (b['Plan ID']) return;
    var t = TEMPLATES.filter(function (x) { return x.column === b.Fertilizer; })[0];
    if (t) put_('bales', { 'Plan ID': t.id }, b._row);
  });
  if (!newLog) return;
  var names = {};
  rows_('bales').forEach(function (b) { names[b['Bale ID']] = b.Name; });
  rows_('readings').filter(function (r) { return !r.Removed && r['Bale ID']; }).forEach(function (r) {
    var taken = String(r.Taken);
    put_('log', { Date: taken.slice(0, 10), Time: taken.length > 10 ? taken.slice(11, 16) : '', Bale: names[r['Bale ID']] || '',
      'Temperature (°F)': r['Temperature (°F)'], Treatment: '', Notes: String(r.Note || ''), 'Log ID': newId_('L'), 'Bale ID': r['Bale ID'],
      Added: now_(), Updated: '', Removed: '' });
  });
}

// The compost template (S12-P19), made once on a Sheet that doesn't have it. Its Kind is Pile template and its
// Owner Everyone, so the app before compost, on the same Sheet, neither lists it nor gives it to an admin who signs in.
function compost_() {
  if (find_('plans', 'Plan ID', COMPOST.id)) return;
  put_('plans', { 'Plan ID': COMPOST.id, Name: COMPOST.name, Kind: 'Pile template', 'Copied from': '', Created: now_(), Updated: now_(), Removed: '', Owner: 'Everyone', For: 'Piles' });
  // Its steps, unless they're there already (the Plans tab deleted by hand, and made again).
  if (rows_('planSteps').some(function (r) { return r['Plan ID'] === COMPOST.id; })) return;
  COMPOST.steps.forEach(function (st) {
    put_('planSteps', { 'Step ID': newId_('S'), 'Plan ID': COMPOST.id, Day: st[0], Treatment: st[1], Water: st[2], Note: st[3], Added: now_(), Updated: '', Removed: '' });
  });
}

// Adds a column to a tab's header if it isn't there yet; a text column is kept as plain text.
function ensureCol_(key, name, asText) {
  var sh = sheet_(key);
  var head = header_(sh);
  if (head.indexOf(name) !== -1) return;
  sh.getRange(1, head.length + 1).setValue(name);
  if (asText) sh.getRange(1, head.length + 1, sh.getMaxRows(), 1).setNumberFormat('@');
}

function header_(sh) {
  var n = Math.max(1, sh.getLastColumn ? sh.getLastColumn() : sh.getDataRange().getValues()[0].length);
  return sh.getRange(1, 1, 1, n).getValues()[0].map(function (h) { return String(h).trim(); });
}

// Every row of a tab as an object keyed by its header, with its row number.
// A date the Sheet turned into a Date (typed by hand) comes back as text.
function rows_(key) {
  var sh = sheet_(key);
  var values = sh.getDataRange().getValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  var tz = Session.getScriptTimeZone();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    if (!row.some(function (v) { return v !== '' && v != null; })) continue;
    var o = { _row: i + 1 };
    head.forEach(function (h, j) {
      var v = row[j];
      if (v instanceof Date) {
        var timed = v.getHours() || v.getMinutes();
        v = Utilities.formatDate(v, tz, timed ? "yyyy-MM-dd'T'HH:mm" : 'yyyy-MM-dd');
      }
      o[h] = v === null || v === undefined ? '' : v;
    });
    out.push(o);
  }
  return out;
}

// Writes one row from an object keyed by header: a new row at the end, or
// row `at` in place. Only columns named in the object are written.
function put_(key, obj, at) {
  var sh = sheet_(key);
  var head = header_(sh);
  var row = at || sh.getLastRow() + 1;
  var current = at ? sh.getRange(row, 1, 1, head.length).getValues()[0] : head.map(function () { return ''; });
  head.forEach(function (h, j) { if (Object.prototype.hasOwnProperty.call(obj, h)) current[j] = obj[h]; });
  sh.getRange(row, 1, 1, head.length).setValues([current]);
  return row;
}

function find_(key, col, id) {
  var hit = null;
  rows_(key).some(function (r) { if (String(r[col]) === String(id)) { hit = r; return true; } return false; });
  return hit;
}

function newId_(prefix) {
  return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
}

function now_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm");
}

/* ── Checks on what the page sends ── */

function text_(v, max, name) {
  var s = String(v == null ? '' : v).trim();
  if (s.length > max) throw new Error(name + ' is too long (' + max + ' characters at most).');
  return s;
}

function day_(v, name, optional) {
  var s = String(v == null ? '' : v).trim();
  if (!s && optional) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s + 'T12:00:00Z'))) throw new Error(name + ' needs a date.');
  return s;
}

// A time of day on its own, 09:30, or nothing (a time is optional in the log).
function clock_(v, name) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return '';
  var m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new Error(name + ' needs a time, like 9:30 AM.');
  return (m[1].length === 1 ? '0' : '') + m[1] + ':' + m[2];
}

function time_(v, name) {
  var s = String(v == null ? '' : v).trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) || isNaN(Date.parse(s + ':00Z'))) throw new Error(name + ' needs a date and a time.');
  return s;
}

function whole_(v, lo, hi, name) {
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n || n < lo || n > hi) throw new Error(name + ' must be a whole number from ' + lo + ' to ' + hi + '.');
  return n;
}

// A bale, a garden or a plan the signed-in gardener may use: anyone else's reads as not there.
function bale_(id) {
  var b = find_('bales', 'Bale ID', id);
  if (!b || !ownsGarden_(b['Garden ID'])) throw new Error('That bale isn\'t in the Sheet.');
  return b;
}

function garden_(id) {
  var g = find_('gardens', 'Garden ID', id);
  if (!g || !ownsGarden_(id)) throw new Error('That garden isn\'t in the Sheet.');
  return g;
}

function plan_(id) {
  var p = find_('plans', 'Plan ID', id);
  if (!p || p.Removed || !ownsPlan_(p)) throw new Error('That plan isn\'t in the Sheet.');
  return p;
}

// Only your own plans change on the page; a template is copied first.
function mine_(id) {
  var p = plan_(id);
  if (p.Kind !== 'Mine') throw new Error('A template isn\'t changed here. Make your own copy, and change that.');
  return p;
}

/* ── Actions ── */

// Everything the page shows, in one read: the signed-in gardener's own gardens, their bales and what's kept
// for them, their own plans and the templates.
function load_() {
  var live = function (r) { return !r.Removed; };
  var gardens = myGardens_(), bales = myBales_();
  var myGarden = function (r) { return !!gardens[String(r['Garden ID'])]; }, myBale = function (r) { return !!bales[String(r['Bale ID'])]; };
  var settings = {};
  rows_('settings').forEach(function (r) { settings[r.Setting] = r.Value; });
  var fields = fields_();
  var steps = rows_('planSteps').filter(live).map(function (r) {
    return { id: r['Step ID'], plan: r['Plan ID'], day: Number(r.Day), treatment: String(r.Treatment), water: String(r.Water), note: String(r.Note) };
  }).filter(function (s) { return s.day >= 1; });
  return {
    me: meOut_(),
    fields: fields,
    gardens: rows_('gardens').filter(myGarden).map(function (r) {
      return { id: r['Garden ID'], name: r.Name, place: r.Place, rows: Number(r.Rows) || 1, cols: Number(r.Columns) || 1,
        greenhouse: String(r.Greenhouse || '') !== 'No' };
    }),
    bales: rows_('bales').filter(myGarden).map(function (r) {
      var details = {};
      fields.forEach(function (f) { details[f.name] = r[f.name] === undefined ? '' : r[f.name]; });
      return { id: r['Bale ID'], garden: r['Garden ID'], name: r.Name, row: Number(r.Row), col: Number(r.Column),
        plan: String(r['Plan ID'] || ''), fertilizerName: r['Fertilizer name'], start: r['Start date'], finished: r.Finished, details: details,
        kind: isPile_(r) ? 'Pile' : 'Bale', pileKind: isPile_(r) ? pileKind_(r['Pile kind']) : '', size: String(r.Size || '') };
    }),
    plans: rows_('plans').filter(live).filter(ownsPlan_).map(function (r) {
      var id = String(r['Plan ID']);
      return { id: id, name: String(r.Name), kind: template_(r) ? 'Template' : 'Mine', from: String(r['Copied from'] || ''), for: String(r.For) === 'Piles' ? 'Piles' : 'Bales',
        steps: steps.filter(function (s) { return s.plan === id; }).sort(function (a, b) { return a.day - b.day; }) };
    }),
    settings: { credit: String(settings['Book credit'] || ''),
      weather: { place: String(settings['Weather place'] || ''), lat: Number(settings['Weather latitude']), lon: Number(settings['Weather longitude']) } },
    weather: weather_(String(settings['Weather place'] || '')),
    greenhouse: rows_('greenhouse').filter(live).filter(myGarden).map(ghOut_),
    steps: rows_('steps').filter(myBale).filter(function (r) { return r.Done === true || String(r.Done).toUpperCase() === 'TRUE'; }).map(function (r) {
      return { bale: r['Bale ID'], day: Number(r.Day), at: r.At, note: r.Note };
    }),
    log: rows_('log').filter(live).filter(myBale).map(logOut_),
    observations: observations_().map(function (o) { return { id: o.id, name: o.name, kind: o.kind, levels: o.levels, picture: o.picture }; }),
    plantings: rows_('plantings').filter(live).filter(myBale).map(function (r) {
      return { id: r['Planting ID'], bale: r['Bale ID'], what: r.What, planted: r.Planted, along: Number(r.Along), across: Number(r.Across), note: r.Note,
        face: FACES.indexOf(r.Face) === -1 ? 'Top' : r.Face };
    }),
    notes: rows_('notes').filter(live).filter(myGarden).map(function (r) {
      return { id: r['Note ID'], garden: r['Garden ID'], bale: r['Bale ID'], at: r.At, text: r.Text };
    }),
    // The follow-up survey (or the 90-day one), once it's due, until it's answered (S12-P3 round 2, |Q1135).
    survey: surveyDue_()
  };
}

// A log row as the page reads it. A time typed by hand comes back from rows_ with a date before it (1899-12-30T09:30).
function logOut_(r) {
  var t = String(r.Time || ''), hm = /(\d{1,2}):(\d{2})$/.exec(t);
  return { id: r['Log ID'], bale: r['Bale ID'], date: String(r.Date).slice(0, 10), time: hm ? (hm[1].length === 1 ? '0' : '') + hm[1] + ':' + hm[2] : '',
    temp: num_(r['Temperature (°F)']), treatment: String(r.Treatment || ''), notes: String(r.Notes || ''), added: String(r.Added || ''),
    turned: String(r.Turned || '') === 'Yes', wentIn: String(r['Went in'] || ''), observed: observedOut_(r.Observed) };
}

/* ── The common observations (S12-U18) ── */

// How far the 10-10-10 pellets have dissolved, freshest first (S12-U26): Dissolved takes them off the bale's top.
var PELLET_LEVELS = ['No dissolution at all', 'Dissolving', 'Almost dissolved', 'Dissolved'];
// A gardener's own levels, with the missing ones put in their place: "No dissolution at all|Almost dissolved" becomes
// all four. Any level of theirs not on the list stays, after them.
function pelletLevels_(levels) {
  var have = String(levels || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean);
  var low = have.map(function (x) { return x.toLowerCase(); });
  var out = PELLET_LEVELS.map(function (x) { var i = low.indexOf(x.toLowerCase()); return i < 0 ? x : have[i]; });
  have.forEach(function (x) { if (out.map(function (y) { return y.toLowerCase(); }).indexOf(x.toLowerCase()) < 0) out.push(x); });
  return out.join('|');
}

// The list, each with its levels, in the order made.
function observations_() {
  return rows_('observations').filter(function (r) { return !r.Removed && String(r.Name).trim(); }).map(function (r) {
    return { id: String(r['Observation ID']), name: String(r.Name).trim(), kind: String(r.Kind || '').trim(),
      levels: String(r.Levels || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean), picture: String(r.Picture || '').trim(), _row: r._row };
  });
}
var OBS_LINE = /^([^:@]+?):\s*(.+?)(?:\s*@\s*(?:(Top|Front side|Back side|Left end|Right end)\s+([\d.]+)\s+([\d.]+)|plant\s+(P[0-9A-Za-z]{4,20})))?\s*$/;
// A record's Observed, read: each line its name and level, and for a spot its face, along and across; for a plant, its planting.
function observedOut_(v) {
  return String(v || '').split(/\r?\n/).map(function (line) {
    var m = OBS_LINE.exec(line.trim());
    if (!m) return null;
    var o = { name: m[1].trim(), level: m[2].trim() };
    if (m[3]) { o.face = m[3]; o.along = Math.min(1, Math.max(0, Number(m[4]) || 0)); o.across = Math.min(1, Math.max(0, Number(m[5]) || 0)); }
    if (m[6]) o.plant = m[6];
    return o;
  }).filter(Boolean);
}
// What the page sends for a record's observations, checked against the list, written as the Sheet keeps it.
function observed_(list, pile) {
  if (list == null || list === '') return '';
  if (!Array.isArray(list)) throw new Error('The observations didn\'t come through. Try again.');
  if (list.length > 10) throw new Error('Ten observations at most on one record.');
  var known = observations_(), seen = {};
  return list.map(function (x) {
    var o = known.filter(function (k) { return k.name.toLowerCase() === String(x && x.name || '').trim().toLowerCase(); })[0];
    if (!o) throw new Error('"' + String(x && x.name || '') + '" isn\'t a common observation yet.');
    if (seen[o.name]) throw new Error(o.name + ' is on this record twice.');
    seen[o.name] = true;
    var level = o.levels.filter(function (l) { return l.toLowerCase() === String(x.level || '').trim().toLowerCase(); })[0];
    if (!level) throw new Error(o.name + '\'s level is one of: ' + o.levels.join(', ') + '.');
    var line = o.name + ': ' + level;
    if (!pile && x.face && FACES.indexOf(x.face) !== -1 && isFinite(Number(x.along)) && isFinite(Number(x.across))) {
      var c = function (n) { return Math.min(1, Math.max(0, Number(n))).toFixed(2); };
      line += ' @ ' + x.face + ' ' + c(x.along) + ' ' + c(x.across);
    } else if (!pile && /^P[0-9A-Za-z]{4,20}$/.test(String(x.plant || ''))) line += ' @ plant ' + x.plant;
    return line;
  }).join('\n');
}
// A new common observation (|Q1247, |Q1251): its name, its kind, and two to four levels; on everyone's list at once.
function observationAdd_(req) {
  var name = text_(req.name, 40, 'Its name').replace(/\s+/g, ' '), kind = text_(req.kind, 30, 'Its kind').replace(/\s+/g, ' ');
  if (!name) throw new Error('Give it a name, like Gnats.');
  if (/[:@|]/.test(name)) throw new Error('A name can\'t have : @ or | in it.');
  if (!kind) throw new Error('Choose its kind, or type a new one.');
  var levels = (Array.isArray(req.levels) ? req.levels : []).map(function (l) { return text_(l, 40, 'A level').replace(/\s+/g, ' '); }).filter(Boolean);
  if (levels.length < 2 || levels.length > 4) throw new Error('Give it two to four levels, a word or two each.');
  if (levels.some(function (l) { return /[|@]/.test(l); })) throw new Error('A level can\'t have | or @ in it.');
  // One request at a time already (dispatch_'s lock), so two can't add the same name.
  if (observations_().some(function (o) { return o.name.toLowerCase() === name.toLowerCase(); })) throw new Error('"' + name + '" is on the list already.');
  var id = newId_('O');
  put_('observations', { 'Observation ID': id, Name: name, Kind: kind, Levels: levels.join('|'), Picture: /^smell$/i.test(kind) ? 'smell' : '', Added: now_(), By: me_.id, Removed: '' });
  return { id: id, data: load_() };
}

// A compost pile (S12-P19), not a bale; and its kind, one of the three.
function isPile_(r) { return String(r.Kind || '') === 'Pile'; }
function pileKind_(v) { var k = String(v || '').trim(); return PILE_KINDS.indexOf(k) === -1 ? PILE_KINDS[0] : k; }

function ghOut_(r) {
  return { id: r['Row ID'], garden: r['Garden ID'], date: String(r.Date).slice(0, 10), lo: num_(r['Low (°F)']), hi: num_(r['High (°F)']),
    notes: String(r.Notes || ''), added: String(r.Added || '') };
}

function num_(v) { return v === '' || v == null || !isFinite(Number(v)) ? '' : Number(v); }

// The day's low and high outside, kept for a place.
function weather_(place) {
  return rows_('weather').filter(function (r) { return String(r.Place) === place; }).map(function (r) {
    return { date: String(r.Date).slice(0, 10), lo: num_(r['Low (°F)']), hi: num_(r['High (°F)']) };
  });
}

// A garden: its name and place (each bale has its own start date, from round 3). A new garden is set up with a bale
// for each place in its rows; after that, bales are added one at a time
// (baleAdd), so a garden can grow to a lot of bales over time (|Q1113, |Q1115).
function gardenSave_(req) {
  var g = req.garden || {};
  var name = text_(g.name, 80, 'The garden\'s name');
  if (!name) throw new Error('Give the garden a name.');
  var fields = { Name: name, Place: text_(g.place, 120, 'The place'), Greenhouse: g.greenhouse === false ? 'No' : 'Yes', Updated: now_() };
  if (g.id) {
    var old = garden_(g.id);
    put_('gardens', fields, old._row);
    return load_();
  }
  var rows = whole_(g.rows, 1, MAX_GRID, 'Rows');
  var cols = whole_(g.cols, 1, MAX_GRID, 'Bales in a row');
  var id = newId_('G');
  fields['Garden ID'] = id; fields.Rows = rows; fields.Columns = cols; fields.Created = now_(); fields.Owner = me_.id;
  put_('gardens', fields);
  myGardens_()[id] = true;
  var n = 0;
  for (var r = 1; r <= rows; r++) {
    for (var c = 1; c <= cols; c++) newBale_(id, r, c, 'Bale ' + (++n));
  }
  return load_();
}

function newBale_(garden, row, col, name, more) {
  var id = newId_('B');
  put_('bales', Object.assign({ 'Bale ID': id, 'Garden ID': garden, Name: name, Row: row, Column: col, Fertilizer: '', 'Fertilizer name': '',
    'Start date': '', Finished: '', Created: now_(), Updated: now_(), 'Plan ID': '' }, more || {}));
  myBales_()[id] = true;
  return id;
}

// One more bale: at the end of a row, or in a new row after the last. With kind Pile, a compost pile (S12-P19),
// in the same rows, named Pile 1, Pile 2 and on, with the compost template as its plan.
function baleAdd_(req) {
  garden_(req.garden);
  var mine = rows_('bales').filter(function (b) { return b['Garden ID'] === req.garden; });
  var last = mine.reduce(function (m, b) { return Math.max(m, Number(b.Row) || 0); }, 0);
  var row = req.row === 'new' ? last + 1 : whole_(req.row, 1, last || 1, 'The row');
  if (row > MAX_PLACE) throw new Error('A garden can have ' + MAX_PLACE + ' rows at most.');
  var col = mine.filter(function (b) { return Number(b.Row) === row; }).reduce(function (m, b) { return Math.max(m, Number(b.Column) || 0); }, 0) + 1;
  if (col > MAX_PLACE) throw new Error('A row can have ' + MAX_PLACE + ' bales at most.');
  var pile = req.kind === 'Pile';
  var count = mine.filter(function (b) { return isPile_(b) === pile; }).length;
  var id = pile ? newBale_(req.garden, row, col, 'Pile ' + (count + 1), { Kind: 'Pile', 'Pile kind': pileKind_(req.pileKind), 'Plan ID': find_('plans', 'Plan ID', COMPOST.id) ? COMPOST.id : '' })
    : newBale_(req.garden, row, col, 'Bale ' + (count + 1));
  return { id: id, data: load_() };
}

// A bale: its name, its plan and the day its plan starts (its day 1), the
// fertilizer's name, and when it was finished. Fertilizer (Traditional or
// Organic, from round 2) is left as it was: the plan takes its place.
function baleSave_(req) {
  var b = req.bale || {};
  var old = bale_(b.id);
  var name = text_(b.name, 60, 'The bale\'s name');
  if (!name) throw new Error(isPile_(old) ? 'Give the pile a name.' : 'Give the bale a name.');
  var plan = String(b.plan || '');
  if (plan) plan_(plan);
  var row = { Name: name, 'Plan ID': plan, 'Fertilizer name': text_(b.fertilizerName, 80, 'The fertilizer\'s name'),
    'Start date': day_(b.start, 'The bale\'s start date', true), Finished: day_(b.finished, 'The day it finished', true), Updated: now_() };
  // A compost pile keeps its kind and size (S12-P19).
  if (isPile_(old)) {
    if (b.pileKind !== undefined) row['Pile kind'] = pileKind_(b.pileKind);
    if (b.size !== undefined) row.Size = text_(b.size, 60, 'The size');
  }
  var details = b.details || {};
  fields_().forEach(function (f) {
    if (!Object.prototype.hasOwnProperty.call(details, f.name)) return;
    ensureCol_('bales', f.name, f.kind === 'Text' || f.kind === 'Date');
    row[f.name] = detail_(f, details[f.name]);
  });
  put_('bales', row, old._row);
  // The log keeps each bale's name beside its id, for reading in the Sheet.
  if (name !== String(old.Name)) {
    rows_('log').forEach(function (r) { if (r['Bale ID'] === b.id && r.Bale !== name) put_('log', { Bale: name }, r._row); });
  }
  return load_();
}

// The details a bale keeps, in order.
function fields_() {
  return rows_('fields').filter(function (r) { return String(r.Field).trim(); }).map(function (r) {
    return { name: String(r.Field).trim(), kind: KINDS.indexOf(r.Kind) === -1 ? 'Text' : r.Kind, order: Number(r.Order) || 0,
      choices: choices_(r.Choices), _row: r._row };
  }).sort(function (a, b) { return a.order - b.order; }).map(function (f) {
    var out = { name: f.name, kind: f.kind };
    if (f.kind === 'Choice') out.choices = f.choices;
    return out;
  });
}

// A list of choices, from "Grass, Wheat" or ['Grass', 'Wheat']: each once, as first written.
function choices_(v) {
  var list = Array.isArray(v) ? v : String(v == null ? '' : v).split(',');
  var out = [];
  list.forEach(function (c) {
    c = String(c).trim();
    if (c && !out.some(function (o) { return o.toLowerCase() === c.toLowerCase(); })) out.push(c.slice(0, 60));
  });
  return out;
}

function field_(name) {
  var hit = rows_('fields').filter(function (r) { return String(r.Field).trim().toLowerCase() === String(name || '').trim().toLowerCase(); })[0];
  if (!hit) throw new Error('No bale keeps a detail named "' + name + '".');
  return hit;
}

// One detail's value, checked by its kind.
function detail_(f, v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (f.kind === 'Number' || f.kind === 'Money') {
    var n = Number(s.replace(/[$,]/g, ''));
    if (!isFinite(n)) throw new Error(f.name + ' needs a number.');
    return f.kind === 'Money' ? Math.round(n * 100) / 100 : n;
  }
  if (f.kind === 'Date') return day_(s, f.name);
  if (f.kind === 'Choice') {
    var hit = (f.choices || []).filter(function (c) { return c.toLowerCase() === s.toLowerCase(); })[0];
    if (!hit) throw new Error(f.name + ' is one of: ' + (f.choices || []).join(', ') + '.');
    return hit;
  }
  return text_(s, 300, f.name);
}

// A new detail for every bale: a row in Bale fields, and its column in Bales.
function fieldAdd_(req) {
  onlyAdmins_();
  var name = text_(req.name, 40, 'The detail\'s name');
  if (!name) throw new Error('Name the detail first.');
  var kind = KINDS.indexOf(req.kind) === -1 ? 'Text' : req.kind;
  var taken = TABS.bales.head.concat(fields_().map(function (f) { return f.name; }));
  if (taken.some(function (h) { return h.toLowerCase() === name.toLowerCase(); })) throw new Error('A bale already keeps "' + name + '".');
  var order = fields_().length + 1, list = choices_(req.choices);
  if (kind === 'Choice' && !list.length) throw new Error('Give the choices, separated by commas: Grass, Wheat, Oat.');
  put_('fields', { Field: name, Kind: kind, Order: order, Choices: kind === 'Choice' ? list.join(', ') : '' });
  ensureCol_('bales', name, kind !== 'Number' && kind !== 'Money');
  return load_();
}

// A detail's kind changed, and for a list, its choices. What bales already keep must still fit:
// a value not in the list is added to it; a number must be a number.
function fieldChange_(req) {
  onlyAdmins_();
  var f = field_(req.name), kind = KINDS.indexOf(req.kind) === -1 ? 'Text' : req.kind, name = String(f.Field).trim();
  var list = choices_(req.choices), values = rows_('bales').map(function (b) { return b[name]; }).filter(function (v) { return String(v == null ? '' : v).trim() !== ''; });
  if (kind === 'Choice') {
    list = choices_(list.concat(values.map(String)));
    if (!list.length) throw new Error('Give the choices, separated by commas: Grass, Wheat, Oat.');
  }
  values.forEach(function (v) { detail_({ name: name, kind: kind, choices: list }, v); });
  put_('fields', { Kind: kind, Choices: kind === 'Choice' ? list.join(', ') : '' }, f._row);
  return load_();
}

// The details are every gardener's (|Q1146 (a)): only an admin adds one or changes its kind; anyone adds a choice to a list.
function onlyAdmins_() {
  if (!meOut_().admin) throw new Error('Only HABO\'s admins add a detail or change its kind, since every gardener\'s bales keep the same details. You can add a choice to a list.');
}

// One more choice on a list, as you go (|C1432: "later there might be Wheat or Oat").
function fieldChoiceAdd_(req) {
  var f = field_(req.name);
  if (f.Kind !== 'Choice') throw new Error(String(f.Field) + ' isn\'t a list.');
  var add = text_(req.choice, 60, 'The choice');
  if (!add) throw new Error('Name the choice first.');
  var list = choices_(f.Choices);
  if (list.some(function (c) { return c.toLowerCase() === add.toLowerCase(); })) throw new Error(String(f.Field) + ' already has ' + add + '.');
  put_('fields', { Choices: list.concat([add]).join(', ') }, f._row);
  return load_();
}

// Ticks (or unticks) a day of a bale's conditioning.
function stepSet_(req) {
  bale_(req.bale);
  var day = whole_(req.day, 1, MAX_DAY, 'The day');
  var hit = null;
  rows_('steps').some(function (r) { if (r['Bale ID'] === req.bale && Number(r.Day) === day) { hit = r; return true; } return false; });
  put_('steps', { 'Bale ID': req.bale, Day: day, Done: !!req.done, At: now_(), Note: text_(req.note, 300, 'The note') }, hit ? hit._row : null);
  return load_();
}

// A temperature as sent: blank, or a number of degrees.
function temp_(v, name) {
  var t = String(v == null ? '' : v).trim();
  if (!t) return '';
  var n = Number(t);
  if (!isFinite(n) || n < -40 || n > 212) throw new Error(name + ' needs a number of degrees, from -40 to 212 °F.');
  return Math.round(n * 10) / 10;
}

// Saves rows of a batch: each is checked by check(row), which gives the Sheet's row or throws;
// one with an id is changed in place, one without is added. A row that's refused doesn't stop the
// others: each gets back its id, or its error, by the key the page gave it.
function saveMany_(key, idCol, prefix, rows, check, owns) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('Nothing to save.');
  if (rows.length > MAX_BATCH) throw new Error('Save ' + MAX_BATCH + ' rows at most at once.');
  var at = {};
  rows_(key).forEach(function (r) { if (!r.Removed) at[String(r[idCol])] = r; });
  return rows.map(function (r) {
    try {
      var row = check(r), id = r.id;
      if (id) {
        var old = at[String(id)];
        if (!old || (owns && !owns(old))) throw new Error('That row isn\'t in the Sheet.');
        row.Updated = now_();
        put_(key, row, old._row);
      } else {
        id = newId_(prefix);
        row[idCol] = id; row.Added = now_(); row.Updated = ''; row.Removed = '';
        put_(key, row);
      }
      return { key: r.key, id: id };
    } catch (err) {
      return { key: r.key, error: err.message || String(err) };
    }
  });
}

// A row of the log: a bale on a day, with the time if it was noted, its temperature, what it got
// (the record) and notes.
// A compost pile's row (S12-P19) can also say it was turned, and what went in.
function logRow_(r) {
  if (!r.bale) throw new Error('Say which bale.');
  var b = bale_(r.bale), pile = isPile_(b);
  var row = { Date: day_(r.date, 'The row'), Time: clock_(r.time, 'The time'), Bale: String(b.Name), 'Temperature (°F)': temp_(r.temp, 'The temperature'),
    Treatment: text_(r.treatment, 300, 'The treatment'), Notes: text_(r.notes, 1000, 'The notes'), 'Bale ID': r.bale,
    Turned: pile && (r.turned === true || r.turned === 'Yes') ? 'Yes' : '', 'Went in': pile ? wentIn_(r.wentIn) : '', Observed: observed_(r.observed, pile) };
  if (row['Temperature (°F)'] === '' && !row.Treatment && !row.Notes && !row.Turned && !row['Went in'] && !row.Observed) {
    throw new Error(pile ? 'Add a temperature, what went in, a turn or a note.' : 'Add a temperature, a treatment or a note.');
  }
  return row;
}

// What went into a pile: one line for each kind, blank lines dropped.
function wentIn_(v) {
  var lines = String(v == null ? '' : v).split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
  if (lines.length > 30) throw new Error('What went in: 30 lines at most.');
  var s = lines.join('\n');
  if (s.length > 1000) throw new Error('What went in is too long (1000 characters at most).');
  return s;
}

// A row of the log already there: the signed-in gardener's, if its bale is.
function logOwns_(old) { return ownsBale_(old['Bale ID']); }

// Rows of the log, saved together; the answer carries back only those rows.
function logSaveMany_(req) {
  var results = saveMany_('log', 'Log ID', 'L', req.rows, logRow_, logOwns_);
  var ids = results.filter(function (x) { return x.id; }).map(function (x) { return x.id; });
  return { results: results, log: rows_('log').filter(function (r) { return ids.indexOf(r['Log ID']) !== -1; }).map(logOut_) };
}

// One row of the log, as round 3 saved it.
function logSave_(req) {
  var res = saveMany_('log', 'Log ID', 'L', [Object.assign({ key: 1 }, req.row || {})], logRow_, logOwns_)[0];
  if (res.error) throw new Error(res.error === 'That row isn\'t in the Sheet.' ? 'That row isn\'t in the log.' : res.error);
  return { id: res.id, data: load_() };
}

// The greenhouse's low and high for a day, read off its thermostat.
function greenhouseSaveMany_(req) {
  garden_(req.garden);
  var results = saveMany_('greenhouse', 'Row ID', 'H', req.rows, function (r) {
    var row = { Date: day_(r.date, 'The row'), 'Low (°F)': temp_(r.lo, 'The low'), 'High (°F)': temp_(r.hi, 'The high'), Notes: text_(r.notes, 1000, 'The notes'),
      'Garden ID': req.garden };
    if (row['Low (°F)'] === '' && row['High (°F)'] === '' && !row.Notes) throw new Error('Add the low, the high or a note.');
    if (row['Low (°F)'] !== '' && row['High (°F)'] !== '' && row['Low (°F)'] > row['High (°F)']) throw new Error('The low is above the high.');
    return row;
  }, function (old) { return old['Garden ID'] === req.garden; });
  return { results: results, greenhouse: rows_('greenhouse').filter(function (r) { return !r.Removed && r['Garden ID'] === req.garden; }).map(ghOut_) };
}

// The day's low and high outside, from Open-Meteo, for the place in Settings: a day already kept is left as it was.
function weatherSave_(req) {
  var place = String((rows_('settings').filter(function (r) { return r.Setting === 'Weather place'; })[0] || {}).Value || '');
  if (!place) throw new Error('Settings has no Weather place.');
  var rows = req.rows || [];
  if (!Array.isArray(rows) || rows.length > 400) throw new Error('Up to 400 days at once.');
  var have = {};
  weather_(place).forEach(function (w) { have[w.date] = true; });
  var added = 0;
  rows.forEach(function (r) {
    var date = day_(r.date, 'The day'), lo = temp_(r.lo, 'The low'), hi = temp_(r.hi, 'The high');
    if (have[date] || lo === '' || hi === '') return;
    have[date] = true; added++;
    put_('weather', { Date: date, 'Low (°F)': lo, 'High (°F)': hi, Place: place, Source: 'Open-Meteo', Added: now_() });
  });
  return { added: added, weather: weather_(place) };
}

// Your own plan, copied from a template or another plan, step by step.
function planCopy_(req) {
  var from = plan_(req.from);
  var name = text_(req.name, 80, 'The plan\'s name') || 'My copy of ' + from.Name;
  var id = newId_('M');
  put_('plans', { 'Plan ID': id, Name: name, Kind: 'Mine', 'Copied from': String(from['Plan ID']), Created: now_(), Updated: now_(), Removed: '', Owner: me_.id,
    For: String(from.For || '') });
  rows_('planSteps').filter(function (r) { return r['Plan ID'] === from['Plan ID'] && !r.Removed; }).forEach(function (r) {
    put_('planSteps', { 'Step ID': newId_('S'), 'Plan ID': id, Day: Number(r.Day), Treatment: String(r.Treatment), Water: String(r.Water), Note: String(r.Note),
      Added: now_(), Updated: '', Removed: '' });
  });
  return { id: id, data: load_() };
}

// Renaming your own plan.
function planSave_(req) {
  var p = mine_(req.id);
  var name = text_(req.name, 80, 'The plan\'s name');
  if (!name) throw new Error('Give the plan a name.');
  put_('plans', { Name: name, Updated: now_() }, p._row);
  return load_();
}

// Steps of your own plan: each its day, the treatment, the water and a note. With an id, changed in place.
function planStepSaveMany_(req) {
  var p = mine_(req.plan), id = p['Plan ID'];
  var results = saveMany_('planSteps', 'Step ID', 'S', req.steps, function (st) {
    var row = { 'Plan ID': id, Day: whole_(st.day, 1, MAX_DAY, 'The day'), Treatment: text_(st.treatment, 200, 'The treatment'),
      Water: text_(st.water, 200, 'The water'), Note: text_(st.note, 300, 'The note') };
    if (!row.Treatment && !row.Water && !row.Note) throw new Error('Add a treatment, the water or a note.');
    return row;
  }, function (old) { return old['Plan ID'] === id; });
  return { results: results, steps: rows_('planSteps').filter(function (r) { return !r.Removed && r['Plan ID'] === id && Number(r.Day) >= 1; }).map(function (r) {
    return { id: r['Step ID'], plan: id, day: Number(r.Day), treatment: String(r.Treatment), water: String(r.Water), note: String(r.Note) };
  }).sort(function (a, b) { return a.day - b.day; }) };
}

// One step, as round 3 saved it.
function planStepSave_(req) {
  var res = planStepSaveMany_({ plan: req.plan, steps: [Object.assign({ key: 1 }, req.step || {})] }).results[0];
  if (res.error) throw new Error(res.error === 'That row isn\'t in the Sheet.' ? 'That step isn\'t in this plan.' : res.error);
  return { id: res.id, data: load_() };
}

function planStepRemove_(req) {
  var st = find_('planSteps', 'Step ID', req.id);
  if (!st || st.Removed) throw new Error('That step isn\'t in the Sheet.');
  mine_(st['Plan ID']);
  return remove_('planSteps', 'Step ID', req.id);
}

// A planting at a spot on one face of a bale: the top, a side or an end; along (0 to 1, left to
// right as the face is drawn) and across (0 to 1, top to bottom).
function plantingAdd_(req) {
  bale_(req.bale);
  var what = text_(req.what, 80, 'What was planted');
  if (!what) throw new Error('Say what was planted.');
  var along = Number(req.along), across = Number(req.across);
  if (!(along >= 0 && along <= 1 && across >= 0 && across <= 1)) throw new Error('The planting needs a spot on the bale.');
  var face = req.face || 'Top';
  if (FACES.indexOf(face) === -1) throw new Error('A planting goes on the top, a side or an end of the bale.');
  var id = newId_('P');
  put_('plantings', { 'Planting ID': id, 'Bale ID': req.bale, What: what, Planted: day_(req.planted, 'The day it was planted'),
    Along: Math.round(along * 1000) / 1000, Across: Math.round(across * 1000) / 1000, Note: text_(req.note, 300, 'The note'), Added: now_(), Removed: '', Face: face });
  return { id: id, data: load_() };
}

// A note on the garden, or on one bale of it.
function noteAdd_(req) {
  garden_(req.garden);
  if (req.bale) bale_(req.bale);
  var text = text_(req.text, 2000, 'The note');
  if (!text) throw new Error('Write the note first.');
  var id = newId_('N');
  put_('notes', { 'Note ID': id, 'Garden ID': req.garden, 'Bale ID': req.bale || '', At: time_(req.at, 'The note'), Text: text, Added: now_(), Removed: '' });
  return { id: id, data: load_() };
}

// Removing a log row, a planting, a note or a plan's step marks its row Removed, with the time;
// the row stays in the Sheet, so nothing is lost.
function remove_(key, col, id) {
  var hit = find_(key, col, id);
  if (!hit || !ownsRow_(key, hit)) throw new Error('That record isn\'t in the Sheet.');
  put_(key, { Removed: now_() }, hit._row);
  return load_();
}
