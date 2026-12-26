/**
 * People (admins, staff, event hosts) and their headshots, managed from the
 * admin modal. Headshots live in a Drive folder next to the Sheet (its link
 * is the "Headshots folder" setting). The folder stays private: public pages
 * will get photos through the backend, never from Drive directly.
 */

// People tab columns (1-based), matching TABS.people.header in Code.js.
var PERSON_COL = {
  id: 1, name: 2, title: 3, bio: 4, email: 5, phone: 6, photo: 7,
  isPublic: 8, active: 9, created: 10, updated: 11, adminCopy: 12, admin: 13,
  pinChanged: 14, pinChangedBy: 15, pinAdminChanges: 16, pin: 17
};

var SETTING_HEADSHOTS_FOLDER = 'Headshots folder';
var MAX_HEADSHOT_BYTES = 1024 * 1024;     // processed headshots are ~50 KB
var MAX_SOURCE_IMAGE_BYTES = 20 * 1024 * 1024;

/* ── Called from the modal ── */

// Creates a person (input.id empty) or updates one. input.photo says what to
// do with the headshot: { mode: 'keep' | 'remove' | 'upload' | 'link' }, with
// `data` (base64 JPEG, already cropped in the browser) for an upload, or
// `fileId` to use a file from the Headshots folder as it is. input.adminPin
// sets a new admin PIN (blank keeps the current one); input.removeAdminPin
// clears it. PINs are never sent back to the browser.
function adminSavePerson(input) {
  ensureSchema_();
  input = input || {};
  var p = validatePerson_(input);
  // Round 4, merged: one PIN per person, typed here or New PIN, and an Admin tick. (adminPin and removeAdminPin are the
  // earlier names, still taken.) Each PIN typed or made here for someone who had one sends them an invitation.
  var typed = clean_(input.pin != null && input.pin !== '' ? input.pin : input.adminPin, 20);
  var makeNew = input.newPin === true;
  var removePin = !!(input.removePin || input.removeAdminPin) && !typed && !makeNew;
  var isAdmin = typeof input.isAdmin === 'boolean' ? input.isAdmin : input.adminPin ? true : null;   // null: as it was
  if (typed && !/^\d{4,8}$/.test(typed)) throw new Error('A PIN is 4 to 8 numbers.');
  var photo = input.photo || { mode: 'keep' };
  var photoUrl = null;
  if (photo.mode === 'upload') photoUrl = saveHeadshot_(p.name, photo.data);
  else if (photo.mode === 'link') photoUrl = imageFile_(photo.fileId).getUrl();
  else if (photo.mode === 'remove') photoUrl = '';

  var savedId = withLock_(function () {
    var sheet = getDb_().getSheetByName(TABS.people.name);
    var last = lastRowWith_(sheet, PERSON_COL.id);
    var ids = columnValues_(sheet, PERSON_COL.id, last);
    var now = new Date();
    var row;
    if (p.id) {
      var i = ids.indexOf(p.id);
      if (i < 0) throw new Error('That person is no longer in the Sheet. Close this window and reopen it.');
      row = i + 2;
    } else {
      p.id = nextId_('P', ids);
      row = last + 1;
    }
    var had = p.id ? readPins_().filter(function (x) { return x.id === p.id; })[0] : null;
    var wasAdmin = row <= last && isTrue_(String(sheet.getRange(row, PERSON_COL.admin).getDisplayValue()));
    var admin = isAdmin === null ? wasAdmin : isAdmin;
    var pin = '';
    // An admin's PIN opens the admin tools, so it's 6 to 8 digits: typed so, or ticking Admin on a shorter one asks for a longer one.
    if (admin && !makeNew && !removePin && (typed ? typed.length < 6 : had && had.pin.length < 6)) {
      throw new Error('An admin\'s PIN has to be 6 to 8 digits: it opens the admin tools. Type a longer one, or press New PIN.');
    }
    if (typed || makeNew) {
      pin = typed ? typedPin_(typed, p.id) : newWorkshopPin_();
      if (!pin) throw new Error('That PIN is already in use. Pick a different one.');
    }
    if (row > last) {
      sheet.getRange(row, PERSON_COL.id).setValue(p.id);
      sheet.getRange(row, PERSON_COL.created).setValue(now);
    }
    if (pin) {
      sheet.getRange(row, PERSON_COL.pin).setNumberFormat('@').setValue(pin);
      sheet.getRange(row, PERSON_COL.pinChanged, 1, 3).setValues([[now, had ? 'Admin' : '', had ? had.adminChanges + 1 : 0]]);
    } else if (removePin) {
      sheet.getRange(row, PERSON_COL.pin).setNumberFormat('@').setValue('');
    }
    sheet.getRange(row, PERSON_COL.admin).setValue(admin ? 'Yes' : '');
    writeAdminCopy_(sheet, row);
    sheet.getRange(row, PERSON_COL.name, 1, 5).setValues([[
      safeCell_(p.name), safeCell_(p.title), safeCell_(p.bio), safeCell_(p.email), safeCell_(p.phone)
    ]]);
    sheet.getRange(row, PERSON_COL.bio).setWrap(true);
    if (photoUrl !== null) sheet.getRange(row, PERSON_COL.photo).setValue(photoUrl);
    sheet.getRange(row, PERSON_COL.isPublic, 1, 2).insertCheckboxes().setValues([[p.isPublic, p.active]]);
    sheet.getRange(row, PERSON_COL.updated).setValue(now);
    return p.id;
  });
  var result = adminLoad();
  result.savedId = savedId;
  return result;
}

// Round 4: everyone given a role at an event gets a PIN, if they have none yet (their first invitation carries it).
function ensurePins_(ids) {
  var have = {};
  readPins_().forEach(function (x) { have[x.id] = true; });
  var sheet = getDb_().getSheetByName(TABS.people.name);
  var last = lastRowWith_(sheet, PERSON_COL.id);
  var all = columnValues_(sheet, PERSON_COL.id, last);
  (ids || []).forEach(function (id) {
    var i = all.indexOf(id);
    if (!id || have[id] || i < 0) return;
    sheet.getRange(i + 2, PERSON_COL.pin).setNumberFormat('@').setValue(newWorkshopPin_());
    sheet.getRange(i + 2, PERSON_COL.pinChanged, 1, 3).setValues([[new Date(), '', 0]]);
    writeAdminCopy_(sheet, i + 2);
    have[id] = true;
  });
}

// Round 4: the People tab as it was becomes one PIN, at the end, with an Admin tick, and column 12 a copy of each admin's PIN
// for the live iPads. Before Dec 25 column 12 was the Admin PIN (and for a few hours a Staff PIN sat beside it): an Admin PIN
// becomes the PIN, with Admin Yes; otherwise a Staff PIN does. From 1:01 to 1:15 PM on Dec 25 column 12 was everyone's PIN,
// with Admin beside it: it moves to the end. Done once.
function migratePeoplePins_(ss) {
  var sh = ss.getSheetByName(TABS.people.name);
  if (!sh || sh.getLastColumn() < 12) return;
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(function (h) { return String(h).trim(); });
  if (PEOPLE_OLD_PIN_HEADS.indexOf(head[11]) === -1) return;
  var merged = head[11] === 'PIN';
  var staffCol = merged ? 0 : head.indexOf('Staff PIN') + 1;
  var last = sh.getLastRow();
  if (last >= 2) {
    var vals = sh.getRange(2, 1, last - 1, 17).getDisplayValues();
    var out = vals.map(function (r) {
      var pin, admin, from = ['', '', ''];
      if (merged) {
        pin = String(r[11] || '').trim(); admin = isTrue_(r[12]); from = [r[13], r[14], r[15]];
      } else {
        var adminPin = String(r[11] || '').trim(), staffPin = staffCol ? String(r[staffCol - 1] || '').trim() : '';
        pin = adminPin || staffPin; admin = !!adminPin;
        if (staffCol && !adminPin && staffPin) from = [r[staffCol], r[staffCol + 1], r[staffCol + 2] || 0];
      }
      return [admin ? pin : '', admin ? 'Yes' : '', from[0], from[1], from[2], pin];
    });
    sh.getRange(2, 12, last - 1, 1).setNumberFormat('@');
    sh.getRange(2, 17, last - 1, 1).setNumberFormat('@');
    sh.getRange(2, 12, last - 1, 6).setValues(out);
  }
  sh.getRange(1, 12, 1, 6).setValues([[PEOPLE_ADMIN_COPY, 'Admin', 'PIN changed', 'PIN changed by', 'PIN changes by admin', 'PIN']]).setFontWeight('bold');
}

// Column 12 keeps a copy of this person's PIN if they're an admin, and is blank if not (see PEOPLE_ADMIN_COPY).
function writeAdminCopy_(sheet, row) {
  var v = sheet.getRange(row, 1, 1, PERSON_COL.pin).getDisplayValues()[0];
  var pin = String(v[PERSON_COL.pin - 1] || '').trim();
  sheet.getRange(row, PERSON_COL.adminCopy).setNumberFormat('@').setValue(isTrue_(v[PERSON_COL.admin - 1]) ? pin : '');
}

// Images in the Headshots folder, newest first, with small thumbnails.
function adminListHeadshots() {
  return adminListImages('headshots');
}

// Images in the Headshots folder (kind 'headshots') or the Banner Images
// folder ('banners'), newest first, with small thumbnails.
function adminListImages(kind) {
  var folder = kind === 'banners' ? bannerImagesFolder_() : headshotsFolder_();
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (/^image\//.test(f.getMimeType())) files.push(f);
  }
  files.sort(function (a, b) { return b.getLastUpdated() - a.getLastUpdated(); });
  return {
    folderUrl: folder.getUrl(),
    files: files.slice(0, 40).map(function (f) {
      return { id: f.getId(), name: f.getName(), thumb: thumbnailData_(f) };
    })
  };
}

// The full image, so the browser can crop it into a headshot.
function adminGetImage(fileId) {
  var file = imageFile_(fileId);
  if (file.getSize() > MAX_SOURCE_IMAGE_BYTES) throw new Error('That image is too large (over 20 MB).');
  var blob = file.getBlob();
  return { mimeType: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

/* ── People tab ── */

// Every person with a name. Rows typed in by hand get an ID the first time
// they're read. A blank Active cell counts as active; a blank "Show publicly"
// cell counts as no.
function readPeople_() {
  var sheet = getDb_().getSheetByName(TABS.people.name);
  var count = lastRowWith_(sheet, PERSON_COL.id) - 1;
  if (count < 1) return [];
  var shown = sheet.getRange(2, 1, count, PERSON_COL.pin).getDisplayValues();
  backfillIds_(sheet, shown, PERSON_COL.id, PERSON_COL.name, 'P');
  return shown
    .map(function (r) {
      var activeCell = r[PERSON_COL.active - 1].trim();
      return {
        id: r[PERSON_COL.id - 1].trim(),
        name: r[PERSON_COL.name - 1].trim(),
        title: r[PERSON_COL.title - 1].trim(),
        bio: r[PERSON_COL.bio - 1].trim(),
        email: r[PERSON_COL.email - 1].trim(),
        phone: r[PERSON_COL.phone - 1].trim(),
        photoId: driveId_(r[PERSON_COL.photo - 1]),
        isPublic: isTrue_(r[PERSON_COL.isPublic - 1]),
        active: !activeCell || isTrue_(activeCell),
        hasPin: !!(r[PERSON_COL.pin - 1] || '').trim(),
        isAdmin: isTrue_(r[PERSON_COL.admin - 1]),
        hasAdminPin: isTrue_(r[PERSON_COL.admin - 1]) && !!(r[PERSON_COL.pin - 1] || '').trim(),
        pinBy: (r[PERSON_COL.pinChangedBy - 1] || '').trim(),
        pinOneTime: !!(r[PERSON_COL.pin - 1] || '').trim() && pinTemporary_(r)
      };
    })
    .filter(function (p) { return p.name; });
}

// Every admin with a PIN: { id, name, pin, active }. Only for checking PINs on the server; never sent to a browser.
function readAdminPins_() {
  return readPins_().filter(function (x) { return x.admin; });
}

// |Q1209 (Dec 25): a PIN someone didn't choose (one an admin typed or made with New PIN, or the app made when they were
// given a role) works once: the first time they sign in with it, they pick their own. One from before (no date) is their own.
function pinTemporary_(r) {
  var by = String(r[PERSON_COL.pinChangedBy - 1] || '').trim(), when = String(r[PERSON_COL.pinChanged - 1] || '').trim();
  return by !== 'Themselves' && !!when;
}

// Round 4, merged: everyone with a PIN: { row, id, name, email, pin, admin, active, adminChanges, temporary }. Only for the
// server; never sent to a browser.
function readPins_() {
  var sheet = getDb_().getSheetByName(TABS.people.name);
  var count = lastRowWith_(sheet, PERSON_COL.id) - 1;
  if (count < 1) return [];
  return sheet.getRange(2, 1, count, PERSON_COL.pin).getDisplayValues()
    .map(function (r, i) {
      var activeCell = r[PERSON_COL.active - 1].trim();
      return { row: i + 2, id: r[PERSON_COL.id - 1].trim(), name: r[PERSON_COL.name - 1].trim(), email: r[PERSON_COL.email - 1].trim(),
        pin: (r[PERSON_COL.pin - 1] || '').trim(), admin: isTrue_(r[PERSON_COL.admin - 1]),
        active: !activeCell || isTrue_(activeCell), adminChanges: Number(r[PERSON_COL.pinAdminChanges - 1]) || 0, temporary: pinTemporary_(r) };
    })
    .filter(function (s) { return s.id && s.pin; });
}

function validatePerson_(input) {
  input = input || {};
  var p = {
    id: clean_(input.id, 20),
    name: clean_(input.name, 100),
    title: clean_(input.title, 100),
    bio: clean_(input.bio, 600),
    email: clean_(input.email, 200),
    phone: clean_(input.phone, 40),
    isPublic: input.isPublic === true,
    active: input.active !== false
  };
  if (!p.name) throw new Error('Enter a name.');
  if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) throw new Error('That email address looks incomplete.');
  return p;
}

/* ── Headshots ── */

// The Headshots folder, created next to the Sheet the first time it's needed.
function headshotsFolder_() {
  return sheetFolder_(SETTING_HEADSHOTS_FOLDER, 'Headshots');
}

// A folder next to the Sheet whose link is kept in a setting, created the
// first time it's needed.
function sheetFolder_(setting, folderName) {
  var link = getSetting_(setting);
  if (link) {
    try {
      return DriveApp.getFolderById(driveId_(link));
    } catch (err) {
      throw new Error('The "' + setting + '" link in Settings can\'t be opened. Fix or clear it, then try again.');
    }
  }
  return withLock_(function () {
    settingsMemo_ = null;
    var again = getSetting_(setting);
    if (again) return DriveApp.getFolderById(driveId_(again));
    var parents = DriveApp.getFileById(getDb_().getId()).getParents();
    var folder = (parents.hasNext() ? parents.next() : DriveApp.getRootFolder()).createFolder(folderName);
    setSetting_(setting, folder.getUrl());
    return folder;
  });
}

function saveHeadshot_(personName, base64) {
  var bytes = Utilities.base64Decode(String(base64 || ''));
  if (!bytes.length) throw new Error('The photo was empty. Try choosing it again.');
  if (bytes.length > MAX_HEADSHOT_BYTES) throw new Error('That photo is too large.');
  var name = personName.replace(/[\\/:*?"<>|]+/g, ' ').trim() + ' headshot.jpg';
  return headshotsFolder_().createFile(Utilities.newBlob(bytes, 'image/jpeg', name)).getUrl();
}

function imageFile_(fileId) {
  var file;
  try {
    file = DriveApp.getFileById(clean_(fileId, 100));
  } catch (err) {
    throw new Error('That image can\'t be opened. It may have been moved or deleted.');
  }
  if (!/^image\//.test(file.getMimeType())) throw new Error('That file isn\'t an image.');
  return file;
}

// A person's headshot as a data URL. Photos up to 300 KB are sent as they
// are; larger images linked by hand fall back to Drive's smaller thumbnail.
function headshotData_(fileId) {
  return imageData_(fileId, 300 * 1024);
}

// An image file as a data URL: the whole file up to maxBytes, otherwise
// Drive's thumbnail. Cached for six hours, split into pieces that fit the
// cache's 100 KB limit, so event pages don't read Drive every time.
var IMAGE_CACHE_PIECE = 90000;
function imageData_(fileId, maxBytes) {
  if (!fileId) return null;
  var cache = CacheService.getScriptCache();
  var key = 'image:' + fileId;
  var pieces = Number(cache.get(key + ':n') || 0);
  if (pieces) {
    var keys = [];
    for (var i = 0; i < pieces; i++) keys.push(key + ':' + i);
    var found = cache.getAll(keys);
    var parts = keys.map(function (k) { return found[k]; });
    if (parts.every(Boolean)) return parts.join('');
  }
  try {
    var file = DriveApp.getFileById(fileId);
    var data = file.getSize() <= maxBytes
      ? 'data:' + file.getMimeType() + ';base64,' + Utilities.base64Encode(file.getBlob().getBytes())
      : thumbnailData_(file);
    if (data) {
      var put = {};
      var n = Math.ceil(data.length / IMAGE_CACHE_PIECE);
      for (var j = 0; j < n; j++) put[key + ':' + j] = data.substr(j * IMAGE_CACHE_PIECE, IMAGE_CACHE_PIECE);
      put[key + ':n'] = String(n);
      cache.putAll(put, 6 * 60 * 60);
    }
    return data;
  } catch (err) {
    return null;
  }
}

function thumbnailData_(file) {
  try {
    var thumb = file.getThumbnail();
    return thumb ? 'data:' + thumb.getContentType() + ';base64,' + Utilities.base64Encode(thumb.getBytes()) : null;
  } catch (err) {
    return null;
  }
}

/* ── Helpers ── */

// The file or folder ID in a Drive link, or the ID itself.
function driveId_(link) {
  var s = String(link || '').trim();
  var m = /\/(?:d|folders)\/([\w-]{20,})/.exec(s) || /[?&]id=([\w-]{20,})/.exec(s) || /^([\w-]{20,})$/.exec(s);
  return m ? m[1] : '';
}

function isTrue_(value) {
  return /^(true|yes|y|x|1|✓|✔)$/i.test(String(value).trim());
}
