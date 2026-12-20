// The Bale Gardener Class's backend (bale-backend/Code.js) in the stand-in (test/bale/gas.js).
// Run: node test/bale/api.test.js
const { load } = require('./gas');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + '  → ' + JSON.stringify(got)); } };
const refused = (name, res, words) => check(name, res.success === false && new RegExp(words, 'i').test(res.error), res);

const g = load({ now: Date.parse('2026-12-20T18:00:00Z') });
const tab = n => g.__book.getSheetByName(n);

// The Sheet, set up on first use, with the book's chart and the settings.
let r = g.__run('load');
check('load works on an empty Sheet', r.success && r.data.gardens.length === 0, r);
check('every tab is made, with its header', ['Gardens', 'Bales', 'Schedule', 'Steps', 'Readings', 'Plantings', 'Notes', 'Settings', 'Bale fields'].every(n => tab(n) && tab(n).data[0].length), Object.keys(g.__book.sheets));
const sch = r.data.schedule;
check('the chart has its 12 days', sch.length === 12 && sch[0].day === 1 && sch[11].day === 12, sch.length);
check('day 1: ½ cup, 3 cups, water to saturation', sch[0].Traditional === '½ cup' && sch[0].Organic === '3 cups' && sch[0].water === 'Water to saturation', sch[0]);
check('day 7: ¼ cup, 1½ cups (as Jeremy confirmed)', sch[6].Traditional === '¼ cup' && sch[6].Organic === '1½ cups' && sch[6].water === 'Water (warm is best)', sch[6]);
check('day 10: 10-10-10, and 3 cups with P and K', sch[9].Traditional === '1 cup 10-10-10' && sch[9].Organic === '3 cups with P and K' && sch[9].water === 'Water to wash in fertilizer', sch[9]);
check('day 12: plant today, or wait 5 more days', sch[11].Traditional === 'Plant today' && sch[11].Organic === 'Wait 5 more days' && sch[11].water === 'Water any new plantings', sch[11]);
check('each bale keeps: where it came from, its cost, its watering (|Q1116)', r.data.fields.map(f => f.name + ':' + f.kind).join() === 'Came from:Text,Cost:Money,Watering:Text', r.data.fields);
check('planting days: traditional 12, organic 17', r.data.settings.plantDay.Traditional === 12 && r.data.settings.plantDay.Organic === 17, r.data.settings);
check('the date columns are kept as plain text', tab('Readings').formats[3] === '@' && tab('Plantings').formats[4] === '@' && tab('Bales').formats[8] === '@', [tab('Readings').formats, tab('Bales').formats]);
check('a second load doesn\'t seed the chart twice', g.__run('load').data.schedule.length === 12 && tab('Schedule').getLastRow() === 13, tab('Schedule').getLastRow());

// A garden of 2 by 2: four bales, in their rows.
refused('a garden needs a name', g.__run('gardenSave', { garden: { name: ' ', rows: 2, cols: 2 } }), 'name');
refused('rows must be 1 to 12', g.__run('gardenSave', { garden: { name: 'X', rows: 0, cols: 2 } }), 'Rows');
r = g.__post('gardenSave', { garden: { name: 'ASU greenhouse', place: 'ASU', rows: 2, cols: 2, start: '2026-12-14' } });
check('a garden is saved (through the public page\'s POST too)', r.success && r.data.gardens.length === 1 && r.data.gardens[0].name === 'ASU greenhouse', r);
const G = r.data.gardens[0].id;
let bales = r.data.bales;
check('it gets four bales, Bale 1 to Bale 4, row by row', bales.length === 4 && bales.map(b => b.name + '@' + b.row + ',' + b.col).join(' ') === 'Bale 1@1,1 Bale 2@1,2 Bale 3@2,1 Bale 4@2,2', bales.map(b => b.name + '@' + b.row + ',' + b.col));
check('its start date is kept as text', tab('Gardens').data[1][5] === '2026-12-14' && r.data.gardens[0].start === '2026-12-14', tab('Gardens').data[1]);
r = g.__run('gardenSave', { garden: { id: G, name: 'ASU greenhouse', place: 'ASU', start: '2026-12-14', rows: 1, cols: 1 } });
check('changing a garden\'s settings leaves its bales be', r.data.bales.length === 4 && r.data.gardens.length === 1, r.data.bales.length);

// Bales added over time, one at a time (|Q1115 (a)).
r = g.__run('baleAdd', { garden: G, row: 1 });
let added = r.data.data.bales.find(b => b.id === r.data.id);
check('a bale added to row 1 goes at its end', added.name === 'Bale 5' && added.row === 1 && added.col === 3, added);
r = g.__run('baleAdd', { garden: G, row: 'new' });
added = r.data.data.bales.find(b => b.id === r.data.id);
check('a bale added in a new row starts it', added.name === 'Bale 6' && added.row === 3 && added.col === 1, added);
refused('a row that isn\'t there yet is refused', g.__run('baleAdd', { garden: G, row: 9 }), 'row');
r = g.__run('load');
bales = r.data.bales;
const B1 = bales[0].id, B2 = bales[1].id;

// Fertilizer bale by bale (|Q1112).
refused('fertilizer is Traditional or Organic', g.__run('baleSave', { bale: { id: B1, name: 'Bale 1', fertilizer: 'Compost' } }), 'Traditional or Organic');
r = g.__run('baleSave', { bale: { id: B1, name: 'Castings', fertilizer: 'Organic', fertilizerName: 'earthworm castings', start: '', finished: '' } });
let b1 = r.data.bales.find(b => b.id === B1);
check('a bale keeps its fertilizer and its name', b1.name === 'Castings' && b1.fertilizer === 'Organic' && b1.fertilizerName === 'earthworm castings' && b1.start === '', b1);
r = g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', fertilizer: 'Traditional', fertilizerName: '', start: '2026-12-16' } });
check('a bale can have its own start date', r.data.bales.find(b => b.id === B2).start === '2026-12-16', r.data.bales.find(b => b.id === B2));
r = g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', fertilizer: 'Traditional', start: '2026-12-16', details: { 'Came from': 'Hwy 31 farm', Cost: '$7.50', Watering: 'drip line' } } });
let d2 = r.data.bales.find(b => b.id === B2).details;
check('a bale keeps its details', d2['Came from'] === 'Hwy 31 farm' && d2.Cost === 7.5 && d2.Watering === 'drip line', d2);
check('each detail has its column in Bales', ['Came from', 'Cost', 'Watering'].every(h => tab('Bales').data[0].includes(h)), tab('Bales').data[0]);
refused('a cost needs a number', g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', details: { Cost: 'cheap' } } }), 'number');
// Details added as you go: every bale keeps it.
r = g.__run('fieldAdd', { name: 'Bale size', kind: 'Text' });
check('a detail is added for every bale', r.data.fields.length === 4 && r.data.fields[3].name === 'Bale size' && tab('Bales').data[0].includes('Bale size'), r.data.fields);
check('and the bales show it, blank', r.data.bales.every(b => b.details['Bale size'] === ''), r.data.bales.map(b => b.details));
refused('a detail can\'t be added twice', g.__run('fieldAdd', { name: 'cost', kind: 'Money' }), 'already keeps');
refused('nor take a name the bale already has', g.__run('fieldAdd', { name: 'Fertilizer', kind: 'Text' }), 'already keeps');
r = g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', fertilizer: 'Traditional', start: '2026-12-16', details: { 'Bale size': '36 x 18 x 14' } } });
check('a new detail is kept', r.data.bales.find(b => b.id === B2).details['Bale size'] === '36 x 18 x 14' && r.data.bales.find(b => b.id === B2).details.Cost === 7.5, r.data.bales.find(b => b.id === B2).details);
refused('a bale\'s start date must be a date', g.__run('baleSave', { bale: { id: B2, name: 'Bale 2', start: '12/16' } }), 'date');
refused('a bale must be in the Sheet', g.__run('baleSave', { bale: { id: 'Bnope', name: 'X' } }), 'isn\'t in the Sheet');

// Ticking off a day of conditioning.
r = g.__run('stepSet', { bale: B1, day: 7, done: true });
check('a day is ticked off', r.data.steps.some(s => s.bale === B1 && s.day === 7), r.data.steps);
r = g.__run('stepSet', { bale: B1, day: 7, done: false });
check('and unticked, in the same row', !r.data.steps.some(s => s.bale === B1 && s.day === 7) && tab('Steps').getLastRow() === 2, tab('Steps').data);

// Readings.
refused('a reading needs a temperature', g.__run('readingAdd', { bale: B1, temp: '', taken: '2026-12-15T09:00' }), 'temperature');
refused('a reading needs a date and a time', g.__run('readingAdd', { bale: B1, temp: 110, taken: '2026-12-15' }), 'date and a time');
r = g.__run('readingAdd', { bale: B1, temp: '118.4', taken: '2026-12-15T09:00', note: 'steaming' });
check('a reading is saved', r.success && r.data.data.readings.length === 1 && r.data.data.readings[0].temp === 118.4 && r.data.data.readings[0].taken === '2026-12-15T09:00', r);
const R1 = r.data.id;
check('its time is kept as text, as sent', tab('Readings').data[1][2] === '2026-12-15T09:00', tab('Readings').data[1]);

// Plantings at a spot on a bale.
refused('a planting needs what was planted', g.__run('plantingAdd', { bale: B1, what: '', planted: '2026-12-20', along: 0.5, across: 0.5 }), 'what was planted');
refused('a planting needs a spot on the bale', g.__run('plantingAdd', { bale: B1, what: 'Tomato', planted: '2026-12-20', along: 1.4, across: 0.5 }), 'spot');
r = g.__run('plantingAdd', { bale: B1, what: 'Roma tomato', planted: '2026-12-20', along: 0.25, across: 0.6 });
check('a planting is saved with its spot, on the top', r.success && r.data.data.plantings[0].along === 0.25 && r.data.data.plantings[0].across === 0.6 && r.data.data.plantings[0].face === 'Top', r);
r = g.__run('plantingAdd', { bale: B1, what: 'Marigold', planted: '2026-12-20', along: 0.5, across: 0.4, face: 'Front side' });
check('a planting on a side keeps its face (|Q1114 (a))', r.success && r.data.data.plantings.find(p => p.what === 'Marigold').face === 'Front side', r);
refused('a planting goes on a face of the bale', g.__run('plantingAdd', { bale: B1, what: 'X', planted: '2026-12-20', along: 0.5, across: 0.5, face: 'Underneath' }), 'top, a side or an end');

// Notes, and removing: the row stays, marked Removed.
r = g.__run('noteAdd', { garden: G, bale: B1, at: '2026-12-20T10:00', text: 'Castings smell earthy.' });
check('a note is saved', r.success && r.data.data.notes.length === 1, r);
r = g.__run('readingRemove', { id: R1 });
check('a removed reading leaves the page', r.success && r.data.readings.length === 0, r);
check('but stays in the Sheet, marked Removed', tab('Readings').getLastRow() === 2 && tab('Readings').data[1][6] !== '', tab('Readings').data[1]);
refused('removing something that isn\'t there', g.__run('noteRemove', { id: 'Nnope' }), 'isn\'t in the Sheet');

// A date typed into the Sheet by hand, which Sheets turns into a Date, comes back as text.
tab('Readings').data.push(['Rhand', B2, new g.Date(Date.parse('2026-12-17T15:30:00Z')), 121, 'typed in', '', '']);   // a Date of the backend's own, as Sheets hands back
r = g.__run('load');
check('a date typed by hand reads back as text', r.data.readings.some(x => x.id === 'Rhand' && x.taken === '2026-12-17T09:30'), r.data.readings);

// The web app's own link serves the page; health sets up and counts.
const page = g.doGet({ parameter: {} });
check('the dev link serves the page', /HABO Bale Gardener Class/.test(page.html) && page.title === 'HABO Bale Gardener Class', page.title);
const health = JSON.parse(g.doGet({ parameter: { health: '1' } }).s);
check('health counts the tabs', health.success && health.data.tabs.Bales === 6 && health.data.tabs.Schedule === 12 && health.data.tabs['Bale fields'] === 4, health);
check('an unknown action is refused', g.__run('nope').success === false, '');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
