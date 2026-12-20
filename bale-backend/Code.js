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
 * as 2026-12-20T09:30, so the Sheet never shifts them by a time zone.
 */

var SERVICE_NAME = 'HABO Bale Gardener Class';

// Tabs the backend keeps in the Sheet, created on first use. Columns are found
// by their header, so a column added by hand doesn't break anything. `text`
// lists the columns kept as plain text (dates and times).
var TABS = {
  gardens: { name: 'Gardens', head: ['Garden ID', 'Name', 'Place', 'Rows', 'Columns', 'Start date', 'Created', 'Updated'],
    text: ['Start date', 'Created', 'Updated'] },
  bales: { name: 'Bales', head: ['Bale ID', 'Garden ID', 'Name', 'Row', 'Column', 'Fertilizer', 'Fertilizer name', 'Start date', 'Finished', 'Created', 'Updated'],
    text: ['Start date', 'Finished', 'Created', 'Updated'] },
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
  fields: { name: 'Bale fields', head: ['Field', 'Kind', 'Order'], text: ['Field', 'Kind'],
    seed: [
      ['Came from', 'Text', 1],
      ['Cost', 'Money', 2],
      ['Watering', 'Text', 3]
    ] },
  notes: { name: 'Notes', head: ['Note ID', 'Garden ID', 'Bale ID', 'At', 'Text', 'Added', 'Removed'], text: ['At', 'Added', 'Removed'] },
  settings: { name: 'Settings', head: ['Setting', 'Value'],
    seed: [
      ['Traditional planting day', 12],
      ['Organic planting day', 17],
      ['Book credit', '']
    ] }
};

var FERTILIZERS = ['Traditional', 'Organic'];
var FACES = ['Top', 'Front side', 'Back side', 'Left end', 'Right end'];
var KINDS = ['Text', 'Number', 'Money', 'Date'];
var MAX_GRID = 12;   // rows or bales in a row, when a garden is first set up
var MAX_PLACE = 60;  // rows, or bales in one row, as bales are added over time

/* ── The web app ── */

// The web app's own link opens the page (how it's tried on the dev link);
// ?health=1 runs the health check, which also sets up the Sheet.
function doGet(e) {
  if (e && e.parameter && e.parameter.health) return json_({ success: true, data: health_() });
  ensureSchema_();
  return HtmlService.createHtmlOutputFromFile('Page')
    .setTitle('HABO Bale Gardener Class')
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
  try {
    ensureSchema_();
    return { success: true, data: actions[action](req) };
  } catch (err) {
    console.error(err);
    return { success: false, error: err.message || String(err) };
  } finally {
    lock.releaseLock();
  }
}

function actions_() {
  return {
    load: load_,
    gardenSave: gardenSave_,
    baleSave: baleSave_,
    baleAdd: baleAdd_,
    fieldAdd: fieldAdd_,
    stepSet: stepSet_,
    readingAdd: readingAdd_,
    readingRemove: function (req) { return remove_('readings', 'Reading ID', req.id); },
    plantingAdd: plantingAdd_,
    plantingRemove: function (req) { return remove_('plantings', 'Planting ID', req.id); },
    noteAdd: noteAdd_,
    noteRemove: function (req) { return remove_('notes', 'Note ID', req.id); }
  };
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

function bale_(id) {
  var b = find_('bales', 'Bale ID', id);
  if (!b) throw new Error('That bale isn\'t in the Sheet.');
  return b;
}

/* ── Actions ── */

// Everything the page shows, in one read: the data is one gardener's, and small.
function load_() {
  var live = function (r) { return !r.Removed; };
  var settings = {};
  rows_('settings').forEach(function (r) { settings[r.Setting] = r.Value; });
  var fields = fields_();
  return {
    fields: fields,
    gardens: rows_('gardens').map(function (r) {
      return { id: r['Garden ID'], name: r.Name, place: r.Place, rows: Number(r.Rows) || 1, cols: Number(r.Columns) || 1, start: r['Start date'] };
    }),
    bales: rows_('bales').map(function (r) {
      var details = {};
      fields.forEach(function (f) { details[f.name] = r[f.name] === undefined ? '' : r[f.name]; });
      return { id: r['Bale ID'], garden: r['Garden ID'], name: r.Name, row: Number(r.Row), col: Number(r.Column),
        fertilizer: r.Fertilizer, fertilizerName: r['Fertilizer name'], start: r['Start date'], finished: r.Finished, details: details };
    }),
    schedule: rows_('schedule').map(function (r) {
      return { day: Number(r.Day), Traditional: String(r.Traditional), Organic: String(r.Organic), water: String(r.Water) };
    }).filter(function (s) { return s.day > 0; }).sort(function (a, b) { return a.day - b.day; }),
    settings: {
      plantDay: { Traditional: Number(settings['Traditional planting day']) || 12, Organic: Number(settings['Organic planting day']) || 17 },
      credit: String(settings['Book credit'] || '')
    },
    steps: rows_('steps').filter(function (r) { return r.Done === true || String(r.Done).toUpperCase() === 'TRUE'; }).map(function (r) {
      return { bale: r['Bale ID'], day: Number(r.Day), at: r.At, note: r.Note };
    }),
    readings: rows_('readings').filter(live).map(function (r) {
      return { id: r['Reading ID'], bale: r['Bale ID'], taken: r.Taken, temp: Number(r['Temperature (°F)']), note: r.Note };
    }),
    plantings: rows_('plantings').filter(live).map(function (r) {
      return { id: r['Planting ID'], bale: r['Bale ID'], what: r.What, planted: r.Planted, along: Number(r.Along), across: Number(r.Across), note: r.Note,
        face: FACES.indexOf(r.Face) === -1 ? 'Top' : r.Face };
    }),
    notes: rows_('notes').filter(live).map(function (r) {
      return { id: r['Note ID'], garden: r['Garden ID'], bale: r['Bale ID'], at: r.At, text: r.Text };
    })
  };
}

// A garden: its name, place and start date. A new garden is set up with a bale
// for each place in its rows; after that, bales are added one at a time
// (baleAdd), so a garden can grow to a lot of bales over time (|Q1113, |Q1115).
function gardenSave_(req) {
  var g = req.garden || {};
  var name = text_(g.name, 80, 'The garden\'s name');
  if (!name) throw new Error('Give the garden a name.');
  var fields = { Name: name, Place: text_(g.place, 120, 'The place'), 'Start date': day_(g.start, 'The start date', true), Updated: now_() };
  if (g.id) {
    var old = find_('gardens', 'Garden ID', g.id);
    if (!old) throw new Error('That garden isn\'t in the Sheet.');
    put_('gardens', fields, old._row);
    return load_();
  }
  var rows = whole_(g.rows, 1, MAX_GRID, 'Rows');
  var cols = whole_(g.cols, 1, MAX_GRID, 'Bales in a row');
  var id = newId_('G');
  fields['Garden ID'] = id; fields.Rows = rows; fields.Columns = cols; fields.Created = now_();
  put_('gardens', fields);
  var n = 0;
  for (var r = 1; r <= rows; r++) {
    for (var c = 1; c <= cols; c++) newBale_(id, r, c, 'Bale ' + (++n));
  }
  return load_();
}

function newBale_(garden, row, col, name) {
  var id = newId_('B');
  put_('bales', { 'Bale ID': id, 'Garden ID': garden, Name: name, Row: row, Column: col, Fertilizer: '', 'Fertilizer name': '',
    'Start date': '', Finished: '', Created: now_(), Updated: now_() });
  return id;
}

// One more bale: at the end of a row, or in a new row after the last.
function baleAdd_(req) {
  var garden = find_('gardens', 'Garden ID', req.garden);
  if (!garden) throw new Error('That garden isn\'t in the Sheet.');
  var mine = rows_('bales').filter(function (b) { return b['Garden ID'] === req.garden; });
  var last = mine.reduce(function (m, b) { return Math.max(m, Number(b.Row) || 0); }, 0);
  var row = req.row === 'new' ? last + 1 : whole_(req.row, 1, last || 1, 'The row');
  if (row > MAX_PLACE) throw new Error('A garden can have ' + MAX_PLACE + ' rows at most.');
  var col = mine.filter(function (b) { return Number(b.Row) === row; }).reduce(function (m, b) { return Math.max(m, Number(b.Column) || 0); }, 0) + 1;
  if (col > MAX_PLACE) throw new Error('A row can have ' + MAX_PLACE + ' bales at most.');
  var id = newBale_(req.garden, row, col, 'Bale ' + (mine.length + 1));
  return { id: id, data: load_() };
}

// A bale: its name, its fertilizer (traditional or organic, and the fertilizer's
// name), its own start date (blank: the garden's), and when it was finished.
function baleSave_(req) {
  var b = req.bale || {};
  var old = bale_(b.id);
  var name = text_(b.name, 60, 'The bale\'s name');
  if (!name) throw new Error('Give the bale a name.');
  var fert = String(b.fertilizer || '');
  if (fert && FERTILIZERS.indexOf(fert) === -1) throw new Error('Fertilizer is Traditional or Organic.');
  var row = { Name: name, Fertilizer: fert, 'Fertilizer name': text_(b.fertilizerName, 80, 'The fertilizer\'s name'),
    'Start date': day_(b.start, 'The bale\'s start date', true), Finished: day_(b.finished, 'The day it finished', true), Updated: now_() };
  var details = b.details || {};
  fields_().forEach(function (f) {
    if (!Object.prototype.hasOwnProperty.call(details, f.name)) return;
    ensureCol_('bales', f.name, f.kind === 'Text' || f.kind === 'Date');
    row[f.name] = detail_(f, details[f.name]);
  });
  put_('bales', row, old._row);
  return load_();
}

// The details a bale keeps, in order.
function fields_() {
  return rows_('fields').filter(function (r) { return String(r.Field).trim(); }).map(function (r) {
    return { name: String(r.Field).trim(), kind: KINDS.indexOf(r.Kind) === -1 ? 'Text' : r.Kind, order: Number(r.Order) || 0 };
  }).sort(function (a, b) { return a.order - b.order; }).map(function (f) { return { name: f.name, kind: f.kind }; });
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
  return text_(s, 300, f.name);
}

// A new detail for every bale: a row in Bale fields, and its column in Bales.
function fieldAdd_(req) {
  var name = text_(req.name, 40, 'The detail\'s name');
  if (!name) throw new Error('Name the detail first.');
  var kind = KINDS.indexOf(req.kind) === -1 ? 'Text' : req.kind;
  var taken = TABS.bales.head.concat(fields_().map(function (f) { return f.name; }));
  if (taken.some(function (h) { return h.toLowerCase() === name.toLowerCase(); })) throw new Error('A bale already keeps "' + name + '".');
  var order = fields_().length + 1;
  put_('fields', { Field: name, Kind: kind, Order: order });
  ensureCol_('bales', name, kind === 'Text' || kind === 'Date');
  return load_();
}

// Ticks (or unticks) a day of a bale's conditioning.
function stepSet_(req) {
  bale_(req.bale);
  var day = whole_(req.day, 1, 60, 'The day');
  var hit = null;
  rows_('steps').some(function (r) { if (r['Bale ID'] === req.bale && Number(r.Day) === day) { hit = r; return true; } return false; });
  put_('steps', { 'Bale ID': req.bale, Day: day, Done: !!req.done, At: now_(), Note: text_(req.note, 300, 'The note') }, hit ? hit._row : null);
  return load_();
}

// A temperature reading of one bale, at the time it was taken.
function readingAdd_(req) {
  bale_(req.bale);
  var temp = Number(req.temp);
  if (String(req.temp).trim() === '' || !isFinite(temp) || temp < -40 || temp > 212) throw new Error('The temperature needs a number of degrees, from -40 to 212 °F.');
  var id = newId_('R');
  put_('readings', { 'Reading ID': id, 'Bale ID': req.bale, Taken: time_(req.taken, 'The reading'), 'Temperature (°F)': Math.round(temp * 10) / 10,
    Note: text_(req.note, 300, 'The note'), Added: now_(), Removed: '' });
  return { id: id, data: load_() };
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
  var garden = find_('gardens', 'Garden ID', req.garden);
  if (!garden) throw new Error('That garden isn\'t in the Sheet.');
  if (req.bale) bale_(req.bale);
  var text = text_(req.text, 2000, 'The note');
  if (!text) throw new Error('Write the note first.');
  var id = newId_('N');
  put_('notes', { 'Note ID': id, 'Garden ID': req.garden, 'Bale ID': req.bale || '', At: time_(req.at, 'The note'), Text: text, Added: now_(), Removed: '' });
  return { id: id, data: load_() };
}

// Removing a reading, planting or note marks its row Removed, with the time;
// the row stays in the Sheet, so nothing is lost.
function remove_(key, col, id) {
  var hit = find_(key, col, id);
  if (!hit) throw new Error('That record isn\'t in the Sheet.');
  put_(key, { Removed: now_() }, hit._row);
  return load_();
}
