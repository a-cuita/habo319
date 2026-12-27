/**
 * Staff sign-in from the public check-in pages: the small "Staff" link.
 * Each person's own PIN (People tab) is the only way in (Dec 25, your words: "What we just built with the PIN from
 * People and role at an event. that's it."):
 *  - an admin's PIN works any time and opens the same admin tools as the Sheet's modal, plus the event's Staff screen
 *    while its check-in is open.
 *  - anyone else's opens the Staff screen of an event they have a role at (Host, Co-host, Workshop leader or
 *    Workshop assistant), while its check-in is open.
 * Signing in with an admin PIN starts a session the browser holds in memory;
 * the PIN itself is never sent back. Wrong codes count toward one shared
 * lockout (5 tries, then 15 minutes).
 */

var SIGNIN_SCOPE = 'signin';
var ADMIN_SESSION_SECONDS = 2 * 60 * 60;   // ends after two idle hours

/* ── Called from the site ── */

// req.pin is what was typed; req.code is the event page it was typed on,
// if any.
function staffSignIn_(req) {
  ensureSchema_();
  var ev = clean_(req.code, 20) ? findEventByCode_(req.code) : null;
  var where = req.kiosk === true ? 'iPad' : 'Phone or computer';
  try {
    requireNotLocked_(SIGNIN_SCOPE);
  } catch (err) {
    logSignIn_('Locked out', '', ev, where);
    throw err;
  }
  var pin = clean_(req.pin, 20);
  var open = !!ev && checkinWindow_(ev).status === 'open';

  var admin = pin && readAdminPins_().filter(function (a) { return a.active && a.pin === pin; })[0];
  // |Q1209: a one-time PIN (from their email) signs no one in: they pick their own first (staffOwnPin).
  if (admin && admin.temporary) {
    logSignIn_('One-time PIN: asked for their own', ref_(admin), ev, where);
    return { mustChange: true, admin: true, name: admin.name };
  }
  if (admin) {
    var token = Utilities.getUuid();
    CacheService.getScriptCache().put('admin-session:' + token, admin.id, ADMIN_SESSION_SECONDS);
    logSignIn_('Admin', ref_(admin), ev, where);
    return { role: 'admin', token: token, name: admin.name, headcount: open ? headcount_(ev) : null };
  }
  // The people at the event, each with their own PIN (People), while its check-in is open.
  var ws = workshopStaffFor_(ev, pin);
  if (ws && !open) throw new Error('Your PIN for ' + ev.name + ' works while its check-in is open, from an hour before it starts.');
  if (ws && ws.temporary) {
    logSignIn_('One-time PIN: asked for their own', ws.name + ' (' + ws.role + ')', ev, where);
    return { mustChange: true, admin: false, name: ws.name, title: ws.role };
  }
  if (ws) {
    logSignIn_('Their own PIN', ws.name + ' (' + ws.role + ')', ev, where);
    return { role: 'staff', name: ws.name, title: ws.role, headcount: headcount_(ev) };
  }
  logSignIn_('Wrong code', '', ev, where);
  noteWrongCode_(SIGNIN_SCOPE, open ? 'That PIN doesn\'t open this event. Check the PIN in your invitation.'
    : "That isn't an admin PIN. Your own PIN opens an event while its check-in is open.");
}

// |Q1209: signed in with a one-time PIN, they pick their own (an admin's 6 to 8 numbers, anyone else's 4 to 8), and are
// then signed in with it, as staffSignIn would. The one-time PIN stops working.
function staffOwnPin_(req) {
  ensureSchema_();
  var ev = clean_(req.code, 20) ? findEventByCode_(req.code) : null;
  var where = req.kiosk === true ? 'iPad' : 'Phone or computer';
  requireNotLocked_(SIGNIN_SCOPE);
  var pin = clean_(req.pin, 20);
  var me = pin && readPins_().filter(function (s) { return s.active && s.temporary && s.pin === pin; })[0];
  var open = !!ev && checkinWindow_(ev).status === 'open';
  if (!me || (!me.admin && !(open && workshopStaffFor_(ev, pin)))) noteWrongCode_(SIGNIN_SCOPE, 'Sign in again with the PIN from your email.');
  var fresh = String(req.newPin == null ? '' : req.newPin).trim();
  if (me.admin && !/^[0-9]{6,8}$/.test(fresh)) throw new Error('An admin\'s PIN is 6 to 8 numbers: it opens the admin tools.');
  if (fresh === pin) throw new Error('Pick a PIN of your own, not the one from your email.');
  var chosen = typedPin_(fresh, me.id);
  if (!chosen) noteWrongCode_(SIGNIN_SCOPE, 'Pick a different PIN.');
  withLock_(function () {
    var sheet = getDb_().getSheetByName(TABS.people.name);
    sheet.getRange(me.row, PERSON_COL.pin).setNumberFormat('@').setValue(chosen);
    writeAdminCopy_(sheet, me.row);
    sheet.getRange(me.row, PERSON_COL.pinChanged, 1, 2).setValues([[new Date(), 'Themselves']]);
  });
  logSignIn_('Their own PIN: picked, in place of the one-time one', ref_(me), ev, where);
  return staffSignIn_({ code: req.code, pin: chosen, kiosk: req.kiosk });
}

// One row on the Staff Sign-ins tab. A problem writing it never stops a
// sign-in.
function logSignIn_(result, name, ev, where) {
  try {
    withLock_(function () {
      var sheet = getDb_().getSheetByName(TABS.staffLog.name);
      sheet.getRange(sheet.getLastRow() + 1, 1, 1, 6).setValues([[
        new Date(), result, safeCell_(name), ev ? ev.id : '', ev ? safeCell_(ev.name) : '(no event open)', where
      ]]);
    });
  } catch (err) {
    console.error(err);
  }
}

function staffSignOut_(req) {
  if (req.token) CacheService.getScriptCache().remove('admin-session:' + clean_(req.token, 64));
  return { signedOut: true };
}

// The admin tools page (the Sheet's modal), for the site to show in a frame.
function adminPage_(req) {
  requireAdmin_(req.token);
  var template = HtmlService.createTemplateFromFile('AdminModal');
  template.startView = 'events';
  template.sayings = sayings_();   // |S12-P4: so the window's first wait has one too
  return { html: template.evaluate().getContent() };
}

// Runs one of the admin modal's server functions for a signed-in admin.
function adminCall_(req) {
  requireAdmin_(req.token);
  var fns = {
    adminLoad: adminLoad,
    adminSaveEvent: adminSaveEvent,
    adminSavePerson: adminSavePerson,
    adminSaveWaiver: adminSaveWaiver,
    adminSaveCard: adminSaveCard,
    adminListHeadshots: adminListHeadshots,
    adminListImages: adminListImages,
    adminGetImage: adminGetImage
  };
  if (!Object.prototype.hasOwnProperty.call(fns, req.fn)) throw new Error('Unknown admin function: ' + req.fn);
  return req.arg === undefined ? fns[req.fn]() : fns[req.fn](req.arg);
}

/* ── Sessions ── */

// The signed-in admin, checked against the People tab each time so that
// clearing someone's PIN or marking them inactive ends their sessions.
function requireAdmin_(token) {
  var cache = CacheService.getScriptCache();
  var key = 'admin-session:' + clean_(token, 64);
  var id = token ? cache.get(key) : null;
  var admin = id && readAdminPins_().filter(function (a) { return a.id === id && a.active; })[0];
  if (!admin) {
    if (id) cache.remove(key);
    throw new Error('Your admin sign-in has ended. Tap Staff and enter your PIN again.');
  }
  cache.put(key, id, ADMIN_SESSION_SECONDS);
  return admin;
}
