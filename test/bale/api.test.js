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
let r = g.__run('load');
check('load works on an empty Sheet', r.success && r.data.gardens.length === 0, r);
check('every tab is made, with its header', ['Gardens', 'Bales', 'Schedule', 'Steps', 'Readings', 'Plantings', 'Notes', 'Settings', 'Bale fields', 'Plans', 'Plan steps', 'Log']
  .every(n => tab(n) && tab(n).data[0].length), Object.keys(g.__book.sheets));
check('the Log tab reads like the cardboard: Date, Time, Bale, Temperature, Treatment, Notes', tab('Log').data[0].slice(0, 6).join() === 'Date,Time,Bale,Temperature (°F),Treatment,Notes', tab('Log').data[0]);
const plans = r.data.plans, trad = plans.find(p => p.id === 'T-traditional'), org = plans.find(p => p.id === 'T-organic');
check('the book\'s two charts are templates', plans.length === 2 && trad.kind === 'Template' && org.kind === 'Template' && trad.name === 'The book\'s traditional' && org.name === 'The book\'s organic', plans.map(p => p.name + ':' + p.kind));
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
check('a second load makes nothing twice', r.data.plans.length === 2 && tab('Plan steps').getLastRow() === 26 && tab('Schedule').getLastRow() === 13, [tab('Plan steps').getLastRow(), tab('Schedule').getLastRow()]);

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
check('a step of your own plan is changed in place', r.success && r.data.data.plans.find(p => p.id === M).steps.find(s => s.id === s1.id).treatment === 'Water only' && tab('Plan steps').getLastRow() === 39, [r, tab('Plan steps').getLastRow()]);
r = g.__run('planStepSave', { plan: M, step: { day: 18, treatment: '', water: 'Water any new plantings', note: '' } });
check('a step is added on any day', r.success && r.data.data.plans.find(p => p.id === M).steps.slice(-1)[0].day === 18, r);
const S18 = r.data.id;
refused('a step needs its day, 1 to 365', g.__run('planStepSave', { plan: M, step: { day: 0, treatment: 'x' } }), 'Day');
refused('and something to do', g.__run('planStepSave', { plan: M, step: { day: 3 } }), 'treatment, the water or a note');
r = g.__run('planStepRemove', { id: S18 });
check('a step is removed from the plan, and stays in the Sheet marked removed', r.success && !r.data.plans.find(p => p.id === M).steps.some(s => s.id === S18) && tab('Plan steps').data[39][col('Plan steps', 'Removed')] !== '', r.success);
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
check('the dev link serves the page', /HABO Bale Gardener Class/.test(page.html) && page.title === 'HABO Bale Gardener Class', page.title);
const health = JSON.parse(g.doGet({ parameter: { health: '1' } }).s);
check('health counts the tabs', health.success && health.data.tabs.Bales === 6 && health.data.tabs.Plans === 3 && health.data.tabs.Log === 5 && health.data.tabs.Weather === 2, health);
check('an unknown action is refused', g.__run('nope').success === false, '');

// Round 3 on a Sheet from round 2, shaped like the real one: the templates are made, each bale
// gets the template for its fertilizer, and each reading not removed is copied into the log.
const u = load({ now: Date.parse('2026-12-21T18:00:00Z') });
const put = (name, rows) => { const sh = u.__book.insertSheet(name); sh.data = rows.map(x => x.slice()); };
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
r = u.__run('load');
const ub = id => r.data.bales.find(b => b.id === id);
check('upgrade: the two templates are made', r.success && r.data.plans.length === 2 && r.data.plans.find(p => p.id === 'T-organic').steps.length === 13, r.success ? r.data.plans.map(p => p.name) : r);
check('upgrade: each bale gets the template for its fertilizer', ub('Ba').plan === 'T-traditional' && ub('Bb').plan === 'T-traditional' && ub('Bd').plan === 'T-organic' && ub('Bc').plan === '', r.data.bales.map(b => b.name + ':' + b.plan));
check('upgrade: start dates are each bale\'s own, the garden\'s not copied in', ub('Bd').start === '2026-11-28' && ub('Ba').start === '' && ub('Bb').start === '' && ub('Bc').start === '', r.data.bales.map(b => b.name + ':' + b.start));
check('upgrade: the reading is copied into the log, the removed one isn\'t', r.data.log.length === 1 && r.data.log[0].bale === 'Bd' && r.data.log[0].date === '2026-11-28' && r.data.log[0].time === '10:23' && r.data.log[0].temp === 60, r.data.log);
check('upgrade: the Log tab names the bale', u.__book.getSheetByName('Log').data[1].slice(0, 4).join('|') === '2026-11-28|10:23|Bale 4|60', u.__book.getSheetByName('Log').data[1]);
check('upgrade: Readings and the garden\'s Start date stay in the Sheet as they were', u.__book.getSheetByName('Readings').getLastRow() === 3 && u.__book.getSheetByName('Gardens').data[1][5] === '2026-11-28', '');
check('upgrade: Plan ID is added at the end of Bales, after the details', u.__book.getSheetByName('Bales').data[0].slice(-2).join() === 'Watering,Plan ID', u.__book.getSheetByName('Bales').data[0]);
r = u.__run('load');
check('upgrade: only once', r.data.log.length === 1 && r.data.plans.length === 2 && u.__book.getSheetByName('Plan steps').getLastRow() === 26, [r.data.log.length, r.data.plans.length]);
// If the Plans tab were deleted by hand, the templates come back, but the readings aren't copied twice.
delete u.__book.sheets.Plans;
r = u.__run('load');
check('upgrade again, Plans deleted by hand: the templates come back, the log isn\'t doubled', r.data.plans.length === 2 && r.data.log.length === 1, [r.data.plans.length, r.data.log.length]);
check('upgrade: Settings gets the weather\'s place, added to the tab it had', u.__book.getSheetByName('Settings').data.some(x => x[0] === 'Weather place' && x[1] === 'Montgomery, AL') && u.__book.getSheetByName('Settings').getLastRow() === 7, u.__book.getSheetByName('Settings').data);
check('upgrade: the book\'s credit filled in where it was blank (Joel Karsten, page 20)', r.data.settings.credit === 'Joel Karsten\'s Straw Bale Solutions, page 20, its At-a-Glance Conditioning Summary Chart', r.data.settings.credit);
put('Settings', [['Setting', 'Value'], ['Book credit', 'Joel Karsten\'s Straw Bale Solutions, page 19, its At-a-Glance Conditioning Summary Chart']]);   // as round 6 filled it in
u.__cache.schema = '';
check('a credit of page 19, as round 6 filled it in, is corrected to page 20', u.__run('load').data.settings.credit.includes('page 20'), u.__run('load').data.settings.credit);
check('upgrade: a garden from before is in a greenhouse', r.data.gardens[0].greenhouse === true, r.data.gardens[0]);
check('no errors logged by the upgrade', u.__errors.length === 0, u.__errors);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
