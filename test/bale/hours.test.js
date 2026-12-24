// Round 2 of S12-P3 in the Bale Gardener Class's backend: volunteer hours (15 minutes per bale per day with a record,
// on the record's date), staff gardens left out, the off switch, an admin's monthly Approve into the check-in Sheet as
// one Volunteer event, the follow-up survey shown on signing on, and the two fixes from the field (|M1910).
// Run: node test/bale/hours.test.js
const { load } = require('./gas');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + '  → ' + JSON.stringify(got)); } };
const refused = (name, res, words) => check(name, res.success === false && new RegExp(words, 'i').test(res.error), res);

const g = load({ now: Date.parse('2027-02-03T16:00:00Z') });
const tab = n => g.__book.getSheetByName(n);
const setting = name => (tab('Settings').data.find(x => x[0] === name) || [])[1];

// The fix for an Admin emails left blank (|M1910): filled in with the owner's address as soon as Google lets it be read.
g.__ownerHidden = true;
g.__run('load');
check('the first time, Google may not let the script read its owner: Admin emails is blank', setting('Admin emails') === '', setting('Admin emails'));
// The check-in Sheet, as the sign-in app keeps it (its formula columns show their names in the header).
const DEV_PAGES = 'https://script.google.com/macros/s/CHECKIN/dev';
const PAT_PASS = 'a'.repeat(32), RAE_PASS = 'b'.repeat(32), PAT_FOLLOW = 'd'.repeat(32);
const ci = g.__other(setting('Check-in Sheet'), {
  Settings: [['Setting', 'Value'], ['Workshop pages link', DEV_PAGES], ['Public site URL', 'https://a-cuita.github.io/habo319/']],
  Events: [['Event ID', 'Name', 'Date', 'Start', 'End', 'Hours', 'Location', 'Check-in code', 'Created', 'Updated', 'Description'],
    ['E001', 'Bale Gardening Workshop 1', 46399, 0.41666, 0.5, 2, 'Trinity', 'ABCDEF', '', '', '']],
  Volunteers: [['Volunteer ID', 'First name', 'Last name', 'Email', 'Phone', 'First check-in', 'Last check-in', 'Check-ins', 'Total hours'],
    ['V001', 'Pat', 'Sample', 'pat@example.org', '', '', '', 1, 2]],
  'Check-ins': [['Check-in ID', 'Checked in', 'Event ID', 'Event', 'Volunteer ID', 'Name', 'Email', 'Phone', 'Method', 'Signed name', 'Event hours', 'Adjusted hours', 'Hours'],
    ['C001', '2027-01-02 10:00', 'E001', 'Bale Gardening Workshop 1', 'V001', 'Pat Sample', 'pat@example.org', '', 'Kiosk', '', 2, '', 2],
    ['C002', '2027-01-02 10:05', 'E001', 'Bale Gardening Workshop 1', '', 'Rae Sample', 'rae@example.org', '', 'Kiosk', '', 2, '', 2]],
  'Survey Links': [['Link', 'Made', 'Survey', 'Event ID', 'Event', 'Check-in ID', 'Volunteer ID', 'Name', 'Email', 'Answered'],
    [PAT_PASS, '2027-01-03 8:00', 'After', 'E001', 'Bale Gardening Workshop 1', 'C001', 'V001', 'Pat Sample', 'pat@example.org', '2027-01-03 9:00'],
    [RAE_PASS, '2027-01-03 8:00', 'After', 'E001', 'Bale Gardening Workshop 1', 'C002', '', 'Rae Sample', 'rae@example.org', '2027-01-03 9:30']]
});

tab('Settings').data.find(x => x[0] === 'Emails from')[1] = 'habo@example.org';
refused('and no one can sign in yet', g.__run('signInStart', { email: 'owner@example.org' }), 'only available after attending');
g.__ownerHidden = false;
let r = g.__signIn('owner@example.org');
check('once it can, the owner signs in, and Admin emails is filled in with the owner\'s address', r.success && r.data.data.me.admin === true && setting('Admin emails') === 'owner@example.org', [r, setting('Admin emails')]);
const ADMIN = g.__token;
check('Settings has Count volunteer hours, Yes, and Gardens has Staff garden', setting('Count volunteer hours') === 'Yes' && tab('Gardens').data[0].includes('Staff garden'), tab('Gardens').data[0]);
check('Settings has Approve this month (testing), No', setting('Approve this month (testing)') === 'No', setting('Approve this month (testing)'));

// The fix for email Google hasn't allowed (|M1910): it says what to allow.
g.__mailFails = true; g.__mailFailWhy = 'Request had insufficient authentication scopes.';
refused('a code Google won\'t let it send says to allow email, with Select all', g.__run('signInStart', { email: 'owner@example.org' }), 'Google hasn\'t let the Bale Gardener Class send email yet.*Select all');
g.__mailFailWhy = '';

// The admin's own garden, kept by HABO's staff: it shows, and stays out of the hours.
r = g.__run('gardenSave', { garden: { name: 'HABO greenhouse', rows: 1, cols: 1 } });
const AG = r.data.gardens[0].id, AB = r.data.bales[0].id;
tab('Gardens').data.find(x => x[0] === AG)[tab('Gardens').data[0].indexOf('Staff garden')] = 'Yes';   // typed in the Sheet
g.__run('logSaveMany', { rows: [{ key: 1, bale: AB, date: '2027-01-10', temp: 100 }] });

// Pat: two bales; Rae: one.
g.__token = '';
const PAT = g.__run('passIn', { pass: PAT_PASS }).data.token;
g.__token = PAT;
r = g.__run('gardenSave', { garden: { name: 'Pat\'s bales', rows: 1, cols: 2 } });
const [P1, P2] = r.data.bales.map(b => b.id), PG = r.data.gardens[0].id;
r = g.__run('logSaveMany', { rows: [
  { key: 1, bale: P1, date: '2027-01-05', temp: 80 }, { key: 2, bale: P2, date: '2027-01-05', temp: 82 },
  { key: 3, bale: P1, date: '2027-01-06', notes: 'Watered' }, { key: 4, bale: P1, date: '2027-03-01', notes: 'A date ahead, typed by mistake' },
  { key: 5, bale: P2, date: '2027-01-08', temp: 90 }] });
const gone = r.data.results[4].id;
g.__run('logRemove', { id: gone });
g.__run('plantingAdd', { bale: P1, what: 'Lettuce', planted: '2027-01-06', along: 0.5, across: 0.5 });
g.__run('noteAdd', { garden: PG, bale: P2, at: '2027-01-07T09:00', text: 'Smells earthy' });
g.__run('noteAdd', { garden: PG, at: '2027-01-09T09:00', text: 'A note on the garden, not a bale' });
g.__run('stepSet', { bale: P2, day: 3, done: true });   // ticked today, Feb 3
refused('a gardener who isn\'t an admin can\'t see the hours', g.__run('hours'), 'Only an admin');
g.__token = '';
const RAE = g.__run('passIn', { pass: RAE_PASS }).data.token;
g.__token = RAE;
r = g.__run('gardenSave', { garden: { name: 'Rae\'s bale', rows: 1, cols: 1 } });
g.__run('logSaveMany', { rows: [{ key: 1, bale: r.data.bales[0].id, date: '2027-01-20', temp: 70 }] });

// The Volunteer hours screen.
g.__token = ADMIN;
r = g.__run('hours');
const jan = r.data && r.data.months.find(m => m.month === '2027-01'), feb = r.data && r.data.months.find(m => m.month === '2027-02');
check('months newest first: February (not over yet), then January (over)', r.success && r.data.counting === true && r.data.months.map(m => m.month).join() === '2027-02,2027-01' &&
  feb.ended === false && jan.ended === true && jan.label === 'January 2027', r.data && r.data.months.map(m => [m.month, m.ended]));
const pat = jan.gardeners.find(p => p.name === 'Pat Sample'), rae = jan.gardeners.find(p => p.name === 'Rae Sample');
check('Pat\'s January: 15 minutes a bale a day: Jan 5 two bales, Jan 6 one (a log row and a planting, the same bale), Jan 7 one (a note on a bale): an hour',
  pat && pat.hours === 1 && pat.days.map(d => d.date + ':' + d.bales).join() === '2027-01-05:2,2027-01-06:1,2027-01-07:1', pat);
check('…not counted: a removed row, a date ahead, a note on the garden itself', !pat.days.some(d => ['2027-01-08', '2027-03-01', '2027-01-09'].includes(d.date)), pat.days);
check('Rae\'s January: 15 minutes; the month, an hour and a quarter for two gardeners', rae && rae.hours === 0.25 && jan.hours === 1.25 && jan.gardeners.length === 2, jan);
check('February so far: Pat\'s plan day ticked today', feb.gardeners.length === 1 && feb.gardeners[0].hours === 0.25 && feb.gardeners[0].days[0].date === '2027-02-03', feb);
check('the staff garden is listed, and left out', r.data.staff.join() === 'HABO greenhouse' && !jan.gardeners.some(p => /owner/.test(p.email)), [r.data.staff, jan.gardeners.map(p => p.email)]);

// Approve.
refused('a month not over yet can\'t be approved', g.__run('hoursApprove', { month: '2027-02' }), 'hasn\'t ended yet');
g.__token = PAT;
refused('a gardener can\'t approve', g.__run('hoursApprove', { month: '2027-01' }), 'Only an admin');
g.__token = ADMIN;
r = g.__run('hoursApprove', { month: '2027-01' });
const ev = ci.sheets.Events.data[2], cin = ci.sheets['Check-ins'].data, vols = ci.sheets.Volunteers.data;
const evCol = h => ci.sheets.Events.data[0].indexOf(h), ckCol = h => cin[0].indexOf(h);
check('Approve says what went: an hour and 15 minutes, two gardeners, as E002', r.success && /^January 2027 sent: 1 hour 15 minutes for 2 gardeners, as E002 in the check-in Sheet/.test(r.data.done), r);
check('the check-in Sheet gets one event: "Bale Gardener Class, January 2027", on Jan 31, 12:00 AM to 12:00 AM, the gardeners\' own bales',
  ev[evCol('Event ID')] === 'E002' && ev[evCol('Name')] === 'Bale Gardener Class, January 2027' && ev[evCol('Date')] === 46418 && ev[evCol('Start')] === 0 && ev[evCol('End')] === 0 &&
  ev[evCol('Location')] === 'Gardeners\' own bales' && /15 minutes for each bale/.test(ev[evCol('Description')]), ev);
check('…its Hours column is left to its formula', ev[evCol('Hours')] === undefined || ev[evCol('Hours')] === '', ev[evCol('Hours')]);
const pc = cin.find(x => x[ckCol('Name')] === 'Pat Sample' && x[ckCol('Event ID')] === 'E002'), rc = cin.find(x => x[ckCol('Name')] === 'Rae Sample' && x[ckCol('Event ID')] === 'E002');
check('a check-in each, Method Bale Class, the hours in Adjusted hours (Event hours and Hours left to their formulas)', pc && rc && pc[ckCol('Check-in ID')] === 'C003' && rc[ckCol('Check-in ID')] === 'C004' &&
  pc[ckCol('Method')] === 'Bale Class' && pc[ckCol('Adjusted hours')] === 1 && rc[ckCol('Adjusted hours')] === 0.25 && !pc[ckCol('Event hours')] && !pc[ckCol('Hours')], [pc, rc]);
check('Pat is the same volunteer as at the workshop (V001); Rae, with none yet, is added to Volunteers by email', pc[ckCol('Volunteer ID')] === 'V001' && rc[ckCol('Volunteer ID')] === 'V002' &&
  vols[2][0] === 'V002' && vols[2][1] === 'Rae' && vols[2][3] === 'rae@example.org', [pc, rc, vols[2]]);
check('the Bale Class keeps what went, in Hours sent', tab('Hours sent').data[1].slice(0, 5).join('|') === '2027-01|E002|Bale Gardener Class, January 2027|1.25|2', tab('Hours sent').data);
check('…and the screen shows January as sent', r.data.months.find(m => m.month === '2027-01').sent.event === 'E002', r.data.months);
refused('a month goes once', g.__run('hoursApprove', { month: '2027-01' }), 'was sent already, as E002');

// Testing: Approve this month (testing) Yes lets this month be approved before it's over; No again, and it can't.
tab('Settings').data.find(x => x[0] === 'Approve this month (testing)')[1] = 'Yes';
r = g.__run('hours');
check('testing: with it Yes, this month (February) can be approved now, and the screen says so', r.success && r.data.approveNow === true && r.data.months.find(m => m.month === '2027-02').ended === true, r.data && r.data.months.map(m => [m.month, m.ended]));
tab('Settings').data.find(x => x[0] === 'Approve this month (testing)')[1] = 'No';
r = g.__run('hours');
check('…and No again: February is "so far" once more', r.data.approveNow === false && r.data.months.find(m => m.month === '2027-02').ended === false, r.data.months.map(m => [m.month, m.ended]));

// The off switch.
tab('Settings').data.find(x => x[0] === 'Count volunteer hours')[1] = 'No';
r = g.__run('hours');
check('Count volunteer hours: No turns the counting off at once', r.success && r.data.counting === false && r.data.months.length === 0, r.data);
refused('and Approve with it', g.__run('hoursApprove', { month: '2027-01' }), 'Counting is off');
tab('Settings').data.find(x => x[0] === 'Count volunteer hours')[1] = 'Yes';

// The follow-up survey, once HABO Invoicing has made its link, shown to the gardener the next time they sign on.
g.__token = PAT;
check('no follow-up due yet: nothing to show', g.__run('load').data.survey === null, g.__run('load').data.survey);
ci.sheets['Survey Links'].getRange(4, 1, 1, 10).setValues([[PAT_FOLLOW, '2027-02-03 8:00', 'Follow-up', 'E001', 'Bale Gardening Workshop 1', 'C001', 'V001', 'Pat Sample', 'pat@example.org', '']]);
Object.keys(g.__cache).filter(k => /^survey-due:/.test(k)).forEach(k => delete g.__cache[k]);   // as five minutes would
r = g.__run('load');
check('its link made: Pat\'s page carries it, on the check-in\'s dev link while workshops are tried', r.data.survey && r.data.survey.kind === 'Follow-up' && r.data.survey.url === DEV_PAGES + '?s=' + PAT_FOLLOW, r.data.survey);
g.__token = ADMIN;
check('an admin, who didn\'t come by a workshop, is never shown one', g.__run('load').data.survey === null, null);
ci.sheets['Survey Links'].data[3][9] = '2027-02-03 9:00';   // Pat answers it
Object.keys(g.__cache).filter(k => /^survey-due:/.test(k)).forEach(k => delete g.__cache[k]);
g.__token = PAT;
check('answered: it\'s gone', g.__run('load').data.survey === null, null);
ci.sheets.Settings.data[1][1] = '';   // Workshop pages link cleared, once the site is published
ci.sheets['Survey Links'].data[3][9] = '';
Object.keys(g.__cache).filter(k => /^survey-due:/.test(k)).forEach(k => delete g.__cache[k]);
check('with Workshop pages link cleared, its link is the site\'s survey page', g.__run('load').data.survey.url === 'https://a-cuita.github.io/habo319/survey/?s=' + PAT_FOLLOW, null);

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
