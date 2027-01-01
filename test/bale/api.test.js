// The Bale Gardener Class's backend (bale-backend/Code.js) in the stand-in (test/bale/gas.js).
// Run: node test/bale/api.test.js
const { load } = require('./gas');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + '  → ' + JSON.stringify(got)); } };
const refused = (name, res, words) => check(name, res.success === false && new RegExp(words, 'i').test(res.error), res);

const g = load({ now: Date.parse('2026-12-20T18:00:00Z') });
const tab = n => g.__book.getSheetByName(n);
const col = (n, h) => tab(n).data[0].indexOf(h);

// The Sheet, set up on first use, with the book's chart, its two templates and the settings.
// Every action but signing in is for a signed-in phone (S12-P3): the first, the owner, an admin.
let r = g.__run('load');
check('a phone that isn\'t signed in gets nothing, and the page is told it\'s signed out', r.success === false && r.code === 'signed-out' && /isn't signed in/.test(r.error), r);
const setting = name => (tab('Settings').data.find(x => x[0] === name) || [])[1];
check('Settings gets Admin emails, the script owner\'s, added once', setting('Admin emails') === 'owner@example.org' && tab('Settings').data.filter(x => x[0] === 'Admin emails').length === 1, tab('Settings').data);
check('and Emails from, blank, and the check-in Sheet\'s id', setting('Emails from') === '' && /^1aWB5Foa/.test(setting('Check-in Sheet')), tab('Settings').data);
refused('codes wait until Settings has Emails from', g.__run('signInStart', { email: 'owner@example.org' }), 'no Emails from');
tab('Settings').data.find(x => x[0] === 'Emails from')[1] = 'habo@example.org';   // as typed in the Settings tab
r = g.__signIn('Owner@Example.org ');
check('the owner signs in by email and a code, as the Litter Class does', r.success && !!g.__token && r.data.data.me.admin === true && r.data.data.me.label === 'owner@example.org', r);
g.__errors.length = 0;
r = g.__run('load');
check('load works on an empty Sheet', r.success && r.data.gardens.length === 0, r);
check('every tab is made, with its header', ['Gardens', 'Bales', 'Schedule', 'Steps', 'Readings', 'Plantings', 'Notes', 'Settings', 'Bale fields', 'Plans', 'Plan steps', 'Log']
  .every(n => tab(n) && tab(n).data[0].length), Object.keys(g.__book.sheets));
check('the Log tab reads like the cardboard: Date, Time, Bale, Temperature, Treatment, Notes', tab('Log').data[0].slice(0, 6).join() === 'Date,Time,Bale,Temperature (°F),Treatment,Notes', tab('Log').data[0]);
const plans = r.data.plans, trad = plans.find(p => p.id === 'T-traditional'), org = plans.find(p => p.id === 'T-organic');
check('the book\'s two charts are templates, with compost\'s beside them (S12-P19)', plans.length === 3 && trad.kind === 'Template' && org.kind === 'Template' && trad.name === 'The book\'s traditional' && org.name === 'The book\'s organic', plans.map(p => p.name + ':' + p.kind));
const st = (p, day) => p.steps.filter(s => s.day === day);
check('traditional: 12 days, planting on day 12', trad.steps.length === 12 && st(trad, 12)[0].treatment === 'Plant today', trad.steps.map(s => s.day));
check('organic: days 1 to 12, then planting on day 17', org.steps.map(s => s.day).join() === '1,2,3,4,5,6,7,8,9,10,11,12,17' && st(org, 17)[0].treatment === 'Plant today' && st(org, 12)[0].treatment === 'Wait 5 more days', org.steps.map(s => s.day));
check('day 1: ½ cup, or 3 cups; water to saturation', st(trad, 1)[0].treatment === '½ cup' && st(org, 1)[0].treatment === '3 cups' && st(trad, 1)[0].water === 'Water to saturation', [st(trad, 1), st(org, 1)]);
check('day 2, the chart\'s "Skip": no fertilizer', st(trad, 2)[0].treatment === 'No fertilizer' && st(org, 2)[0].treatment === 'No fertilizer', st(trad, 2));
check('day 7: ¼ cup, 1½ cups (as Jeremy confirmed)', st(trad, 7)[0].treatment === '¼ cup' && st(org, 7)[0].treatment === '1½ cups' && st(org, 7)[0].water === 'Water (warm is best)', [st(trad, 7), st(org, 7)]);
check('day 10: 10-10-10, and 3 cups with P and K', st(trad, 10)[0].treatment === '1 cup 10-10-10' && st(org, 10)[0].treatment === '3 cups with P and K', st(trad, 10));
check('each bale keeps: where it came from, its cost, its watering (|Q1116)', r.data.fields.map(f => f.name + ':' + f.kind).join() === 'Came from:Text,Cost:Money,Watering:Text', r.data.fields);
check('the log\'s dates and times are kept as plain text', tab('Log').formats[1] === '@' && tab('Log').formats[2] === '@' && tab('Plantings').formats[4] === '@', tab('Log').formats);
r = g.__run('load');
check('a second load makes nothing twice', r.data.plans.length === 3 && tab('Plan steps').getLastRow() === 33 && tab('Schedule').getLastRow() === 13, [tab('Plan steps').getLastRow(), tab('Schedule').getLastRow()]);

// A garden of 2 by 2: four bales, in their rows. Its start date is gone: each bale has its own.
refused('a garden needs a name', g.__run('gardenSave', { garden: { name: ' ', rows: 2, cols: 2 } }), 'name');
refused('rows must be 1 to 12', g.__run('gardenSave', { garden: { name: 'X', rows: 0, cols: 2 } }), 'Rows');
r = g.__post('gardenSave', { garden: { name: 'Greenhouse garden', place: 'The greenhouse', rows: 2, cols: 2, start: '2026-12-14' } });
check('a garden is saved (through the public page\'s POST too)', r.success && r.data.gardens.length === 1 && r.data.gardens[0].name === 'Greenhouse garden', r);
check('and no garden start date is kept or sent', tab('Gardens').data[1][col('Gardens', 'Start date')] === '' && !('start' in r.data.gardens[0]), [tab('Gardens').data[1], r.data.gardens[0]]);
const G = r.data.gardens[0].id;
let bales = r.data.bales;
check('it gets four bales, Bale 1 to Bale 4, row by row, each with no plan yet', bales.length === 4 && bales.map(b => b.name + '@' + b.row + ',' + b.col).join(' ') === 'Bale 1@1,1 Bale 2@1,2 Bale 3@2,1 Bale 4@2,2' && bales.every(b => b.plan === '' && b.start === ''), bales);
r = g.__run('gardenSave', { garden: { id: G, name: 'Greenhouse garden', place: 'The greenhouse', rows: 1, cols: 1 } });
check('changing a garden\'s settings leaves its bales be', r.data.bales.length === 4 && r.data.gardens.length === 1, r.data.bales.length);

// Bales added over time, one at a time (|Q1115 (a)).
r = g.__run('baleAdd', { garden: G, row: 1 });
let added = r.data.data.bales.find(b => b.id === r.data.id);
check('a bale added to row 1 goes at its end', added.name === 'Bale 5' && added.row === 1 && added.col === 3, added);
r = g.__run('baleAdd', { garden: G, row: 'new' });
added = r.data.data.bales.find(b => b.id === r.data.id);
check('a bale added in a new row starts it', added.name === 'Bale 6' && added.row === 3 && added.col === 1, added);
refused('a row that isn\'t there yet is refused', g.__run('baleAdd', { garden: G, row: 9 }), 'row');
bales = g.__run('load').data.bales;
const B1 = bales[0].id, B2 = bales[1].id, B3 = bales[3].id;

// Each bale its own plan and start date (C1410).
refused('a bale\'s plan must be in the Sheet', g.__run('baleSave', { bale: { id: B1, name: 'Bale 1', plan: 'Tnope' } }), 'plan isn\'t in the Sheet');
r = g.__run('baleSave', { bale: { id: B1, name: 'Castings', plan: 'T-organic', fertilizerName: 'earthworm castings', start: '2026-12-14', finished: '' } });
let b1 = r.data.bales.find(b => b.id === B1);
check('a bale keeps its plan, its start date and its fertilizer\'s name', b1.name === 'Castings' && b1.plan === 'T-organic' && b1.start === '2026-12-14' && b1.fertilizerName === 'earthworm castings', b1);
r = g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', plan: 'T-traditional', start: '2026-12-16' } });
check('another bale, another plan and start', r.data.bales.find(b => b.id === B2).start === '2026-12-16' && r.data.bales.find(b => b.id === B2).plan === 'T-traditional', r.data.bales.find(b => b.id === B2));
check('and the others are left as they were', r.data.bales.find(b => b.id === B3).plan === '' && r.data.bales.find(b => b.id === B3).start === '', r.data.bales.find(b => b.id === B3));
r = g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', plan: 'T-traditional', start: '2026-12-16', details: { 'Came from': 'Hwy 31 farm', Cost: '$7.50', Watering: 'drip line' } } });
let d2 = r.data.bales.find(b => b.id === B2).details;
check('a bale keeps its details', d2['Came from'] === 'Hwy 31 farm' && d2.Cost === 7.5 && d2.Watering === 'drip line', d2);
refused('a cost needs a number', g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', details: { Cost: 'cheap' } } }), 'number');
r = g.__run('fieldAdd', { name: 'Bale size', kind: 'Text' });
check('a detail is added for every bale', r.data.fields.length === 4 && r.data.fields[3].name === 'Bale size' && tab('Bales').data[0].includes('Bale size'), r.data.fields);
refused('a detail can\'t be added twice', g.__run('fieldAdd', { name: 'cost', kind: 'Money' }), 'already keeps');
refused('nor take a name the bale already has', g.__run('fieldAdd', { name: 'Plan ID', kind: 'Text' }), 'already keeps');
refused('a bale\'s start date must be a date', g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', start: '12/16' } }), 'date');
refused('a bale must be in the Sheet', g.__run('baleSave', { bale: { id: 'Bnope', name: 'X' } }), 'isn\'t in the Sheet');

// Your own plan: a copy of a template, changed as you go, like a water soak first.
refused('a template isn\'t changed here', g.__run('planStepSave', { plan: 'T-organic', step: { day: 1, treatment: 'Water only' } }), 'Make your own copy');
refused('nor renamed', g.__run('planSave', { id: 'T-organic', name: 'Mine now' }), 'Make your own copy');
r = g.__run('planCopy', { from: 'T-organic', name: 'Water soak, then organic' });
const M = r.data.id;
let mine = r.data.data.plans.find(p => p.id === M);
check('a copy is your own, with every step of the template', mine.kind === 'Mine' && mine.name === 'Water soak, then organic' && mine.from === 'T-organic' && mine.steps.length === 13, mine);
check('and the template is as it was', r.data.data.plans.find(p => p.id === 'T-organic').steps.length === 13, '');
const s1 = mine.steps.find(s => s.day === 1);
r = g.__run('planStepSave', { plan: M, step: { id: s1.id, day: 1, treatment: 'Water only', water: 'Water to saturation', note: 'No fertilizer yet' } });
check('a step of your own plan is changed in place', r.success && r.data.data.plans.find(p => p.id === M).steps.find(s => s.id === s1.id).treatment === 'Water only' && tab('Plan steps').getLastRow() === 46, [r, tab('Plan steps').getLastRow()]);
r = g.__run('planStepSave', { plan: M, step: { day: 18, treatment: '', water: 'Water any new plantings', note: '' } });
check('a step is added on any day', r.success && r.data.data.plans.find(p => p.id === M).steps.slice(-1)[0].day === 18, r);
const S18 = r.data.id;
refused('a step needs its day, 1 to 365', g.__run('planStepSave', { plan: M, step: { day: 0, treatment: 'x' } }), 'Day');
refused('and something to do', g.__run('planStepSave', { plan: M, step: { day: 3 } }), 'treatment, the water or a note');
r = g.__run('planStepRemove', { id: S18 });
check('a step is removed from the plan, and stays in the Sheet marked removed', r.success && !r.data.plans.find(p => p.id === M).steps.some(s => s.id === S18) && tab('Plan steps').data[46][col('Plan steps', 'Removed')] !== '', r.success);
refused('a template\'s step isn\'t removed', g.__run('planStepRemove', { id: org.steps[0].id }), 'Make your own copy');
r = g.__run('planSave', { id: M, name: 'Soak, then castings' });
check('your plan can be renamed', r.data.plans.find(p => p.id === M).name === 'Soak, then castings', r.data.plans.find(p => p.id === M));
r = g.__run('baleSave', { bale: { id: B3, name: 'Bale 4', plan: M, start: '2026-11-28' } });
check('a bale can be on your own plan', r.data.bales.find(b => b.id === B3).plan === M, r.data.bales.find(b => b.id === B3));

// The Done ticks stay as they were, for any day of a plan.
r = g.__run('stepSet', { bale: B1, day: 17, done: true });
check('a day is ticked off', r.data.steps.some(s => s.bale === B1 && s.day === 17), r.data.steps);
r = g.__run('stepSet', { bale: B1, day: 17, done: false });
check('and unticked, in the same row', !r.data.steps.some(s => s.bale === B1 && s.day === 17) && tab('Steps').getLastRow() === 2, tab('Steps').data);
refused('a day past 365 is refused', g.__run('stepSet', { bale: B1, day: 366, done: true }), 'day');

// The log: a row for each bale on each day.
refused('a row needs a bale', g.__run('logSave', { row: { date: '2026-12-15', temp: 110 } }), 'which bale');
refused('a row needs a date', g.__run('logSave', { row: { bale: B1, date: '', temp: 110 } }), 'date');
refused('and something to record', g.__run('logSave', { row: { bale: B1, date: '2026-12-15' } }), 'temperature, a treatment or a note');
refused('a temperature is a number of degrees', g.__run('logSave', { row: { bale: B1, date: '2026-12-15', temp: 'hot' } }), 'temperature');
refused('a time is a time of day', g.__run('logSave', { row: { bale: B1, date: '2026-12-15', time: '25:00', temp: 110 } }), 'time');
r = g.__run('logSave', { row: { bale: B1, date: '2026-12-15', time: '09:00', temp: '118.4', treatment: 'No fertilizer; water to saturation', notes: 'steaming' } });
check('a row is saved', r.success && r.data.data.log.length === 1, r);
const L1 = r.data.id, row1 = tab('Log').data[1];
check('as the cardboard has it, the bale by its name, and its date and time as text', row1.slice(0, 6).join('|') === '2026-12-15|09:00|Castings|118.4|No fertilizer; water to saturation|steaming' && row1[col('Log', 'Bale ID')] === B1, row1);
r = g.__run('logSave', { row: { bale: B2, date: '2026-12-15', temp: 121 } });
check('the time is optional', r.success && r.data.data.log.find(x => x.id === r.data.id).time === '', r);
r = g.__run('logSave', { row: { id: L1, bale: B1, date: '2026-12-15', time: '09:00', temp: 119, treatment: 'No fertilizer; water to saturation', notes: 'steaming' } });
check('a row is changed in place', r.success && r.data.data.log.length === 2 && r.data.data.log.find(x => x.id === L1).temp === 119 && tab('Log').getLastRow() === 3 && tab('Log').data[1][col('Log', 'Updated')] !== '', r.data.data.log);
r = g.__run('baleSave', { bale: { id: B1, name: 'Worm castings', plan: 'T-organic', start: '2026-12-14' } });
check('renaming a bale renames it in the Log tab too', tab('Log').data[1][2] === 'Worm castings', tab('Log').data[1]);
r = g.__run('logRemove', { id: L1 });
check('a removed row leaves the page', r.success && r.data.log.length === 1, r);
check('but stays in the Sheet, marked Removed', tab('Log').getLastRow() === 3 && tab('Log').data[1][col('Log', 'Removed')] !== '', tab('Log').data[1]);
refused('removing something that isn\'t there', g.__run('logRemove', { id: 'Lnope' }), 'isn\'t in the Sheet');
// A date and a time typed into the Sheet by hand, which Sheets turns into Dates, come back as text.
tab('Log').data.push([new g.Date(Date.parse('2026-12-17T06:00:00Z')), new g.Date(Date.parse('1899-12-30T15:30:00Z')), 'Bale 2', 99, '', 'typed in', 'Lhand', B2, '', '', '']);
r = g.__run('load');
const hand = r.data.log.find(x => x.id === 'Lhand');
check('a date and time typed by hand read back as text', hand && hand.date === '2026-12-17' && /^\d\d:\d\d$/.test(hand.time), hand);

// Plantings at a spot on a bale, and notes, as before.
refused('a planting needs what was planted', g.__run('plantingAdd', { bale: B1, what: '', planted: '2026-12-20', along: 0.5, across: 0.5 }), 'what was planted');
r = g.__run('plantingAdd', { bale: B1, what: 'Marigold', planted: '2026-12-20', along: 0.5, across: 0.4, face: 'Front side' });
check('a planting on a side keeps its face (|Q1114 (a))', r.success && r.data.data.plantings.find(p => p.what === 'Marigold').face === 'Front side', r);
r = g.__run('noteAdd', { garden: G, bale: B1, at: '2026-12-20T10:00', text: 'Castings smell earthy.' });
check('a note is saved', r.success && r.data.data.notes.length === 1, r);

// Round 5: a detail chosen from a list (|C1432), its list growing as you go.
refused('a list needs its choices', g.__run('fieldAdd', { name: 'Bale type', kind: 'Choice', choices: ' , ' }), 'choices');
r = g.__run('fieldAdd', { name: 'Bale type', kind: 'Choice', choices: 'Grass, Wheat, grass' });
check('a detail from a list: its choices, each once', r.success && r.data.fields.find(f => f.name === 'Bale type').choices.join() === 'Grass,Wheat' && tab('Bale fields').data[0].includes('Choices'), r.success ? r.data.fields : r);
r = g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', plan: 'T-traditional', start: '2026-12-16', details: { 'Bale type': 'wheat' } } });
check('a bale keeps a choice, written as the list has it', r.success && r.data.bales.find(b => b.id === B2).details['Bale type'] === 'Wheat', r.success ? r.data.bales.find(b => b.id === B2).details : r);
refused('a value not on the list is refused', g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', details: { 'Bale type': 'Pine' } } }), 'one of: Grass, Wheat');
r = g.__run('fieldChoiceAdd', { name: 'Bale type', choice: 'Oat' });
check('a choice is added to the list as you go', r.success && r.data.fields.find(f => f.name === 'Bale type').choices.join() === 'Grass,Wheat,Oat', r.success ? r.data.fields : r);
refused('but not twice', g.__run('fieldChoiceAdd', { name: 'Bale type', choice: 'oat' }), 'already has');
g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', plan: 'T-traditional', start: '2026-12-16', details: { 'Bale size': '36 x 18 x 14' } } });
r = g.__run('fieldChange', { name: 'Bale size', kind: 'Choice', choices: 'Small' });
check('a detail typed as text becomes a list, keeping what bales already have', r.success && r.data.fields.find(f => f.name === 'Bale size').choices.join() === 'Small,36 x 18 x 14', r.success ? r.data.fields : r);
refused('a detail with words in it can\'t become a number', g.__run('fieldChange', { name: 'Bale size', kind: 'Number' }), 'needs a number');
refused('a detail that isn\'t there can\'t change', g.__run('fieldChange', { name: 'Nope', kind: 'Text' }), 'No bale keeps');

// Round 4: rows saved in batches, each answer carrying back only what was saved.
r = g.__run('logSaveMany', { rows: [
  { key: 'a', bale: B2, date: '2026-12-18', temp: 101.24, treatment: '½ cup', notes: '' },
  { key: 'b', bale: 'Bnope', date: '2026-12-18', temp: 90 },
  { key: 'c', bale: B2, date: '2026-12-19', temp: '', treatment: '', notes: 'smells sweet' }] });
check('a batch of rows saves together', r.success && r.data.results.length === 3 && r.data.results[0].id && r.data.results[2].id, r);
check('a row refused doesn\'t stop the others, and says why', /isn't in the Sheet/.test(r.data.results[1].error) && r.data.results[1].key === 'b', r.data.results);
check('the answer carries back only the saved rows, not everything', r.data.log.length === 2 && !('plans' in r.data) && r.data.log.find(x => x.id === r.data.results[0].id).temp === 101.2, r.data);
const LA = r.data.results[0].id;
r = g.__run('logSaveMany', { rows: [{ key: 'a', id: LA, bale: B2, date: '2026-12-18', temp: 102, treatment: '½ cup', notes: 'rising' }] });
check('a row of the batch is changed in place', r.success && r.data.log[0].temp === 102 && r.data.log[0].notes === 'rising' && g.__run('load').data.log.filter(x => x.id === LA).length === 1, r.data);
refused('a batch needs rows', g.__run('logSaveMany', { rows: [] }), 'Nothing to save');
r = g.__run('planStepSaveMany', { plan: M, steps: [{ key: 1, day: 30, treatment: 'Check', water: '', note: '' }, { key: 2, day: 0, treatment: 'x' }] });
check('a plan\'s steps save in a batch too, with the plan\'s steps back', r.success && r.data.results[0].id && /day/i.test(r.data.results[1].error) && r.data.steps.slice(-1)[0].day === 30, r.data.results);
refused('a template\'s steps aren\'t saved in a batch either', g.__run('planStepSaveMany', { plan: 'T-organic', steps: [{ key: 1, day: 1, treatment: 'x' }] }), 'Make your own copy');

// The greenhouse: its daily low and high, read off the thermostat; a garden can say it isn't in one.
check('a garden is in a greenhouse unless it says not', g.__run('load').data.gardens[0].greenhouse === true, g.__run('load').data.gardens[0]);
r = g.__run('greenhouseSaveMany', { garden: G, rows: [{ key: 1, date: '2026-12-18', lo: 48, hi: 81.5, notes: 'vents open' }, { key: 2, date: '2026-12-19', lo: 70, hi: 60 }] });
check('a greenhouse day is saved: date, low, high, notes', r.success && r.data.greenhouse.length === 1 && r.data.greenhouse[0].lo === 48 && r.data.greenhouse[0].hi === 81.5 && tab('Greenhouse').data[1].slice(0, 4).join('|') === '2026-12-18|48|81.5|vents open', [r, tab('Greenhouse').data[1]]);
check('a low above the high is refused', /low is above the high/.test(r.data.results[1].error), r.data.results);
const H1 = r.data.results[0].id;
r = g.__run('greenhouseRemove', { id: H1 });
check('a greenhouse day is removed, and stays in the Sheet marked removed', r.success && r.data.greenhouse.length === 0 && tab('Greenhouse').data[1][col('Greenhouse', 'Removed')] !== '', r.success);
r = g.__run('gardenSave', { garden: { id: G, name: 'Greenhouse garden', place: 'The greenhouse', greenhouse: false } });
check('a garden outdoors says so', r.data.gardens[0].greenhouse === false && tab('Gardens').data[1][col('Gardens', 'Greenhouse')] === 'No', r.data.gardens[0]);
g.__run('gardenSave', { garden: { id: G, name: 'Greenhouse garden', place: 'The greenhouse', greenhouse: true } });

// The weather outside, at the place in Settings: Montgomery, from Open-Meteo.
r = g.__run('load');
check('Settings has the weather\'s place: Montgomery', r.data.settings.weather.place === 'Montgomery, AL' && Math.abs(r.data.settings.weather.lat - 32.37) < 0.01 && Math.abs(r.data.settings.weather.lon + 86.3) < 0.01, r.data.settings);
r = g.__run('weatherSave', { rows: [{ date: '2026-12-18', lo: 38.2, hi: 61.6 }, { date: '2026-12-19', lo: 41, hi: 64 }, { date: '2026-12-20', lo: '', hi: 60 }] });
check('days of weather are kept; a day missing its low or high isn\'t', r.success && r.data.added === 2 && r.data.weather.length === 2 && tab('Weather').data[1].slice(0, 5).join('|') === '2026-12-18|38.2|61.6|Montgomery, AL|Open-Meteo', [r, tab('Weather').data[1]]);
r = g.__run('weatherSave', { rows: [{ date: '2026-12-18', lo: 0, hi: 1 }] });
check('a day already kept is left as it was', r.data.added === 0 && g.__run('load').data.weather.find(w => w.date === '2026-12-18').hi === 61.6, r.data);

// The web app's own link serves the page; health sets up and counts.
const page = g.doGet({ parameter: {} });
check('the dev link serves the page', /HABO Bale Gardener/.test(page.html) && page.title === 'HABO Bale Gardener', page.title);
const health = JSON.parse(g.doGet({ parameter: { health: '1' } }).s);
check('health counts the tabs', health.success && health.data.tabs.Bales === 6 && health.data.tabs.Plans === 4 && health.data.tabs.Log === 5 && health.data.tabs.Weather === 2, health);
check('an unknown action is refused', g.__run('nope').success === false, '');

// Compost piles (S12-P19): in a garden with its bales (|Q1249 (a)), each with its kind, its size and a plan of its own.
r = g.__run('baleAdd', { garden: G, row: 'new', kind: 'Pile', pileKind: 'Bin' });
let pile = r.success && r.data.data.bales.find(b => b.id === r.data.id);
check('a pile is added in a garden with its bales: Pile 1, a bin, in its own row', pile && pile.kind === 'Pile' && pile.name === 'Pile 1' && pile.pileKind === 'Bin' && pile.row === 4 && pile.col === 1, pile || r);
check('it starts on the compost template, the hot pile\'s three weeks', pile.plan === 'T-compost' && tab('Bales').data.slice(-1)[0][col('Bales', 'Kind')] === 'Pile', pile.plan);
check('the bales are bales, the same as before', r.data.data.bales.filter(b => b.kind === 'Bale').length === 6 && r.data.data.bales.filter(b => b.kind === 'Pile').length === 1, r.data.data.bales.map(b => b.name + ':' + b.kind));
const P1 = pile.id;
r = g.__run('baleAdd', { garden: G, row: 4, kind: 'Pile', pileKind: 'a heap' });
pile = r.data.data.bales.find(b => b.id === r.data.id);
check('a second pile is Pile 2, beside it; a kind not on the list is an open pile', pile.name === 'Pile 2' && pile.col === 2 && pile.pileKind === 'Open pile', pile);
r = g.__run('baleAdd', { garden: G, row: 4 });
check('a bale added after them is still counted among the bales: Bale 7', r.data.data.bales.find(b => b.id === r.data.id).name === 'Bale 7', r.data.data.bales.find(b => b.id === r.data.id).name);
const compost = r.data.data.plans.find(p => p.id === 'T-compost');
check('the compost template is for piles, and the book\'s two for bales', compost.for === 'Piles' && compost.kind === 'Template' && r.data.data.plans.find(p => p.id === 'T-organic').for === 'Bales', compost);
const cRow = tab('Plans').data.find(x => x[0] === 'T-compost');
check('the Sheet keeps it as a Pile template, Everyone\'s, so the app before compost doesn\'t list it', cRow[col('Plans', 'Kind')] === 'Pile template' && cRow[col('Plans', 'Owner')] === 'Everyone' && cRow[col('Plans', 'For')] === 'Piles', cRow);
refused('compost\'s template isn\'t changed here either', g.__run('planStepSave', { plan: 'T-compost', step: { day: 2, treatment: 'x' } }), 'Make your own copy');
check('its steps: build it on day 1, turn it on days 4, 7, 10, 14 and 18, check it on day 21', compost.steps.map(s => s.day).join() === '1,4,7,10,14,18,21' && /^Build it/.test(compost.steps[0].treatment) &&
  /wrung-out sponge/.test(compost.steps[0].water) && compost.steps.filter(s => s.treatment === 'Turn it').length === 5 && /^Check it/.test(compost.steps[6].treatment), compost.steps);
r = g.__run('baleSave', { bale: { id: P1, name: 'Kitchen bin', plan: 'T-compost', start: '2026-12-15', pileKind: 'Tumbler', size: '3 x 3 x 3 ft', fertilizerName: '' } });
pile = r.data.bales.find(b => b.id === P1);
check('a pile keeps its name, kind, size and start date', pile.name === 'Kitchen bin' && pile.pileKind === 'Tumbler' && pile.size === '3 x 3 x 3 ft' && pile.start === '2026-12-15', pile);
r = g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', plan: 'T-traditional', start: '2026-12-16', size: 'big', pileKind: 'Bin' } });
check('a bale keeps no pile kind or size', r.data.bales.find(b => b.id === B2).size === '' && r.data.bales.find(b => b.id === B2).pileKind === '', r.data.bales.find(b => b.id === B2));
r = g.__run('planCopy', { from: 'T-compost', name: 'Our compost' });
check('a copy of the compost template is for piles too', r.success && r.data.data.plans.find(p => p.id === r.data.id).for === 'Piles' && r.data.data.plans.find(p => p.id === r.data.id).steps.length === 7, r.success);

// A pile's log: its temperature, what went in (with a weight if it was weighed, |M2188), a turn, notes.
refused('a pile\'s row needs something to record', g.__run('logSave', { row: { bale: P1, date: '2026-12-15' } }), 'what went in, a turn or a note');
r = g.__run('logSaveMany', { rows: [
  { key: 'a', bale: P1, date: '2026-12-15', temp: '', treatment: 'Build it', notes: '', wentIn: '7.5 lbs vegetable scraps\n\n  2 lbs coffee grounds \nleaves', turned: false },
  { key: 'b', bale: P1, date: '2026-12-19', temp: 141, treatment: 'Turn it', notes: 'steaming', wentIn: '', turned: true },
  { key: 'c', bale: P1, date: '2026-12-20', wentIn: '1 kg eggshells' }] });
check('a pile\'s rows are saved: what went in, a line for each, and a turn', r.success && r.data.results.every(x => x.id) && r.data.log.find(x => x.id === r.data.results[0].id).wentIn === '7.5 lbs vegetable scraps\n2 lbs coffee grounds\nleaves' &&
  r.data.log.find(x => x.id === r.data.results[1].id).turned === true && r.data.log.find(x => x.id === r.data.results[0].id).turned === false, r.data);
check('a row with only what went in is enough', !!r.data.results[2].id, r.data.results[2]);
const lr = tab('Log').data.find(x => x[col('Log', 'Log ID')] === r.data.results[1].id);
check('the Log tab says Turned: Yes, and what went in as its lines', lr[col('Log', 'Turned')] === 'Yes' && tab('Log').data.find(x => x[col('Log', 'Log ID')] === r.data.results[0].id)[col('Log', 'Went in')] === '7.5 lbs vegetable scraps\n2 lbs coffee grounds\nleaves', lr);
r = g.__run('logSaveMany', { rows: [{ key: 'a', bale: B2, date: '2026-12-21', temp: 100, wentIn: '3 lbs scraps', turned: true }] });
check('a bale\'s row keeps no turn or what went in', r.success && r.data.log[0].turned === false && r.data.log[0].wentIn === '', r.data.log);
refused('what went in: 30 lines at most', g.__run('logSave', { row: { bale: P1, date: '2026-12-22', wentIn: Array(32).join('x\n') + 'x' } }), '30 lines');

// The common observations (S12-U18): one list for everyone (|Q1251), each with its levels (|Q1246); a record keeps what was seen.
r = g.__run('load');
check('the list starts with Flies, Ammonia, Fungus and Wilting, each with its levels and its picture, then the pellets\' question (S12-U26)', r.data.observations.map(o => o.name + ':' + o.kind + ':' + o.levels.join('/') + ':' + o.picture).join(' ') ===
  'Flies:Insects:A few/Lots/Out of control: action taken:flies Ammonia:Smell:Faint/Strong/Overpowering: action taken:smell Fungus:Growth:A few/Lots/Covering it:fungus Wilting:Growth:Some leaves/The whole plant:wilting Not dissolved yet:Feed:No dissolution at all/Dissolving/Almost dissolved/Dissolved:pellets', r.data.observations);
r = g.__run('logSaveMany', { rows: [{ key: 'o', bale: B2, date: '2026-12-20', notes: 'lots of small flies, and mushrooms on top', observed: [{ name: 'flies', level: 'lots' }, { name: 'Fungus', level: 'A few', face: 'Top', along: 0.4123, across: 0.6 }] }] });
const LO = r.data.results[0].id, lo = r.data.log.find(x => x.id === LO);
check('a record keeps what was seen, by name and level, and fungus where it was tapped', r.success && !!LO && lo.observed.length === 2 && lo.observed[0].name === 'Flies' && lo.observed[0].level === 'Lots' &&
  lo.observed[1].face === 'Top' && lo.observed[1].along === 0.41 && lo.observed[1].across === 0.6 && lo.notes === 'lots of small flies, and mushrooms on top', lo);
check('the Log tab reads it plainly, a line each', tab('Log').data.find(x => x[col('Log', 'Log ID')] === LO)[col('Log', 'Observed')] === 'Flies: Lots\nFungus: A few @ Top 0.41 0.60', tab('Log').data.find(x => x[col('Log', 'Log ID')] === LO));
r = g.__run('logSaveMany', { rows: [{ key: 'o', bale: B2, date: '2026-12-20', observed: [{ name: 'Flies', level: 'Out of control: action taken' }] }] });
check('a record with only what was seen is enough; a level with a colon in it reads back whole', r.success && r.data.log[0].observed[0].level === 'Out of control: action taken', r.data.log);
r = g.__run('logSaveMany', { rows: [{ key: 'a', bale: B2, date: '2026-12-20', observed: [{ name: 'Gnats', level: 'Lots' }] }, { key: 'b', bale: B2, date: '2026-12-20', observed: [{ name: 'Flies', level: 'Some' }] },
  { key: 'c', bale: P1, date: '2026-12-20', observed: [{ name: 'Fungus', level: 'Lots', face: 'Top', along: 0.5, across: 0.5 }] }] });
check('one not on the list, or a level not its own, is refused; a pile\'s fungus keeps no spot', /isn't a common observation yet/.test(r.data.results[0].error) && /A few, Lots, Out of control/.test(r.data.results[1].error) &&
  tab('Log').data.find(x => x[col('Log', 'Log ID')] === r.data.results[2].id)[col('Log', 'Observed')] === 'Fungus: Lots', r.data.results);
// A new one (|Q1247): its name, kind and two to four levels; on everyone's list at once.
refused('a new observation needs a name', g.__run('observationAdd', { name: ' ', kind: 'Insects', levels: ['A few', 'Lots'] }), 'Give it a name');
refused('…two levels at least', g.__run('observationAdd', { name: 'Gnats', kind: 'Insects', levels: ['Lots'] }), 'two to four levels');
refused('…and isn\'t on the list already', g.__run('observationAdd', { name: 'flies', kind: 'Insects', levels: ['A few', 'Lots'] }), 'on the list already');
r = g.__run('observationAdd', { name: 'Gnats', kind: 'Insects', levels: ['A few', ' Lots ', ''] });
check('a new observation goes on the list, with its levels; no picture of its own yet', r.success && r.data.data.observations.slice(-1)[0].name === 'Gnats' && r.data.data.observations.slice(-1)[0].levels.join('/') === 'A few/Lots' &&
  r.data.data.observations.slice(-1)[0].picture === '' && tab('Observations').data.slice(-1)[0][col('Observations', 'By')] !== '', r.data);
r = g.__run('observationAdd', { name: 'Rotten eggs', kind: 'Smell', levels: ['Faint', 'Strong'] });
check('any smell is drawn as Smell\'s gas (|C1848)', r.data.data.observations.find(o => o.name === 'Rotten eggs').picture === 'smell', r.data.data.observations);
r = g.__run('logSaveMany', { rows: [{ key: 'a', bale: B2, date: '2026-12-20', notes: 'gnats', observed: [{ name: 'Gnats', level: 'Lots' }] }] });
check('…and a record can have it at once', r.success && r.data.log[0].observed[0].name === 'Gnats', r.data);
// Wilting is on a plant (Dec 30, "wilting should be an observation by the plant"): its line names the planting.
const PW = g.__run('plantingAdd', { bale: B2, what: 'Romaine', planted: '2026-11-01', along: 0.5, across: 0.5, face: 'Top' }).data.data.plantings.find(p => p.what === 'Romaine').id;
r = g.__run('logSaveMany', { rows: [{ key: 'w', bale: B2, date: '2026-12-21', observed: [{ name: 'Wilting', level: 'The whole plant', plant: PW }] }, { key: 'x', bale: P1, date: '2026-12-21', observed: [{ name: 'Wilting', level: 'Some leaves', plant: PW }] }] });
const wRow = id => tab('Log').data.find(x => x[col('Log', 'Log ID')] === id)[col('Log', 'Observed')];
check('a wilting plant: the Log tab names its planting, and it reads back', r.success && wRow(r.data.results[0].id) === 'Wilting: The whole plant @ plant ' + PW &&
  r.data.log.find(x => x.id === r.data.results[0].id).observed[0].plant === PW, [wRow(r.data.results[0].id), r.data.log.find(x => x.id === r.data.results[0].id)]);
check('…a pile\'s keeps no plant', wRow(r.data.results[1].id) === 'Wilting: Some leaves', wRow(r.data.results[1].id));
// A Sheet that had the list before Wilting gets it once, beside the gardeners' own.
const obsTab = tab('Observations');
obsTab.data = obsTab.data.filter(x => x[0] !== 'O-wilting');
g.__cache.schema = '';
r = g.__run('load');
check('a Sheet with the list from before gets Wilting added, once, after the ones it had', r.data.observations.filter(o => o.name === 'Wilting').length === 1 && r.data.observations.slice(-1)[0].name === 'Wilting' &&
  r.data.observations.some(o => o.name === 'Gnats'), r.data.observations.map(o => o.name));
g.__cache.schema = '';
check('…and not again', g.__run('load').data.observations.filter(o => o.name === 'Wilting').length === 1, '');
// S12-U26: the pellets' question. A Sheet without one gets Not dissolved yet, drawn as pellets, with four levels.
const pel = () => g.__run('load').data.observations.filter(o => o.picture === 'pellets');
check('the pellets\' question: Not dissolved yet, four levels, drawn as pellets (S12-U26)', pel().length === 1 && pel()[0].name === 'Not dissolved yet' &&
  pel()[0].levels.join('|') === 'No dissolution at all|Dissolving|Almost dissolved|Dissolved', pel());
// A gardener's own Not dissolved yet, with two levels and no picture, as on the live Sheet (|Q1277 (a)): it becomes
// the pellets' question, the two missing levels put in their place, and no second one is made.
obsTab.data = obsTab.data.filter(x => x[0] !== 'O-pellets');
const OH = obsTab.data[0];
obsTab.data.push(OH.map(h => ({ 'Observation ID': 'O-mine', Name: 'Not dissolved yet', Kind: 'Pellets', Levels: 'No dissolution at all|Almost dissolved', Picture: '', Added: '2026-12-30 9:00', By: 'A001', Removed: '' })[h] || ''));
// The live cache still says the last round's schema, r15 (|C1952: the upgrade never ran): the full check must run anyway.
g.__cache.schema = 'r15';
r = g.__run('load');
const mineNow = r.data.observations.filter(o => o.name === 'Not dissolved yet');
check('…a gardener\'s own becomes it: Dissolving and Dissolved put in their place, drawn as pellets, still one', mineNow.length === 1 && mineNow[0].id === 'O-mine' && mineNow[0].picture === 'pellets' &&
  mineNow[0].levels.join('|') === 'No dissolution at all|Dissolving|Almost dissolved|Dissolved', mineNow);
g.__cache.schema = '';
check('…and it\'s left as it is after', g.__run('load').data.observations.filter(o => o.picture === 'pellets').length === 1, '');

// Sign-in and the gate (S12-P3): the after survey opens the Bale Class; each gardener has only their own.
const ADMIN = g.__token;
const LINK_HEAD = ['Link', 'Made', 'Survey', 'Event ID', 'Event', 'Check-in ID', 'Volunteer ID', 'Name', 'Email', 'Answered'];
const PASS = 'a'.repeat(32), OPEN_LATER = 'b'.repeat(32), NO_EMAIL = 'c'.repeat(32);
const checkin = g.__other(setting('Check-in Sheet'), { 'Survey Links': [LINK_HEAD,
  [PASS, '2026-12-19 9:00', 'After', 'E001', 'Bale Gardening Workshop', 'C001', 'V001', 'Pat Sample', 'Gardener@Example.org', '2026-12-19 10:15'],
  [OPEN_LATER, '2026-12-19 9:00', 'After', 'E001', 'Bale Gardening Workshop', 'C002', 'V002', 'Lee Sample', 'lee@example.org', ''],
  [NO_EMAIL, '2026-12-19 9:00', 'After', 'E001', 'Bale Gardening Workshop', 'C003', 'V003', 'Sam Sample', '', '2026-12-19 10:20']] });
g.__token = '';
refused('an email with no account and no after survey can\'t sign in', g.__run('signInStart', { email: 'someone@example.org' }), '^The HABO Bale Gardener web app is only available after attending a Bale Gardening Workshop and completing its survey\\.$');
refused('nor an email whose after survey isn\'t sent yet', g.__run('signInStart', { email: 'lee@example.org' }), 'only available after attending');
refused('a link that isn\'t a survey\'s is refused', g.__run('passIn', { pass: 'f'.repeat(32) }), 'isn\'t one HABO Bale Gardener knows');
refused('a survey link not answered yet doesn\'t open it', g.__run('passIn', { pass: OPEN_LATER }), '^Send your workshop survey first\\. Its link is in your email\\.$');
refused('a survey with no email can\'t make an account', g.__run('passIn', { pass: NO_EMAIL }), 'no email');
check('nothing is made by those', tab('Accounts').getLastRow() === 2, tab('Accounts').data);
r = g.__run('passIn', { pass: PASS });
const PAT = r.success && r.data.token;
check('the survey\'s link signs the phone in, to an account for its email', r.success && !!PAT && r.data.data.me.label === 'Pat S.' && r.data.data.me.admin === false, r);
const acct = tab('Accounts').data.find(x => x[1] === 'gardener@example.org');
check('the account: email, first and last name, came by the after survey, its check-in', !!acct && acct.slice(1, 6).join('|') === 'gardener@example.org|Pat|Sample|After survey|C001', tab('Accounts').data);
check('Pat sees no one else\'s garden, and only the templates among plans', r.data.data.gardens.length === 0 && r.data.data.bales.length === 0 && r.data.data.log.length === 0 &&
  r.data.data.plans.every(p => p.kind === 'Template') && r.data.data.notes.length === 0 && r.data.data.plantings.length === 0 && r.data.data.greenhouse.length === 0, r.data.data);
check('the Devices tab keeps a fingerprint, never the phone\'s secret', tab('Devices').getLastRow() === 3 && !tab('Devices').data.some(row => row.some(v => String(v).includes(PAT))), tab('Devices').data);
r = g.__run('passIn', { pass: PASS });
check('the link again, on another phone: the same account', r.success && tab('Accounts').getLastRow() === 3 && r.data.token !== PAT, tab('Accounts').data);
{ // Round 2: an account made before the workshop (the admin's) gets its workshop check-in from its survey's link, for the follow-up.
  const ADMIN_PASS = 'd'.repeat(32);
  checkin.getSheetByName('Survey Links').data.push([ADMIN_PASS, '2026-12-19 9:00', 'After', 'E001', 'Bale Gardening Workshop', 'C009', 'V009', 'Owner Sample', 'owner@example.org', '2026-12-19 10:30']);
  const before = tab('Accounts').data.find(x => x[1] === 'owner@example.org').slice();
  const rr = g.__run('passIn', { pass: ADMIN_PASS });
  const after = tab('Accounts').data.find(x => x[1] === 'owner@example.org');
  check('round 2: the admin\'s account, made before, gets its workshop check-in from the survey link (no second account)', rr.success && !before[5] && after[5] === 'C009' &&
    tab('Accounts').getLastRow() === 3 && rr.data.data.me.admin === true, [before, after]);
  rr.success && g.__run('passIn', { pass: PASS });
  check('…and a check-in it has already is kept', tab('Accounts').data.find(x => x[1] === 'gardener@example.org')[5] === 'C001', '');
}

{ // Round 3 (|Q1192 (a)): any of a workshop's surveys, answered, opens it; and a switch for people who didn't come to a workshop.
  const NINETY = 'e'.repeat(32);
  checkin.getSheetByName('Survey Links').data.push([NINETY, '2026-12-19 9:00', '90-day', 'E001', 'Bale Gardening Workshop', 'C010', 'V010', 'Lou Sample', 'lou@example.org', '2026-12-19 11:00']);
  const tok0 = g.__token; g.__token = '';
  const rl = g.__run('passIn', { pass: NINETY });
  const lou = tab('Accounts').data.find(x => x[1] === 'lou@example.org');
  check('round 3: a 90-day survey\'s link opens it too, for someone who skipped the after survey', rl.success && !!lou && lou[4] === '90-day survey' && lou[5] === 'C010', lou);
  refused('someone who never came to a workshop still can\'t sign in', g.__run('signInStart', { email: 'walkby@example.org' }), 'only available after attending');
  const openRow = tab('Settings').data.find(x => x[0] === 'Open to people who didn\'t come to a workshop');
  check('Settings has Open to people who didn\'t come to a workshop, No', !!openRow && openRow[1] === 'No', openRow);
  openRow[1] = 'Yes';
  check('with it Yes, they can: a code is sent', g.__run('signInStart', { email: 'walkby@example.org' }).success, '');
  openRow[1] = 'No';
  g.__token = tok0;
}

// Pat's own garden, and the admin's, each kept apart.
g.__token = PAT;
// The details are every gardener's (|Q1146 (a)): only an admin adds one or changes its kind; anyone adds a choice.
refused('a gardener can\'t add a detail every bale keeps', g.__run('fieldAdd', { name: 'Color', kind: 'Text' }), 'Only HABO\'s admins add a detail');
refused('…nor change a detail\'s kind', g.__run('fieldChange', { name: 'Bale type', kind: 'Text' }), 'Only HABO\'s admins');
check('…but adds a choice to a list', g.__run('fieldChoiceAdd', { name: 'Bale type', choice: 'Rye' }).success, '');
r = g.__post('gardenSave', { garden: { name: 'Pat\'s bales', rows: 1, cols: 2 } });
const PG = r.data.gardens[0].id, PB = r.data.bales[0].id;
{ // The tour's garden (|Q1190 (a)): Shown in the tour, Yes. Anyone signed in can look at it, and not change it.
  const gRow = tab('Gardens').data.find(x => x[0] === G), col = tab('Gardens').data[0].indexOf('Shown in the tour');
  check('Gardens has a Shown in the tour column', col > -1, tab('Gardens').data[0]);
  gRow[col] = 'Yes';
  const tl = g.__run('tourLoad');
  check('round 3: the tour\'s garden, for Pat: only that garden, its bales and records, whose it is, and Pat still signed in as Pat', tl.success && tl.data.gardens.length === 1 &&
    tl.data.gardens[0].id === G && tl.data.bales.length > 0 && tl.data.bales.every(b => b.garden === G) && tl.data.viewing.garden === G && tl.data.me.label === 'Pat S.' && tl.data.survey === null, tl.data && tl.data.viewing);
  refused('…and Pat can\'t change it', g.__run('plantingAdd', { bale: tl.data.bales[0].id, what: 'Okra', planted: '2026-12-20', along: 0.5, across: 0.5 }), 'isn\'t in the Sheet');
  check('…nor does it become Pat\'s', !g.__run('load').data.gardens.some(x => x.id === G), '');
  gRow[col] = '';
  check('with no garden Shown in the tour, there\'s none to show', g.__run('tourLoad').data.garden === null, '');
}
check('Pat sets up a garden, and sees only it', r.success && r.data.gardens.length === 1 && r.data.bales.length === 2, r);
const admin = id => g.__run('load', { token: ADMIN }).data;
check('the admin doesn\'t see Pat\'s garden', !admin().gardens.some(x => x.id === PG) && admin().gardens.some(x => x.id === G), admin().gardens.map(x => x.name));
const adminLog = admin().log[0].id, adminNote = admin().notes[0].id, adminPlanting = admin().plantings[0].id, adminGh = tab('Greenhouse').data[1][col('Greenhouse', 'Row ID')];
refused('Pat can\'t change the admin\'s garden', g.__run('gardenSave', { garden: { id: G, name: 'Mine now' } }), 'garden isn\'t in the Sheet');
refused('or add a bale to it', g.__run('baleAdd', { garden: G, row: 1 }), 'garden isn\'t in the Sheet');
refused('or change one of its bales', g.__run('baleSave', { bale: { id: B1, name: 'Mine now' } }), 'bale isn\'t in the Sheet');
refused('or tick its days', g.__run('stepSet', { bale: B1, day: 3, done: true }), 'bale isn\'t in the Sheet');
refused('or plant on it', g.__run('plantingAdd', { bale: B1, what: 'Bean', planted: '2026-12-20', along: 0.5, across: 0.5 }), 'bale isn\'t in the Sheet');
refused('or note on its garden', g.__run('noteAdd', { garden: G, at: '2026-12-20T10:00', text: 'Hello' }), 'garden isn\'t in the Sheet');
refused('or keep its greenhouse', g.__run('greenhouseSaveMany', { garden: G, rows: [{ key: 1, date: '2026-12-20', lo: 50, hi: 70 }] }), 'garden isn\'t in the Sheet');
r = g.__run('logSaveMany', { rows: [{ key: 1, bale: B1, date: '2026-12-20', temp: 90 }, { key: 2, id: adminLog, bale: PB, date: '2026-12-20', temp: 90 }, { key: 3, bale: PB, date: '2026-12-20', temp: 88 }] });
check('or log for its bales, or change its log rows; Pat\'s own row saves', r.success && /bale isn't in the Sheet/.test(r.data.results[0].error) && /row isn't in the Sheet/.test(r.data.results[1].error) && !!r.data.results[2].id, r);
refused('or remove its log row', g.__run('logRemove', { id: adminLog }), 'record isn\'t in the Sheet');
refused('or its note', g.__run('noteRemove', { id: adminNote }), 'record isn\'t in the Sheet');
refused('or its planting', g.__run('plantingRemove', { id: adminPlanting }), 'record isn\'t in the Sheet');
refused('or its greenhouse row', g.__run('greenhouseRemove', { id: adminGh }), 'record isn\'t in the Sheet');
refused('or copy, rename or change the admin\'s own plan', g.__run('planCopy', { from: M }), 'plan isn\'t in the Sheet');
refused('(rename)', g.__run('planSave', { id: M, name: 'Mine now' }), 'plan isn\'t in the Sheet');
refused('(a step)', g.__run('planStepSaveMany', { plan: M, steps: [{ key: 1, day: 2, treatment: 'x' }] }), 'plan isn\'t in the Sheet');
refused('(remove a step)', g.__run('planStepRemove', { id: S18 }), 'isn\'t in the Sheet');
refused('or give a bale the admin\'s plan', g.__run('baleSave', { bale: { id: PB, name: 'Bale 1', plan: M } }), 'plan isn\'t in the Sheet');
r = g.__run('planCopy', { from: 'T-traditional', name: 'Pat\'s plan' });
check('Pat copies a template: the copy is Pat\'s, and the admin doesn\'t see it', r.success && r.data.data.plans.some(p => p.id === r.data.id && p.kind === 'Mine') && !admin().plans.some(p => p.id === r.data.id), r);
check('the admin\'s data is as it was', admin().log.find(x => x.id === adminLog).temp !== 90 && admin().gardens.find(x => x.id === G).name === 'Greenhouse garden', admin().log);

// On another phone, by email and a code (the Litter Class's way).
g.__token = '';
g.__sent.length = 0;
r = g.__run('signInStart', { email: 'gardener@example.org' });
const mail = g.__sent[0];
check('an account\'s email gets a code, from Emails from, masked on the page', r.success && r.data.sentTo === 'g•••@example.org' && mail.to === 'gardener@example.org' && mail.from === 'Help A Brother Out Foundation <habo@example.org>' &&
  /^\d{6} is your HABO Bale Gardener code$/.test(mail.subject) && /^Hi Pat,/.test(mail.plain) && /works for 10 minutes/.test(mail.plain), [r, mail]);
const code = /code is (\d{6})/.exec(mail.plain)[1];
check('the code is kept only as a fingerprint', !Object.values(g.__cache).some(v => String(v) === code), Object.keys(g.__cache));
refused('a wrong code is refused', g.__run('signInCode', { email: 'gardener@example.org', code: code === '000000' ? '111111' : '000000' }), 'code isn\'t right');
r = g.__run('signInCode', { email: 'gardener@example.org', code });
check('the right code signs that phone in, to the same account', r.success && !!r.data.token && r.data.data.me.label === 'Pat S.' && r.data.data.gardens.some(x => x.id === PG) && tab('Accounts').getLastRow() === 4, r);
refused('a code works once', g.__run('signInCode', { email: 'gardener@example.org', code }), 'run out');
for (let i = 0; i < 5; i++) g.__run('signInStart', { email: 'gardener@example.org' });
refused('5 codes an hour at most', g.__run('signInStart', { email: 'gardener@example.org' }), '5 codes in the last hour');
for (let i = 0; i < 5; i++) g.__run('signInCode', { email: 'gardener@example.org', code: 'x' });
refused('5 wrong codes, and it waits 15 minutes', g.__run('signInCode', { email: 'gardener@example.org', code: /code is (\d{6})/.exec(g.__sent[g.__sent.length - 1].plain)[1] }), 'Too many wrong codes');
// Lee sends the survey later: then Lee's email signs in too, and the account is made with the code.
checkin.sheets['Survey Links'].data[2][9] = '2026-12-20 8:00';
g.__sent.length = 0;
r = g.__run('signInStart', { email: 'LEE@example.org' });
check('once the survey is sent, its email gets a code', r.success && g.__sent.length === 1 && /^Hi Lee,/.test(g.__sent[0].plain), r);
r = g.__run('signInCode', { email: 'lee@example.org', code: /code is (\d{6})/.exec(g.__sent[0].plain)[1] });
check('and the code makes the account', r.success && r.data.data.me.label === 'Lee S.' && tab('Accounts').data.some(x => x[1] === 'lee@example.org' && x[4] === 'After survey'), r);
g.__mailFails = true;
refused('a code that can\'t be sent says so', g.__run('signInStart', { email: 'owner@example.org' }), 'couldn\'t be sent just now');

// Signing out, and an account closed in the Sheet.
r = g.__run('signOut', { token: PAT });
check('signing out ends that phone\'s sign-in', r.success && /signed-out/.test(g.__run('load', { token: PAT }).code) && tab('Devices').data.find(x => x[1] === acct[0] && x[6] !== '') !== undefined, tab('Devices').data);
const lee = tab('Accounts').data.find(x => x[1] === 'lee@example.org');
const leeToken = g.__run('passIn', { pass: OPEN_LATER }).data.token;
lee[7] = '2026-12-21T09:00';   // a date in Removed, typed in the Sheet
check('a date in Removed closes an account: its phones are signed out', g.__run('load', { token: leeToken }).code === 'signed-out', g.__run('load', { token: leeToken }));
refused('and its email can\'t sign in again, by code', g.__run('signInStart', { email: 'lee@example.org' }), 'account is closed');
refused('or by its survey link, which makes no new account', g.__run('passIn', { pass: OPEN_LATER }), 'account is closed');
check('(still one account for that email)', tab('Accounts').data.filter(x => x[1] === 'lee@example.org').length === 1, tab('Accounts').data);
g.__token = ADMIN;
g.__errors.length = 0;

// Round 3 on a Sheet from round 2, shaped like the real one: the templates are made, each bale
// gets the template for its fertilizer, and each reading not removed is copied into the log.
const u = load({ now: Date.parse('2026-12-21T18:00:00Z') });
const put = (name, rows) => { const sh = u.__book.insertSheet(name); sh.data = rows.map(x => x.slice()); };
// Its owner signs in (S12-P3) after the upgrade has run, and gets the garden from before sign-in.
const signInU = () => {
  u.__run('load');
  u.__book.getSheetByName('Settings').data.find(x => x[0] === 'Emails from')[1] = 'habo@example.org';
  const res = u.__signIn('owner@example.org');
  u.__errors.length = 0;
  return res;
};
put('Bale fields', [['Field', 'Kind', 'Order'], ['Came from', 'Text', 1], ['Cost', 'Money', 2], ['Watering', 'Text', 3]]);
put('Gardens', [['Garden ID', 'Name', 'Place', 'Rows', 'Columns', 'Start date', 'Created', 'Updated'], ['Gold', 'Test garden', 'Greenhouse', 2, 2, '2026-11-28', '2026-12-20T17:05', '2026-12-20T17:05']]);
put('Bales', [['Bale ID', 'Garden ID', 'Name', 'Row', 'Column', 'Fertilizer', 'Fertilizer name', 'Start date', 'Finished', 'Created', 'Updated', 'Came from', 'Cost', 'Watering'],
  ['Ba', 'Gold', 'Bale 2', 1, 1, 'Traditional', '', '', '', '2026-12-20T17:05', '2026-12-20T17:07', '', '', ''],
  ['Bb', 'Gold', 'Bale 3', 1, 2, 'Traditional', '', '', '', '2026-12-20T17:05', '2026-12-20T17:06', '', '', ''],
  ['Bc', 'Gold', 'Bale 1', 2, 1, '', '', '', '', '2026-12-20T17:05', '2026-12-20T17:07', '', '', ''],
  ['Bd', 'Gold', 'Bale 4', 2, 2, 'Organic', 'earthworm castings', '2026-11-28', '', '2026-12-20T17:05', '2026-12-21T10:24', '', '', '']]);
put('Schedule', [['Day', 'Traditional', 'Organic', 'Water']].concat(g.__book.getSheetByName('Schedule').data.slice(1)));
put('Steps', [['Bale ID', 'Day', 'Done', 'At', 'Note']]);
put('Readings', [['Reading ID', 'Bale ID', 'Taken', 'Temperature (°F)', 'Note', 'Added', 'Removed'],
  ['Rk', 'Bd', '2026-11-28T10:23', 60, '', '2026-12-21T10:24', ''],
  ['Rx', 'Ba', '2026-11-29T10:00', 70, 'a mistake', '2026-12-21T10:25', '2026-12-21T10:26']]);
put('Plantings', [['Planting ID', 'Bale ID', 'What', 'Planted', 'Along', 'Across', 'Note', 'Added', 'Removed', 'Face']]);
put('Notes', [['Note ID', 'Garden ID', 'Bale ID', 'At', 'Text', 'Added', 'Removed']]);
put('Settings', [['Setting', 'Value'], ['Traditional planting day', 12], ['Organic planting day', 17], ['Book credit', '']]);
const claimed = signInU();
check('an admin\'s first sign-in takes the garden from before sign-in, so it stays open to them', claimed.success && claimed.data.data.gardens.length === 1 && u.__book.getSheetByName('Gardens').data[1][u.__book.getSheetByName('Gardens').data[0].indexOf('Owner')] !== '', claimed);
r = u.__run('load');
const ub = id => r.data.bales.find(b => b.id === id);
check('upgrade: the two templates are made, and compost\'s', r.success && r.data.plans.length === 3 && r.data.plans.find(p => p.id === 'T-organic').steps.length === 13, r.success ? r.data.plans.map(p => p.name) : r);
check('upgrade: each bale gets the template for its fertilizer', ub('Ba').plan === 'T-traditional' && ub('Bb').plan === 'T-traditional' && ub('Bd').plan === 'T-organic' && ub('Bc').plan === '', r.data.bales.map(b => b.name + ':' + b.plan));
check('upgrade: start dates are each bale\'s own, the garden\'s not copied in', ub('Bd').start === '2026-11-28' && ub('Ba').start === '' && ub('Bb').start === '' && ub('Bc').start === '', r.data.bales.map(b => b.name + ':' + b.start));
check('upgrade: the reading is copied into the log, the removed one isn\'t', r.data.log.length === 1 && r.data.log[0].bale === 'Bd' && r.data.log[0].date === '2026-11-28' && r.data.log[0].time === '10:23' && r.data.log[0].temp === 60, r.data.log);
check('upgrade: the Log tab names the bale', u.__book.getSheetByName('Log').data[1].slice(0, 4).join('|') === '2026-11-28|10:23|Bale 4|60', u.__book.getSheetByName('Log').data[1]);
check('upgrade: Readings and the garden\'s Start date stay in the Sheet as they were', u.__book.getSheetByName('Readings').getLastRow() === 3 && u.__book.getSheetByName('Gardens').data[1][5] === '2026-11-28', '');
check('upgrade: Plan ID is added at the end of Bales, after the details, then a pile\'s columns', u.__book.getSheetByName('Bales').data[0].slice(-5).join() === 'Watering,Plan ID,Kind,Pile kind,Size', u.__book.getSheetByName('Bales').data[0]);
r = u.__run('load');
check('upgrade: only once', r.data.log.length === 1 && r.data.plans.length === 3 && u.__book.getSheetByName('Plan steps').getLastRow() === 33, [r.data.log.length, r.data.plans.length]);
// If the Plans tab were deleted by hand, the templates come back, but the readings aren't copied twice.
delete u.__book.sheets.Plans;
r = u.__run('load');
check('upgrade again, Plans deleted by hand: the templates come back, the log isn\'t doubled', r.data.plans.length === 3 && r.data.log.length === 1 && r.data.plans.find(p => p.id === 'T-compost').steps.length === 7, [r.data.plans.length, r.data.log.length]);
check('upgrade: Settings gets the weather\'s place, added to the tab it had', u.__book.getSheetByName('Settings').data.some(x => x[0] === 'Weather place' && x[1] === 'Montgomery, AL') && u.__book.getSheetByName('Settings').getLastRow() === 13, u.__book.getSheetByName('Settings').data);
check('upgrade: the book\'s credit filled in where it was blank (Joel Karsten, page 20)', r.data.settings.credit === 'Joel Karsten\'s Straw Bale Solutions, page 20, its At-a-Glance Conditioning Summary Chart', r.data.settings.credit);
put('Settings', [['Setting', 'Value'], ['Book credit', 'Joel Karsten\'s Straw Bale Solutions, page 19, its At-a-Glance Conditioning Summary Chart']]);   // as round 6 filled it in
u.__cache.schema = '';
check('a credit of page 19, as round 6 filled it in, is corrected to page 20', u.__run('load').data.settings.credit.includes('page 20'), u.__run('load').data.settings.credit);
check('upgrade: a garden from before is in a greenhouse', r.data.gardens[0].greenhouse === true, r.data.gardens[0]);
check('no errors logged by the upgrade', u.__errors.length === 0, u.__errors);

// |S12-P4 (Dec 27, |C1696): the sayings, found through the check-in Sheet's link to the litter Sheet. Kept under
// the litter Sheet's own id, so a link put in, or changed, is read at once; with no link, nothing is kept.
const sy = load({ now: Date.parse('2026-12-27T17:00:00Z') });
sy.__run('load');
const ciSet = [['Setting', 'Value'], ['Sayings: the litter page Sheet', '']];
const ciBook = sy.__other(sy.__book.getSheetByName('Settings').data.find(x => x[0] === 'Check-in Sheet')[1] || 'CHECKINTESTID00000000000000', { Settings: ciSet });
const ciLink = v => ciBook.getSheetByName('Settings').getRange(2, 2).setValue(v);
if (!sy.__book.getSheetByName('Settings').data.find(x => x[0] === 'Check-in Sheet')[1]) sy.__book.getSheetByName('Settings').data.find(x => x[0] === 'Check-in Sheet')[1] = 'CHECKINTESTID00000000000000';
let sr = sy.__post('sayings');
check('sayings: with the check-in\'s link blank, none, and no error', sr.success && sr.data.sayings.length === 0, sr);
sy.__other('LITTERSHEETTESTID0000000000', { Settings: [['Setting', 'Value'], ['Sayings while a collection starts', 'Every piece counts.\nLeave it better than you found it.']] });
ciLink('https://docs.google.com/spreadsheets/d/LITTERSHEETTESTID0000000000/edit?gid=1#gid=1');
sr = sy.__post('sayings');
check('sayings: the link put in is read at once, not after a wait', sr.success && JSON.stringify(sr.data.sayings) === '["Every piece counts.","Leave it better than you found it."]', sr);
sy.__other('OTHERLITTERSHEETID000000000', { Settings: [['Setting', 'Value'], ['Sayings while a collection starts', 'A new one.']] });
ciLink('OTHERLITTERSHEETID000000000');
sr = sy.__post('sayings');
check('sayings: a changed link is read at once too', sr.success && JSON.stringify(sr.data.sayings) === '["A new one."]', sr);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
