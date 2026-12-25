/**
 * Admin tools inside the Sheet: a "HABO 319 Admin" menu that opens a modal
 * for managing events and people. Only people who can edit the Sheet see the
 * menu, and the modal's server calls run as them.
 *
 * Functions without a trailing underscore can be called from the modal via
 * google.script.run, so they return plain strings and numbers (Dates can't
 * cross that bridge).
 */

// Events tab columns (1-based), matching TABS.events.header in Code.js.
var EVENT_COL = {
  id: 1, name: 2, date: 3, start: 4, end: 5, hours: 6, location: 7, code: 8,
  created: 9, updated: 10, description: 11, host: 12, cohosts: 13, waivers: 14,
  staffCode: 15, hostsOnConfirmation: 16, hostsInBanner: 17, qrOnIpad: 18, workshopStaff: 19
};

// Unambiguous characters for check-in codes (no 0/O, 1/I/L).
var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('HABO 319 Admin')
    .addItem('Manage events', 'openEventsAdmin')
    .addItem('Manage people', 'openPeopleAdmin')
    .addItem('Manage waivers', 'openWaiversAdmin')
    .addItem('Manage banner cards', 'openCardsAdmin')
    .addToUi();
}

function openEventsAdmin() { openAdmin_('events'); }
function openPeopleAdmin() { openAdmin_('people'); }
function openWaiversAdmin() { openAdmin_('waivers'); }
function openCardsAdmin() { openAdmin_('cards'); }

function openAdmin_(startView) {
  ensureSchema_(true);
  var template = HtmlService.createTemplateFromFile('AdminModal');
  template.startView = startView;
  SpreadsheetApp.getUi().showModalDialog(template.evaluate().setWidth(1100).setHeight(720), 'HABO 319 Admin');
}

// Pulls another HTML file into a template: <?!= include('QrLib'); ?>
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/* ── Called from the modal ── */

// Everything the modal shows: events, people (with headshots), waivers,
// banner cards (with their images), and settings.
function adminLoad() {
  ensureSchema_(true);
  var people = readPeople_();
  var waivers = readWaivers_();
  people.forEach(function (p) { p.photoData = headshotData_(p.photoId); });
  return {
    events: readEvents_(people, waivers),
    people: people,
    waivers: waivers.map(function (w) {
      return { id: w.id, title: w.title, text: w.text, type: w.type, active: w.active,
        placeholder: /^\[Replace/.test(w.text) };
    }),
    cards: readCards_().map(function (c) {
      c.imageData = c.imageId ? imageData_(c.imageId, MAX_BANNER_IMAGE_BYTES) : null;
      return c;
    }),
    bannerSeconds: bannerSeconds_(),
    publicUrl: getSetting_(SETTING_PUBLIC_URL) || DEFAULT_PUBLIC_URL,
    workshopPages: getSetting_(SETTING_WORKSHOP_PAGES),
    headshotsFolderUrl: getSetting_(SETTING_HEADSHOTS_FOLDER),
    eventRoles: EVENT_ROLES
  };
}

// Creates an event (input.id empty) or updates one. A new event gets the next
// ID and a fresh check-in code; editing never changes the code.
function adminSaveEvent(input) {
  ensureSchema_();
  var ev = validateEvent_(input, readPeople_(), readWaivers_());
  var savedId = withLock_(function () {
    var sheet = getDb_().getSheetByName(TABS.events.name);
    var last = lastRowWith_(sheet, EVENT_COL.id);
    var ids = columnValues_(sheet, EVENT_COL.id, last);
    var now = new Date();
    var row;
    if (ev.id) {
      var i = ids.indexOf(ev.id);
      if (i < 0) throw new Error('That event is no longer in the Sheet. Close this window and reopen it.');
      row = i + 2;
    } else {
      ev.id = nextId_('E', ids);
      row = last + 1;
      sheet.getRange(row, EVENT_COL.id).setValue(ev.id);
      sheet.getRange(row, EVENT_COL.code).setValue(newCheckinCode_(columnValues_(sheet, EVENT_COL.code, last)));
      sheet.getRange(row, EVENT_COL.created).setValue(now);
    }
    sheet.getRange(row, EVENT_COL.name, 1, 4)
      .setValues([[safeCell_(ev.name), dateSerial_(ev.date), timeSerial_(ev.start), timeSerial_(ev.end)]]);
    sheet.getRange(row, EVENT_COL.location).setValue(safeCell_(ev.location));
    sheet.getRange(row, EVENT_COL.description).setValue(safeCell_(ev.description)).setWrap(true);
    sheet.getRange(row, EVENT_COL.host, 1, 4)
      .setValues([[safeCell_(ev.hostText), safeCell_(ev.cohostText), safeCell_(ev.waiverText), ev.staffCode]]);
    sheet.getRange(row, EVENT_COL.hostsOnConfirmation, 1, 3).insertCheckboxes()
      .setValues([[ev.hostsOnConfirmation, ev.hostsInBanner, ev.qrOnIpad]]);
    sheet.getRange(row, EVENT_COL.workshopStaff).setValue(safeCell_(ev.workshopStaffText));
    sheet.getRange(row, EVENT_COL.updated).setValue(now);
    // Round 4: everyone given a role here gets a PIN, if they have none yet.
    ensurePins_(ev.pickedIds);
    return ev.id;
  });
  // A workshop gets its own card in Banner Cards, made once (Workshop.js).
  ensureWorkshopCard_(savedId);
  var result = adminLoad();
  result.savedId = savedId;
  return result;
}

/* ── Events tab ── */

// Every event with a name. Rows typed in by hand get an ID and check-in code
// filled in the first time they're read. Hosts and waivers are matched by the
// ID in parentheses, or by name/title when typed in without one.
function readEvents_(people, waivers) {
  var sheet = getDb_().getSheetByName(TABS.events.name);
  var count = lastRowWith_(sheet, EVENT_COL.id) - 1;
  if (count < 1) return [];
  var range = sheet.getRange(2, 1, count, EVENT_COL.workshopStaff);
  var values = range.getValues();
  var shown = range.getDisplayValues();
  backfillIds_(sheet, shown, EVENT_COL.id, EVENT_COL.name, 'E', EVENT_COL.code);

  var tz = getDb_().getSpreadsheetTimeZone();
  return shown
    .map(function (r, i) {
      return {
        id: r[EVENT_COL.id - 1].trim(),
        name: r[EVENT_COL.name - 1].trim(),
        date: toYmd_(values[i][EVENT_COL.date - 1], tz),
        start: toHm_(r[EVENT_COL.start - 1], values[i][EVENT_COL.start - 1]),
        end: toHm_(r[EVENT_COL.end - 1], values[i][EVENT_COL.end - 1]),
        hours: r[EVENT_COL.hours - 1].trim(),
        location: r[EVENT_COL.location - 1].trim(),
        code: r[EVENT_COL.code - 1].trim(),
        description: r[EVENT_COL.description - 1].trim(),
        hostId: resolveRefs_(r[EVENT_COL.host - 1], people, 'P')[0] || '',
        cohostIds: resolveRefs_(r[EVENT_COL.cohosts - 1], people, 'P'),
        waiverIds: resolveRefs_(r[EVENT_COL.waivers - 1], waivers, 'W'),
        staffCode: r[EVENT_COL.staffCode - 1].trim(),
        // Blank means yes, so events typed in by hand show their hosts.
        hostsOnConfirmation: !r[EVENT_COL.hostsOnConfirmation - 1].trim() || isTrue_(r[EVENT_COL.hostsOnConfirmation - 1]),
        hostsInBanner: !r[EVENT_COL.hostsInBanner - 1].trim() || isTrue_(r[EVENT_COL.hostsInBanner - 1]),
        // The iPad's QR code for phones; unticked, the iPad shows only the
        // sign-in form beside the event and its slideshow.
        qrOnIpad: !r[EVENT_COL.qrOnIpad - 1].trim() || isTrue_(r[EVENT_COL.qrOnIpad - 1]),
        // Round 4, merged: its Workshop leaders and assistants, from People, each with their role here.
        staff: staffRefs_(r[EVENT_COL.workshopStaff - 1], people)
      };
    })
    .map(function (e) {
      // Everyone with a role here, host first: { id, role }. Each opens its Staff screen with their own PIN.
      var seen = {};
      e.people = [{ id: e.hostId, role: 'Host' }].concat(e.cohostIds.map(function (id) { return { id: id, role: 'Co-host' }; }), e.staff)
        .filter(function (x) { if (!x.id || seen[x.id]) return false; seen[x.id] = true; return true; });
      e.staffIds = e.people.map(function (x) { return x.id; });
      return e;
    })
    .filter(function (e) { return e.name; });
}

// Round 4, merged (your words in chat, Dec 25): Host, Co-host, Workshop leader and Workshop assistant are four choices of one
// thing, a person's role at an event.
var EVENT_ROLES = ['Host', 'Co-host', 'Workshop leader', 'Workshop assistant'];

// The Workshop staff cell, "Lena Sample (P003): Workshop leader; Andy Lee (P004): Workshop assistant", as [{ id, role }].
function staffRefs_(cell, people) {
  return String(cell || '').split(';').map(function (part) {
    var m = /^(.*?)(?:\s*:\s*(Workshop leader|Workshop assistant))?\s*$/i.exec(part.trim());
    var id = m && resolveRefs_(m[1], people, 'P')[0];
    if (!id) return null;
    var role = m[2] ? (/assistant/i.test(m[2]) ? 'Workshop assistant' : 'Workshop leader') : 'Workshop leader';
    return { id: id, role: role };
  }).filter(Boolean);
}

function validateEvent_(input, people, waivers) {
  input = input || {};
  var ev = {
    id: clean_(input.id, 20),
    name: clean_(input.name, 120),
    date: clean_(input.date, 10),
    start: clean_(input.start, 5),
    end: clean_(input.end, 5),
    location: clean_(input.location, 200),
    description: clean_(input.description, 2000),
    staffCode: clean_(input.staffCode, 12),
    hostsOnConfirmation: input.hostsOnConfirmation !== false,
    hostsInBanner: input.hostsInBanner !== false,
    qrOnIpad: input.qrOnIpad !== false
  };
  if (!ev.name) throw new Error('Give the event a name.');
  if (!ev.staffCode) ev.staffCode = newStaffCode_();
  if (!/^\d{4,8}$/.test(ev.staffCode)) throw new Error('The staff code has to be 4 to 8 digits.');
  if (readPins_().some(function (s) { return s.pin === ev.staffCode; })) {
    throw new Error('That staff code is already in use. Pick a different one.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.date)) throw new Error('Pick a date.');
  if (!/^\d{2}:\d{2}$/.test(ev.start) || !/^\d{2}:\d{2}$/.test(ev.end)) throw new Error('Set a start and end time.');
  if (ev.end <= ev.start) throw new Error('The end time has to be after the start time.');

  // Round 4, merged: everyone at the event with their role, as one list ({ id, role }); earlier callers send hostId and cohostIds.
  var byId = {};
  people.forEach(function (p) { byId[p.id] = p; });
  var picks = Array.isArray(input.people) ? input.people.map(function (x) { return { id: clean_(x && x.id, 20), role: clean_(x && x.role, 40) }; })
    : [{ id: clean_(input.hostId, 20), role: 'Host' }].concat((Array.isArray(input.cohostIds) ? input.cohostIds : []).map(function (id) { return { id: clean_(id, 20), role: 'Co-host' }; }));
  var seenPick = {};
  picks = picks.filter(function (x) { if (!x.id || seenPick[x.id]) return false; seenPick[x.id] = true; return true; });
  picks.forEach(function (x) { if (EVENT_ROLES.indexOf(x.role) === -1) throw new Error('Pick a role for each person: Host, Co-host, Workshop leader or Workshop assistant.'); });
  // One person on an event is its host, even if they were added as a co-host; a second Host is a co-host.
  var hosts = picks.filter(function (x) { return x.role === 'Host' || x.role === 'Co-host'; });
  var hostId = (hosts.filter(function (x) { return x.role === 'Host'; })[0] || hosts[0] || {}).id || '';
  var cohostIds = hosts.map(function (x) { return x.id; }).filter(function (id) { return id !== hostId; });
  var staffPicks = picks.filter(function (x) { return x.role === 'Workshop leader' || x.role === 'Workshop assistant'; });
  staffPicks.forEach(function (x) { if (!byId[x.id]) throw new Error('One of the people at this event is no longer in the People tab.'); });
  [hostId].concat(cohostIds).forEach(function (id) {
    if (id && !byId[id]) throw new Error('One of the hosts is no longer in the People tab.');
  });
  ev.hostText = hostId ? ref_(byId[hostId]) : '';
  ev.cohostText = cohostIds.map(function (id) { return ref_(byId[id]); }).join('; ');

  var waiverById = {};
  waivers.forEach(function (w) { waiverById[w.id] = w; });
  var waiverIds = (Array.isArray(input.waiverIds) ? input.waiverIds : [])
    .map(function (id) { return clean_(id, 20); })
    .filter(function (id, i, all) { return id && all.indexOf(id) === i; });
  waiverIds.forEach(function (id) {
    if (!waiverById[id]) throw new Error('One of the waivers is no longer in the Waivers tab.');
  });
  ev.waiverText = waiverIds.map(function (id) { return ref_(waiverById[id]); }).join('; ');
  ev.workshopStaffText = staffPicks.map(function (x) { return ref_(byId[x.id]) + ': ' + x.role; }).join('; ');
  ev.pickedIds = [hostId].concat(cohostIds, staffPicks.map(function (x) { return x.id; })).filter(Boolean);
  return ev;
}

// Creates a waiver (input.id empty) or updates one. input.events maps event
// IDs to true/false: add the waiver to, or remove it from, those events.
function adminSaveWaiver(input) {
  ensureSchema_();
  input = input || {};
  var w = {
    id: clean_(input.id, 20),
    title: clean_(input.title, 120),
    text: clean_(input.text, 20000),
    type: input.type === 'Optional' ? 'Optional' : 'Required',
    active: input.active === true
  };
  if (!w.title) throw new Error('Give the waiver a title.');
  if (!w.text) throw new Error('Add the waiver text.');
  if (w.active && /^\[Replace/.test(w.text)) throw new Error('Replace the placeholder text before making this waiver active.');
  var savedId = withLock_(function () {
    var sheet = getDb_().getSheetByName(TABS.waivers.name);
    var last = lastRowWith_(sheet, WAIVER_COL.id);
    var ids = columnValues_(sheet, WAIVER_COL.id, last);
    var row;
    if (w.id) {
      var i = ids.indexOf(w.id);
      if (i < 0) throw new Error('That waiver is no longer in the Sheet. Close this window and reopen it.');
      row = i + 2;
    } else {
      w.id = nextId_('W', ids);
      row = last + 1;
      sheet.getRange(row, WAIVER_COL.id).setValue(w.id);
    }
    sheet.getRange(row, WAIVER_COL.title, 1, 3).setValues([[safeCell_(w.title), safeCell_(w.text), w.type]]).setWrap(true);
    sheet.getRange(row, WAIVER_COL.active).insertCheckboxes().setValue(w.active);
    sheet.getRange(row, WAIVER_COL.updated).setValue(new Date());
    setEventWaiver_(w, (input && input.events) || {});
    return w.id;
  });
  var result = adminLoad();
  result.savedId = savedId;
  return result;
}

// A random four-digit code for an event's staff screen.
// Adds or removes one waiver on the events named in `events` ({ E001: true }).
// Runs inside adminSaveWaiver's lock.
function setEventWaiver_(w, events) {
  var ids = Object.keys(events);
  if (!ids.length) return;
  var waivers = readWaivers_();
  var sheet = getDb_().getSheetByName(TABS.events.name);
  var last = lastRowWith_(sheet, EVENT_COL.id);
  if (last < 2) return;
  var rows = sheet.getRange(2, 1, last - 1, EVENT_COL.waivers).getDisplayValues();
  var byId = {};
  waivers.forEach(function (x) { byId[x.id] = x; });
  byId[w.id] = { id: w.id, name: w.title };
  rows.forEach(function (r, i) {
    var id = r[EVENT_COL.id - 1].trim();
    if (!Object.prototype.hasOwnProperty.call(events, id)) return;
    var current = resolveRefs_(r[EVENT_COL.waivers - 1], waivers, 'W');
    var has = current.indexOf(w.id) !== -1;
    if (events[id] === true && !has) current.push(w.id);
    else if (events[id] === false && has) current.splice(current.indexOf(w.id), 1);
    else return;
    sheet.getRange(i + 2, EVENT_COL.waivers)
      .setValue(safeCell_(current.map(function (x) { return byId[x] ? ref_(byId[x]) : x; }).join('; ')));
    sheet.getRange(i + 2, EVENT_COL.updated).setValue(new Date());
  });
}

function newStaffCode_() {
  return String(1000 + Math.floor(Math.random() * 9000));
}

function newCheckinCode_(taken) {
  var code;
  do {
    code = '';
    for (var i = 0; i < 6; i++) code += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
  } while (taken.indexOf(code) !== -1);
  return code;
}

/* ── Rows ── */

// The last row with something in the given column or the one after it (an
// ID or a name). getLastRow() can't be used: column-filling formulas and
// checkboxes make it report the bottom of the sheet.
function lastRowWith_(sheet, col) {
  var rows = sheet.getRange(2, col, sheet.getMaxRows() - 1, 2).getDisplayValues();
  for (var i = rows.length - 1; i >= 0; i--) {
    if (rows[i][0].trim() || rows[i][1].trim()) return i + 2;
  }
  return 1;
}

// Column values from row 2 through lastRow, as trimmed display strings.
function columnValues_(sheet, col, lastRow) {
  if (lastRow < 2) return [];
  return sheet.getRange(2, col, lastRow - 1, 1).getDisplayValues().map(function (r) { return r[0].trim(); });
}

// Gives hand-typed rows (a name but no ID, or no check-in code) their ID and
// code. `shown` is updated in place.
function backfillIds_(sheet, shown, idCol, nameCol, prefix, codeCol) {
  var needs = shown.some(function (r) {
    return r[nameCol - 1].trim() && (!r[idCol - 1].trim() || (codeCol && !r[codeCol - 1].trim()));
  });
  if (!needs) return;
  withLock_(function () {
    // Re-read under the lock: another request may have just filled these in.
    var fresh = sheet.getRange(2, 1, shown.length, shown[0].length).getDisplayValues();
    fresh.forEach(function (r, i) { shown[i] = r; });
    var ids = shown.map(function (r) { return r[idCol - 1].trim(); });
    var codes = codeCol ? shown.map(function (r) { return r[codeCol - 1].trim(); }) : [];
    shown.forEach(function (r, i) {
      if (!r[nameCol - 1].trim()) return;
      if (!ids[i]) {
        ids[i] = nextId_(prefix, ids);
        sheet.getRange(i + 2, idCol).setValue(ids[i]);
        r[idCol - 1] = ids[i];
      }
      if (codeCol && !codes[i]) {
        codes[i] = newCheckinCode_(codes);
        sheet.getRange(i + 2, codeCol).setValue(codes[i]);
        r[codeCol - 1] = codes[i];
      }
    });
  });
}

// E001, E002, ... (or P001, ...) one past the highest existing number, with
// at least three digits.
function nextId_(prefix, ids) {
  var max = 0;
  var pattern = new RegExp('^' + prefix + '(\\d+)$');
  ids.forEach(function (id) {
    var m = pattern.exec(id || '');
    if (m) max = Math.max(max, Number(m[1]));
  });
  var n = String(max + 1);
  while (n.length < 3) n = '0' + n;
  return prefix + n;
}

// How a person or waiver is written into an event's cells: "Ana Lee (P001)".
function ref_(item) {
  return item.name + ' (' + item.id + ')';
}

// IDs from a cell such as "Ana Lee (P002); Sam Cole". Entries without an ID
// in parentheses are matched by name, ignoring case.
function resolveRefs_(cell, items, prefix) {
  var idPattern = new RegExp('\\((' + prefix + '\\d+)\\)\\s*$');
  return String(cell || '').split(';')
    .map(function (part) {
      part = part.trim();
      if (!part) return '';
      var m = idPattern.exec(part);
      if (m) return m[1];
      var name = part.toLowerCase();
      var match = items.filter(function (it) { return it.name.toLowerCase() === name; })[0];
      return match ? match.id : '';
    })
    .filter(Boolean);
}

/* ── Dates and times ── */

// Sheets stores a date as days since 1899-12-30 and a time as a fraction of a
// day. Writing those numbers (with the column's format) avoids any time zone
// conversion on the way in.
function dateSerial_(ymd) {
  var p = ymd.split('-').map(Number);
  return (Date.UTC(p[0], p[1] - 1, p[2]) - Date.UTC(1899, 11, 30)) / 86400000;
}

function timeSerial_(hm) {
  var p = hm.split(':').map(Number);
  return (p[0] * 60 + p[1]) / 1440;
}

// A Date cell as YYYY-MM-DD, read in the Sheet's own time zone.
function toYmd_(value, tz) {
  if (value instanceof Date) return Utilities.formatDate(value, tz, 'yyyy-MM-dd');
  if (typeof value === 'number') {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000).toISOString().slice(0, 10);
  }
  var s = String(value).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

// A time as HH:MM, parsed from how the Sheet displays it ("9:00 AM", "14:30").
// Reading the displayed text sidesteps the time zone quirks of the 1899 dates
// that Sheets returns for time-only cells. If the cell has lost its time
// format and shows a plain number, the number is read as a fraction of a day.
function toHm_(shown, raw) {
  var m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?\s*m?\.?$/i.exec(String(shown).trim());
  if (!m && typeof raw === 'number') {
    var mins = Math.round((raw % 1) * 1440);
    return ('0' + Math.floor(mins / 60)).slice(-2) + ':' + ('0' + (mins % 60)).slice(-2);
  }
  if (!m) return '';
  var h = Number(m[1]);
  if (m[3]) h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  return ('0' + h).slice(-2) + ':' + m[2];
}
