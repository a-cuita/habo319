/**
 * Signing in to the Bale Gardener Class (S12-P3, round 1), the Litter Class's
 * way: a signed-in phone keeps a secret, and the Devices tab keeps only its
 * fingerprint, so the Sheet never holds anything that signs a phone in.
 *
 * A phone signs in two ways:
 *  - by the link at the end of a workshop's after survey (?pass=, the survey's
 *    own link), read from the check-in Sheet's Survey Links tab: once that
 *    survey is answered, the link opens the Bale Class (|Q1137);
 *  - on another phone, by email, and a code sent to it (10 minutes, 5 an hour).
 *
 * The after survey is the gate: an email signs in only if it's an admin's
 * (Settings, Admin emails), already has an account, or has an answered after
 * survey. Each gardener sees and changes only their own gardens and their own
 * plans; the book's templates are everyone's. Gardens and plans from before
 * sign-in (no Owner yet) go to the first admin who signs in, so they stay open
 * to them.
 */

var CODE_MINUTES = 10;
var MAX_CODES_AN_HOUR = 5;
var MAX_CODE_FAILURES = 5;   // wrong codes, then 15 minutes' wait
var SETTING_ADMINS = 'Admin emails';
var SETTING_FROM = 'Emails from';
var SETTING_OPEN = 'Open to people who didn\'t come to a workshop';
var SETTING_CHECKIN = 'Check-in Sheet';
var AFTER_SURVEY = 'After';

// What a request may do without being signed in.
var OPEN_ACTIONS = { signInStart: true, signInCode: true, passIn: true, signOut: true, sayings: true };

// The account signed in for this request (dispatch_ sets it), with what it owns, worked out once.
var me_ = null;

/* ── Called from the page ── */

// The link at the end of the after survey: signs this phone in to the account for the survey's email.
function passIn_(req) {
  var pass = String(req.pass || '').trim();
  var wrong = 'That link isn\'t one HABO Bale Gardener knows. Use the link in your email, or sign in with your email.';
  if (!/^[0-9a-f]{32}$/i.test(pass)) throw new Error(wrong);
  // Any of a workshop's surveys, answered, opens it (|Q1192 (a)): the after survey, the follow-up or the 90-day one.
  var link = surveyLinks_().filter(function (r) { return r.Link === pass; })[0];
  if (!link) throw new Error(wrong);
  if (!link.Answered) throw new Error('Send your workshop survey first. Its link is in your email.');
  var email = String(link.Email || '').trim().toLowerCase();
  if (!validEmail_(email)) throw new Error('Your check-in has no email, which HABO Bale Gardener needs. Ask HABO to add it.');
  var account = accountByEmail_(email);
  if (account && account.Removed) throw closed_();
  // An account made before the workshop (an admin's, say) gets its workshop check-in now, for its follow-up survey (round 2).
  var checkin = String(link['Check-in ID'] || '').trim();
  if (account && checkin && !String(account['Check-in ID'] || '').trim()) {
    put_('accounts', { 'Check-in ID': checkin }, account._row);
    account['Check-in ID'] = checkin;
  }
  return signedIn_(account || newAccount_(email, link.Name, cameBy_(link), link['Check-in ID']), 'Survey link');
}

// On another phone: the email typed. A code is sent to it, if it may sign in.
function signInStart_(req) {
  var email = emailOf_(req.email);
  var may = mayEnter_(email);
  if (!may) throw notYet_();
  if (!setting_(SETTING_FROM)) throw new Error('Codes can\'t be sent yet: the Bale Gardener Class Sheet\'s Settings tab has no Emails from.');
  var first = may.account ? String(may.account['First name'] || '') : may.survey ? String(may.survey.Name || '').split(' ')[0] : '';
  return sendCode_(email, first);
}

// The code from the email, typed in: signs this phone in, making the account the first time.
function signInCode_(req) {
  var email = emailOf_(req.email);
  checkCode_(email, req.code);
  var may = mayEnter_(email);
  if (!may) throw notYet_();
  var account = may.account || (may.admin ? newAccount_(email, '', 'Admin', '')
    : may.survey ? newAccount_(email, may.survey.Name, cameBy_(may.survey), may.survey['Check-in ID'])
    : newAccount_(email, '', 'Open sign-up', ''));
  return signedIn_(account, 'Code by email');
}

// Signs this phone out: its secret is no good after this.
function signOut_(req) {
  var found = req.token ? deviceAccount_(req.token) : null;
  if (found) put_('devices', { Ended: now_() }, found.device._row);
  return { signedOut: true };
}

function closed_() {
  return new Error('This email\'s HABO Bale Gardener account is closed. Ask HABO if it should be opened again.');
}

function notYet_() {
  return new Error('The HABO Bale Gardener web app is only available after attending a Bale Gardening Workshop and completing its survey.');
}

/* ── Accounts ── */

// Whether an email may sign in, and why: { admin, account, survey }, or null. A closed account may not.
function mayEnter_(email) {
  var account = accountByEmail_(email), admin = admins_().indexOf(email) !== -1;
  if (account && account.Removed) throw closed_();
  // Any of a workshop's surveys, answered (|Q1192 (a)); or anyone at all, while Settings says it's open to people who didn't come.
  var survey = account || admin ? null : surveyLinks_().filter(function (r) {
    return r.Answered && String(r.Email || '').trim().toLowerCase() === email;
  })[0] || null;
  var open = !account && !admin && !survey && /^(yes|y|on|true|1)$/i.test(setting_(SETTING_OPEN));
  return account || admin || survey || open ? { admin: admin, account: account, survey: survey, open: open } : null;
}

// How an account came: by the after survey, or a later one.
function cameBy_(link) {
  var kind = String(link.Survey || AFTER_SURVEY);
  return kind === AFTER_SURVEY ? 'After survey' : kind + ' survey';
}

// The account for an email, open or closed (a date in Removed).
function accountByEmail_(email) {
  return rows_('accounts').filter(function (r) { return String(r.Email).trim().toLowerCase() === email; })[0] || null;
}

function newAccount_(email, name, how, checkin) {
  var parts = String(name || '').trim().split(/\s+/);
  var a = { 'Account ID': newId_('A'), Email: email, 'First name': parts.shift() || '', 'Last name': parts.join(' '), 'Came by': how,
    'Check-in ID': String(checkin || ''), Created: now_(), Removed: '' };
  a._row = put_('accounts', a);
  return a;
}

// The admins' emails. Admin emails left blank, as it was the first time (Google hadn't yet let the script read its
// owner's address), is filled in with the owner's as soon as it can be (round 2, from |M1910).
function admins_() {
  var v = setting_(SETTING_ADMINS);
  if (!v) {
    var owner = ownerEmail_(), hit = rows_('settings').filter(function (r) { return String(r.Setting) === SETTING_ADMINS; })[0];
    if (owner && hit) { put_('settings', { Value: owner }, hit._row); v = owner; }
  }
  return v.toLowerCase().split(/[\s,;]+/).filter(Boolean);
}

// The phone is signed in: a new secret for it, and the page's first load. An admin's first sign-in takes
// the gardens and plans made before sign-in came.
function signedIn_(account, how) {
  setMe_(account);
  if (admins_().indexOf(String(account.Email).toLowerCase()) !== -1) claim_();
  return { token: newDevice_(account['Account ID'], how), data: load_() };
}

function claim_() {
  var id = me_.id, took = false;
  rows_('gardens').forEach(function (g) { if (!String(g.Owner || '').trim()) { put_('gardens', { Owner: id }, g._row); took = true; } });
  rows_('plans').forEach(function (p) { if (!template_(p) && !String(p.Owner || '').trim()) { put_('plans', { Owner: id }, p._row); took = true; } });
  if (took) setMe_(me_.account);
}

// Who's signed in, for this request.
function setMe_(account) {
  me_ = { id: String(account['Account ID']), account: account, gardens: null, bales: null };
}

// What the page shows of who's signed in: "Pat S.", or the email.
function meOut_() {
  var a = me_.account, first = String(a['First name'] || '').trim(), last = String(a['Last name'] || '').trim();
  return { label: first ? first + (last ? ' ' + last.charAt(0) + '.' : '') : String(a.Email), email: String(a.Email),
    first: first, last: last, name: (first + ' ' + last).trim(), tourSeen: !!String(a['Tour seen'] || '').trim(),
    admin: admins_().indexOf(String(a.Email).toLowerCase()) !== -1 };
}

// Change my details (your bar's panel, as the Litter Class's, |C1467): first and last name.
function meSave_(req) {
  var first = text_(req.first, 60, 'Your first name'), last = text_(req.last, 60, 'Your last name');
  if (!first) throw new Error('Give your first name.');
  put_('accounts', { 'First name': first, 'Last name': last }, me_.account._row);
  me_.account['First name'] = first;
  me_.account['Last name'] = last;
  return { me: meOut_() };
}

// The first-open tour, finished or skipped (|C1466): it isn't shown again on its own; Take the tour again shows it.
function tourDone_() {
  if (!String(me_.account['Tour seen'] || '').trim()) {
    put_('accounts', { 'Tour seen': now_() }, me_.account._row);
    me_.account['Tour seen'] = now_();
  }
  return { me: meOut_() };
}

/* ── What the account owns ── */

function myGardens_() {
  if (!me_.gardens) {
    me_.gardens = {};
    rows_('gardens').forEach(function (g) { if (String(g.Owner) === me_.id) me_.gardens[String(g['Garden ID'])] = true; });
  }
  return me_.gardens;
}

function myBales_() {
  if (!me_.bales) {
    var gardens = myGardens_();
    me_.bales = {};
    rows_('bales').forEach(function (b) { if (gardens[String(b['Garden ID'])]) me_.bales[String(b['Bale ID'])] = true; });
  }
  return me_.bales;
}

function ownsGarden_(id) { return !!myGardens_()[String(id)]; }
function ownsBale_(id) { return !!myBales_()[String(id)]; }
// A template is everyone's: the book's two, and compost's, kept as a Pile template (S12-P19) so the app before
// compost (version 2, on the same Sheet) doesn't list it.
function template_(p) { return p.Kind === 'Template' || p.Kind === 'Pile template'; }
function ownsPlan_(p) { return template_(p) || String(p.Owner) === me_.id; }

// A row of a tab, by what it belongs to: a garden, a bale, or a plan.
function ownsRow_(key, r) {
  if (r['Bale ID'] !== undefined && key !== 'notes') return ownsBale_(r['Bale ID']);
  if (r['Garden ID'] !== undefined) return ownsGarden_(r['Garden ID']);
  if (r['Plan ID'] !== undefined) {
    var p = find_('plans', 'Plan ID', r['Plan ID']);
    return !!p && !template_(p) && ownsPlan_(p);
  }
  return false;
}

/* ── Signed-in phones ── */

function newDevice_(accountId, how) {
  var secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  put_('devices', { 'Device ID': newId_('D'), 'Account ID': accountId, Fingerprint: digestHex_(secret), 'Signed in': now_(), 'Last used': now_(),
    How: how, Ended: '' });
  return secret;
}

// The device row and the open account a phone's secret is signed in to, or null.
function deviceAccount_(token) {
  var print = digestHex_(String(token));
  var device = rows_('devices').filter(function (r) { return r.Fingerprint === print && !String(r.Ended).trim(); })[0];
  if (!device) return null;
  var account = rows_('accounts').filter(function (a) { return String(a['Account ID']) === String(device['Account ID']) && !a.Removed; })[0];
  if (!account) return null;
  // Last used, kept to the hour or so, to save writes.
  if (String(device['Last used']).slice(0, 13) !== now_().slice(0, 13)) put_('devices', { 'Last used': now_() }, device._row);
  return { device: device, account: account };
}

function requireAccount_(token) {
  var found = token ? deviceAccount_(token) : null;
  if (!found) throw coded_('signed-out', 'This phone isn\'t signed in anymore. Sign in again.');
  setMe_(found.account);
}

/* ── Codes by email ── */

// Emails a new code, at most 5 an hour. The code is kept only as a fingerprint, for 10 minutes.
function sendCode_(email, first) {
  var cache = CacheService.getScriptCache();
  var sendsKey = 'code-sends:' + email, hourAgo = Date.now() - 3600 * 1000;
  var sends = JSON.parse(cache.get(sendsKey) || '[]').filter(function (t) { return t > hourAgo; });
  if (sends.length >= MAX_CODES_AN_HOUR) throw new Error('We\'ve sent ' + MAX_CODES_AN_HOUR + ' codes in the last hour. Use the newest one, or try again later.');
  var code = newCode_(), hi = first ? 'Hi ' + first + ',' : 'Hi,';
  var plain = hi + '\n\nYour code is ' + code + '. Type it on HABO Bale Gardener to sign in. It works for ' + CODE_MINUTES + ' minutes.\n\n' +
    'If you didn\'t ask for it, you can ignore this email: no one can use it without the code.\n\nHelp A Brother Out Foundation';
  var html = '<p>' + htmlEscape_(hi) + '</p><p>Your code is <b style="font-size:20px;letter-spacing:2px">' + code + '</b>. ' +
    'Type it on HABO Bale Gardener to sign in. It works for ' + CODE_MINUTES + ' minutes.</p>' +
    '<p>If you didn\'t ask for it, you can ignore this email: no one can use it without the code.</p><p>Help A Brother Out Foundation</p>';
  var sent = sendMail_(email, code + ' is your HABO Bale Gardener code', plain, html);
  // Google can allow the Sheet but not email (|M1910): then it says what to allow, not "try again".
  if (!sent.ok && sent.notAllowed) throw new Error('The code couldn\'t be sent: Google hasn\'t let HABO Bale Gardener send email yet. ' +
    'HABO\'s admin opens HABO Bale Gardener\'s link, signed in to HABO\'s Google account, and allows everything Google asks, with Select all.');
  if (!sent.ok) throw new Error('The code couldn\'t be sent just now (' + sent.why + '). Please try again in a few minutes.');
  cache.put('code:' + email, digestHex_(code), CODE_MINUTES * 60);
  sends.push(Date.now());
  cache.put(sendsKey, JSON.stringify(sends), 3600);
  return { sentTo: maskEmail_(email), minutes: CODE_MINUTES };
}

// Checks a typed code; it works once. Five wrong codes lock it for 15 minutes.
function checkCode_(email, typed) {
  var cache = CacheService.getScriptCache(), failsKey = 'code-fails:' + email;
  var fails = Number(cache.get(failsKey) || 0);
  if (fails >= MAX_CODE_FAILURES) throw new Error('Too many wrong codes. Try again in 15 minutes.');
  var code = String(typed || '').replace(/\D/g, ''), want = cache.get('code:' + email);
  if (!want) throw coded_('code-expired', 'That code has run out. Press Send a new code.');
  if (code.length !== 6 || digestHex_(code) !== want) {
    cache.put(failsKey, String(fails + 1), 15 * 60);
    throw new Error('That code isn\'t right. Check the email and try again.');
  }
  cache.remove('code:' + email);
  cache.remove(failsKey);
}

// Six digits, from a random id rather than Math.random.
function newCode_() {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid());
  var n = ((bytes[0] & 0xff) * 65536 + (bytes[1] & 0xff) * 256 + (bytes[2] & 0xff)) % 1000000;
  return ('00000' + n).slice(-6);
}

function maskEmail_(email) {
  var at = email.indexOf('@');
  return email.charAt(0) + '•••' + email.slice(at);
}

/* ── Email, from HABO's address ── */

// Sends one email through Gmail as the script's owner, from Settings' Emails from, which has to be one of
// the owner's Gmail "Send mail as" addresses (as the Litter Class's codes are): { ok } or { ok: false, why }.
function sendMail_(to, subject, plain, html) {
  try {
    Gmail.Users.Messages.send({ raw: mimeMessage_(setting_(SETTING_FROM), to, subject, plain, html) }, 'me');
    return { ok: true };
  } catch (e) {
    console.error(e);
    var why = String((e && e.message) || e).replace(/^.*?failed with error:\s*/, '');
    return { ok: false, why: why, notAllowed: /insufficient|permission|not authori[sz]ed|scope|authorization is required/i.test(why) };
  }
}

function mimeMessage_(from, to, subject, plain, html) {
  var b = 'habo' + Utilities.getUuid().replace(/-/g, '');
  var word = function (s) { return '=?UTF-8?B?' + Utilities.base64Encode(s, Utilities.Charset.UTF_8) + '?='; };
  var b64 = function (s) { return Utilities.base64Encode(s, Utilities.Charset.UTF_8).replace(/(.{76})/g, '$1\r\n'); };
  var mime = ['From: ' + word('Help A Brother Out Foundation') + ' <' + from + '>', 'To: ' + to, 'Subject: ' + word(subject),
    'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="' + b + '"', '',
    '--' + b, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(plain),
    '--' + b, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(html),
    '--' + b + '--', ''].join('\r\n');
  return Utilities.base64EncodeWebSafe(mime);
}

function htmlEscape_(s) {
  return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}

/* ── The check-in Sheet's survey links ── */

// Every row of a tab of the check-in Sheet, keyed by its header, as the Sheet shows it. Read only.
function checkinRows_(book, name) {
  var sh = book.getSheetByName(name);
  if (!sh) return [];
  var values = sh.getDataRange().getDisplayValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  return values.slice(1).map(function (row) {
    var o = {};
    head.forEach(function (h, j) { o[h] = String(row[j] == null ? '' : row[j]).trim(); });
    return o;
  });
}

function surveyLinks_() {
  var id = setting_(SETTING_CHECKIN) || DEFAULT_CHECKIN;
  var m = /\/d\/([A-Za-z0-9_-]{20,})/.exec(id);
  if (m) id = m[1];
  var book;
  try {
    book = SpreadsheetApp.openById(id);
  } catch (e) {
    console.error(e);
    throw new Error('HABO Bale Gardener can\'t read the check-in Sheet just now. Please try again in a few minutes.');
  }
  return checkinRows_(book, 'Survey Links');
}

// The follow-up survey, two weeks after a gardener's first planting, or the 90-day one: HABO Invoicing makes its link in
// the check-in Sheet when it's due and emails it (|Q1129, |Q1135). Until it's answered, the Bale Class shows it too, the
// next time the gardener signs on: the same link, answered once, wherever it's opened first. Only for gardeners who came
// by a workshop; looked up at most every five minutes, so the page stays quick, and never in the way if the Sheet can't be read.
var LATER_SURVEYS = ['Follow-up', '90-day'];
function surveyDue_() {
  var a = me_.account, email = String(a.Email || '').trim().toLowerCase();
  if (!email || (!String(a['Check-in ID'] || '').trim() && !/ survey$/.test(String(a['Came by'] || '')))) return null;
  var cache = CacheService.getScriptCache(), key = 'survey-due:' + me_.id, hit = cache.get(key);
  if (hit) return hit === 'none' ? null : JSON.parse(hit);
  var out = null;
  try {
    var book = checkinBook_();
    var link = checkinRows_(book, 'Survey Links').filter(function (r) {
      return LATER_SURVEYS.indexOf(r.Survey) !== -1 && !r.Answered && r.Email.toLowerCase() === email && /^[0-9a-f]{32}$/.test(r.Link);
    })[0];
    if (link) {
      var settings = {};
      checkinRows_(book, 'Settings').forEach(function (r) { settings[r.Setting] = r.Value; });
      var pages = String(settings['Workshop pages link'] || '').trim();
      var site = String(settings['Public site URL'] || 'https://a-cuita.github.io/habo319/').replace(/\/?$/, '/');
      out = { kind: link.Survey, url: pages ? pages + (pages.indexOf('?') === -1 ? '?' : '&') + 's=' + link.Link : site + 'survey/?s=' + link.Link };
    }
  } catch (e) {
    console.error(e);
    return null;
  }
  cache.put(key, out ? JSON.stringify(out) : 'none', 300);
  return out;
}

/* ── Small helpers ── */

function setting_(name) {
  var hit = rows_('settings').filter(function (r) { return String(r.Setting) === name; })[0];
  return hit ? String(hit.Value == null ? '' : hit.Value).trim() : '';
}

// The script owner's email: the first admin, set once when the Settings tab gets Admin emails.
function ownerEmail_() {
  try { return String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { return ''; }
}

function validEmail_(s) {
  return s.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function emailOf_(v) {
  var s = String(v == null ? '' : v).trim().toLowerCase();
  if (!validEmail_(s)) throw new Error('Type your email address.');
  return s;
}

// The whole SHA-256 of a text, as hex: how a phone's secret and a code are kept.
function digestHex_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

// An error the page can tell apart, like a sign-in that's no longer good.
function coded_(code, message) {
  var e = new Error(message);
  e.code = code;
  return e;
}


/* ── The garden the tour shows (|Q1190 (a)) ── */

// Shown in the tour, Yes, in the Gardens tab: the first such garden.
function tourGarden_() {
  return rows_('gardens').filter(function (g) { return /^(yes|y|true|✓|1)$/i.test(String(g['Shown in the tour'] == null ? '' : g['Shown in the tour']).trim()); })[0] || null;
}

// That garden, for anyone signed in to look at and not change: everything its page shows, as its owner sees it, and nothing
// of the owner's other gardens. No action changes it for anyone but its owner, as before.
function tourLoad_() {
  var g = tourGarden_(), owner = g && find_('accounts', 'Account ID', g.Owner);
  if (!g || !owner) return { garden: null };
  var me = me_, d;
  setMe_(owner);
  try { d = load_(); } finally { me_ = me; }
  var gid = String(g['Garden ID']);
  var bales = {};
  d.gardens = d.gardens.filter(function (x) { return String(x.id) === gid; });
  d.bales = d.bales.filter(function (b) { if (String(b.garden) === gid) { bales[b.id] = true; return true; } return false; });
  var inBale = function (r) { return !!bales[r.bale]; };
  d.log = d.log.filter(inBale); d.plantings = d.plantings.filter(inBale); d.steps = d.steps.filter(inBale);
  d.notes = d.notes.filter(function (n) { return String(n.garden) === gid; });
  d.greenhouse = d.greenhouse.filter(function (x) { return String(x.garden) === gid; });
  var used = {};
  d.bales.forEach(function (b) { if (b.plan) used[b.plan] = true; });
  d.plans = d.plans.filter(function (p) { return p.kind === 'Template' || used[p.id]; });
  var first = String(owner['First name'] || '').trim();
  d.me = meOut_();
  d.survey = null;
  d.viewing = { garden: gid, name: String(g.Name), whose: first ? first + '\'s' : 'HABO\'s' };
  return d;
}
