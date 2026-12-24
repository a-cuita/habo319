/**
 * Workshops (S12-P3, round 1): an event whose name says "Workshop" is one of
 * the 319 grant's training courses (Task 3). People register ahead on its own
 * page, register/?w=EVENT ID, which can be shared on social media; a walk-in
 * registers at the table on the day. At check-in they're matched to their
 * registration. Everyone who checks in at a workshop gets a link to its after
 * survey (Phase 1 of the workplan), which HABO Invoicing emails them the next
 * morning; the answers are kept here, one row per answer, and sending them
 * opens the Bale Class (its link carries the survey's link, ?pass=).
 *
 * Check-in at every event starts with an email or phone (checkinLookup): if it
 * matches a registration or someone who's checked in before, the iPad offers
 * only their first name and last initial ("Pat S.") to tap (|Q1132, |Q1133).
 * The lookup works only while the event's check-in is open, so it can't be
 * used to find out who's been to HABO's events.
 */

// Column numbers (1-based), matching TABS in Code.js.
var REG_COL = { id: 1, at: 2, eventId: 3, eventName: 4, first: 5, last: 6, email: 7, phone: 8, zip: 9, how: 10,
  volunteerId: 11, checkinId: 12 };
var LINK_COL = { link: 1, made: 2, survey: 3, eventId: 4, eventName: 5, checkinId: 6, volunteerId: 7, name: 8, email: 9,
  answered: 10 };
var QUESTION_COL = { survey: 1, id: 2, text: 3, kind: 4, choices: 5, required: 6 };

var SETTING_BALE_LINK = 'Bale Class link';
// The Bale Class's dev link while it's tried; its live link once it's deployed (Settings, by hand).
var DEFAULT_BALE_LINK = 'https://script.google.com/macros/s/AKfycbzlecv8jDpbUSrEXIPKF8bwNzPsEbMn4gJzqBGyfA/dev';
// Where a workshop's pages go (registering, checking in, the after survey): the check-in's dev link while workshops
// are tried (pages there are ?w=, ?e= and ?s=); cleared in Settings once the site is published, the site and its
// register/ and survey/. The admin window and HABO Invoicing's emails read it too.
var SETTING_WORKSHOP_PAGES = 'Workshop pages link';
var DEFAULT_WORKSHOP_PAGES = 'https://script.google.com/macros/s/AKfycbzDyO2LjZ95ph6zSjtIAYgwUOGUa-9bPwWo6jj7Qak/dev';
var AFTER_SURVEY = 'After';
// Round 2 (plan items 10 and 11): the follow-up survey, a set number of days after a gardener's first planting, and the
// no-planting one, a set number of days after the workshop with none. HABO Invoicing reads these two settings, makes
// each person's link here (Survey Links) when it's due, and emails it (|Q1129, |Q1135).
var FOLLOWUP_SURVEY = 'Follow-up', NO_PLANTING_SURVEY = '90-day';
var SETTING_FOLLOWUP_DAYS = 'Follow-up survey (days after first planting)';
var SETTING_NO_PLANTING_DAYS = 'No-planting survey (days after the workshop)';
var MAX_REGISTRATIONS_AN_HOUR = 100;   // for one workshop: a guard against a machine filling in the form
var MAX_LOOKUPS = 300;                 // for one event, in 10 minutes

// The after survey's first questions: Phase 1 of the workplan asks what people
// learned, how satisfied they were, and what they mean to change. A draft, for
// Jeremy to reword in the Survey Questions tab.
var SEED_SURVEY = [
  [AFTER_SURVEY, 'A1', 'How much did the workshop add to what you know about watersheds, and how rain carries pollution from yards and gardens into creeks and lakes?', 'Scale 1 to 5', 'Nothing new | A lot', 'Yes'],
  [AFTER_SURVEY, 'A2', 'How much did it add to what you know about ways to keep that pollution out of the water, like bale gardens and drip irrigation?', 'Scale 1 to 5', 'Nothing new | A lot', 'Yes'],
  [AFTER_SURVEY, 'A3', 'How satisfied are you with the workshop?', 'Scale 1 to 5', 'Not at all | Very', 'Yes'],
  [AFTER_SURVEY, 'A4', 'Do you plan to start a bale garden?', 'Choice', 'Yes | Maybe | No', 'Yes'],
  [AFTER_SURVEY, 'A5', 'What, if anything, will you do differently at home because of the workshop?', 'Written', '', 'No'],
  [AFTER_SURVEY, 'A6', 'Anything else you\'d like us to know?', 'Written', '', 'No']
];
// Drafts, for Jeremy to reword in the Sheet: the grant's Phase 2 (what's changed, money saved or earned) and how it's
// going; the no-planting survey asks the same, for comparison, and what's kept them from planting (|M1881).
var SEED_LATER_SURVEYS = [
  [FOLLOWUP_SURVEY, 'F1', 'Since the workshop, how much have you used what you learned?', 'Scale 1 to 5', 'Not at all | A lot', 'Yes'],
  [FOLLOWUP_SURVEY, 'F2', 'What have you changed at home since the workshop: in your garden, your yard, or where the rain runs off it?', 'Written', '', 'No'],
  [FOLLOWUP_SURVEY, 'F3', 'Has your bale garden saved you money, or earned you any?', 'Choice', 'Saved money | Earned money | Both | Not yet', 'Yes'],
  [FOLLOWUP_SURVEY, 'F4', 'About how much, and how?', 'Written', '', 'No'],
  [FOLLOWUP_SURVEY, 'F5', 'How\'s your bale garden going?', 'Scale 1 to 5', 'Not well | Very well', 'Yes'],
  [FOLLOWUP_SURVEY, 'F6', 'Anything you\'d like us to know, or help with?', 'Written', '', 'No'],
  [NO_PLANTING_SURVEY, 'N1', 'Since the workshop, how much have you used what you learned?', 'Scale 1 to 5', 'Not at all | A lot', 'Yes'],
  [NO_PLANTING_SURVEY, 'N2', 'What have you changed at home since the workshop: in your garden, your yard, or where the rain runs off it?', 'Written', '', 'No'],
  [NO_PLANTING_SURVEY, 'N3', 'Has anything you learned at the workshop saved you money, or earned you any?', 'Choice', 'Saved money | Earned money | Both | Not yet', 'Yes'],
  [NO_PLANTING_SURVEY, 'N4', 'About how much, and how?', 'Written', '', 'No'],
  [NO_PLANTING_SURVEY, 'N5', 'What has kept you from planting a bale garden so far?', 'Choice', 'Couldn\'t find bales | No room | No time | The cost | The weather or the season | Something else', 'Yes'],
  [NO_PLANTING_SURVEY, 'N6', 'What would help you start one?', 'Written', '', 'No']
];

// The later surveys' draft questions, added once to a Survey Questions tab that has none for them (a tab made in round 1).
function ensureLaterSurveys_(ss) {
  var sheet = ss.getSheetByName(TABS.surveyQuestions.name);
  var last = lastRowWith_(sheet, QUESTION_COL.survey);
  var have = last > 1 ? sheet.getRange(2, QUESTION_COL.survey, last - 1, 1).getDisplayValues().map(function (r) { return lower_(r[0]); }) : [];
  var add = SEED_LATER_SURVEYS.filter(function (r) { return have.indexOf(lower_(r[0])) === -1; });
  if (add.length) sheet.getRange(last + 1, 1, add.length, add[0].length).setValues(add).setWrap(true);
}

function isWorkshop_(ev) {
  return /\bworkshops?\b/i.test(String(ev && ev.name || ''));
}

/* ── Registering (the register/ page) ── */

// What the registration page shows about one workshop.
function workshopInfo_(req) {
  ensureSchema_();
  var ev = findWorkshop_(req.w);
  var status = checkinWindow_(ev).status;
  return { id: ev.id, name: ev.name, date: ev.date, start: ev.start, end: ev.end, location: ev.location,
    description: ev.description, open: status === 'upcoming' || status === 'open' };
}

// Registers someone for a workshop. Registering twice is harmless: the second
// time says they're already registered.
function register_(req) {
  ensureSchema_();
  var ev = findWorkshop_(req.w);
  var status = checkinWindow_(ev).status;
  if (status === 'closed') throw new Error('This workshop is over, so it isn\'t taking registrations.');
  if (status === 'unscheduled') throw new Error('This workshop doesn\'t have a date and time yet.');
  var v = validateVolunteer_(req);
  var zip = validZip_(req.zip);
  var cache = CacheService.getScriptCache(), key = 'registrations:' + ev.id;
  var made = Number(cache.get(key) || 0);
  if (made >= MAX_REGISTRATIONS_AN_HOUR) throw new Error('This workshop has had a lot of registrations in the last hour. Please try again a little later.');
  return withLock_(function () {
    var already = !!findRegistration_(ev.id, v);
    if (!already) {
      addRegistration_(ev, v, zip, 'Online', '', '');
      cache.put(key, String(made + 1), 3600);
    }
    return { first: v.first, already: already, name: ev.name, date: ev.date, start: ev.start, end: ev.end,
      location: ev.location, emailed: !!v.email };
  });
}

function findWorkshop_(id) {
  var wanted = clean_(id, 20).toUpperCase();
  var ev = wanted && readEvents_([], []).filter(function (e) { return e.id.toUpperCase() === wanted; })[0];
  if (!ev || !isWorkshop_(ev)) throw new Error('We couldn\'t find that workshop. Check the link.');
  return ev;
}

function validZip_(zip) {
  var m = /^(\d{5})(?:-\d{4})?$/.exec(clean_(zip, 12));
  if (!m) throw new Error('Please enter your 5-digit ZIP code.');
  return m[1];
}

function readRegistrations_() {
  var sheet = getDb_().getSheetByName(TABS.registrations.name);
  var last = lastRowWith_(sheet, REG_COL.id);
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, REG_COL.checkinId).getDisplayValues().map(function (r, i) {
    return { row: i + 2, id: r[REG_COL.id - 1].trim(), eventId: r[REG_COL.eventId - 1].trim(), first: r[REG_COL.first - 1].trim(),
      last: r[REG_COL.last - 1].trim(), email: r[REG_COL.email - 1].trim().toLowerCase(), phone: r[REG_COL.phone - 1].trim(),
      zip: r[REG_COL.zip - 1].trim(), volunteerId: r[REG_COL.volunteerId - 1].trim(), checkinId: r[REG_COL.checkinId - 1].trim() };
  }).filter(function (r) { return r.id; });
}

// Someone's registration for this event: the same name, and the same email or phone.
function findRegistration_(eventId, v) {
  return readRegistrations_().filter(function (r) {
    return r.eventId === eventId && sameName_(r, v) && sameContact_(r, v);
  })[0] || null;
}

function addRegistration_(ev, v, zip, how, volunteerId, checkinId) {
  var sheet = getDb_().getSheetByName(TABS.registrations.name);
  var last = lastRowWith_(sheet, REG_COL.id);
  var id = nextId_('R', columnValues_(sheet, REG_COL.id, last));
  sheet.getRange(last + 1, 1, 1, REG_COL.checkinId).setValues([[
    id, new Date(), ev.id, safeCell_(ev.name), safeCell_(v.first), safeCell_(v.last), safeCell_(v.email), v.phone, zip, how,
    volunteerId, checkinId
  ]]);
  return id;
}

/* ── Email or phone first, at check-in ── */

// Who an email or phone might be, at this event: their registration (at a
// workshop), or a volunteer who's checked in before. Each is offered by first
// name and last initial only, with a reference the check-in sends back.
function checkinLookup_(req) {
  ensureSchema_();
  var ev = findEventByCode_(req.code);
  var status = checkinWindow_(ev).status;
  if (status !== 'open') throw new Error(CLOSED_MESSAGES[status]);
  var contact = contactOf_(req.contact);
  var cache = CacheService.getScriptCache(), key = 'lookups:' + ev.id;
  var asked = Number(cache.get(key) || 0);
  if (asked >= MAX_LOOKUPS) throw new Error('Please type your name below to check in.');
  cache.put(key, String(asked + 1), 600);
  var workshop = isWorkshop_(ev);
  var matches = [], names = {};
  var offer = function (ref, person, registered) {
    var k = lower_(person.first) + '|' + lower_(person.last);
    if (names[k] || !person.first || !person.last) return;
    names[k] = true;
    matches.push({ ref: ref, label: person.first + ' ' + person.last.charAt(0).toUpperCase() + '.', registered: registered });
  };
  if (workshop) {
    readRegistrations_().forEach(function (r) {
      if (r.eventId === ev.id && sameContact_(r, contact)) offer('R:' + r.id, r, true);
    });
  }
  readVolunteers_().forEach(function (p) {
    if (sameContact_(p, contact)) offer('V:' + p.id, p, false);
  });
  return { matches: matches.slice(0, 6), workshop: workshop };
}

// What was typed in the email-or-phone box: an email, or a phone's digits.
function contactOf_(typed) {
  var s = clean_(typed, 200);
  if (/@/.test(s)) {
    var email = s.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('That email address looks incomplete.');
    return { email: email, phone: '' };
  }
  var digits = normalizePhone_(s);
  if (digits.length < 7 || digits.length > 15) throw new Error('Please enter an email or a phone number.');
  return { email: '', phone: digits };
}

// The person a check-in's reference ("R:R001" or "V:V001") stands for, once
// the email or phone typed with it matches theirs.
function volunteerFromRef_(ref, typed, ev) {
  var m = /^([RV]):([RV]\d+)$/.exec(clean_(ref, 30));
  var contact = contactOf_(typed);
  var person = null;
  if (m && m[1] === 'R') {
    person = readRegistrations_().filter(function (r) { return r.id === m[2] && r.eventId === ev.id; })[0] || null;
  } else if (m) {
    person = readVolunteers_().filter(function (p) { return p.id === m[2]; })[0] || null;
  }
  if (!person || !sameContact_(person, contact)) throw new Error('Please type your email or phone again.');
  var phone = normalizePhone_(person.phone);
  return { first: person.first, last: person.last, email: person.email,
    phone: phone.length === 10 ? '(' + phone.slice(0, 3) + ') ' + phone.slice(3, 6) + '-' + phone.slice(6) : phone,
    registrationId: m[1] === 'R' ? person.id : '' };
}

function readVolunteers_() {
  var sheet = getDb_().getSheetByName(TABS.volunteers.name);
  var last = lastRowWith_(sheet, VOLUNTEER_COL.id);
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, VOLUNTEER_COL.phone).getDisplayValues().map(function (r) {
    return { id: r[VOLUNTEER_COL.id - 1].trim(), first: r[VOLUNTEER_COL.first - 1].trim(), last: r[VOLUNTEER_COL.last - 1].trim(),
      email: r[VOLUNTEER_COL.email - 1].trim().toLowerCase(), phone: r[VOLUNTEER_COL.phone - 1].trim() };
  }).filter(function (p) { return p.id; });
}

function lower_(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
function sameName_(a, b) { return lower_(a.first) === lower_(b.first) && lower_(a.last) === lower_(b.last); }
function sameContact_(a, b) {
  var email = lower_(b.email), phone = normalizePhone_(b.phone);
  return !!((email && lower_(a.email) === email) || (phone && normalizePhone_(a.phone) === phone));
}

/* ── At a workshop's check-in ── */

// Before anything is written: a workshop needs a registration, so someone
// who hasn't one gives their ZIP, as registering asks.
function workshopCheckinPrep_(ev, v, req) {
  if (!isWorkshop_(ev)) return null;
  var reg = v.registrationId ? { id: v.registrationId } : findRegistration_(ev.id, v);
  return { registrationId: reg ? reg.id : '', zip: reg ? '' : validZip_(req.zip) };
}

// After the check-in is written (inside its lock): the registration is tied to
// it, or made ("At the table"), and the person gets their after survey's link.
function workshopCheckinDone_(ev, v, prep, volunteerId, checkinId) {
  var sheet = getDb_().getSheetByName(TABS.registrations.name);
  var reg = prep.registrationId ? readRegistrations_().filter(function (r) { return r.id === prep.registrationId; })[0] : null;
  if (reg) {
    if (!reg.checkinId) sheet.getRange(reg.row, REG_COL.volunteerId, 1, 2).setValues([[volunteerId, checkinId]]);
  } else {
    addRegistration_(ev, v, prep.zip, 'At the table', volunteerId, checkinId);
  }
  surveyLinkFor_(ev, checkinId, volunteerId, v.first + ' ' + v.last, v.email);
}

// The person's link to an event's after survey, made once per check-in.
function surveyLinkFor_(ev, checkinId, volunteerId, name, email) {
  var sheet = getDb_().getSheetByName(TABS.surveyLinks.name);
  var last = lastRowWith_(sheet, LINK_COL.link);
  var rows = last > 1 ? sheet.getRange(2, 1, last - 1, LINK_COL.answered).getDisplayValues() : [];
  var have = rows.filter(function (r) { return r[LINK_COL.checkinId - 1].trim() === checkinId && r[LINK_COL.survey - 1].trim() === AFTER_SURVEY; })[0];
  if (have) return have[LINK_COL.link - 1].trim();
  var link = Utilities.getUuid().replace(/-/g, '');
  sheet.getRange(last + 1, 1, 1, LINK_COL.answered).setValues([[
    link, new Date(), AFTER_SURVEY, ev.id, safeCell_(ev.name), checkinId, volunteerId, safeCell_(name), safeCell_(email), ''
  ]]);
  return link;
}

/* ── The after survey (the survey/ page) ── */

function surveyLoad_(req) {
  ensureSchema_();
  var link = findSurveyLink_(req.s);
  notAbsent_(link);
  return { first: link.name.split(' ')[0], eventName: link.eventName, survey: link.survey, questions: surveyQuestions_(link.survey),
    answered: !!link.answered, bale: link.answered ? baleLink_(link.link, link.survey) : '' };
}

// Saves someone's answers, one row each, and opens the Bale Class for them.
// Sending twice is harmless: the second time says it's done.
function surveySave_(req) {
  ensureSchema_();
  var questions = null;
  return withLock_(function () {
    var link = findSurveyLink_(req.s);
    notAbsent_(link);
    var first = link.name.split(' ')[0];
    if (link.answered) return { first: first, already: true, survey: link.survey, bale: baleLink_(link.link, link.survey) };
    questions = surveyQuestions_(link.survey);
    var given = req.answers || {};
    var now = new Date(), rows = [];
    questions.forEach(function (q) {
      var a = clean_(given[q.id], 2000);
      if (q.kind === 'scale' && a !== '' && !/^[1-5]$/.test(a)) throw new Error('Please pick 1 to 5 for: ' + q.text);
      if (q.kind === 'choice' && a !== '' && q.choices.indexOf(a) === -1) throw new Error('Please pick an answer for: ' + q.text);
      if (q.required && a === '') throw new Error('Please answer: ' + q.text);
      if (a !== '') rows.push([now, link.survey, link.eventId, safeCell_(link.eventName), link.checkinId, link.volunteerId,
        safeCell_(link.name), q.id, safeCell_(q.text), safeCell_(q.kind === 'scale' ? Number(a) : a)]);
    });
    var answers = getDb_().getSheetByName(TABS.surveyAnswers.name);
    if (rows.length) answers.getRange(answers.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
    getDb_().getSheetByName(TABS.surveyLinks.name).getRange(link.row, LINK_COL.answered).setValue(now);
    return { first: first, already: false, survey: link.survey, bale: baleLink_(link.link, link.survey) };
  });
}

// Someone the workshop's staff marked not there (its roll, |C1467) gets no survey, and so no Bale Class.
function notAbsent_(link) {
  var sheet = getDb_().getSheetByName(TABS.checkins.name);
  var last = lastRowWith_(sheet, CHECKIN_COL.id);
  var rows = last > 1 ? sheet.getRange(2, 1, last - 1, CHECKIN_COL.present).getDisplayValues() : [];
  var mine = rows.filter(function (r) { return r[CHECKIN_COL.id - 1].trim() === link.checkinId; })[0];
  if (mine && mine[CHECKIN_COL.present - 1].trim().toLowerCase() === 'no') {
    throw new Error('This survey is for the people who came to ' + link.eventName + '. If you were there, ask HABO to mark you present.');
  }
}

function findSurveyLink_(token) {
  var wanted = clean_(token, 40).toLowerCase();
  var sheet = getDb_().getSheetByName(TABS.surveyLinks.name);
  var last = lastRowWith_(sheet, LINK_COL.link);
  var rows = /^[0-9a-f]{32}$/.test(wanted) && last > 1 ? sheet.getRange(2, 1, last - 1, LINK_COL.answered).getDisplayValues() : [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (r[LINK_COL.link - 1].trim() !== wanted) continue;
    return { row: i + 2, link: wanted, survey: r[LINK_COL.survey - 1].trim() || AFTER_SURVEY, eventId: r[LINK_COL.eventId - 1].trim(),
      eventName: r[LINK_COL.eventName - 1].trim(), checkinId: r[LINK_COL.checkinId - 1].trim(), volunteerId: r[LINK_COL.volunteerId - 1].trim(),
      name: r[LINK_COL.name - 1].trim(), email: r[LINK_COL.email - 1].trim(), answered: r[LINK_COL.answered - 1].trim() };
  }
  throw new Error('This survey link doesn\'t work. Please use the link in your email.');
}

// A survey's questions, from the Survey Questions tab, in its order there.
function surveyQuestions_(survey) {
  var sheet = getDb_().getSheetByName(TABS.surveyQuestions.name);
  var last = lastRowWith_(sheet, QUESTION_COL.survey);
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, QUESTION_COL.required).getDisplayValues()
    .filter(function (r) { return lower_(r[QUESTION_COL.survey - 1]) === lower_(survey) && r[QUESTION_COL.id - 1].trim() && r[QUESTION_COL.text - 1].trim(); })
    .map(function (r) {
      var kind = /scale/i.test(r[QUESTION_COL.kind - 1]) ? 'scale' : /choice/i.test(r[QUESTION_COL.kind - 1]) ? 'choice' : 'written';
      var parts = r[QUESTION_COL.choices - 1].split('|').map(function (s) { return s.trim(); }).filter(Boolean);
      return { id: r[QUESTION_COL.id - 1].trim(), text: r[QUESTION_COL.text - 1].trim(), kind: kind,
        choices: kind === 'choice' ? parts : [], low: kind === 'scale' ? parts[0] || '' : '', high: kind === 'scale' ? parts[1] || '' : '',
        required: /^(yes|y|true|required|1|✓)$/i.test(r[QUESTION_COL.required - 1].trim()) };
    });
}

// The Bale Class's link, carrying the after survey's link so it can sign that phone in. After a later survey, the plain
// link: the gardener is signed in there already, or signs in by email.
function baleLink_(token, survey) {
  var base = getSetting_(SETTING_BALE_LINK) || DEFAULT_BALE_LINK;
  if (survey && survey !== AFTER_SURVEY) return base;
  return base + (base.indexOf('?') === -1 ? '?' : '&') + 'pass=' + token;
}

/* ── The workshop's card in Banner Cards ── */

// A workshop's own card, made once when it's saved, Active, so it rotates on
// every event's iPad until it's unticked (plan item 1). The iPad shows it with
// a QR code to register; once the workshop is over, the iPad leaves it out.
function ensureWorkshopCard_(eventId) {
  var ev = readEvents_([], []).filter(function (e) { return e.id === eventId; })[0];
  if (!ev || !isWorkshop_(ev)) return;
  withLock_(function () {
    var sheet = getDb_().getSheetByName(TABS.cards.name);
    var last = lastRowWith_(sheet, CARD_COL.id);
    var have = last > 1 ? sheet.getRange(2, CARD_COL.event, last - 1, 1).getDisplayValues().some(function (r) { return r[0].trim() === ev.id; }) : false;
    if (have) return;
    var id = nextId_('B', columnValues_(sheet, CARD_COL.id, last));
    var when = cardWhen_(ev);
    sheet.getRange(last + 1, 1, 1, CARD_COL.videoSeconds).setValues([[
      id, safeCell_(ev.name), safeCell_(when + (ev.location ? '<br>' + ev.location : '') + '<br>Free. Scan to register.'), true, new Date(),
      CARD_LAYOUTS.text, '', CARD_POSITIONS.middle, '', '', ''
    ]]);
    sheet.getRange(last + 1, CARD_COL.active).insertCheckboxes().setValue(true);
    sheet.getRange(last + 1, CARD_COL.event).setValue(ev.id);
  });
}

function cardWhen_(ev) {
  var p = ev.date.split('-').map(Number);
  var day = Utilities.formatDate(new Date(p[0], p[1] - 1, p[2], 12), getDb_().getSpreadsheetTimeZone(), 'EEEE, MMMM d');
  var t = function (hm) { var h = Number(hm.slice(0, 2)), m = hm.slice(3); return (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (h < 12 ? ' AM' : ' PM'); };
  return day + ', ' + t(ev.start) + ' to ' + t(ev.end);
}

// A workshop's registration link, on the public site.
function registerLink_(eventId) {
  return workshopPageLink_('w', eventId);
}

// A workshop page's link, w (registering) or s (the after survey), by Settings' Workshop pages link.
function workshopPageLink_(param, value) {
  var base = getSetting_(SETTING_WORKSHOP_PAGES);
  if (base) return base + (base.indexOf('?') === -1 ? '?' : '&') + param + '=' + encodeURIComponent(value);
  var site = (getSetting_(SETTING_PUBLIC_URL) || DEFAULT_PUBLIC_URL).replace(/\/?$/, '/');
  return site + (param === 'w' ? 'register/' : 'survey/') + '?' + param + '=' + encodeURIComponent(value);
}


/* ── A workshop's own staff (Dec 24, Jeremy): a Workshop leader or Workshop assistant, each with their own PIN ── */

var WORKSHOP_ROLES = ['Workshop leader', 'Workshop assistant'];
var STAFF_COL = { id: 1, added: 2, eventId: 3, eventName: 4, name: 5, email: 6, role: 7, pin: 8, removed: 9, changed: 10, changedBy: 11, adminChanges: 12 };

// Everyone on a workshop's staff, not removed.
function readWorkshopStaff_() {
  var sheet = getDb_().getSheetByName(TABS.workshopStaff.name);
  if (!sheet) return [];
  var last = lastRowWith_(sheet, STAFF_COL.id);
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, STAFF_COL.adminChanges).getDisplayValues().map(function (r, i) {
    return { row: i + 2, id: r[STAFF_COL.id - 1].trim(), eventId: r[STAFF_COL.eventId - 1].trim(), eventName: r[STAFF_COL.eventName - 1].trim(),
      name: r[STAFF_COL.name - 1].trim(), email: r[STAFF_COL.email - 1].trim(), role: r[STAFF_COL.role - 1].trim(),
      pin: r[STAFF_COL.pin - 1].trim(), added: r[STAFF_COL.added - 1].trim(), removed: r[STAFF_COL.removed - 1].trim(),
      changed: r[STAFF_COL.changed - 1].trim(), changedBy: r[STAFF_COL.changedBy - 1].trim(), adminChanges: Number(r[STAFF_COL.adminChanges - 1]) || 0 };
  }).filter(function (s) { return s.id && s.pin && !s.removed; });
}

// The staff member a PIN belongs to, for this workshop only.
function workshopStaffFor_(ev, pin) {
  var p = clean_(pin, 20);
  if (!ev || !p) return null;
  return readWorkshopStaff_().filter(function (s) { return s.eventId === ev.id && s.pin === p; })[0] || null;
}

// Every PIN and code in use: admins', events' staff codes, and workshop staff's (but `exceptId`'s own).
function takenPins_(exceptId) {
  var taken = {};
  readAdminPins_().forEach(function (a) { taken[a.pin] = true; });
  readEvents_([], []).forEach(function (e) { if (e.staffCode) taken[e.staffCode] = true; });
  readWorkshopStaff_().forEach(function (s) { if (s.id !== exceptId) taken[s.pin] = true; });
  return taken;
}

// A PIN typed for someone (|Q1193 (a)): 4 to 8 numbers. Null when it's in use; the message is the caller's.
function typedPin_(pin, exceptId) {
  var p = String(pin == null ? '' : pin).trim();
  if (!/^[0-9]{4,8}$/.test(p)) throw new Error('A PIN is 4 to 8 numbers.');
  return takenPins_(exceptId)[p] ? null : p;
}

// A PIN no one else has: not an admin's, an event's staff code, or another workshop staff member's.
function newWorkshopPin_() {
  var taken = takenPins_('');
  for (var i = 0; i < 200; i++) {
    var pin = String(100000 + Math.floor(Math.random() * 900000));
    if (!taken[pin]) return pin;
  }
  throw new Error('No new PIN could be made. Try again.');
}

// Adds someone to a workshop's staff (the admin window, beside its registration link). HABO Invoicing emails their
// invitation, with their PIN, from HABO's address.
function adminAddWorkshopStaff(input) {
  ensureSchema_();
  input = input || {};
  var ev = readEvents_([], []).filter(function (e) { return e.id === clean_(input.eventId, 20); })[0];
  if (!ev) throw new Error('That event isn\'t in the Events tab any more. Reload.');
  if (!isWorkshop_(ev)) throw new Error(ev.name + ' isn\'t a workshop: its name doesn\'t say Workshop.');
  var name = clean_(input.name, 100), email = clean_(input.email, 200).toLowerCase(), role = clean_(input.role, 40);
  if (!name) throw new Error('Give their name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Give their email: their invitation, with their PIN, goes there.');
  if (WORKSHOP_ROLES.indexOf(role) === -1) throw new Error('Pick Workshop leader or Workshop assistant.');
  var pin = newWorkshopPin_();
  withLock_(function () {
    var staff = readWorkshopStaff_();
    if (staff.some(function (s) { return s.eventId === ev.id && s.email.toLowerCase() === email; })) throw new Error(name + ' is on ' + ev.name + '\'s staff already.');
    var sheet = getDb_().getSheetByName(TABS.workshopStaff.name);
    var all = lastRowWith_(sheet, STAFF_COL.id) > 1 ? sheet.getRange(2, STAFF_COL.id, lastRowWith_(sheet, STAFF_COL.id) - 1, 1).getDisplayValues().map(function (r) { return r[0]; }) : [];
    sheet.getRange(lastRowWith_(sheet, STAFF_COL.id) + 1, 1, 1, STAFF_COL.removed).setValues([[
      nextId_('W', all), new Date(), ev.id, safeCell_(ev.name), safeCell_(name), safeCell_(email), role, pin, ''
    ]]);
  });
  return adminLoad();
}

// Sets a workshop staff member's PIN (|Q1193 (a)): the one typed, or a new one when none is. HABO Invoicing then
// emails them a fresh invitation with it.
function adminSetWorkshopPin(input) {
  ensureSchema_();
  input = input || {};
  var st = readWorkshopStaff_().filter(function (x) { return x.id === clean_(input.id, 20); })[0];
  if (!st) throw new Error('They\'re not on the staff any more. Reload.');
  var typed = String(input.pin == null ? '' : input.pin).trim();
  var pin = typed ? typedPin_(typed, st.id) : newWorkshopPin_();
  if (!pin) throw new Error('That PIN is someone else\'s: an admin\'s, a staff code, or another staff member\'s. Pick another.');
  if (pin === st.pin) throw new Error('That\'s their PIN already.');
  withLock_(function () {
    var sheet = getDb_().getSheetByName(TABS.workshopStaff.name);
    sheet.getRange(st.row, STAFF_COL.pin).setNumberFormat('@').setValue(pin);
    sheet.getRange(st.row, STAFF_COL.changed, 1, 3).setValues([[new Date(), 'Admin', st.adminChanges + 1]]);
  });
  return adminLoad();
}

// Takes someone off a workshop's staff: their PIN stops working at once.
function adminRemoveWorkshopStaff(id) {
  ensureSchema_();
  var s = readWorkshopStaff_().filter(function (x) { return x.id === clean_(id, 20); })[0];
  if (!s) throw new Error('They\'re not on the staff any more. Reload.');
  withLock_(function () { getDb_().getSheetByName(TABS.workshopStaff.name).getRange(s.row, STAFF_COL.removed).setValue(new Date()); });
  return adminLoad();
}

// A workshop staff member changes their own PIN, signed in on Staff while its check-in is open (|Q1193 (a)). No invitation
// is sent: they chose it. A PIN in use counts as a wrong try, as at sign-in, so it can't be used to find others' PINs.
function staffChangePin_(req) {
  ensureSchema_();
  var ev = findEventByCode_(req.code);
  if (!ev) throw new Error('We couldn\'t find that event. Reload the screen.');
  requireNotLocked_(SIGNIN_SCOPE);
  if (checkinWindow_(ev).status !== 'open') throw new Error('Your PIN can be changed while check-in is open.');
  var st = workshopStaffFor_(ev, req.staffCode);
  if (!st) throw new Error('Sign in again with your PIN, then change it.');
  var pin = typedPin_(req.newPin, st.id);
  if (!pin) noteWrongCode_(SIGNIN_SCOPE, 'Pick a different PIN.');
  if (pin !== st.pin) withLock_(function () {
    var sheet = getDb_().getSheetByName(TABS.workshopStaff.name);
    sheet.getRange(st.row, STAFF_COL.pin).setNumberFormat('@').setValue(pin);
    sheet.getRange(st.row, STAFF_COL.changed, 1, 2).setValues([[new Date(), 'Themselves']]);
  });
  logSignIn_('Workshop staff: PIN changed', st.name + ' (' + st.role + ')', ev, req.kiosk === true ? 'iPad' : 'Phone or computer');
  return { changed: true };
}
