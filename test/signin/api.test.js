// The volunteer check-in's backend (backend/) in the stand-in (test/signin/gas.js), for S12-P3's
// round 1: workshops (an event whose name says Workshop), registering, email-or-phone first at
// check-in, a workshop's registration tied to its check-in, the after survey, and the workshop's
// card on the iPad. The clock is Wednesday, Dec 23, 2026, 10:15 AM in Montgomery.
// Run: node test/signin/api.test.js
const { load } = require('./gas');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + '  → ' + JSON.stringify(got)); } };
const NOW = Date.parse('2026-12-23T16:15:00Z');
const g = load({ now: NOW });
const tab = n => g.__tab(n);
const rows = n => tab(n).data.slice(1).filter(r => r.some(v => v !== '' && v != null));
const col = (n, name) => tab(n).data[0].indexOf(name);
const cell = (n, r, name) => r[col(n, name)];
const err = res => res.success ? '' : res.error;

// The Sheet set up, as the health check does.
check('health sets up the Sheet', g.__post('health').success, g.__errors);
['Registrations', 'Survey Questions', 'Survey Links', 'Survey Answers'].forEach(n => check('tab ' + n + ' made', !!tab(n), Object.keys(g.__book.sheets)));
const qOf = k => rows('Survey Questions').filter(r => r[0] === k);
check('the after survey\'s draft questions are there, six of them', qOf('After').length === 6, rows('Survey Questions').map(r => r[1]));
check('round 2: the follow-up and no-planting surveys\' drafts are there, six each', qOf('Follow-up').length === 6 && qOf('90-day').length === 6 &&
  qOf('Follow-up')[0][1] === 'F1' && qOf('90-day')[4][1] === 'N5' && /kept you from planting/.test(qOf('90-day')[4][2]), rows('Survey Questions').map(r => r[1]));
check('round 2: Settings has the two surveys\' days, 14 and 90', rows('Settings').some(r => r[0] === 'Follow-up survey (days after first planting)' && String(r[1]) === '14') &&
  rows('Settings').some(r => r[0] === 'No-planting survey (days after the workshop)' && String(r[1]) === '90'), rows('Settings').map(r => r[0]));
{ // A round-1 Sheet: only the after survey's questions. The later ones are added once, and only once.
  const qs = g.__book.getSheetByName('Survey Questions');
  qs.data = qs.data.filter((r, i) => i === 0 || r[0] === 'After');
  delete g.__cache['schema-ok:' + g.schemaFingerprint_()];
  g.__book.getSheetByName('Settings').data = g.__book.getSheetByName('Settings').data.filter(r => !/^(Follow-up|No-planting) survey/.test(r[0]));
  g.settingsMemo_ = null;
  g.__post('health');
  delete g.__cache['schema-ok:' + g.schemaFingerprint_()];
  g.__post('health');
  check('round 2: a round-1 Sheet gets the later questions once', qOf('After').length === 6 && qOf('Follow-up').length === 6 && qOf('90-day').length === 6, rows('Survey Questions').map(r => r[1]));
}
check('Banner Cards has an Event ID column', tab('Banner Cards').data[0][11] === 'Event ID', tab('Banner Cards').data[0]);
check('Settings has the Workshop pages link, the check-in\'s dev link', rows('Settings').some(r => r[0] === 'Workshop pages link' && /script\.google\.com\/macros\/s\/.+\/dev$/.test(r[1])), rows('Settings').map(r => r[0]));
check('Settings has the Bale Class link', rows('Settings').some(r => r[0] === 'Bale Class link' && /script\.google\.com\/macros\/s\/.+\/dev$/.test(r[1])), rows('Settings').map(r => r[0]));

// Events, as the admin modal saves them.
const save = ev => g.adminSaveEvent(Object.assign({ start: '10:00', end: '12:00', location: 'Trinity Presbyterian Church' }, ev));
const saved1 = save({ name: 'Bale Gardening Workshop 1', date: '2026-12-23', description: 'Hands in a bale.' });
check('a workshop is saved', saved1.savedId === 'E001', saved1.savedId);
save({ name: 'Litter cleanup', date: '2026-12-23', start: '09:30', end: '11:30' });
save({ name: 'Bale Gardening Workshop 2', date: '2026-12-30' });
// Hours is a formula in the Sheet; the stand-in doesn't work formulas, so they're typed in.
rows('Events').forEach((r, i) => { tab('Events').data[i + 1][5] = 2; });
const cards = rows('Banner Cards');
check('the workshop gets its own card, Active, tied to it', cards.length === 2 && cards[0][11] === 'E001' && cards[0][3] === true && cards[0][1] === 'Bale Gardening Workshop 1', cards.map(r => [r[0], r[1], r[3], r[11]]));
check('its card says when, where, and to scan to register', /Wednesday, December 23, 10 AM to 12 PM/.test(cards[0][2]) && /Trinity/.test(cards[0][2]) && /Scan to register/.test(cards[0][2]), cards[0][2]);
check('the cleanup gets no card', !cards.some(r => r[11] === 'E002'), cards.map(r => r[11]));
save({ id: 'E001', name: 'Bale Gardening Workshop 1', date: '2026-12-23', description: 'Hands in a bale.' });
check('saving a workshop again makes no second card', rows('Banner Cards').filter(r => r[11] === 'E001').length === 1, rows('Banner Cards').map(r => r[11]));
const codeOf = id => rows('Events').find(r => r[0] === id)[7];

// Registering.
const info = g.__post('workshopInfo', { w: 'e001' });
check('workshopInfo: the workshop, open to register (any case in the link)', info.success && info.data.name === 'Bale Gardening Workshop 1' && info.data.open === true && info.data.location === 'Trinity Presbyterian Church', info);
check('workshopInfo: a non-workshop isn\'t found', /couldn't find that workshop/.test(err(g.__post('workshopInfo', { w: 'E002' }))), g.__post('workshopInfo', { w: 'E002' }));
const pat = { w: 'E001', firstName: 'Pat', lastName: 'Sample', email: 'Pat.Sample@example.org', phone: '', zip: '36104' };
check('register: a ZIP is needed', /5-digit ZIP/.test(err(g.__post('register', Object.assign({}, pat, { zip: '361' })))), '');
const r1 = g.__post('register', pat);
check('register: Pat is registered', r1.success && r1.data.already === false && r1.data.first === 'Pat' && r1.data.emailed === true, r1);
const reg1 = rows('Registrations')[0];
check('register: the row has the event, name, email (lowercase), ZIP, and Online', reg1[0] === 'R001' && reg1[2] === 'E001' && reg1[4] === 'Pat' && reg1[6] === 'pat.sample@example.org' && reg1[8] === '36104' && reg1[9] === 'Online', reg1);
check('register: again is harmless', g.__post('register', pat).data.already === true && rows('Registrations').length === 1, rows('Registrations').length);
check('register: a family member on the same email is their own registration',
  g.__post('register', Object.assign({}, pat, { firstName: 'Jo', zip: '36104-1234' })).data.already === false && rows('Registrations')[1][8] === '36104', rows('Registrations').map(r => r[4] + ' ' + r[8]));
check('register: through google.script.run too', g.__run('register', Object.assign({}, pat, { firstName: 'Lee', w: 'E003' })).success, '');
g.__cache['registrations:E003'] = '100';
check('register: a flood of registrations is turned away', /a lot of registrations/.test(err(g.__post('register', Object.assign({}, pat, { firstName: 'Max', w: 'E003' })))), '');

// Email or phone first, at check-in.
const look = (code, contact) => g.__post('checkinLookup', { code, contact });
check('lookup: an email that isn\'t complete is refused', /incomplete/.test(err(look(codeOf('E001'), 'pat@'))), '');
const found = look(codeOf('E001'), 'PAT.SAMPLE@example.org');
check('lookup: Pat and Jo, by first name and initial, with their registrations', found.success && found.data.workshop === true &&
  JSON.stringify(found.data.matches) === JSON.stringify([{ ref: 'R:R001', label: 'Pat S.', registered: true }, { ref: 'R:R002', label: 'Jo S.', registered: true }]), found);
check('lookup: nothing more about them than that', !/Sample|36104|example/.test(JSON.stringify(found.data)), found.data);
check('lookup: an email no one has gives no one', look(codeOf('E001'), 'new.person@example.org').data.matches.length === 0, '');
check('lookup: an event not open for check-in can\'t be looked in', /isn't open yet/.test(err(look(codeOf('E003'), 'pat.sample@example.org'))), '');

// Pat taps "Pat S." and checks in.
const pin = (code, extra) => g.__post('checkIn', Object.assign({ code, method: 'kiosk', decisions: {} }, extra));
check('check-in: a reference with someone else\'s email is refused', /type your email or phone again/.test(err(pin(codeOf('E001'), { ref: 'R:R001', contact: 'other@example.org' }))), '');
const c1 = pin(codeOf('E001'), { ref: 'R:R001', contact: 'pat.sample@example.org' });
check('check-in: Pat, by tapping', c1.success && c1.data.firstName === 'Pat' && c1.data.already === false && c1.data.workshop === true && c1.data.emailed === true, c1);
const ci1 = rows('Check-ins')[0];
check('check-in: the row has Pat\'s name and email from the registration', ci1[0] === 'C001' && ci1[2] === 'E001' && ci1[5] === 'Pat Sample' && ci1[6] === 'pat.sample@example.org', ci1);
check('check-in: Pat\'s registration is tied to the check-in', rows('Registrations')[0][10] === 'V001' && rows('Registrations')[0][11] === 'C001', rows('Registrations')[0]);
const link1 = rows('Survey Links')[0];
check('check-in: Pat gets an after survey link', /^[0-9a-f]{32}$/.test(link1[0]) && link1[2] === 'After' && link1[3] === 'E001' && link1[5] === 'C001' && link1[7] === 'Pat Sample' && link1[8] === 'pat.sample@example.org' && link1[9] === '', link1);
check('check-in: again makes no second link', pin(codeOf('E001'), { ref: 'R:R001', contact: 'pat.sample@example.org' }).data.already === true && rows('Survey Links').length === 1, rows('Survey Links').length);

// A walk-in at the workshop, who types their name.
const walk = { firstName: 'Deb', lastName: 'Walker', email: 'deb.walker@example.org', phone: '' };
check('walk-in: a ZIP is needed to register at the table', /5-digit ZIP/.test(err(pin(codeOf('E001'), walk))) && rows('Check-ins').length === 1, rows('Check-ins').length);
const c2 = pin(codeOf('E001'), Object.assign({ zip: '36116' }, walk));
const reg3 = rows('Registrations').find(r => r[4] === 'Deb');
check('walk-in: checked in, and registered at the table with the check-in', c2.success && reg3 && reg3[9] === 'At the table' && reg3[8] === '36116' && reg3[11] === 'C002', reg3);
check('walk-in: gets their after survey link too', rows('Survey Links').length === 2 && rows('Survey Links')[1][5] === 'C002', rows('Survey Links').length);

// A returning volunteer at the cleanup: found by phone, not a workshop.
pin(codeOf('E002'), { firstName: 'Ron', lastName: 'Neighbor', email: '', phone: '334-555-0101' });
const ron = look(codeOf('E002'), '(334) 555-0101');
check('lookup: a volunteer who\'s been before, by phone', JSON.stringify(ron.data) === JSON.stringify({ matches: [{ ref: 'V:V003', label: 'Ron N.', registered: false }], workshop: false }), ron.data);
check('check-in: Ron by tapping, at the cleanup', pin(codeOf('E002'), { ref: 'V:V003', contact: '3345550101' }).data.already === true, '');
check('the cleanup makes no registration or survey link', rows('Registrations').every(r => r[2] !== 'E002') && rows('Survey Links').every(r => r[3] !== 'E002'), '');

// Ron at the workshop: found as a volunteer, not registered, so he gives a ZIP.
const ronW = look(codeOf('E001'), '334 555 0101');
check('lookup at the workshop: Ron, not registered', ronW.data.matches.length === 1 && ronW.data.matches[0].registered === false, ronW.data);
check('check-in: Ron by tapping needs a ZIP at the workshop', /5-digit ZIP/.test(err(pin(codeOf('E001'), { ref: 'V:V003', contact: '3345550101' }))), '');
check('check-in: Ron with a ZIP is registered at the table', pin(codeOf('E001'), { ref: 'V:V003', contact: '3345550101', zip: '36105' }).success &&
  rows('Registrations').some(r => r[4] === 'Ron' && r[9] === 'At the table' && r[2] === 'E001'), rows('Registrations').map(r => r[4] + ' ' + r[2] + ' ' + r[9]));

// The people at an event (Dec 24, Jeremy), and the roll (|C1467). Round 4, merged (Dec 25): Host, Co-host, Workshop leader and
// Workshop assistant are four choices of one thing, a person's role at an event; each person has one PIN, with an Admin tick.
const errOf = f => { try { f(); return ''; } catch (e) { return e.message; } };
const personRow = id => rows('People').find(r => r[0] === id);
const pinOf = id => String(personRow(id)[16]);
const savePerson = (id, extra) => { const p = g.adminLoad().people.find(x => x.id === id);
  return g.adminSavePerson(Object.assign({ id: p.id, name: p.name, title: p.title, bio: p.bio, email: p.email, phone: p.phone, isPublic: p.isPublic, active: p.active, isAdmin: p.isAdmin }, extra)); };
const saveEv = (id, extra) => { const e = g.adminLoad().events.find(x => x.id === id);
  return g.adminSaveEvent(Object.assign({ id: e.id, name: e.name, date: e.date, start: e.start, end: e.end, location: e.location, description: e.description,
    people: e.people, waiverIds: e.waiverIds, hostsOnConfirmation: e.hostsOnConfirmation, hostsInBanner: e.hostsInBanner, qrOnIpad: e.qrOnIpad, staffCode: e.staffCode }, extra)); };
let adm = g.adminSavePerson({ name: 'Lena Leader', email: 'Lena.Leader@example.org', active: true });
const lena = adm.people.find(x => x.name === 'Lena Leader');
adm = g.adminSavePerson({ name: 'Andy Assistant', email: 'andy@example.org', active: true });
const andy = adm.people.find(x => x.name === 'Andy Assistant');
const sam = g.adminSavePerson({ name: 'Sam Host', email: 'sam.host@example.org', active: true }).people.find(x => x.name === 'Sam Host');
check('merged: People has one PIN column (at the end) and an Admin tick, with column 12 a copy of admins\' PINs for the live iPads; no PIN until someone has a role, or one is typed', rows('People')[0] !== undefined && !lena.hasPin && !lena.isAdmin &&
  JSON.stringify(g.__tab('People').data[0].slice(11, 17)) === JSON.stringify(['Admin PIN (a copy, for the live iPads)', 'Admin', 'PIN changed', 'PIN changed by', 'PIN changes by admin', 'PIN']), g.__tab('People').data[0]);
adm = saveEv('E001', { people: [{ id: lena.id, role: 'Workshop leader' }, { id: andy.id, role: 'Workshop assistant' }] });
const e1 = adm.events.find(e => e.id === 'E001');
check('merged: on the workshop, one list: Lena, Workshop leader, and Andy, Workshop assistant, in its Workshop staff cell', JSON.stringify(e1.people) === JSON.stringify([{ id: lena.id, role: 'Workshop leader' }, { id: andy.id, role: 'Workshop assistant' }]) &&
  rows('Events').find(r => r[0] === 'E001')[18] === 'Lena Leader (' + lena.id + '): Workshop leader; Andy Assistant (' + andy.id + '): Workshop assistant', [e1.people, rows('Events').find(r => r[0] === 'E001')[18]]);
lena.pin = pinOf(lena.id); andy.pin = pinOf(andy.id);
check('…given a role, each gets a 6-digit PIN of their own, never sent to the browser', /^\d{6}$/.test(lena.pin) && /^\d{6}$/.test(andy.pin) && lena.pin !== andy.pin &&
  !JSON.stringify(adm).includes(lena.pin), [lena.pin, andy.pin]);
adm = saveEv('E002', { people: [{ id: sam.id, role: 'Host' }, { id: lena.id, role: 'Co-host' }] });
const e2 = adm.events.find(e => e.id === 'E002');
check('merged: on the cleanup, Sam as Host and Lena as Co-host, in its Host and Co-hosts as before', e2.hostId === sam.id && e2.cohostIds.join() === lena.id &&
  rows('Events').find(r => r[0] === 'E002')[11] === 'Sam Host (' + sam.id + ')' && /^\d{6}$/.test(pinOf(sam.id)), e2);
check('…a role from the four', /Host, Co-host, Workshop leader or Workshop assistant/.test(errOf(() => saveEv('E002', { people: [{ id: sam.id, role: 'Boss' }] }))), '');
// Dec 25, your words: "What we just built with the PIN from People and role at an event. that's it." No event staff code.
{ g.__tab('Events').data.find(r => r[0] === 'E002')[14] = '5555';   // one made before Dec 25
  const oldCode = rows('Events').find(r => r[0] === 'E002')[14];
  saveEv('E002', {});
  check('no event staff code: saving keeps an old one in its cell (the live iPads read it) and makes none', String(rows('Events').find(r => r[0] === 'E002')[14]) === String(oldCode), rows('Events').find(r => r[0] === 'E002'));
  // E002, the cleanup, is open now (its check-in window): its old staff code opens nothing.
  check('…and an old staff code opens no Staff screen', oldCode === '5555' && !g.__post('staffSignIn', { code: codeOf('E002'), pin: String(oldCode) }).success, oldCode);
  check('…nor is it taken as a PIN for its Staff screen', /Sign in again with your PIN/.test(err(g.__post('staffHeadcount', { code: codeOf('E002'), staffCode: String(oldCode) }))), oldCode); }
// |Q1209: the PIN made for her works once: signing in with it asks for her own first.
{ const once = g.__post('staffSignIn', { code: codeOf('E001'), pin: lena.pin });
  check('Q1209: Lena\'s first PIN, made for her, works once: signing in with it asks her to pick her own, and opens nothing yet', once.success && once.data.mustChange === true &&
    once.data.admin === false && !once.data.headcount && !once.data.token, once);
  check('…her own can\'t be the one from her email', /not the one from your email/.test(err(g.__post('staffOwnPin', { code: codeOf('E001'), pin: lena.pin, newPin: lena.pin }))), '');
  check('…nor a wrong one-time PIN', /Sign in again with the PIN from your email/.test(err(g.__post('staffOwnPin', { code: codeOf('E001'), pin: '000001', newPin: '864201' }))), '');
  Object.keys(g.__cache).filter(k => /fail|lock|wrong/i.test(k)).forEach(k => delete g.__cache[k]);
  const own = g.__post('staffOwnPin', { code: codeOf('E001'), pin: lena.pin, newPin: '864201' });
  check('…she picks 864201: signed in with it at the workshop, and it\'s hers now (changed by Themselves)', own.success && own.data.role === 'staff' && own.data.title === 'Workshop leader' &&
    pinOf(lena.id) === '864201' && personRow(lena.id)[14] === 'Themselves', own);
  check('…and the one from her email no longer works', !g.__post('staffSignIn', { code: codeOf('E001'), pin: lena.pin }).success, '');
  Object.keys(g.__cache).filter(k => /fail|lock|wrong/i.test(k)).forEach(k => delete g.__cache[k]);
  lena.pin = '864201'; }
const st = g.__post('staffSignIn', { code: codeOf('E001'), pin: lena.pin });
check('Staff, with Lena\'s PIN at the workshop: her name and role there, and the roll, everyone ticked', st.success && st.data.role === 'staff' && st.data.name === 'Lena Leader' &&
  st.data.title === 'Workshop leader' && st.data.headcount.workshop === true && st.data.headcount.people.length === 3 &&
  st.data.headcount.people.every(x => x.present && /^C\d+$/.test(x.id)) && st.data.headcount.absent === 0, st);
const stE2 = g.__post('staffSignIn', { code: codeOf('E002'), pin: lena.pin });
check('merged: her same PIN at the cleanup, where she\'s Co-host: the head count, not a roll', stE2.success && stE2.data.title === 'Co-host' && stE2.data.headcount.workshop !== true, stE2);
check('…her PIN doesn\'t open an event she isn\'t at', !g.__post('staffSignIn', { code: codeOf('E003'), pin: lena.pin }).success, '');
Object.keys(g.__cache).filter(k => /fail|lock|wrong/i.test(k)).forEach(k => delete g.__cache[k]);
saveEv('E003', { people: [{ id: lena.id, role: 'Workshop leader' }] });
check('…at next week\'s too, it works there only once its check-in is open', /works while its check-in is open/.test(err(g.__post('staffSignIn', { code: codeOf('E003'), pin: lena.pin }))), '');
const deb = rows('Check-ins').find(r => r[5] === 'Deb Walker');
const out = g.__post('staffSetPresent', { code: codeOf('E001'), staffCode: lena.pin, checkinId: deb[0], present: false });
const debNow = () => rows('Check-ins').find(r => r[0] === deb[0]);
check('the roll: Lena unticks Deb, who isn\'t there: Present No, Adjusted hours 0, and one not here', out.success && out.data.absent === 1 && debNow()[13] === 'No' && debNow()[11] === 0 &&
  out.data.people.find(x => x.id === deb[0]).present === false, [out, debNow()]);
const debLink = rows('Survey Links').find(r => r[5] === deb[0])[0];
check('Deb, marked not there, can\'t open the after survey (so no HABO Bale Gardener)', /for the people who came to Bale Gardening Workshop 1/.test(err(g.__post('surveyLoad', { s: debLink }))), '');
g.__post('staffSetPresent', { code: codeOf('E001'), staffCode: lena.pin, checkinId: deb[0], present: true });
check('ticked again: as she was, and her survey opens', debNow()[13] === '' && debNow()[11] === '' && g.__post('surveyLoad', { s: debLink }).success, debNow());
check('the roll is for workshops: not a cleanup', /for workshops/.test(err(g.__post('staffSetPresent', { code: codeOf('E002'), staffCode: pinOf(sam.id), checkinId: 'C003', present: false }))), '');
// One PIN per person: typed, or New PIN, on their People form; Change my PIN on Staff.
adm = savePerson(andy.id, { pin: '2468' });
check('PINs: the admin types 2468 for Andy in People: his PIN, changed by Admin, 1 admin change (an invitation)', pinOf(andy.id) === '2468' && personRow(andy.id)[14] === 'Admin' &&
  personRow(andy.id)[15] === 1, personRow(andy.id));
check('…a PIN is 4 to 8 numbers', /4 to 8 numbers/.test(errOf(() => savePerson(andy.id, { pin: '12a' }))), '');
check('…and not someone else\'s', /already in use/.test(errOf(() => savePerson(andy.id, { pin: lena.pin }))), '');
check('…saving his other details keeps his PIN', (savePerson(andy.id, { title: 'Helper' }), pinOf(andy.id) === '2468' && personRow(andy.id)[15] === 1), personRow(andy.id));
savePerson(andy.id, { newPin: true });
const andyNew = pinOf(andy.id);
check('New PIN: a new 6-digit one, 2 admin changes', /^\d{6}$/.test(andyNew) && andyNew !== '2468' && personRow(andy.id)[15] === 2, personRow(andy.id));
check('his old PIN no longer opens Staff; the new one does', !g.__post('staffSignIn', { code: codeOf('E001'), pin: '2468' }).success &&
  g.__post('staffSignIn', { code: codeOf('E001'), pin: andyNew }).success, '');
Object.keys(g.__cache).filter(k => /fail|lock|wrong/i.test(k)).forEach(k => delete g.__cache[k]);
const ch = g.__post('staffChangePin', { code: codeOf('E001'), staffCode: andyNew, newPin: '13579' });
check('Change my PIN: Andy picks 13579; changed by Themselves, admin changes still 2 (no invitation)', ch.success && pinOf(andy.id) === '13579' &&
  personRow(andy.id)[14] === 'Themselves' && personRow(andy.id)[15] === 2, [ch, personRow(andy.id)]);
check('…and it opens Staff', g.__post('staffSignIn', { code: codeOf('E001'), pin: '13579' }).success, '');
check('…only with his PIN as it is now', /Sign in again/.test(err(g.__post('staffChangePin', { code: codeOf('E001'), staffCode: andyNew, newPin: '11223' }))), '');
check('…a PIN in use is refused, as a wrong try', /Pick a different PIN/.test(err(g.__post('staffChangePin', { code: codeOf('E001'), staffCode: '13579', newPin: lena.pin }))) &&
  Object.keys(g.__cache).some(k => /fail/.test(k) && Number(g.__cache[k]) >= 1), Object.keys(g.__cache));
check('…not for next week\'s workshop, whose check-in isn\'t open', /while check-in is open/.test(err(g.__post('staffChangePin', { code: codeOf('E003'), staffCode: lena.pin, newPin: '97531' }))), '');
Object.keys(g.__cache).filter(k => /fail|lock|wrong/i.test(k)).forEach(k => delete g.__cache[k]);
andy.pin = '13579';
// The Admin tick: the same PIN opens the admin tools too.
savePerson(sam.id, { isAdmin: true, pin: '424242' });
const samOnce = g.__post('staffSignIn', { code: codeOf('E002'), pin: '424242' });
check('merged: Sam, Admin ticked, with 424242 you typed: it\'s one-time (|Q1209), so it asks for his own first, an admin\'s', samOnce.success && samOnce.data.mustChange === true && samOnce.data.admin === true && !samOnce.data.token, samOnce);
check('…an admin\'s own PIN is 6 to 8 numbers', /6 to 8 numbers/.test(err(g.__post('staffOwnPin', { code: codeOf('E002'), pin: '424242', newPin: '4242' }))), '');
const samIn = g.__post('staffOwnPin', { code: codeOf('E002'), pin: '424242', newPin: '777999' });
check('…he picks 777999: it opens the admin tools', samIn.success && samIn.data.role === 'admin' && !!samIn.data.token && personRow(sam.id)[12] === 'Yes' && pinOf(sam.id) === '777999', samIn);
check('…and column 12, where the live iPads (version 12) read admin PINs, has a copy of his own: 777999', String(personRow(sam.id)[11]) === '777999', personRow(sam.id));
check('…an admin\'s PIN is 6 to 8 digits', /6 to 8 digits/.test(errOf(() => savePerson(sam.id, { pin: '4242' }))), '');
check('…and ticking Admin on someone with a 4-digit PIN asks for a longer one', /6 to 8 digits/.test(errOf(() => savePerson(andy.id, { pin: '', isAdmin: false }) && savePerson(lena.id, { pin: '8642' }) && savePerson(lena.id, { isAdmin: true }))), '');
savePerson(sam.id, { isAdmin: false });
check('…untick Admin: his PIN no longer opens the admin tools, only the events he\'s at', g.__post('staffSignIn', { code: codeOf('E002'), pin: '777999' }).data.role === 'staff' &&
  personRow(sam.id)[12] === '', personRow(sam.id));
check('…and column 12 is blank for him again: the live iPads take only an admin\'s PIN', String(personRow(sam.id)[11]) === '', personRow(sam.id));
saveEv('E001', { people: [{ id: lena.id, role: 'Workshop leader' }] });
check('Andy taken off the workshop: his PIN no longer opens it', !g.__post('staffSignIn', { code: codeOf('E001'), pin: andy.pin }).success, '');
delete g.__cache['lock:signin']; Object.keys(g.__cache).filter(k => /lock|wrong/i.test(k)).forEach(k => delete g.__cache[k]);
check('no Workshop Staff tab is made any more', !g.__book.getSheetByName('Workshop Staff'), '');
// What the live iPads' version (12) reads as admin PINs, column 12: only admins' PINs, never anyone else's.
const v12AdminPins = () => rows('People').filter(r => String(r[11]).trim()).map(r => String(r[11]).trim());
check('the live iPads\' column 12: a copy of each admin\'s PIN, and no one else\'s, after every save above', rows('People').every(r => String(r[11]) === (r[12] === 'Yes' ? String(r[16]) : '')) &&
  !v12AdminPins().includes(pinOf(lena.id)) && !v12AdminPins().includes(pinOf(andy.id)), rows('People').map(r => [r[0], r[11], r[12], r[16]]));

// Merged: the People tab as it was this morning (Admin PIN, then a Staff PIN beside it) becomes one PIN with an Admin tick, once.
{
  const g2 = load({ now: NOW });
  g2.__post('health');
  const t = g2.__tab('People');
  t.data[0] = t.data[0].slice(0, 11).concat(['Admin PIN', 'Workshop role', 'Staff PIN', 'Staff PIN changed', 'Staff PIN changed by', 'Staff PIN changes by admin']);
  const blank = () => Array(17).fill('');
  const r1 = blank(); r1[0] = 'P001'; r1[1] = 'Jeremy Admin'; r1[11] = '778899';
  const r2 = blank(); r2[0] = 'P002'; r2[1] = 'Lena Test'; r2[4] = 'lena@example.org'; r2[12] = 'Workshop leader'; r2[13] = '246802'; r2[14] = '2026-12-25 12:10'; r2[15] = 'Admin'; r2[16] = '1';
  const r3 = blank(); r3[0] = 'P003'; r3[1] = 'Kay Volunteer';
  t.data = [t.data[0], r1, r2, r3];
  Object.keys(g2.__cache).forEach(k => delete g2.__cache[k]);
  g2.__post('health');
  const row = id => g2.__tab('People').data.find(r => r[0] === id);
  const HEAD = ['Admin PIN (a copy, for the live iPads)', 'Admin', 'PIN changed', 'PIN changed by', 'PIN changes by admin', 'PIN'];
  check('merged: this morning\'s People tab becomes PIN (at the end) and Admin: an Admin PIN stays the PIN with Admin Yes; a Staff PIN moves into PIN', JSON.stringify(g2.__tab('People').data[0].slice(11, 17)) === JSON.stringify(HEAD) &&
    String(row('P001')[16]) === '778899' && row('P001')[12] === 'Yes' && String(row('P002')[16]) === '246802' && row('P002')[12] === '' && row('P002')[14] === 'Admin' &&
    String(row('P002')[15]) === '1' && String(row('P003')[16]) === '', g2.__tab('People').data);
  check('…column 12, read by the live iPads as admin PINs, keeps only the admin\'s', String(row('P001')[11]) === '778899' && String(row('P002')[11]) === '' && String(row('P003')[11]) === '', g2.__tab('People').data);
  const a = g2.__post('staffSignIn', { code: '', pin: '778899' });
  check('…and the admin\'s PIN still opens the admin tools', a.success && a.data.role === 'admin', a);
  // From 1:01 PM on Dec 25, the merged layout had everyone's PIN in column 12: it moves to the end, and column 12 keeps admins'.
  const g3 = load({ now: NOW });
  g3.__post('health');
  const t3 = g3.__tab('People');
  t3.data[0] = t3.data[0].slice(0, 11).concat(['PIN', 'Admin', 'PIN changed', 'PIN changed by', 'PIN changes by admin']);
  const s1 = blank(); s1[0] = 'P001'; s1[1] = 'Jeremy Admin'; s1[11] = '778899'; s1[12] = 'Yes';
  const s2 = blank(); s2[0] = 'P002'; s2[1] = 'Lena Test'; s2[11] = '2468'; s2[13] = '2026-12-25 13:05'; s2[14] = 'Themselves'; s2[15] = '2';
  t3.data = [t3.data[0], s1, s2].map(r => r.slice(0, 16));
  Object.keys(g3.__cache).forEach(k => delete g3.__cache[k]);
  g3.__post('health');
  const row3 = id => g3.__tab('People').data.find(r => r[0] === id);
  check('…the 1:01 PM layout too: PIN moves to the end, column 12 keeps only the admin\'s, the rest as they were', JSON.stringify(g3.__tab('People').data[0].slice(11, 17)) === JSON.stringify(HEAD) &&
    String(row3('P001')[11]) === '778899' && String(row3('P001')[16]) === '778899' && String(row3('P002')[11]) === '' && String(row3('P002')[16]) === '2468' &&
    row3('P002')[14] === 'Themselves' && String(row3('P002')[15]) === '2', g3.__tab('People').data);
  check('…and Lena\'s 2468 opens no admin tools', !(g3.__post('staffSignIn', { code: '', pin: '2468' }).data || {}).role, '');
}

// The after survey.
check('survey: a link that isn\'t one is refused', /doesn't work/.test(err(g.__post('surveyLoad', { s: 'nope' }))), '');
const sl = g.__post('surveyLoad', { s: link1[0] });
check('survey: Pat\'s, with six questions, not yet answered', sl.success && sl.data.first === 'Pat' && sl.data.eventName === 'Bale Gardening Workshop 1' && sl.data.questions.length === 6 && sl.data.answered === false, sl);
const qs = sl.data.questions;
check('survey: a scale with its two ends, a choice, and written ones', qs[0].kind === 'scale' && qs[0].low === 'Nothing new' && qs[0].high === 'A lot' && qs[3].kind === 'choice' &&
  JSON.stringify(qs[3].choices) === '["Yes","Maybe","No"]' && qs[4].kind === 'written' && qs[4].required === false && qs[0].required === true, qs.map(q => q.id + ' ' + q.kind));
check('survey: a needed answer left out is asked for', /Please answer/.test(err(g.__post('surveySave', { s: link1[0], answers: { A1: '4' } }))), '');
check('survey: a 6 on a 1-to-5 scale is refused', /1 to 5/.test(err(g.__post('surveySave', { s: link1[0], answers: { A1: '6', A2: '4', A3: '5', A4: 'Yes' } }))), '');
const ss = g.__post('surveySave', { s: link1[0], answers: { A1: '4', A2: '5', A3: '5', A4: 'Yes', A5: 'Start two bales', A6: '' } });
check('survey: sent, and the Bale Class link carries the survey link', ss.success && ss.data.already === false && ss.data.bale.endsWith('/dev?pass=' + link1[0]), ss);
const ans = rows('Survey Answers');
check('survey: one row per answer given, with the question as asked', ans.length === 5 && ans[0][1] === 'After' && ans[0][4] === 'C001' && ans[0][7] === 'A1' && ans[0][9] === 4 && ans[4][9] === 'Start two bales', ans.map(r => r[7] + '=' + r[9]));
check('survey: its link is marked Answered', rows('Survey Links')[0][9] instanceof Date, rows('Survey Links')[0][9]);
check('survey: sending again says it\'s done, and adds nothing', g.__post('surveySave', { s: link1[0], answers: { A1: '1', A2: '1', A3: '1', A4: 'No' } }).data.already === true && rows('Survey Answers').length === 5, rows('Survey Answers').length);
check('survey: loading it again says it\'s answered, with the Bale Class link', g.__post('surveyLoad', { s: link1[0] }).data.answered === true && /pass=/.test(g.__post('surveyLoad', { s: link1[0] }).data.bale), '');

// Round 2: a later survey's link, as HABO Invoicing makes it in Survey Links.
const LATER = 'ab'.repeat(16);
tab('Survey Links').data.push([LATER, new Date(NOW), 'Follow-up', 'E001', 'Bale Gardening Workshop 1', 'C001', link1[6], 'Pat Sample', 'pat.sample@example.org', '']);
const fl = g.__post('surveyLoad', { s: LATER });
check('follow-up: Pat\'s, with its six questions', fl.success && fl.data.survey === 'Follow-up' && fl.data.questions.length === 6 && fl.data.questions[0].id === 'F1' && fl.data.answered === false, fl);
const fs = g.__post('surveySave', { s: LATER, answers: { F1: '4', F3: 'Saved money', F4: 'About $40 on tomatoes', F5: '5' } });
check('follow-up: sent, with the Bale Class\'s plain link (no pass)', fs.success && fs.data.survey === 'Follow-up' && !/pass=/.test(fs.data.bale) && /\/dev$/.test(fs.data.bale), fs);
check('follow-up: its answers are kept as Follow-up', rows('Survey Answers').filter(r => r[1] === 'Follow-up').length === 4, rows('Survey Answers').length);
check('follow-up: loading it again says it\'s answered, no pass', g.__post('surveyLoad', { s: LATER }).data.answered === true && !/pass=/.test(g.__post('surveyLoad', { s: LATER }).data.bale), '');
check('the after survey\'s link still carries its pass', /pass=/.test(g.__post('surveyLoad', { s: link1[0] }).data.bale), '');

// The iPad: the workshop's card with its registration link, until the workshop is over.
const ipad = g.__post('getEvent', { code: codeOf('E002'), kiosk: true });
const wc = ipad.data.banner.cards.find(c => c.title === 'Bale Gardening Workshop 1');
check('iPad: the workshop\'s card, with its registration link: the check-in\'s dev link while workshops are tried', wc && /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/dev\?w=E001$/.test(wc.register), ipad.data.banner.cards);
const pagesRow = g.__book.getSheetByName('Settings').data.find(r => r[0] === 'Workshop pages link');
pagesRow[1] = '';   // cleared in Settings once the site is published
g.settingsMemo_ = null;
check('with Workshop pages link cleared: the site\'s register/ page', g.registerLink_('E001') === 'https://a-cuita.github.io/habo319/register/?w=E001' && g.workshopPageLink_('s', 'abc') === 'https://a-cuita.github.io/habo319/survey/?s=abc', g.registerLink_('E001'));
pagesRow[1] = 'https://script.google.com/macros/s/X/dev';
g.settingsMemo_ = null;
check('getEvent says whether it\'s a workshop', g.__post('getEvent', { code: codeOf('E001') }).data.workshop === true && ipad.data.workshop === false, '');
g.__clock(Date.parse('2026-12-23T20:00:00Z'));   // 2 PM: the workshop's check-in has closed
g.__cache['schema-ok:' + g.schemaFingerprint_()] = '1';
const later = g.__post('getEvent', { code: codeOf('E003'), kiosk: true });
check('iPad: once the workshop is over, its card is left out; the next workshop\'s stays', !later.data.banner.cards.some(c => c.title === 'Bale Gardening Workshop 1') &&
  later.data.banner.cards.some(c => c.title === 'Bale Gardening Workshop 2'), later.data.banner.cards.map(c => c.title));
check('register: a workshop that\'s over isn\'t taking registrations', /is over/.test(err(g.__post('register', Object.assign({}, pat, { firstName: 'Kim' })))), '');
check('workshopInfo: over, so not open', g.__post('workshopInfo', { w: 'E001' }).data.open === false, '');

// The dev link serves the page.
const pageOut = g.doGet({ parameter: {} });
check('doGet: the dev link serves the site', /Generated by tools\/build-signin-page\.py/.test(pageOut.html) && pageOut.title === 'Volunteer Check-in', pageOut.title);
check('doGet: ?health=1 is still the health check', JSON.parse(g.doGet({ parameter: { health: '1' } }).s).data.service === 'Volunteer Check-in', '');
check('no errors logged but the refusals', g.__errors.every(e => /ZIP|incomplete|isn't open|couldn't find|again|doesn't work|answer|1 to 5|is over|a lot of|works while its check-in is open|for the people who came|for workshops|doesn't open this event|isn't an admin PIN|not the one from your email|PIN from your email|6 to 8 numbers|Pick a different PIN|can be changed while check-in is open|Sign in again/.test(e)), g.__errors.filter(e => !/ZIP|incomplete|isn't open|couldn't find|again|doesn't work|answer|1 to 5|is over|a lot of|works while its check-in is open|for the people who came|for workshops|Wrong code/.test(e)));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
