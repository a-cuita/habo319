// |S12-P4 (|M2068, |Q1224): the litter page's sayings, for the wait boxes on the check-in's pages and in its admin
// window. One list, in the litter Sheet's Settings; this Sheet's Settings holds that Sheet's link.
// Run: node test/signin/sayings.test.js
const { load } = require('./gas');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + '  → ' + JSON.stringify(got).slice(0, 400)); } };

const g = load({ now: Date.parse('2026-12-26T18:00:00Z') });
check('health sets up the Sheet', g.__post('health').success, g.__errors);
const rows = () => g.__tab('Settings').getDataRange().getValues().map(r => String(r[0]));
check('Settings gets a row, "Sayings: the litter page Sheet", blank', rows().includes('Sayings: the litter page Sheet') &&
  g.getSetting_('Sayings: the litter page Sheet') === '', rows().slice(-3));

const r0 = g.__post('sayings');
check('with it blank, the page gets none, and no error', r0.success && Array.isArray(r0.data.sayings) && r0.data.sayings.length === 0 && g.__errors.length === 0, r0);

// The litter page's Sheet, as a stand-in: its Settings, with the sayings on their own lines.
const LITTER = 'LITTERSHEETTESTID0000000000';
let opened = 0;
g.SpreadsheetApp.openById = id => {
  if (id !== LITTER) throw new Error('No such Sheet');
  opened++;
  return { getSheetByName: n => n !== 'Settings' ? null : { getDataRange: () => ({ getDisplayValues: () => [
    ['Setting', 'Value'], ['Public page URL', 'https://example.org/litter/'], ['Sayings while a collection starts', 'Every piece counts.\n\n  Leave it better than you found it.  \n']] }) } };
};
g.setSetting_('Sayings: the litter page Sheet', 'https://docs.google.com/spreadsheets/d/' + LITTER + '/edit');
const cache = g.CacheService.getScriptCache();
const r1 = g.__post('sayings');
check('with the link in, read at once (nothing was kept while it was blank, |C1695): the litter Sheet\'s sayings, a line each, blank lines dropped', r1.success && JSON.stringify(r1.data.sayings) === '["Every piece counts.","Leave it better than you found it."]', r1);
g.__post('sayings');
check('kept: a second ask doesn\'t open the litter Sheet again', opened === 1, opened);
const admin = g.adminLoad();
check('the admin window\'s load carries them too', JSON.stringify(admin.sayings) === '["Every piece counts.","Leave it better than you found it."]', admin.sayings);

check('kept under the litter Sheet\'s own id', !!cache.get('litter-sayings-2:' + LITTER), null);
const OTHER = 'OTHERLITTERSHEETID000000000';
g.SpreadsheetApp.openById = () => { throw new Error('You don\'t have access'); };
g.setSetting_('Sayings: the litter page Sheet', 'https://docs.google.com/spreadsheets/d/' + OTHER + '/edit');
const r2 = g.__post('sayings');
check('a changed link is read at once; a litter Sheet it can\'t open: none, and the wait boxes go without', r2.success && r2.data.sayings.length === 0, r2);
check('…and that none is kept under the new link\'s id, not the old one\'s', cache.get('litter-sayings-2:' + OTHER) === '[]', cache.get('litter-sayings-2:' + OTHER));
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
