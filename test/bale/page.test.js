// The Bale Gardener Class's page in a browser, against the backend in the stand-in (test/bale/gas.js):
// as the dev link serves it (Page.html, calling api through google.script.run), and on the public site
// (bale/, POSTing to config.js's API_URL); at phone width, at a computer's width typed into with the
// keyboard alone, and on a phone by touch (the temperature wheel). Open-Meteo's answers are made up here.
// The clock is Dec 20, 2026.
// Run: node test/bale/page.test.js   (SHOTS=<folder> saves screenshots there)
const fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');
const { load } = require('./gas');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + '  → ' + JSON.stringify(got)); } };
const ROOT = path.join(__dirname, '..', '..'), SITE = 'https://bale.test/', API = 'https://api.test/exec';
const NOW = Date.parse('2026-12-20T18:00:00Z');   // noon in Montgomery
const SHOTS = process.env.SHOTS;
const g = load({ now: NOW });
// Signing in (S12-P3): the owner, an admin, is signed in for the checks of the garden; the check-in Sheet has
// one after survey sent (Pat) and one not yet (Lee).
g.__run('load');
g.__book.getSheetByName('Settings').data.find(x => x[0] === 'Emails from')[1] = 'habo@example.org';
g.__signIn('owner@example.org');
const ADMIN = g.__token;
const PASS = 'a'.repeat(32), NOT_YET = 'b'.repeat(32);
g.__other(g.__book.getSheetByName('Settings').data.find(x => x[0] === 'Check-in Sheet')[1], {
  // |S12-P4: its Settings has the litter page Sheet's link, for the sayings under every wait.
  Settings: [['Setting', 'Value'], ['Sayings: the litter page Sheet', 'https://docs.google.com/spreadsheets/d/LITTERSHEETTESTID0000000000/edit']],
  'Survey Links': [
  ['Link', 'Made', 'Survey', 'Event ID', 'Event', 'Check-in ID', 'Volunteer ID', 'Name', 'Email', 'Answered'],
  [PASS, '2026-12-19 9:00', 'After', 'E001', 'Bale Gardening Workshop', 'C001', 'V001', 'Pat Sample', 'gardener@example.org', '2026-12-19 10:15'],
  [NOT_YET, '2026-12-19 9:00', 'After', 'E001', 'Bale Gardening Workshop', 'C002', 'V002', 'Lee Sample', 'lee@example.org', '']] });
const data = () => g.__run('load').data;
const lastCode = () => /code is (\d{6})/.exec(g.__sent[g.__sent.length - 1].plain)[1];
const calls = [];         // each action the page sent, with how many rows
let slow = 0;             // ms the stand-in takes to answer a save, to see rows wait their turn
let slowAll = 0;          // ms it takes to answer anything, to see the page show it's working
const weatherAsked = [];  // what the page asked Open-Meteo

// token: the sign-in this phone starts with (the admin's unless given; '' for none). params: the address's, like ?pass=.
async function open(b, { preview = false, connected = false, width = 390, height = 844, touch = false, token = ADMIN, params = {}, tour = false } = {}) {
  const ctx = await b.newContext(touch ? Object.assign({}, devices['Pixel 7'], { timezoneId: 'America/Chicago', deviceScaleFactor: SHOTS ? 2 : 1 })
    : { viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: 'America/Chicago' });
  // The first-open tour (|C1466) is skipped, as a gardener who's seen it would, except where it's what's tried.
  if (!tour) await ctx.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const t = document.getElementById('tour');
      if (t) new MutationObserver(() => { if (t.open) document.getElementById('tour-skip').click(); }).observe(t, { attributes: true, attributeFilter: ['open'] });
    });
  });
  // The phone's sign-in, put in its storage once, as an earlier visit would have left it.
  await ctx.addInitScript(t => {
    try { if (!localStorage.getItem('test-seeded')) { localStorage.setItem('test-seeded', '1'); if (t) localStorage.setItem('habo-bale-token', t); } } catch (e) { /* about:blank */ }
  }, token);
  if (preview) {
    // google.script.run, as Apps Script gives it to a page it serves, answered by the stand-in's api().
    await ctx.exposeFunction('__api', async body => {
      const req = JSON.parse(body);
      calls.push({ action: req.action, rows: (req.rows || req.steps || []).length });
      if (slow && /SaveMany$/.test(req.action)) await new Promise(r => setTimeout(r, slow));
      if (slowAll && req.action !== 'load') await new Promise(r => setTimeout(r, slowAll));
      return g.api(body);
    });
    await ctx.addInitScript(p => {
      const runner = (ok, no) => ({ withSuccessHandler: f => runner(f, no), withFailureHandler: f => runner(ok, f),
        api: body => { window.__api(body).then(s => ok && ok(s), e => no && no(e)); } });
      // The address Apps Script was opened with, and the page taking ?pass= off it.
      window.__replaced = [];
      window.google = { script: { run: runner(null, null), url: { getLocation: cb => setTimeout(() => cb({ parameter: p, hash: '' }), 0) },
        history: { replace: (state, params, hash) => window.__replaced.push(params) } } };
    }, params);
  }
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(String(e)));
  pg.on('dialog', d => d.type() === 'prompt' ? d.accept('Oat') : d.accept());
  await pg.clock.install({ time: new Date(NOW) });
  await pg.route(SITE + '**', rt => {
    const u = new URL(rt.request().url());
    if (u.pathname === '/bale/config.js') return rt.fulfill({ contentType: 'text/javascript', body: 'window.BALE_CONFIG = ' + JSON.stringify({ API_URL: connected ? API : '' }) + ';' });
    const f = path.join(ROOT, u.pathname === '/preview' ? 'bale-backend/Page.html' : u.pathname);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return rt.fulfill({ status: 404, body: '' });
    rt.fulfill({ contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html', body: fs.readFileSync(f) });
  });
  await pg.route(API, rt => rt.fulfill({ contentType: 'application/json', body: g.doPost({ postData: { contents: rt.request().postData() } }).s }));
  // Open-Meteo: a made-up low and high for each day asked.
  await pg.route(/open-meteo\.com/, rt => {
    const u = new URL(rt.request().url()), time = [], lo = [], hi = [];
    weatherAsked.push(u.hostname + ' ' + u.searchParams.get('start_date') + '..' + u.searchParams.get('end_date') + ' ' + u.searchParams.get('latitude'));
    for (let d = u.searchParams.get('start_date'); d <= u.searchParams.get('end_date'); d = new Date(Date.parse(d + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10)) {
      time.push(d); lo.push(38 + time.length % 5); hi.push(60 + time.length % 7);
    }
    rt.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ daily: { time, temperature_2m_min: lo, temperature_2m_max: hi } }) });
  });
  const query = new URLSearchParams(params).toString();
  await pg.goto(preview ? SITE + 'preview' : SITE + 'bale/index.html' + (query ? '?' + query : ''));
  return { pg, errs, ctx };
}
const SAYS = ['Every piece counts.', 'Leave it better than you found it.'];
g.__other('LITTERSHEETTESTID0000000000', { Settings: [['Setting', 'Value'], ['Sayings while a collection starts', SAYS.join('\n')]] });
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
const visible = (pg, id) => pg.locator('#' + id).isVisible();
// The garden's screens are in the menu under your name (|S12-U17, |M2140): it opens, then the button.
const menu = async (pg, id, touch) => { if (!(await visible(pg, 'me-panel'))) await (touch ? pg.tap('#me-toggle') : pg.click('#me-toggle')); await (touch ? pg.tap('#' + id) : pg.click('#' + id)); };
const wide = pg => pg.evaluate(() => document.documentElement.scrollWidth);
const row = (pg, table, n) => pg.locator('#' + table + ' tbody tr').nth(n);
const cell = (pg, table, n, key) => row(pg, table, n).locator('[data-col="' + key + '"]');
// Waits for row n to show it's saved; if it doesn't, says what each row shows.
const saved = (pg, table, n) => pg.waitForFunction(([t, i]) => (document.querySelectorAll('#' + t + ' tbody tr')[i].querySelector('.bg-st') || {}).textContent === '✓ Saved', [table, n], { timeout: 10000 })
  .catch(async e => {
    console.log(await pg.evaluate(t => [...document.querySelectorAll('#' + t + ' tbody tr')].map(tr => tr.className + ' | ' + [...tr.querySelectorAll('input,select')].map(i => i.value).join(', ') + ' | ' + (tr.querySelector('.bg-st') || {}).textContent), table));
    throw e;
  });
const id = name => data().bales.find(b => b.name === name).id;
const edit = async pg => { await pg.click('#bale-edit'); await pg.waitForSelector('#bale-dialog[open]'); };

(async () => {
  const b = await chromium.launch();

  // The public site, before the backend is connected.
  let { pg, errs, ctx } = await open(b);
  check('public page, not connected: coming soon', await visible(pg, 'v-soon') && !(await visible(pg, 'v-garden')), '');
  await ctx.close();

  // The dev link: setting up the garden, in a greenhouse.
  ({ pg, errs, ctx } = await open(b, { preview: true }));
  // No garden yet (|Q1191 (a)): a page with Set up my garden, not the form straight away.
  await pg.waitForSelector('#v-nogarden:not([hidden])');
  check('round 3: no garden yet: its own page, with Set up my garden and View other gardens (round 4, |C1599)', await visible(pg, 'ng-setup') && (await pg.textContent('#ng-look')) === 'View other gardens', await pg.textContent('#ng-look'));
  await pg.click('#ng-setup');
  await pg.waitForSelector('#v-setup:not([hidden])');
  check('an admin\'s new garden is in a greenhouse unless you say not', await pg.isChecked('#g-greenhouse'), '');
  check('round 3: the form starts blank, with no bales drawn (|C1576)', (await pg.inputValue('#g-rows')) === '' && (await pg.inputValue('#g-cols')) === '' &&
    await pg.locator('#setup-preview span').count() === 0, '');
  await pg.fill('#g-name', 'Greenhouse garden');
  await pg.fill('#g-place', 'The greenhouse');
  await pg.click('#setup-save');
  check('…saved without rows and bales, it asks for them', /how many rows of bales/.test(await pg.textContent('#setup-err')), await pg.textContent('#setup-err'));
  await pg.fill('#g-rows', '2');
  await pg.fill('#g-cols', '2');
  check('…typed, they\'re drawn: four bales', await pg.locator('#setup-preview span').count() === 4, '');
  await pg.click('#setup-save');
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('the garden: four bales, drawn fresh until each has a plan and start', await pg.locator('#diagram .bg-cell').count() === 4 && await pg.locator('#diagram use[href="#bale-fresh"]').count() === 4, '');
  check('the book is credited: Joel Karsten, page 20', (await pg.textContent('#credit')).includes('Joel Karsten\'s Straw Bale Solutions, page 20'), await pg.textContent('#credit'));
  check('today, under each bale now (|M2186): it asks for each bale\'s plan, and the page has no Today card', (await pg.textContent('#diagram .bg-cell >> nth=0')).includes('Choose its plan to see its steps.') && await pg.locator('#today-list').count() === 0 &&
    (await pg.locator('#v-garden .card h2').allTextContents()).indexOf('Today') === -1, await pg.locator('#v-garden .card h2').allTextContents());
  await pg.click('#add-open');
  await pg.selectOption('#add-row', '1');
  await pg.click('#add-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#diagram .bg-cell').length === 5);

  // Bale 1: its page, in its new order, and This bale in a pop-up from Edit (4, 5).
  await pg.click('#diagram .bg-cell >> nth=0');
  await pg.waitForSelector('#v-bale:not([hidden])');
  const order = await pg.locator('#v-bale > .card:not([hidden]) h2').allTextContents();
  check('the bale page: its title card, the diagram, the temperature, then plan and record', order.join('|') === 'Bale 1|Plantings|Temperature|Plan and record', order);
  check('no Notes card on the bale page (3)', await pg.locator('#note-form').count() === 0 && !order.includes('Notes'), order);
  check('This bale is closed until Edit', !(await pg.locator('#bale-dialog').evaluate(d => d.open)), '');
  await edit(pg);
  await pg.fill('#b-name', 'Castings');
  await pg.selectOption('#b-plan', 'T-organic');
  await pg.fill('#b-start', '2026-12-14');
  await pg.fill('#b-fname', 'earthworm castings');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#bale-name').textContent === 'Castings' && !document.querySelector('#bale-dialog').open);
  check('saved from the pop-up, which closes', (await pg.textContent('#cond-today')).includes('1½ cups · Water (warm is best)'), await pg.textContent('#cond-today'));
  check('its plan, day by day: days 1 to 12, and 17; no Done buttons', await pg.locator('#cond-days li').count() === 13 && await pg.locator('#cond-days button').count() === 0, '');
  await pg.locator('#bale-top').scrollIntoViewIfNeeded();
  const top = await pg.locator('#bale-top svg').boundingBox();
  await pg.mouse.click(top.x + top.width * 0.25, top.y + top.height * 0.5);
  await pg.fill('#p-what', 'Roma tomato');
  const fits = await pg.evaluate(() => { const d = document.getElementById('p-day').getBoundingClientRect(), f = document.getElementById('plant-form').getBoundingClientRect();
    return d.right <= f.right + 0.5 && d.right <= innerWidth; });
  check('the Planted date keeps inside its form on a phone (|C1577)', fits, null);
  await shot(pg, '4a-plant-form');
  await pg.click('#plant-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#bale-plantings li').length === 1);
  check('a planting, tapped on the diagram', (await pg.textContent('#bale-plantings')).includes('1. Roma tomato · Top'), await pg.textContent('#bale-plantings'));
  check('the list of plantings has a plant\'s look: muted green (|C1444)', (await pg.locator('#bale-plantings li >> nth=0').evaluate(e => getComputedStyle(e).backgroundColor)) === 'rgb(228, 239, 220)', await pg.locator('#bale-plantings li >> nth=0').evaluate(e => getComputedStyle(e).backgroundColor));
  check('drawn as a cartoon sprout, numbered 1 (|C1433)', await pg.locator('#bale-top use.bg-sprout').count() === 1 && (await pg.textContent('#bale-top text.bg-dot-n')) === '1', '');
  check('its number dark on its white badge, easy to read (|C1439)', (await pg.locator('#bale-top text.bg-dot-n').evaluate(e => getComputedStyle(e).fill)) === 'rgb(31, 77, 31)', await pg.locator('#bale-top text.bg-dot-n').evaluate(e => getComputedStyle(e).fill));
  check('and the bale\'s cartoon has a sprout on its top', await pg.locator('#bale-art use.bg-sprout').count() === 1, '');
  check('the bale\'s page fits the phone', await wide(pg) <= 390, await wide(pg));

  // Bale 2: the book's traditional from Dec 16; its details, and a detail added, in the pop-up.
  await pg.click('#v-bale [data-back]');
  await pg.click('#diagram .bg-cell >> nth=1');
  await edit(pg);
  await pg.selectOption('#b-plan', 'T-traditional');
  await pg.fill('#b-start', '2026-12-16');
  await pg.fill('[data-detail="Came from"]', 'Hwy 31 farm');
  await pg.fill('[data-detail="Cost"]', '7.50');
  await pg.click('#field-open');
  await pg.fill('#f-name', 'Bale type');
  await pg.selectOption('#f-kind', 'Choice');
  check('a detail can be a list to choose from', await pg.isVisible('#f-choices'), '');
  await pg.fill('#f-choices', 'Grass, Wheat');
  await pg.click('#field-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#b-details [data-detail]').length === 4);
  check('a detail added in the pop-up keeps what was typed', (await pg.inputValue('[data-detail="Came from"]')) === 'Hwy 31 farm' && (await pg.inputValue('#b-plan')) === 'T-traditional', '');
  check('the list is a dropdown of its choices, and Add a choice', (await pg.locator('[data-detail="Bale type"] option').allTextContents()).join('|') === 'Not set|Grass|Wheat|Add a choice…', await pg.locator('[data-detail="Bale type"] option').allTextContents());
  slowAll = 800;
  await pg.selectOption('[data-detail="Bale type"]', '__add');
  await pg.waitForSelector('#working-box[open]');
  const veil = await pg.evaluate(() => { const b = document.querySelector('#working-box'), r = b.getBoundingClientRect(), bd = getComputedStyle(b, '::backdrop');
    const say = b.querySelector('.bg-working-saying');
    return { text: b.querySelector('.bg-working-text').textContent, saying: say && !say.hidden ? say.textContent : '', middle: Math.abs(r.top + r.height / 2 - innerHeight / 2) < 40, blur: bd.backdropFilter, over: document.elementFromPoint(10, 10) === b }; });
  check('while it saves, the whole screen dims and blurs, with what\'s happening in the middle (|C1438, |C1443), and one of the litter page\'s sayings under it (|M2068)', veil.text === 'Adding Oat…' && SAYS.includes(veil.saying) && veil.middle && /blur/.test(veil.blur) && veil.over, veil);
  await shot(pg, '1a-working');
  await pg.waitForFunction(() => document.querySelectorAll('[data-detail="Bale type"] option').length === 5);
  slowAll = 0;
  check('and it lifts when HABO answers', !(await pg.locator('#working-box').evaluate(b => b.open)), '');
  check('Add a choice puts a new one on the list, and picks it', (await pg.inputValue('[data-detail="Bale type"]')) === 'Oat' && data().fields.find(f => f.name === 'Bale type').choices.join() === 'Grass,Wheat,Oat' &&
    (await pg.inputValue('[data-detail="Came from"]')) === 'Hwy 31 farm', await pg.inputValue('[data-detail="Bale type"]'));
  await pg.click('#fc-open');
  await pg.selectOption('#fc-name', 'Watering');
  await pg.selectOption('#fc-kind', 'Choice');
  await pg.fill('#fc-choices', 'By hand, Drip line');
  await pg.click('#fc-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('[data-detail="Watering"]').tagName === 'SELECT');
  check('a detail typed as text is changed to a list', data().fields.find(f => f.name === 'Watering').choices.join() === 'By hand,Drip line', data().fields);
  await shot(pg, '1-this-bale');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#cond-today').textContent.includes('Day 5'));
  check('the details show under its name', (await pg.textContent('#bale-sub')).includes('Came from: Hwy 31 farm · Cost: $7.50') && (await pg.textContent('#bale-sub')).includes('Bale type: Oat'), await pg.textContent('#bale-sub'));

  // Plans, as in round 3: a copy of a template, changed.
  await pg.click('#v-bale [data-back]');
  await menu(pg, 'go-plans');
  await pg.click('#plans-templates li >> nth=1 >> [data-go]');
  await pg.waitForSelector('#v-plan:not([hidden])');
  // |C1841: a plan's days, each its own row in alternating light colors; a template's for reading, with no Add a step.
  const tpl = await pg.evaluate(() => ({ form: document.getElementById('plan-table').classList.contains('is-form'), rows: document.querySelectorAll('#plan-table tbody tr[data-id]').length,
    alt: [...document.querySelectorAll('#plan-table tbody tr[data-id]')].map(tr => tr.classList.contains('is-alt') ? 1 : 0).slice(0, 4).join(''), inputs: document.querySelectorAll('#plan-table input').length,
    add: document.getElementById('plan-add').hidden }));
  check('a template\'s days: one row each, in alternating light colors, nothing to type into, and no Add a step (|C1841)', tpl.form && tpl.rows === 13 && tpl.alt === '0101' && tpl.inputs === 0 && tpl.add, tpl);
  await pg.click('#plan-table tbody tr[data-id] >> nth=0');
  check('…and a tap on a template\'s day opens nothing', await pg.locator('#rec:not([hidden])').count() === 0, '');
  await pg.fill('#c-name', 'Water soak, then organic');
  await pg.click('#copy-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#plan-name').textContent === 'Water soak, then organic' && !document.getElementById('plan-add').hidden);
  // Your own plan: tap a day to open it, locked, as the log's records open; unlock it, change it, Save.
  await pg.click('#plan-table tbody tr[data-id] >> nth=0');
  await pg.waitForSelector('#rec:not([hidden])');
  check('your own plan\'s day opens with a tap, locked', (await pg.textContent('#rec-title')) === 'A step of Water soak, then organic' && await pg.isDisabled('#rec-treatment'), await pg.textContent('#rec-title'));
  await pg.click('#rec-lock');
  await pg.fill('#rec-treatment', 'Water only');
  await pg.click('#rec-save');
  await pg.waitForFunction(() => document.getElementById('rec').hidden);
  const myPlan = () => data().plans.find(p => p.name === 'Water soak, then organic');
  check('a step of your own plan, changed in its form and saved', myPlan().steps[0].treatment === 'Water only' && calls.some(c => c.action === 'planStepSaveMany') &&
    (await pg.textContent('#plan-table tbody tr[data-id] >> nth=0')).includes('Water only'), myPlan().steps[0]);
  await pg.click('#plan-add');
  await pg.waitForSelector('#rec:not([hidden])');
  check('Add a step: a new day, the day after the plan\'s last', (await pg.inputValue('#rec-day')) === '18' && (await pg.textContent('#rec-title')) === 'Add a step of Water soak, then organic', await pg.inputValue('#rec-day'));
  await pg.fill('#rec-treatment', 'Check the bale');
  await pg.click('#rec-save');
  await pg.waitForFunction(() => document.getElementById('rec').hidden && document.querySelectorAll('#plan-table tbody tr[data-id]').length === 14);
  check('…added, at the end, as its own row', myPlan().steps.slice(-1)[0].day === 18 && myPlan().steps.slice(-1)[0].treatment === 'Check the bale', myPlan().steps.slice(-1)[0]);

  // The log (11, 12, 14): the bale by dropdown, the date by calendar or typed, each row saved in the background.
  await pg.click('#v-plan [data-go="#/plans"]');
  await pg.click('#v-plans [data-back]');
  // |S12-U17: the garden's page has no row of buttons now; they're in the menu, with the Greenhouse log for a garden in one.
  check('the garden page has no row of buttons; the menu has The log, Greenhouse log, Plans, Everything recorded, Garden settings and Add another garden (|M2140)',
    await pg.locator('#v-garden button#go-log, #v-garden .bg-actions').count() === 0 &&
    (await pg.click('#me-toggle'), (await pg.locator('#me-garden button:visible').allTextContents()).join('|')) === 'The log|Greenhouse log|Plans|Everything recorded|Garden settings|Add another garden',
    await pg.locator('#me-garden button:visible').allTextContents());
  await shot(pg, '0-menu');
  await menu(pg, 'go-log');
  await pg.waitForSelector('#v-log:not([hidden])');
  check('the log shows every bale\'s rows, with a button for each bale', (await pg.locator('#log-filter .bg-chip').allTextContents()).join('|') === 'All bales|Castings|Bale 2|Bale 5|Bale 3|Bale 4' &&
    (await pg.getAttribute('#log-filter .bg-chip >> nth=0', 'aria-pressed')) === 'true', await pg.locator('#log-filter .bg-chip').allTextContents());
  // |S12-U7: the log entered in a form, not typed into the table; its date today; saved on Save, never on clicking away.
  check('the log: Add a record, and no blank row to type in (|S12-U7)', await visible(pg, 'log-add') && await pg.locator('#log-table tbody tr[data-id]').count() === 0 && await pg.locator('#log-table input').count() === 0, '');
  await pg.click('#log-add');
  await pg.waitForSelector('#rec:not([hidden])');
  const labels = await pg.locator('#rec-fields label').allTextContents();
  check('Add a record opens a form over the screen: Date (today, Dec 20), Time, Bale, Temp °F, Treatment, Common observations (S12-U18) and Notes, with Save', (await pg.textContent('#rec-title')) === 'Add a log record' &&
    (await pg.inputValue('#rec-date')) === 'Dec 20' && labels.join('|') === 'Date|Time|Bale|Temp °F|Treatment|Common observations|Notes' && await visible(pg, 'rec-save'), [await pg.inputValue('#rec-date'), labels]);
  check('a new record has no Remove; its Bale is a dropdown of the garden\'s bales, ready to pick', !(await visible(pg, 'rec-remove')) &&
    (await pg.locator('#rec-bale option').allTextContents()).join('|') === 'Bale…|Castings|Bale 2|Bale 5|Bale 3|Bale 4' && await pg.evaluate(() => document.activeElement.id) === 'rec-bale', '');
  await pg.click('#rec-date');
  check('clicking the date opens the calendar over the form, at its month (|C1426)', await visible(pg, 'calendar') && (await pg.textContent('#calendar strong')) === 'December 2026' &&
    (await pg.getAttribute('#calendar .is-picked', 'data-day')) === '2026-12-20' && await pg.evaluate(() => { const b = document.querySelector('#calendar [data-day="2026-12-15"]').getBoundingClientRect(); return document.elementFromPoint(b.left + 5, b.top + 5).closest('#calendar') !== null; }), '');
  await shot(pg, '2a-calendar');
  await pg.click('#calendar [data-day="2026-12-15"]');
  check('a day picked on the calendar goes in the box, and the calendar closes', (await pg.inputValue('#rec-date')) === 'Dec 15' && !(await visible(pg, 'calendar')), await pg.inputValue('#rec-date'));
  check('Time is the phone\'s own time picker, a new record starting at the time now (|S12-U17)', (await pg.getAttribute('#rec-time', 'type')) === 'time' &&
    (await pg.inputValue('#rec-time')) === await pg.evaluate(() => { const d = new Date(), p = n => (n < 10 ? '0' : '') + n; return p(d.getHours()) + ':' + p(d.getMinutes()); }), await pg.inputValue('#rec-time'));
  await pg.fill('#rec-time', '09:00');
  await pg.selectOption('#rec-bale', id('Castings'));
  await pg.fill('#rec-temp', '118');
  check('the plan\'s step for that bale and day is offered in Treatment', (await pg.getAttribute('#rec-treatment', 'placeholder')) === 'Plan: No fertilizer; water to saturation' && await visible(pg, 'rec-use'), await pg.getAttribute('#rec-treatment', 'placeholder'));
  if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, '2c-log-form-plan.png') });
  await pg.click('#rec-use');
  await pg.fill('#rec-notes', 'steaming');
  await shot(pg, '2b-log-form');
  const saves = () => calls.filter(c => c.action === 'logSaveMany').length, before = saves();
  await pg.click('#rec-title');
  await pg.mouse.click(4, 600);
  check('clicking away, on the form or the dimmed page around it, saves nothing: it waits for Save (|S12-U7)', saves() === before && data().log.length === 0 && await visible(pg, 'rec'), '');
  slow = 700;
  await pg.click('#rec-save');
  await pg.waitForFunction(() => document.getElementById('working-box').open);
  check('Save dims the screen, "Saving…" (|S0-U40)', (await pg.textContent('#working-box .bg-working-text')) === 'Saving…', await pg.textContent('#working-box'));
  await pg.waitForSelector('#rec', { state: 'hidden' });
  slow = 0;
  check('saved on Save, the form closes, and the record is a row in the log', data().log.length === 1 && data().log.some(x => x.date === '2026-12-15' && x.time === '09:00' && x.temp === 118 && x.notes === 'steaming' &&
    x.treatment === 'No fertilizer; water to saturation') && await pg.locator('#log-table tbody tr[data-id]').count() === 1, data().log);
  const addRec = async v => {
    await pg.click('#log-add');
    await pg.waitForSelector('#rec:not([hidden])');
    if (v.date) await pg.fill('#rec-date', v.date);
    if (v.bale) await pg.selectOption('#rec-bale', id(v.bale));
    if (v.temp) await pg.fill('#rec-temp', v.temp);
    if (v.what) await pg.fill('#rec-treatment', v.what);
    if (v.notes) await pg.fill('#rec-notes', v.notes);
    await pg.click('#rec-save');
    if (v.stays) return;
    await pg.waitForSelector('#rec', { state: 'hidden' });
  };
  await addRec({ bale: 'Bale 2', temp: '121' });
  check('a new record\'s date is today, not the row above\'s (|S12-U7)', data().log.some(x => x.temp === 121 && x.date === '2026-12-20'), data().log.find(x => x.temp === 121));
  await pg.locator('#log-table tbody tr[data-id]', { hasText: '121' }).locator('td.c-bale').click();
  await pg.waitForSelector('#rec:not([hidden])');
  await pg.click('#rec-lock');
  await pg.fill('#rec-date', '12/15');
  await pg.click('#rec-save');
  await pg.waitForSelector('#rec', { state: 'hidden' });
  for (const [bale, temp] of [['Bale 5', '99.5'], ['Bale 3', '95']]) await addRec({ date: '12/15', bale, temp });
  await addRec({ date: '12/15', temp: '90', stays: true });
  await pg.waitForFunction(() => document.querySelector('#rec-err').textContent !== '');
  check('a record with no bale says so in its form, and isn\'t saved', (await pg.textContent('#rec-err')) === 'Which bale? Choose one in Bale.' && data().log.length === 4 && await visible(pg, 'rec'), await pg.textContent('#rec-err'));
  await pg.selectOption('#rec-bale', id('Bale 4'));
  await pg.fill('#rec-notes', 'mushrooms');
  await pg.click('#rec-save');
  await pg.waitForSelector('#rec', { state: 'hidden' });
  check('fixed, it saves', data().log.length === 5 && data().log.some(x => x.notes === 'mushrooms' && x.bale === id('Bale 4')), data().log.length);
  // Edit (|Q1221 (a)): the same form, with Remove.
  check('no Edit on a record any more (|C1668)', await pg.locator('#log-table [data-edit]').count() === 0 && !(await pg.locator('#log-table thead th.c-st').isVisible()), '');
  const zebra = await pg.evaluate(() => [...document.querySelectorAll('#log-table tbody tr[data-id]')].slice(0, 2).map(t => { const c = getComputedStyle(t.cells[0]).backgroundColor; return /, 0\)$/.test(c) ? getComputedStyle(t).backgroundColor : c; }));
  check('records take turns in two light shades (|C1669)', zebra.length === 2 && zebra[0] !== zebra[1] && zebra.every(c => { const v = c.match(/\d+/g).map(Number); return v[0] > 220 && v[1] > 220 && v[2] > 220; }), zebra);
  check('each month has its heading row: December 2026 (|C1667)', (await pg.locator('#log-table tr.bg-month-row').allTextContents()).join('|') === 'December 2026', await pg.locator('#log-table tr.bg-month-row').allTextContents());
  await pg.locator('#log-table tbody tr[data-id]', { hasText: 'steaming' }).locator('td.c-date').click();
  await pg.waitForSelector('#rec:not([hidden])');
  const lockedNow = await pg.evaluate(() => ({ title: document.getElementById('rec-title').textContent, bar: document.getElementById('rec-lock').textContent, disabled: [...document.querySelectorAll('#rec-fields input, #rec-fields select, #rec-fields textarea')].every(e => e.disabled),
    save: !document.getElementById('rec-save').hidden, remove: !document.getElementById('rec-remove').hidden, barBg: getComputedStyle(document.getElementById('rec-lock')).backgroundColor }));
  check('a tap on a record opens it locked, the litter page\'s lock: "🔒locked" in blue, nothing to change, no Save or Remove (|C1668)', lockedNow.title === 'A log record' && lockedNow.bar === '🔒locked' &&
    lockedNow.disabled && !lockedNow.save && !lockedNow.remove && lockedNow.barBg === 'rgb(29, 78, 216)', lockedNow);
  check('its time in 24 hours, two digits: 09:00 (|C1667)', (await pg.inputValue('#rec-time')) === '09:00', await pg.inputValue('#rec-time'));
  await pg.click('#rec-lock');
  const open7 = await pg.evaluate(() => ({ title: document.getElementById('rec-title').textContent, bar: document.getElementById('rec-lock').textContent, barBg: getComputedStyle(document.getElementById('rec-lock')).backgroundColor,
    enabled: [...document.querySelectorAll('#rec-fields input, #rec-fields select, #rec-fields textarea')].every(e => !e.disabled), save: !document.getElementById('rec-save').hidden, remove: !document.getElementById('rec-remove').hidden }));
  check('pressing it unlocks: "🔓UNLOCKED" in red, the boxes open, with Save and Remove (|Q1221 (a))', open7.title === 'Change a log record' && open7.bar === '🔓UNLOCKED' && open7.barBg === 'rgb(185, 28, 28)' &&
    open7.enabled && open7.save && open7.remove && (await pg.inputValue('#rec-temp')) === '118', open7);
  await pg.fill('#rec-temp', '119');
  await pg.click('#rec-save');
  await pg.waitForSelector('#rec', { state: 'hidden' });
  check('changed on Save, in place: no new row', data().log.length === 5 && data().log.find(x => x.notes === 'steaming').temp === 119, '');
  // More records for Castings: a gap of days, a feeding, and today.
  await addRec({ date: '12/18', bale: 'Castings', temp: '124', what: '½ cup' });
  await addRec({ bale: 'Castings', temp: '130' });
  check('the log fits the phone, its table scrolling inside its card', await wide(pg) <= 390, await wide(pg));
  await shot(pg, '2-log');
  await pg.locator('#log-table tbody tr[data-id]', { hasText: '99.5' }).locator('td.c-temp').click();
  await pg.waitForSelector('#rec:not([hidden])');
  await pg.click('#rec-lock');
  await pg.click('#rec-remove');
  await pg.waitForSelector('#rec', { state: 'hidden' });
  check('Remove, in its form: the record leaves the log (|C1420)', data().log.length === 6 && await pg.locator('#log-table tbody tr[data-id]').count() === 6, data().log.length);

  // The greenhouse's days (15 (a)), the same way (|Q1222 (a)), on a screen of their own, from the menu (|S12-U17, |M2140).
  check('the log has no greenhouse in it now', await pg.locator('#v-log #gh-card').count() === 0, '');
  await pg.click('#v-log [data-back]');
  await menu(pg, 'go-greenhouse');
  await pg.waitForSelector('#v-greenhouse:not([hidden])');
  check('Greenhouse log, in the menu: its own screen, with Add a day', (await pg.textContent('#gh-card h2')) === 'Greenhouse log' && await visible(pg, 'gh-card') && await visible(pg, 'gh-add') && await pg.locator('#gh-table input').count() === 0, '');
  await pg.click('#gh-add');
  await pg.waitForSelector('#rec:not([hidden])');
  check('Add a day opens its form: Date (today), Low °F, High °F and Notes', (await pg.textContent('#rec-title')) === 'Add a greenhouse day' && (await pg.inputValue('#rec-date')) === 'Dec 20' &&
    (await pg.locator('#rec-fields label').allTextContents()).join('|') === 'Date|Low °F|High °F|Notes', await pg.locator('#rec-fields label').allTextContents());
  await pg.fill('#rec-date', '12/15');
  await pg.fill('#rec-lo', '45');
  await pg.fill('#rec-hi', '82');
  await pg.click('#rec-save');
  await pg.waitForSelector('#rec', { state: 'hidden' });
  check('a greenhouse day saved on Save', data().greenhouse.length === 1 && data().greenhouse[0].hi === 82 && await pg.locator('#gh-table tbody tr[data-id]').count() === 1, data().greenhouse);
  await pg.click('#gh-add');
  await pg.waitForSelector('#rec:not([hidden])');
  await pg.fill('#rec-date', '12/16');
  await pg.fill('#rec-lo', '47');
  await pg.fill('#rec-hi', '79');
  await pg.click('#rec-save');
  await pg.waitForSelector('#rec', { state: 'hidden' });

  // A bale's page opens the log at that bale (14).
  await pg.click('#v-greenhouse [data-back]');
  await pg.click('#diagram .bg-cell >> nth=0');
  await pg.click('#bale-log');
  await pg.waitForSelector('#v-log:not([hidden])');
  const rowsShown = await pg.locator('#log-table tbody tr[data-id]').count();
  check('opened from Castings: only its rows, and its button pressed', (await pg.textContent('#log-title')) === 'The log · Castings' && rowsShown === 3 &&
    (await pg.getAttribute('#log-filter .bg-chip >> nth=1', 'aria-pressed')) === 'true', [await pg.textContent('#log-title'), rowsShown]);
  await pg.click('#log-add');
  await pg.waitForSelector('#rec:not([hidden])');
  check('its Add a record is Castings\'s, with no Bale box: Date, Time, Temp °F, Treatment, Common observations and Notes (|S12-U17)', (await pg.inputValue('#rec-bale')) === id('Castings') &&
    (await pg.getAttribute('#rec-bale', 'type')) === 'hidden' && (await pg.textContent('#rec-title')) === 'Add a log record for Castings' &&
    (await pg.locator('#rec-fields label').allTextContents()).join('|') === 'Date|Time|Temp °F|Treatment|Common observations|Notes', [await pg.textContent('#rec-title'), await pg.locator('#rec-fields label').allTextContents()]);
  await pg.click('#rec-close');
  check('Close shuts the form, saving nothing', !(await visible(pg, 'rec')) && data().log.length === 6, '');
  await pg.click('#log-filter .bg-chip >> nth=0');
  await pg.waitForFunction(() => document.querySelector('#log-title').textContent === 'The log');
  check('All bales shows every row again', await pg.locator('#log-table tbody tr[data-id]').count() === 6, await pg.locator('#log-table tbody tr[data-id]').count());

  // The garden: no Done buttons; logged today; the graph in layers, with the weather (7, 9, 10).
  await pg.click('#v-log [data-back]');
  await pg.waitForSelector('#v-garden:not([hidden])');
  await pg.waitForFunction(() => document.querySelectorAll('#garden-chart .bg-band').length >= 2, null, { timeout: 10000 }).catch(() => {});
  check('Montgomery\'s weather was asked of Open-Meteo, for the days of the log', weatherAsked.some(w => w.includes('2026-12-15..2026-12-19') && w.includes('32.3668')), weatherAsked);
  check('and kept in the Weather tab', data().weather.length === 5 && g.__book.getSheetByName('Weather').getLastRow() === 6, data().weather.length);
  check('under Castings on the garden\'s page: its step today and ✓ Logged, no Done button (|M2186)', (await pg.textContent('#diagram .bg-cell >> nth=0')).includes('✓ Logged') && /Day \d+/.test(await pg.textContent('#diagram .bg-cell >> nth=0 >> .bg-cell-today')) && await pg.locator('#diagram .bg-cell button').count() === 0, await pg.textContent('#diagram .bg-cell >> nth=0'));
  const graph = await pg.evaluate(() => { const c = document.querySelector('#garden-chart'); return { out: c.querySelectorAll('.bg-band.is-out').length, gh: c.querySelectorAll('.bg-band.is-gh').length, layers: c.querySelectorAll('.bg-slope, .bg-chart3d').length, gap: c.querySelectorAll('.bg-gap').length, fed: c.querySelectorAll('.bg-fed').length, stroke: [...c.querySelectorAll('.bg-band')].some(p => p.getAttribute('stroke')), key: c.querySelector('.bg-key').textContent }; });
  check('the graph in 2-D (|C1428, |C1430): outside and the greenhouse shaded low to high, with no boundary lines', graph.out >= 1 && graph.gh >= 1 && graph.layers === 0 && !graph.stroke &&
    graph.key.includes('Outside (Montgomery, AL), low to high') && graph.key.includes('Greenhouse, low to high'), graph);
  check('a muted, dashed line across days with no reading (2)', graph.gap >= 1 && await pg.locator('#garden-chart .bg-gap >> nth=0').getAttribute('stroke-opacity') === '0.45', graph);
  check('a mark on the day Castings was fed (½ cup)', graph.fed === 1 && graph.key.includes('Fed'), graph);
  check('the garden fits the phone', await wide(pg) <= 390, await wide(pg));
  // |S12-U10: the forecast, today and the 7 days after, pinstriped in the outside band's color, never kept.
  await pg.waitForSelector('#garden-chart .bg-band.is-fc', { timeout: 10000 }).catch(() => {});
  check('the forecast was asked of Open-Meteo for today and the 7 days after, at Montgomery', weatherAsked.some(w => w.startsWith('api.open-meteo.com 2026-12-20..2026-12-27 32.3668')), weatherAsked);
  const fcg = await pg.evaluate(() => { const c = document.querySelector('#garden-chart'), pat = c.querySelector('pattern'), poly = c.querySelector('.bg-band.is-fc'), line = pat && pat.querySelector('line');
    const ticks = [...c.querySelectorAll('text.bg-axis')].map(t => t.textContent);
    return { poly: !!poly, fill: poly && poly.getAttribute('fill'), id: pat && pat.id, rect: pat && pat.querySelector('rect').getAttribute('fill'), dash: line && line.getAttribute('stroke-dasharray'),
      stroke: line && line.getAttribute('stroke'), hits: [...c.querySelectorAll('.bg-fc-hit')].map(h => h.getAttribute('data-day')), last: ticks[ticks.length - 1], key: c.querySelector('.bg-key').textContent }; });
  check('…drawn as the outside band\'s color with dashed pinstripes in a darker shade of it', fcg.poly && fcg.fill === 'url(#' + fcg.id + ')' && fcg.rect === '#8b97ad' && fcg.dash === '3 1' && fcg.stroke === '#5b6680', fcg);
  check('…for 8 days, today through Dec 27, and the graph runs to Dec 27', fcg.hits.length === 8 && fcg.hits[0] === '2026-12-20' && fcg.hits[7] === '2026-12-27' && fcg.last === 'Dec 27', fcg);
  check('…with "Forecast, low to high" in the key', fcg.key.includes('Forecast, low to high'), fcg.key);
  check('the forecast isn\'t kept: the Weather tab still has its 5 days', data().weather.length === 5 && g.__book.getSheetByName('Weather').getLastRow() === 6, data().weather.length);
  await pg.click('#garden-chart .bg-fc-hit[data-day="2026-12-22"]', { force: true });
  const tip = await pg.evaluate(() => { const t = document.querySelector('#garden-chart .bg-fc-tip'); return { shown: !t.hidden, text: t.textContent }; });
  check('a tap on a forecast day says its low and high', tip.shown && /^Forecast, Tue, Dec 22: low \d+°F, high \d+°F$/.test(tip.text), tip);
  await pg.click('#garden-chart h2, #v-garden h2', { force: true }).catch(() => {});
  await pg.mouse.click(5, 5);
  check('…and a tap elsewhere puts it away', await pg.evaluate(() => document.querySelector('#garden-chart .bg-fc-tip').hidden), '');
  await shot(pg, '3-garden');
  if (SHOTS) { const el = await pg.$('#garden-chart'); if (el) await el.screenshot({ path: path.join(SHOTS, '7-forecast.png') }); }

  // Castings' page: plan and record, shown once when they match (6 (a)).
  await pg.click('#diagram .bg-cell >> nth=0');
  await pg.waitForSelector('#v-bale:not([hidden])');
  const day2 = await pg.textContent('#cond-days li >> nth=1');
  check('day 2, done as planned: the plan once, with its time, temperature and notes', day2.includes('✓ As planned') && day2.includes('No fertilizer · Water to saturation') && day2.includes('9:00 AM · 119°F · steaming') && !day2.includes('Record'), day2);
  const day5 = await pg.textContent('#cond-days li >> nth=4');
  check('day 5, done differently: the plan and the record, both; its time the one its form started at, the time then (|S12-U17)', day5.includes('Plan3 cups') && day5.includes('Record12:00 PM · 124°F · ½ cup'), day5);
  check('its graph: Castings over the greenhouse and outside', await pg.locator('#bale-chart .bg-band').count() >= 2 && (await pg.textContent('#bale-chart .bg-key')).startsWith('Castings'), await pg.textContent('#bale-chart .bg-key'));
  check('its sprout in its garden cartoon too', await pg.locator('#bale-art use.bg-sprout').count() === 1, '');
  await shot(pg, '4-bale');
  // A bale finished for the season is drawn spent.
  await pg.click('#v-bale [data-back]');
  await pg.click('#diagram .bg-cell >> nth=2');
  await edit(pg);
  await pg.fill('#b-finished', '2026-12-19');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#bale-art use').getAttribute('href') === '#bale-spent');
  check('a finished bale is drawn spent', true, '');

  // Everything recorded (|C1424).
  await pg.click('#v-bale [data-back]');
  await menu(pg, 'go-all');
  await pg.waitForSelector('#v-all:not([hidden])');
  const all = await pg.locator('#all-list li').allTextContents();
  check('everything: the log\'s rows, the greenhouse\'s days and the planting, newest first', all.length === 9 && all.filter(t => /^Greenhouse/.test(t)).length === 2 && /Log/.test(all[0]), all);
  check('no errors on the dev link\'s page', errs.length === 0, errs);
  await ctx.close();

  // The public site, connected: the same garden, through POST.
  ({ pg, errs, ctx } = await open(b, { connected: true }));
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('public page, connected: the same garden', (await pg.textContent('#garden-name')) === 'Greenhouse garden' && await pg.locator('#diagram .bg-cell').count() === 5, '');
  check('no errors on the public page', errs.length === 0, errs);
  await ctx.close();

  // At a computer's width: the log gets the screen, and is typed into with the keyboard alone.
  ({ pg, errs, ctx } = await open(b, { preview: true, width: 1280, height: 800 }));
  await pg.waitForSelector('#v-garden:not([hidden])');
  await menu(pg, 'go-log');
  await pg.waitForSelector('#v-log:not([hidden])');
  const sizes = await pg.evaluate(() => { const w = document.querySelector('#log-table').closest('.bg-sheet-wrap'); return [document.body.getBoundingClientRect().width, w.scrollWidth, w.clientWidth]; });
  check('the log gets the screen\'s width, with no scrolling sideways', sizes[0] > 1000 && sizes[1] <= sizes[2], sizes);
  await pg.click('#log-add');
  await pg.waitForSelector('#rec:not([hidden])');
  check('ready to type: its form\'s bale', await pg.evaluate(() => document.activeElement.id) === 'rec-bale', await pg.evaluate(() => document.activeElement.id));
  await pg.selectOption('#rec-bale', id('Bale 3'));
  await pg.fill('#rec-notes', 'checked by hand');
  await pg.focus('#rec-temp');
  await pg.keyboard.type('100');
  await pg.keyboard.press('Enter');
  await pg.waitForSelector('#rec', { state: 'hidden' });
  const b3 = data().log.find(x => x.notes === 'checked by hand');
  check('Enter in the form saves it, as Save does: Bale 3, its date today', b3 && b3.date === '2026-12-20' && b3.temp === 100 && b3.bale === id('Bale 3'), b3);
  check('at a computer\'s width the Bale column shows each bale\'s name, not its id (|C1660)', (await pg.locator('#log-table tbody tr[data-id]', { hasText: 'checked by hand' }).locator('td.c-bale').textContent()) === 'Bale 3', await pg.locator('#log-table tbody tr[data-id]', { hasText: 'checked by hand' }).locator('td.c-bale').textContent());
  await shot(pg, '5-log-computer');
  check('no errors at a computer\'s width', errs.length === 0, errs);
  await ctx.close();

  // On a phone, by touch: a calendar for the date, and a wheel for the temperature (13 (a)).
  ({ pg, errs, ctx } = await open(b, { preview: true, touch: true }));
  await pg.waitForSelector('#v-garden:not([hidden])');
  await menu(pg, 'go-log', true);
  await pg.waitForSelector('#v-log:not([hidden])');
  await pg.tap('#log-add');
  await pg.waitForSelector('#rec:not([hidden])');
  check('on a phone, the date and temperature aren\'t typed: no keyboard pops up', await pg.getAttribute('#rec-date', 'readonly') !== null && await pg.getAttribute('#rec-temp', 'readonly') !== null, '');
  check('and its form fits the phone', await pg.evaluate(() => document.querySelector('.bg-rec-box').getBoundingClientRect().right <= innerWidth), '');
  await pg.tap('#rec-date');
  await pg.waitForSelector('#calendar:not([hidden])');
  await pg.tap('#calendar [data-day="2026-12-19"]');
  check('on a phone, tapping the date opens the calendar, and a tap picks the day', (await pg.inputValue('#rec-date')) === 'Dec 19', await pg.inputValue('#rec-date'));
  await pg.selectOption('#rec-bale', id('Castings'));
  await pg.tap('#rec-temp');
  await pg.waitForSelector('#wheel:not([hidden])');
  check('tapping the temperature opens the wheel over the form, at Castings\' last reading', (await pg.textContent('.bg-wheel-title')) === 'Castings · Temp °F' &&
    await pg.evaluate(() => Math.round(document.querySelector('[data-w="deg"]').scrollTop / 40)) === 130, await pg.evaluate(() => document.querySelector('[data-w="deg"]').scrollTop));
  await shot(pg, '6-wheel');
  await pg.evaluate(() => { document.querySelector('[data-w="deg"]').scrollTop = 128 * 40; document.querySelector('[data-w="tenth"]').scrollTop = 4 * 40; });
  await pg.tap('[data-w="done"]');
  check('Done puts it in the box: 128.4', (await pg.inputValue('#rec-temp')) === '128.4' && !(await visible(pg, 'wheel')), await pg.inputValue('#rec-temp'));
  await pg.tap('#rec-save');
  await pg.waitForSelector('#rec', { state: 'hidden' });
  check('and Save saves it, with 128.4°F', data().log.some(x => x.temp === 128.4 && x.bale === id('Castings')), '');
  check('the phone\'s log fits its screen', await wide(pg) <= (await pg.evaluate(() => innerWidth)), await wide(pg));
  // |C1659, |C1660: on a phone each record is a short card, nothing to scroll sideways, its bale by name.
  const cards = await pg.evaluate(() => { const w = document.querySelector('#log-table').closest('.bg-sheet-wrap'), tr = document.querySelector('#log-table tbody tr[data-id]');
    return { scroll: w.scrollWidth - w.clientWidth, head: getComputedStyle(document.querySelector('#log-table thead')).display, grid: getComputedStyle(tr).display, text: [...document.querySelectorAll('#log-table tbody tr[data-id]')].map(t => t.innerText.replace(/\s+/g, ' ')).join(' | ') }; });
  check('on a phone the log\'s rows are short cards: no sideways scrolling, no column heads (|C1659)', cards.scroll <= 1 && cards.head === 'none' && cards.grid === 'flex', cards);
  const line1 = await pg.evaluate(() => { const t = [...document.querySelectorAll('#log-table tbody tr[data-id]')].find(r => /steaming/.test(r.textContent));
    const top = c => Math.round(t.querySelector(c).getBoundingClientRect().top); return { date: top('td.c-date'), time: top('td.c-time'), bale: top('td.c-bale'), temp: top('td.c-temp'), treat: top('td.c-treat'), time24: t.querySelector('td.c-time').textContent }; });
  check('on a phone, the day, the time (09:00), the bale and its temperature share the first line (|C1667)', line1.date === line1.time && line1.time === line1.bale && line1.bale === line1.temp && line1.treat > line1.date && line1.time24 === '09:00', line1);
  const cardLook = await pg.evaluate(() => { const t = document.querySelector('#log-table tbody tr[data-id]'), cs = getComputedStyle(t); return { radius: parseFloat(cs.borderTopLeftRadius), shadow: cs.boxShadow !== 'none', edit: !!t.querySelector('[data-edit]') }; });
  check('each card looks pressable, rounded with a soft shadow, and has no Edit (|C1668)', cardLook.radius >= 10 && cardLook.shadow && !cardLook.edit, cardLook);
  check('each shows its bale by name, never its id (|C1660)', /Castings/.test(cards.text) && !/\bB[0-9a-f]{6,}/.test(cards.text), cards.text.slice(0, 300));
  // The Greenhouse log on its own screen (|S12-U17), from the menu, and back to the log.
  await menu(pg, 'go-greenhouse', true);
  await pg.waitForSelector('#v-greenhouse:not([hidden])');
  check('and the Greenhouse log\'s days the same way, Low and High', await pg.evaluate(() => { const w = document.querySelector('#gh-table').closest('.bg-sheet-wrap'), t = document.querySelector('#gh-table tbody tr[data-id]'); const c = t.children, pre = (el, p) => getComputedStyle(el, p).content;
    return w.scrollWidth - w.clientWidth <= 1 && c[1].textContent === '45' && pre(c[1], '::before') === '"· Low "' && pre(c[2], '::before') === '"· High "' && pre(c[1], '::after') === '"°F"'; }),
    await pg.evaluate(() => document.querySelector('#gh-table tbody tr[data-id]').innerText));
  // |C1819: the month bar on the Greenhouse log too.
  await pg.evaluate(() => { document.body.style.minHeight = (document.body.scrollHeight + 1200) + 'px'; const h = document.querySelector('#gh-table tr.bg-month-row'), top = document.getElementById('me-bar').getBoundingClientRect().height;   // the bar, once it's stuck at the top
    window.scrollTo({ top: window.scrollY + h.getBoundingClientRect().bottom - top + 6, behavior: 'instant' }); });
  await pg.waitForTimeout(500);
  const ghBar = await pg.evaluate(() => { const b = document.getElementById('month-bar'); return { shown: !b.hidden && b.getBoundingClientRect().height > 0, text: b.textContent }; });
  check('the Greenhouse log has the month bar too, scrolled past its month\'s heading (|C1819)', ghBar.shown && ghBar.text === 'December 2026 ↑', ghBar);
  if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, '6e-gh-month-bar.png') });
  // |C1826: ↑ Top on the Greenhouse log too.
  await pg.evaluate(() => window.scrollTo({ top: innerHeight * 1.5, behavior: 'instant' }));
  await pg.waitForTimeout(300);
  const ghTop = await pg.evaluate(() => { const b = document.getElementById('to-top'); return { shown: !b.hidden && b.getBoundingClientRect().height > 0, text: b.textContent }; });
  await pg.tap('#to-top');
  await pg.waitForTimeout(1200);
  const ghBack = await pg.evaluate(() => ({ y: Math.round(window.scrollY), hidden: document.getElementById('to-top').hidden }));
  check('the Greenhouse log has ↑ Top too, a screen down, and a tap goes back to its top (|C1826)', ghTop.shown && ghTop.text === '↑ Top' && ghBack.y <= 2 && ghBack.hidden, [ghTop, ghBack]);
  await pg.evaluate(() => { document.body.style.minHeight = ''; window.scrollTo(0, 0); });
  await pg.tap('#v-greenhouse [data-back]');
  await menu(pg, 'go-log', true);
  await pg.waitForSelector('#v-log:not([hidden])');
  if (SHOTS) { await pg.evaluate(() => document.getElementById('v-log').scrollIntoView()); await pg.screenshot({ path: path.join(SHOTS, '6b-log-phone.png') }); }
  // |C1667: the month bar, while a month's records scroll by under the top bar; a tap goes back to the month's heading.
  // The log is shorter now the greenhouse has its own screen (|S12-U17): room below it, to scroll.
  await pg.evaluate(() => { document.body.style.minHeight = (document.body.scrollHeight + 1200) + 'px'; });
  await pg.evaluate(() => { const h = document.querySelector('#log-table tr.bg-month-row'); window.scrollTo(0, window.scrollY + h.getBoundingClientRect().top + 160); });
  await pg.waitForTimeout(300);
  const mb = await pg.evaluate(() => { const b = document.getElementById('month-bar'), r = b.getBoundingClientRect(), top = document.getElementById('me-bar').getBoundingClientRect();
    return { shown: !b.hidden, text: b.textContent, under: Math.abs(r.top - top.bottom) <= 2 }; });
  check('scrolled past December\'s heading, the month rides in a bar under the top bar (|C1667)', mb.shown && /December 2026/i.test(mb.text) && mb.under, mb);
  if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, '6c-month-bar.png') });
  await pg.tap('#month-bar button');
  await pg.waitForTimeout(900);
  const back = await pg.evaluate(() => { const h = document.querySelector('#log-table tr.bg-month-row').getBoundingClientRect(), top = document.getElementById('me-bar').getBoundingClientRect(); return { h: h.top, bar: top.bottom, hidden: document.getElementById('month-bar').hidden }; });
  check('a tap on the bar goes back up to that month\'s heading', back.h >= back.bar - 2 && back.h < back.bar + 40 && back.hidden, back);
  // |S12-U17 (Dec 29): ↑ Top on a long log, once it's scrolled a screen down; a tap goes back to the top.
  const tt0 = await pg.evaluate(() => { window.scrollTo(0, 0); return null; });
  await pg.waitForTimeout(200);
  const tTop = await pg.evaluate(() => document.getElementById('to-top').hidden);
  await pg.evaluate(() => { document.body.style.minHeight = (document.body.scrollHeight + 2 * innerHeight) + 'px'; window.scrollTo(0, Math.round(innerHeight * 1.5)); });
  await pg.waitForTimeout(300);
  const tDown = await pg.evaluate(() => { const b = document.getElementById('to-top'), r = b.getBoundingClientRect(); return { shown: !b.hidden, text: b.textContent, right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom) }; });
  check('|S12-U17: at the top of the log, no ↑ Top; scrolled a screen and a half down, "↑ Top" shows at the bottom right', tTop === true && tDown.shown && tDown.text === '↑ Top' && tDown.right >= 8 && tDown.bottom >= 8, [tTop, tDown]);
  if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, '6c2-to-top.png') });
  await pg.tap('#to-top');
  await pg.waitForTimeout(1200);
  const tBack = await pg.evaluate(() => ({ y: Math.round(window.scrollY), hidden: document.getElementById('to-top').hidden }));
  await pg.evaluate(() => { document.body.style.minHeight = ''; });
  check('…a tap goes back to the top of the log, and the button goes', tBack.y <= 2 && tBack.hidden, tBack);
  await pg.tap('#log-table tbody tr[data-id] >> nth=0');
  await pg.waitForSelector('#rec:not([hidden])');
  if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, '6d-locked.png') });
  check('a tap anywhere on a record opens it, locked (|C1668)', (await pg.textContent('#rec-title')) === 'A log record' && (await pg.textContent('#rec-lock')) === '🔒locked', await pg.textContent('#rec-title'));
  const kept = await pg.evaluate(() => { const t = document.getElementById('rec-time'), id = document.querySelector('#log-table tbody tr[data-id]').dataset.id; return { shown: t.value, type: t.type, id }; });
  const savedTime = (data().log.find(x => x.id === kept.id) || {}).time || '';
  check('a saved record keeps its own time, or none, not the time now (|S12-U17)', kept.type === 'time' && kept.shown === savedTime.slice(0, 5), [kept, savedTime]);
  await pg.tap('#rec-close');
  check('no errors on the phone', errs.length === 0, errs);
  await ctx.close();

  // Signing in (S12-P3), on the public site: a phone that's never signed in, by email and a code.
  ({ pg, errs, ctx } = await open(b, { connected: true, token: '' }));
  await pg.waitForSelector('#v-signin:not([hidden])');
  check('a phone not signed in gets the sign-in screen, and no garden', !(await visible(pg, 'v-garden')) && !(await visible(pg, 'me-bar')) &&
    (await pg.textContent('#v-signin')).includes('Enter your email, and we\'ll send you a code.'), '');
  await shot(pg, '7-signin');
  await pg.fill('#si-email', 'someone@example.org');
  await pg.click('#signin-email button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#si-err').textContent !== '');
  check('an email with no workshop survey is told why it can\'t come in yet', (await pg.textContent('#si-err')) === 'The HABO Bale Gardener web app is only available after attending a Bale Gardening Workshop and completing its survey.', await pg.textContent('#si-err'));
  await pg.fill('#si-email', 'owner@example.org');
  await pg.click('#signin-email button[type=submit]');
  await pg.waitForSelector('#signin-code:not([hidden])');
  check('the admin\'s email: a code is sent, and the page says where, masked', (await pg.textContent('#si-sent')) === 'We sent a code to o•••@example.org. It works for 10 minutes.' && g.__sent[g.__sent.length - 1].to === 'owner@example.org', await pg.textContent('#si-sent'));
  await shot(pg, '8-code');
  await pg.fill('#si-code', lastCode() === '000000' ? '111111' : '000000');
  await pg.click('#signin-code button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#si-code-err').textContent !== '');
  check('a wrong code says so', (await pg.textContent('#si-code-err')).includes('isn\'t right'), await pg.textContent('#si-code-err'));
  await pg.fill('#si-code', lastCode());
  await pg.click('#signin-code button[type=submit]');
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('the right code: the admin\'s garden, and who\'s signed in, in the bar at the top (|C1467)', (await pg.textContent('#garden-name')) === 'Greenhouse garden' && (await pg.textContent('#me-public')) === 'owner@example.org' &&
    await pg.evaluate(() => document.getElementById('me-bar').getBoundingClientRect().top < 120), await pg.textContent('#me-public'));
  await pg.reload();
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('a reload stays signed in: the phone keeps its sign-in', await visible(pg, 'me-bar'), '');
  const ended = g.__book.getSheetByName('Devices').data.filter(x => x[6]).length;
  check('Sign out is in your bar\'s panel, not on the page', !(await visible(pg, 'sign-out')), '');
  await pg.click('#me-toggle');
  check('the panel: your email, Change my details, Take the tour again, the admin tools, and Sign out on this device (round 4, |C1598)', (await pg.textContent('#me-email')) === 'owner@example.org' &&
    await visible(pg, 'me-edit') && await visible(pg, 'me-tour') && await visible(pg, 'go-hours') && (await pg.textContent('#sign-out')) === 'Sign out on this device', await pg.textContent('#me-panel'));
  await shot(pg, '8b-panel');
  await pg.click('#sign-out');
  await pg.waitForSelector('#v-signin:not([hidden])');
  check('Sign out: back to signing in, "You\'re signed out on this device." (|Q1200 (a)), and that phone\'s sign-in ended in the Sheet', g.__book.getSheetByName('Devices').data.filter(x => x[6]).length === ended + 1 &&
    !(await visible(pg, 'me-bar')) && /You're signed out on this device\./.test(await pg.textContent('#notice')), await pg.textContent('#notice'));
  await pg.reload();
  await pg.waitForSelector('#v-signin:not([hidden])');
  check('and a reload doesn\'t sign it back in', !(await visible(pg, 'v-garden')), '');
  check('no errors signing in by code', errs.length === 0, errs);
  await ctx.close();

  // The after survey's link, on the dev link: Pat's phone is signed in, to Pat's own (empty) Bale Class.
  slowAll = 0;
  // The garden the tour shows (|Q1190 (a)): the admin's, Shown in the tour.
  const gardensTab = g.__book.getSheetByName('Gardens'), tourCol = gardensTab.data[0].indexOf('Shown in the tour');
  gardensTab.data.find(x => x[1] === 'Greenhouse garden')[tourCol] = 'Yes';
  ({ pg, errs, ctx } = await open(b, { preview: true, token: '', params: { pass: PASS }, tour: true }));
  await pg.waitForSelector('#tour[open]');
  // The first-open tour (|C1466, round 3): the workshop in a minute, a look around a real garden, then setting up or Not yet.
  check('the tour opens first, for a gardener new to it: "Welcome to HABO Bale Gardener"', (await pg.textContent('#tour-title')) === 'Welcome to HABO Bale Gardener' &&
    (await pg.$$('#tour-dots span')).length === 6, await pg.textContent('#tour-title'));
  await shot(pg, '9a-tour');
  const titles = [];
  for (let i = 0; i < 5; i++) { await pg.click('#tour-next'); titles.push(await pg.textContent('#tour-title')); }
  check('its cards: condition, warm then cool, plant, the log, a real garden (Show me)', titles.join(' | ') === '1. Condition your bales | 2. Watch it warm, then cool | 3. Plant | 4. Keep the log | A real garden' &&
    (await pg.textContent('#tour-next')) === 'Show me', titles);
  await pg.click('#tour-back');
  check('Back goes back a card', (await pg.textContent('#tour-title')) === '4. Keep the log', '');
  await pg.click('#tour-next');
  slowAll = 800;
  await pg.click('#tour-next');
  await pg.waitForSelector('#working-box[open]');
  check('Show me dims the screen with "Opening the garden…"', (await pg.textContent('#working-box')).includes('Opening the garden…'), await pg.textContent('#working-box'));
  slowAll = 0;
  await pg.waitForSelector('#spot:not([hidden])');
  await pg.waitForTimeout(300);
  check('round 3: the look around is over the admin\'s garden, look only, with a band saying whose (|Q1190 (a))', (await pg.textContent('#garden-name')) === 'Greenhouse garden' &&
    /Looking at HABO's garden, Greenhouse garden: look only\./.test(await pg.textContent('#view-band')) && !(await visible(pg, 'add-open')) && !(await visible(pg, 'go-settings')) &&
    (await pg.textContent('#spot-title')) === 'The bales', [await pg.textContent('#view-band'), await pg.textContent('#spot-title')]);
  await shot(pg, '9b-look');
  const spots1 = [await pg.textContent('#spot-title')];
  for (let i = 0; i < 2; i++) { await pg.click('#spot-next'); spots1.push(await pg.textContent('#spot-title')); }
  check('its parts lit in turn: the bales (with today\'s step under each), Temperatures, and the menu (|S12-U17, |M2186)', spots1.join(' | ') === 'The bales | Temperatures | The menu', spots1);
  await pg.click('#spot-next');
  await pg.waitForSelector('#tour[open]');
  check('Done: back to Pat\'s own (no band), and Your turn: Set up my garden, or Not yet', !(await visible(pg, 'view-band')) && (await pg.textContent('#tour-title')) === 'Your turn' &&
    (await pg.textContent('#tour-next')) === 'Set up my garden' && await visible(pg, 'tour-alt'), await pg.textContent('#tour-title'));
  check('the tour is remembered for Pat', !!g.__book.getSheetByName('Accounts').data.find(x => x[1] === 'gardener@example.org')[8], '');
  await pg.click('#tour-alt');
  await pg.waitForSelector('#v-nogarden:not([hidden])');
  check('Not yet: Pat\'s page says no garden yet, with Set up my garden for later (|Q1191 (a))', (await pg.textContent('#v-nogarden')).includes('No garden yet'), '');
  await shot(pg, '9d-nogarden');
  await pg.click('#ng-look');
  await pg.waitForSelector('#view-band:not([hidden])');
  check('View other gardens: the admin\'s again, look only', (await pg.textContent('#garden-name')) === 'Greenhouse garden' && await visible(pg, 'view-band'), '');
  await pg.waitForTimeout(300);
  await shot(pg, '9e-view-band');
  await menu(pg, 'go-log');
  await pg.waitForSelector('#v-log:not([hidden])');
  check('…its log opens to read, with nothing to type into', (await pg.$$('#v-log table input, #v-log table select')).length === 0 && (await pg.$$('#v-log table tbody tr')).length > 0, [(await pg.$$('#v-log table input, #v-log table select')).length, (await pg.$$('#v-log table tbody tr')).length, await pg.evaluate(() => [...document.querySelectorAll('#v-log table input')].slice(0,3).map(e => e.outerHTML.slice(0,120)))]);
  await pg.evaluate(() => { location.hash = '#/garden'; });
  await pg.waitForSelector('#v-garden:not([hidden])');
  await pg.click('#diagram .bg-cell >> nth=0');
  await pg.waitForSelector('#v-bale:not([hidden])');
  check('…a bale opens, with nothing to change: no Edit, no planting form', !(await visible(pg, 'bale-edit')) && !(await visible(pg, 'plant-form')), '');
  await pg.click('#view-back');
  await pg.waitForSelector('#v-nogarden:not([hidden])');
  check('Back to mine: Pat\'s own page again', !(await visible(pg, 'view-band')), '');
  // Setting up from the tour: a box at a time.
  await pg.click('#me-toggle'); await pg.click('#me-tour');
  await pg.waitForSelector('#tour[open]');
  for (let i = 0; i < 5; i++) await pg.click('#tour-next');
  await pg.click('#tour-next');
  await pg.waitForSelector('#spot:not([hidden])');
  await pg.click('#spot-skip');
  await pg.waitForSelector('#tour[open]');
  await pg.click('#tour-next');
  await pg.waitForSelector('#v-setup:not([hidden])');
  await pg.waitForSelector('#spot:not([hidden])');
  await pg.waitForTimeout(300);
  const setupSpots = [await pg.textContent('#spot-title')];
  for (let i = 0; i < 4; i++) { await pg.click('#spot-next'); setupSpots.push(await pg.textContent('#spot-title')); }
  check('Set up my garden, from the tour: each box lit in turn, with a line on it', setupSpots.join(' | ') === 'Your garden\'s name | Where it is | In a greenhouse? | How your bales stand | Save', setupSpots);
  await pg.waitForTimeout(450);
  await shot(pg, '9c-setup-help');
  await pg.click('#spot-next');
  gardensTab.data.find(x => x[1] === 'Greenhouse garden')[tourCol] = '';
  check('the survey\'s link signs Pat in: Pat sets up a garden, and sees none of the admin\'s', (await pg.textContent('#me-public')) === 'Pat Sample' && (await pg.textContent('#setup-title')) === 'Set up your garden', await pg.textContent('#me-public'));
  check('setting up says nothing of the ASU greenhouse (|C1466)', (await pg.getAttribute('#g-name', 'placeholder')) === 'e.g. Back yard', await pg.getAttribute('#g-name', 'placeholder'));
  check('|Q1187 (a): a workshop gardener\'s new garden starts outdoors (greenhouse unticked)', !(await pg.isChecked('#g-greenhouse')), '');
  check('|Q1146 (a): a gardener has no Add a detail or Change a detail', await pg.$eval('#field-open', e => e.hidden) && await pg.$eval('#fc-open', e => e.hidden), '');
  check('and the link is taken off the address', (await pg.evaluate(() => window.__replaced)).length === 1, await pg.evaluate(() => window.__replaced));
  await shot(pg, '9-pass');
  check('no errors by the survey\'s link', errs.length === 0, errs);
  await ctx.close();
  ({ pg, errs, ctx } = await open(b, { connected: true, token: '', params: { pass: NOT_YET } }));
  await pg.waitForSelector('#v-signin:not([hidden])');
  check('a survey not sent yet: the sign-in screen, saying to send the survey first', (await pg.textContent('#notice')).includes('Send your workshop survey first. Its link is in your email.'), await pg.textContent('#notice'));
  check('and the public page takes the link off its address too', !(await pg.evaluate(() => location.search)), await pg.evaluate(() => location.search));
  await ctx.close();

  // Sending a code shows it's working (|S0-U40), and a sign-in ended in the Sheet sends the page back to signing in.
  ({ pg, errs, ctx } = await open(b, { preview: true, token: '' }));
  await pg.waitForSelector('#v-signin:not([hidden])');
  slowAll = 800;
  await pg.fill('#si-email', 'owner@example.org');
  await pg.click('#signin-email button[type=submit]');
  await pg.waitForSelector('#working-box[open]');
  check('Send code: the screen dims and blurs at once, saying what it\'s doing', (await pg.textContent('#working-box')).includes('Sending the code…'), await pg.textContent('#working-box'));
  await pg.waitForSelector('#signin-code:not([hidden])');
  await pg.fill('#si-code', lastCode());
  await pg.click('#signin-code button[type=submit]');
  await pg.waitForSelector('#working-box[open]');
  check('Sign in: the same', (await pg.textContent('#working-box')).includes('Signing in…'), await pg.textContent('#working-box'));
  await pg.waitForSelector('#v-garden:not([hidden])');
  slowAll = 0;
  const devRows = g.__book.getSheetByName('Devices').data;
  devRows[devRows.length - 1][6] = '2026-12-20T12:30';   // its sign-in ended, typed in the Sheet
  await pg.click('#add-open');
  await pg.selectOption('#add-row', '1');
  await pg.click('#add-form button[type=submit]');
  await pg.waitForSelector('#v-signin:not([hidden])');
  check('a sign-in ended in the Sheet: the next press goes back to signing in, saying why', (await pg.textContent('#notice')).includes('isn\'t signed in anymore'), await pg.textContent('#notice'));
  check('no errors there', errs.length === 0, errs);
  await ctx.close();

  // Round 2 (S12-P3): an admin's Volunteer hours and Approve; a gardener's follow-up survey, shown first on signing on.
  const ciId = g.__book.getSheetByName('Settings').data.find(x => x[0] === 'Check-in Sheet')[1], FOLLOW = 'd'.repeat(32);
  const ci = g.__other(ciId, {
    Settings: [['Setting', 'Value'], ['Workshop pages link', 'https://script.google.com/macros/s/CHECKIN/dev']],
    Events: [['Event ID', 'Name', 'Date', 'Start', 'End', 'Hours', 'Location', 'Check-in code', 'Created', 'Updated', 'Description']],
    Volunteers: [['Volunteer ID', 'First name', 'Last name', 'Email', 'Phone', 'First check-in', 'Last check-in', 'Check-ins', 'Total hours'], ['V001', 'Pat', 'Sample', 'gardener@example.org', '', '', '', 1, 2]],
    'Check-ins': [['Check-in ID', 'Checked in', 'Event ID', 'Event', 'Volunteer ID', 'Name', 'Email', 'Phone', 'Method', 'Signed name', 'Event hours', 'Adjusted hours', 'Hours'],
      ['C001', '2026-12-19 10:00', 'E001', 'Bale Gardening Workshop', 'V001', 'Pat Sample', 'gardener@example.org', '', 'Kiosk', '', 2, '', 2]],
    'Survey Links': [['Link', 'Made', 'Survey', 'Event ID', 'Event', 'Check-in ID', 'Volunteer ID', 'Name', 'Email', 'Answered'],
      [PASS, '2026-12-19 9:00', 'After', 'E001', 'Bale Gardening Workshop', 'C001', 'V001', 'Pat Sample', 'gardener@example.org', '2026-12-19 10:15'],
      [NOT_YET, '2026-12-19 9:00', 'After', 'E001', 'Bale Gardening Workshop', 'C002', 'V002', 'Lee Sample', 'lee@example.org', '']]
  });
  const patTok = g.__run('passIn', { pass: PASS }).data.token;
  const pgard = g.__run('gardenSave', { token: patTok, garden: { name: 'Pat\'s bales', rows: 1, cols: 1 } }).data;
  const pb = pgard.bales[pgard.bales.length - 1].id;
  g.__run('logSaveMany', { token: patTok, rows: [{ key: 1, bale: pb, date: '2026-11-20', temp: 75 }, { key: 2, bale: pb, date: '2026-11-21', temp: 80 }] });
  ({ pg, errs, ctx } = await open(b, { preview: true }));
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('an admin has Volunteer hours, in their bar\'s panel, under Admin (|C1467)', !(await visible(pg, 'go-hours')) && (await pg.click('#me-toggle'), await visible(pg, 'go-hours')), null);
  slowAll = 800;
  await pg.click('#go-hours');
  await pg.waitForSelector('#working-box[open]');
  check('opening it dims the screen with "Loading the volunteer hours…" (|S0-U40)', (await pg.textContent('#working-box')).includes('Loading the volunteer hours…'), await pg.textContent('#working-box'));
  await pg.waitForSelector('#hours-list .bg-month');
  slowAll = 0;
  const months = await pg.$$eval('#hours-list .bg-month h3', hs => hs.map(h => h.textContent));
  check('the months, newest first: December so far, then November', months[0] === 'December 2026' && months.includes('November 2026'), months);
  check('December can\'t be approved yet; November can', /Approve it once the month is over/.test(await pg.textContent('[data-month="2026-12"]')) &&
    !!(await pg.$('[data-month="2026-11"] [data-approve]')), await pg.textContent('#hours-list'));
  await pg.click('[data-month="2026-11"] .bg-gardener summary >> text=Pat Sample');
  check('a gardener opens to their hours by day: Nov 20 and 21, a bale each, 15 minutes', /Fri, Nov 20 · 1 bale · 15 minutes/.test(await pg.textContent('[data-month="2026-11"]')) &&
    /Sat, Nov 21 · 1 bale · 15 minutes/.test(await pg.textContent('[data-month="2026-11"]')), await pg.textContent('[data-month="2026-11"]'));
  await shot(pg, '10-hours');
  check('the hours fit a phone', await wide(pg) <= 390, await wide(pg));
  slowAll = 800;
  await pg.click('[data-month="2026-11"] [data-approve]');   // its confirm is accepted
  await pg.waitForSelector('#working-box[open]');
  check('Approve dims the screen with "Sending November 2026…"', (await pg.textContent('#working-box')).includes('Sending November 2026…'), await pg.textContent('#working-box'));
  await pg.waitForSelector('[data-month="2026-11"] .bg-sent');
  slowAll = 0;
  const evRow = ci.sheets.Events.data[1];
  check('…then November is sent: the notice says so, and the check-in Sheet has its event', /^November 2026 sent:/.test(await pg.textContent('#notice')) &&
    evRow[0] === 'E001' && evRow[1] === 'HABO Bale Gardener, November 2026' && /Sent as E001/.test(await pg.textContent('[data-month="2026-11"]')), [await pg.textContent('#notice'), evRow]);
  check('Volunteer hours: no page errors', errs.length === 0, errs);
  await ctx.close();
  ({ pg, errs, ctx } = await open(b, { preview: true, token: patTok, tour: true }));   // Pat has seen the tour: it opens only by Take the tour again
  await pg.waitForSelector('#v-garden:not([hidden])');
  await pg.click('#me-toggle');
  check('a gardener who isn\'t an admin has no Volunteer hours, and no Admin in the panel', !(await visible(pg, 'go-hours')) && !(await visible(pg, 'me-admin')) && !(await visible(pg, 'survey-card')), null);
  // Change my details (|C1467): first and last name.
  await pg.click('#me-edit');
  await pg.fill('#me-first', 'Patricia');
  slowAll = 800;
  await pg.click('#me-form button[type=submit]');
  await pg.waitForSelector('#working-box[open]');
  check('Change my details: Save dims the screen with "Saving your details…"', (await pg.textContent('#working-box')).includes('Saving your details…'), await pg.textContent('#working-box'));
  await pg.waitForFunction(() => document.getElementById('me-public').textContent === 'Patricia Sample');
  slowAll = 0;
  check('…and the bar and the Sheet have the new name', g.__book.getSheetByName('Accounts').data.find(x => x[1] === 'gardener@example.org')[2] === 'Patricia', '');
  g.__run('meSave', { token: patTok, first: 'Pat', last: 'Sample' });
  // Take the tour again: its cards, then the look around the garden, each part lit.
  if (!(await visible(pg, 'me-tour'))) await pg.click('#me-toggle');   // the panel stays open after saving your details
  await pg.click('#me-tour');
  await pg.waitForSelector('#tour[open]');
  for (let i = 0; i < 5; i++) await pg.click('#tour-next');
  check('Take the tour again: its last card offers Show me, for a gardener with a garden', (await pg.textContent('#tour-next')) === 'Show me', await pg.textContent('#tour-next'));
  await pg.click('#tour-next');
  await pg.waitForSelector('#spot:not([hidden])');
  await pg.waitForTimeout(300);
  check('with no garden Shown in the tour, the look around is over Pat\'s own bales, lit', (await pg.textContent('#spot-title')) === 'The bales' && !(await visible(pg, 'view-band')) &&
    await pg.evaluate(() => { const h = document.getElementById('spot-hole').getBoundingClientRect(), d = document.getElementById('diagram').getBoundingClientRect(); return h.top <= d.top && h.bottom >= d.bottom; }), await pg.textContent('#spot-title'));
  await shot(pg, '9b-spot');
  const spots = [await pg.textContent('#spot-title')];
  for (let i = 0; i < 2; i++) { await pg.click('#spot-next'); spots.push(await pg.textContent('#spot-title')); }
  check('then Temperatures, and The menu (your bar) (|S12-U17, |M2186)', spots.join(' | ') === 'The bales | Temperatures | The menu' && (await pg.textContent('#spot-next')) === 'Done', spots);
  await pg.click('#spot-next');
  check('Done closes it', !(await visible(pg, 'spot')), '');
  check('the tour: no page errors', errs.length === 0, errs);
  await ctx.close();
  ci.sheets['Survey Links'].getRange(4, 1, 1, 10).setValues([[FOLLOW, '2026-12-20 8:00', 'Follow-up', 'E001', 'Bale Gardening Workshop', 'C001', 'V001', 'Pat Sample', 'gardener@example.org', '']]);
  Object.keys(g.__cache).filter(k => /^survey-due:/.test(k)).forEach(k => delete g.__cache[k]);
  ({ pg, errs, ctx } = await open(b, { preview: true, token: patTok }));
  await pg.waitForSelector('#v-survey:not([hidden])');
  check('the follow-up due: signing on shows it first, "How\'s it going, Pat?", with its link', (await pg.textContent('#survey-title')) === 'How\'s it going, Pat?' &&
    (await pg.getAttribute('#survey-go', 'href')) === 'https://script.google.com/macros/s/CHECKIN/dev?s=' + FOLLOW && /answer it once, here or there/.test(await pg.textContent('#survey-text')), await pg.textContent('#v-survey'));
  await shot(pg, '11-follow-up');
  await pg.click('#survey-later');
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('Later: the garden, with the survey waiting at the top', await visible(pg, 'survey-card') && (await pg.getAttribute('#survey-card-go', 'href')).endsWith('?s=' + FOLLOW), null);
  check('the follow-up survey: no page errors', errs.length === 0, errs);
  await ctx.close();

  // |C1837: six bales in a row keep all their lines, and the row scrolls left to right.
  ({ pg, errs, ctx } = await open(b, { preview: true, touch: true }));
  await pg.waitForSelector('#v-garden:not([hidden])');
  await pg.evaluate(() => { location.hash = '#/setup/new'; });
  await pg.waitForSelector('#v-setup:not([hidden])');
  await pg.fill('#g-name', 'Long row');
  await pg.fill('#g-rows', '1');
  await pg.fill('#g-cols', '6');
  await pg.tap('#setup-save');
  await pg.waitForFunction(() => !document.getElementById('v-garden').hidden && document.getElementById('garden-name').textContent === 'Long row' && document.querySelectorAll('#diagram .bg-cell').length === 6);
  const row6 = await pg.evaluate(() => { const d = document.getElementById('diagram'), cells = [...d.querySelectorAll('.bg-cell')];
    return { full: cells.every(c => c.querySelectorAll('.bg-cell-line').length === 2), scrolls: d.scrollWidth > d.clientWidth, page: document.documentElement.scrollWidth <= innerWidth, infos: d.querySelectorAll('.bg-cell-info').length }; });
  check('six in a row: each bale keeps all its lines, and the row scrolls left to right, not the page (|C1837)', row6.full && row6.scrolls && row6.page && row6.infos === 0, row6);
  await shot(pg, '3b-six-in-a-row');
  check('six in a row: no page errors', errs.length === 0, errs);
  await ctx.close();

  // Compost piles (S12-P19), in a garden with its bales (|Q1249 (a)), on a phone by touch.
  ({ pg, errs, ctx } = await open(b, { preview: true, touch: true }));
  await pg.waitForSelector('#v-garden:not([hidden])');
  await pg.selectOption('#garden-pick', data().gardens.find(x => x.name === 'Long row').id);
  await pg.waitForFunction(() => document.getElementById('garden-name').textContent === 'Long row');
  await pg.tap('#add-pile-open');
  const addPile = await pg.evaluate(() => ({ kind: !document.getElementById('add-kind-wrap').hidden, where: document.getElementById('add-row').value, go: document.getElementById('add-go').textContent }));
  check('Add a compost pile: its kind to choose, in a new row unless you say, and Add the pile', addPile.kind && addPile.where === 'new' && addPile.go === 'Add the pile', addPile);
  await pg.selectOption('#add-kind', 'Bin');
  await pg.tap('#add-go');
  await pg.waitForFunction(() => document.querySelectorAll('#diagram .bg-cell').length === 7);
  const pileCell = await pg.evaluate(() => { const c = document.querySelector('#diagram .bg-cell.is-pile');
    return c && { name: c.querySelector('strong').textContent, art: c.querySelector('svg').getAttribute('aria-label'), plan: c.querySelector('.bg-cell-line').textContent, row: c.style.gridRow,
      sub: document.getElementById('garden-sub').textContent, legend: document.getElementById('garden-legend').textContent }; });
  check('the pile is in the garden, in a row of its own: Pile 1, drawn as a bin, on the compost template', pileCell && pileCell.name === 'Pile 1' && pileCell.art === 'new compost bin' && pileCell.plan === 'Bin · Hot compost, about three weeks' && pileCell.row === '2', pileCell);
  check('the garden counts its bales and its pile', pileCell && /6 bales · 1 compost pile/.test(pileCell.sub) && pileCell.legend === 'Tap a bale or a pile to open it.', pileCell);
  await shot(pg, '19a-garden-with-a-pile');
  // A bale's plans are still the bales' own.
  await pg.tap('#diagram .bg-cell >> nth=0');
  await pg.waitForSelector('#v-bale:not([hidden])');
  await pg.tap('#bale-edit');
  await pg.waitForSelector('#bale-dialog[open]');
  const balePlans = await pg.locator('#b-plan option').allTextContents();
  check('a bale\'s plans leave out compost\'s', !balePlans.some(t => /compost/i.test(t)) && balePlans.some(t => /traditional/.test(t)), balePlans);
  await pg.tap('#bale-dialog-close');
  await pg.tap('#v-bale [data-back]');
  await pg.tap('#diagram .bg-cell.is-pile');
  await pg.waitForSelector('#v-bale:not([hidden])');
  const pilePage = await pg.evaluate(() => ({ cards: [...document.querySelectorAll('#v-bale > .card:not([hidden]) h2')].map(h => h.textContent), nothing: document.getElementById('pile-in').textContent }));
  check('the pile\'s page: no plantings; what\'s gone in, then its temperature, plan and record', pilePage.cards.join('|') === 'Pile 1|What\'s gone in|Temperature|Plan and record' && /Nothing yet/.test(pilePage.nothing), pilePage);
  await pg.tap('#bale-edit');
  await pg.waitForSelector('#bale-dialog[open]');
  const pileForm = await pg.evaluate(() => ({ title: document.getElementById('bale-dialog-title').textContent, fert: document.getElementById('b-fname-wrap').hidden, details: document.getElementById('b-details-wrap').hidden,
    addDetail: document.getElementById('field-open').hidden, kind: document.getElementById('b-pkind').value, size: !document.getElementById('b-size-wrap').hidden,
    plans: [...document.querySelectorAll('#b-plan option')].map(o => o.textContent), plan: document.getElementById('b-plan').value }));
  check('This pile: its kind and size, no fertilizer or bale details, and only plans for piles', pileForm.title === 'This pile' && pileForm.fert && pileForm.details && pileForm.addDetail && pileForm.kind === 'Bin' && pileForm.size &&
    pileForm.plans.join('|') === 'None yet|Hot compost, about three weeks (template)' && pileForm.plan === 'T-compost', pileForm);
  await pg.fill('#b-size', '3 x 3 x 3 ft');
  await pg.fill('#b-start', '2026-12-15');
  await shot(pg, '19b-this-pile');
  await pg.tap('#bale-form button[type=submit]');
  await pg.waitForFunction(() => /3 x 3 x 3 ft/.test(document.getElementById('bale-sub').textContent));
  check('the pile\'s line: its kind, size, plan and day', await pg.textContent('#bale-sub') === 'Bin · 3 x 3 x 3 ft · Hot compost, about three weeks · Day 6 of 21', await pg.textContent('#bale-sub'));
  // Its log: what went in, a line for each, with a weight where there is one, and a turn.
  await pg.tap('#bale-log');
  await pg.waitForSelector('#v-log:not([hidden])');
  await pg.tap('#log-add');
  await pg.waitForSelector('#rec:not([hidden])');
  const pileRec = await pg.evaluate(() => ({ turned: !document.querySelector('[data-only="turned"]').hidden, wentIn: !document.querySelector('[data-only="wentIn"]').hidden,
    label: document.querySelector('label[for="rec-wentIn"]').textContent, rows: document.querySelectorAll('#rec .bg-item').length, head: document.querySelector('#rec .bg-item-head').textContent }));
  check('a pile\'s record: Turned, and What went in, a row for each thing with its weight beside it', pileRec.turned && pileRec.wentIn && pileRec.label === 'What went in' && pileRec.rows === 1 && pileRec.head === 'WhatWeight (lbs)', pileRec);
  check('nothing in the form asks for a weight (|M2196)', !/weigh it|if you can/i.test(await pg.textContent('#rec')), '');
  const itemAt = n => pg.locator('#rec .bg-item').nth(n);
  await itemAt(0).locator('.bg-item-what').fill('vegetable scraps');
  await itemAt(0).locator('.bg-item-lbs').fill('7.5');
  await pg.tap('#rec [data-more]');
  await itemAt(1).locator('.bg-item-what').fill('leaves');
  await pg.tap('#rec [data-more]');
  await itemAt(2).locator('.bg-item-lbs').fill('2');
  await pg.selectOption('#rec-turned', 'Yes');
  await pg.tap('#rec-save');
  check('a weight with nothing beside it is asked about, not saved', /say what each weight is/.test(await pg.textContent('#rec-err')) && !(await pg.locator('#rec').isHidden()), await pg.textContent('#rec-err'));
  await itemAt(2).locator('.bg-item-what').fill('coffee grounds');
  await pg.tap('#rec [data-more]');
  await pg.tap('#rec .bg-item >> nth=3 >> .bg-item-x');
  check('✕ takes a row out, and the message goes once the row says what', await pg.locator('#rec .bg-item').count() === 3 && await pg.textContent('#rec-err') === '', [await pg.locator('#rec .bg-item').count(), await pg.textContent('#rec-err')]);
  await shot(pg, '19c-pile-record');
  await pg.tap('#rec-save');
  await pg.waitForFunction(() => document.getElementById('rec').hidden && document.querySelectorAll('#log-table tbody tr[data-id]').length === 1);
  const pileRow = await pg.textContent('#log-table tbody tr[data-id]');
  check('the record shows it was turned, and what went in, each thing then its weight', /Turned/.test(pileRow) && /vegetable scraps \(7\.5 lbs\), leaves, coffee grounds \(2 lbs\)/.test(pileRow), pileRow);
  const pileKept = data().log.find(r => r.bale === id('Pile 1'));
  check('and the Sheet keeps it so, a line for each', pileKept && pileKept.turned === true && pileKept.wentIn === '7.5 lbs vegetable scraps\nleaves\n2 lbs coffee grounds', pileKept);
  await pg.tap('#log-table tbody tr[data-id]');
  await pg.waitForSelector('#rec:not([hidden])');
  const reopened = await pg.evaluate(() => [...document.querySelectorAll('#rec .bg-item')].map(r => r.querySelector('.bg-item-what').value + '=' + r.querySelector('.bg-item-lbs').value + (r.querySelector('input').disabled ? ' locked' : '')));
  check('opened again, each thing is in its own row with its weight, locked', reopened.join('|') === 'vegetable scraps=7.5 locked|leaves= locked|coffee grounds=2 locked', reopened);
  await pg.tap('#rec-close');
  // The whole garden's log: the pile's boxes show for a pile's record only.
  await pg.tap('#log-filter .bg-chip >> nth=0');
  await pg.waitForFunction(() => document.getElementById('log-title').textContent === 'The log');
  await pg.tap('#log-add');
  await pg.waitForSelector('#rec:not([hidden])');
  await pg.selectOption('#rec-bale', id('Bale 1'));
  const forBale = await pg.evaluate(() => !document.querySelector('[data-only="wentIn"]').hidden);
  await pg.selectOption('#rec-bale', id('Pile 1'));
  const forPile = await pg.evaluate(() => !document.querySelector('[data-only="wentIn"]').hidden);
  check('in the garden\'s log, What went in shows for a pile, not a bale; and Bale or pile', !forBale && forPile && /Bale or pile/.test(await pg.textContent('label[for="rec-bale"]')), [forBale, forPile]);
  await pg.tap('#rec-close');
  // More of its days, from the Sheet: its heat, another turn, and more scraps.
  g.__run('logSaveMany', { rows: [{ key: 1, bale: id('Pile 1'), date: '2026-12-16', temp: 120 }, { key: 2, bale: id('Pile 1'), date: '2026-12-18', temp: 141, turned: true, wentIn: '5 lbs Vegetable scraps' },
    { key: 3, bale: id('Pile 1'), date: '2026-12-19', temp: 150, treatment: '½ cup' }] });
  await pg.evaluate(() => { location.hash = '#/'; });
  await pg.reload();
  await pg.waitForSelector('#v-garden:not([hidden])');
  await pg.tap('#diagram .bg-cell.is-pile');
  await pg.waitForSelector('#v-bale:not([hidden])');
  const totals = await pg.evaluate(() => ({ items: [...document.querySelectorAll('#pile-in li')].map(li => li.textContent), total: document.getElementById('pile-in-total').textContent,
    turned: document.querySelectorAll('#bale-chart .bg-turned').length, fed: document.querySelectorAll('#bale-chart .bg-fed').length, key: document.querySelector('#bale-chart .bg-key').textContent,
    art: document.querySelector('#bale-art svg').getAttribute('aria-label') }));
  check('what\'s gone in, all told: each kind, how often, and the weights there are', totals.items.join('|') === 'Vegetable scraps2 times · 12.5 lbs|Leaves1 time|Coffee grounds1 time · 2 lbs' && totals.total === 'Weighed, all told: 14.5 lbs.', totals);
  check('the graph marks each turn, the way Fed is marked, and a pile is never marked Fed', totals.turned === 2 && totals.fed === 0 && /Turned/.test(totals.key) && !/Fed/.test(totals.key), totals);
  check('a pile on its plan is drawn cooking, with its steam', totals.art === 'cooking compost bin' && await pg.locator('#bale-art .bg-steam').count() === 1, totals.art);
  await shot(pg, '19d-pile-page');
  // The plans: compost's template, for piles.
  await menu(pg, 'go-plans', true);
  await pg.waitForSelector('#v-plans:not([hidden])');
  check('the plans list compost\'s template, for compost piles', /Hot compost, about three weeks\s*For compost piles · 7 steps · Pile 1/.test(await pg.textContent('#plans-templates')), await pg.textContent('#plans-templates'));
  await pg.tap('#plans-templates li >> nth=2 >> [data-go]');
  await pg.waitForSelector('#v-plan:not([hidden])');
  const planCards = await pg.evaluate(() => { const rs = [...document.querySelectorAll('#plan-table tbody tr[data-id]')];
    return { n: rs.length, card: getComputedStyle(rs[0]).display, alt: getComputedStyle(rs[1]).backgroundColor !== getComputedStyle(rs[0]).backgroundColor, first: rs[0].textContent, wide: document.documentElement.scrollWidth <= innerWidth,
    noteWhole: (n => n.scrollHeight <= n.clientHeight + 1)(rs[0].querySelector('.c-notes')) }; });
  check('on a phone, compost\'s days are cards you scroll, alternating light colors, none wider than the screen (|C1841)', planCards.n === 7 && planCards.card === 'flex' && planCards.alt && planCards.wide && /^1Build it/.test(planCards.first) && planCards.noteWhole, planCards);
  await shot(pg, '19e-compost-plan');
  check('compost: no page errors', errs.length === 0, errs);
  await ctx.close();

  // S12-U18: the plants at their stage, and the common observations, on a phone by touch, in the Long row garden.
  const LR = data().gardens.find(x => x.name === 'Long row').id, lrBale = n => data().bales.find(x => x.garden === LR && x.name === n).id;
  g.__run('plantingAdd', { bale: lrBale('Bale 1'), what: 'Kale', planted: '2026-12-18', along: 0.2, across: 0.5, face: 'Top' });          // 2 days: a seedling
  g.__run('plantingAdd', { bale: lrBale('Bale 1'), what: 'Pak choi', planted: '2026-11-25', along: 0.5, across: 0.5, face: 'Top' });      // 25 days of 45: young
  g.__run('plantingAdd', { bale: lrBale('Bale 1'), what: 'Romaine lettuce', planted: '2026-10-01', along: 0.8, across: 0.5, face: 'Top' }); // 80 days of 70: full grown
  g.__run('plantingAdd', { bale: lrBale('Bale 1'), what: 'Marigold', planted: '2026-12-01', along: 0.5, across: 0.2, face: 'Top' });     // not one of the three: the sprout
  g.__run('baleSave', { bale: { id: lrBale('Bale 3'), name: 'Bale 3', finished: '2026-12-19' } });
  g.__run('plantingAdd', { bale: lrBale('Bale 3'), what: 'kale', planted: '2026-11-01', along: 0.5, across: 0.5, face: 'Top' });        // a finished bale: wilted
  g.__run('logSaveMany', { rows: [{ key: 1, bale: lrBale('Bale 2'), date: '2026-12-20', notes: 'gnats everywhere' }, { key: 2, bale: id('Pile 1'), date: '2026-12-20', time: '13:00', temp: 150, observed: [{ name: 'Ammonia', level: 'Strong' }] }] });
  ({ pg, errs, ctx } = await open(b, { preview: true, touch: true }));
  await pg.waitForSelector('#v-garden:not([hidden])');
  await pg.selectOption('#garden-pick', LR);
  await pg.waitForFunction(() => document.getElementById('garden-name').textContent === 'Long row');
  const plantsNow = await pg.evaluate(() => [...document.querySelectorAll('#diagram .bg-cell')].map(c => c.querySelector('strong').textContent + ':' + [...c.querySelectorAll('[data-plant]')].map(u => u.getAttribute('data-plant')).sort().join(',') + ':' + c.querySelectorAll('.bg-sprout').length));
  check('plantings show their plant at its stage: kale a seedling, pak choi young, romaine full grown; a marigold the sprout (S12-U18)', plantsNow.includes('Bale 1:kale-1,pak choi-3,romaine-4:1'), plantsNow);
  check('…and on a finished bale, the kale is wilted', plantsNow.includes('Bale 3:kale-5:0'), plantsNow);
  check('a pile whose latest record smelled of ammonia has the gas over it (|C1848)', await pg.locator('#diagram .bg-cell.is-pile .bg-ob-smell').count() === 1, '');
  await shot(pg, '20a-plants-and-smell');
  await pg.tap('#diagram .bg-cell >> nth=0');
  await pg.waitForSelector('#v-bale:not([hidden])');
  check('the bale\'s face shows the plants where they were planted', await pg.locator('#bale-top [data-plant]').count() === 3, await pg.locator('#bale-top [data-plant]').count());
  // A record: Notes is the search (|Q1247); a level tapped adds a tag; fungus asks where (|Q1248).
  await pg.tap('#bale-log'); await pg.waitForSelector('#v-log:not([hidden])');
  await pg.tap('#log-add'); await pg.waitForSelector('#rec:not([hidden])');
  await pg.fill('#rec-notes', 'lots of small flies');
  const sug1 = await pg.locator('#rec-obs-suggest .bg-obs-opt').allTextContents();
  check('typing "lots of small flies" in Notes offers Flies, with its three levels', sug1.length === 1 && sug1[0] === 'FliesA fewLotsOut of control: action taken', sug1);
  await pg.tap('#rec-obs-suggest [data-level="Lots"]');
  check('…tapping Lots adds a tag above Notes, and the words stay as the note', (await pg.textContent('#rec-obs-tags')).startsWith('Flies · Lots') && (await pg.inputValue('#rec-notes')) === 'lots of small flies' &&
    await pg.locator('#rec-obs-suggest .bg-obs-opt').count() === 0, await pg.textContent('#rec-obs-tags'));
  await pg.fill('#rec-notes', 'lots of small flies, and mushrooms on top');
  await pg.tap('#rec-obs-suggest [data-obs="Fungus"][data-level="A few"]');
  check('…Fungus asks where: the bale to turn, and its face to tap', await pg.isVisible('#rec-obs-where') && await pg.locator('#rec-obs-where [data-wface]').count() === 5, '');
  await pg.tap('#rec-obs-where [data-wface="Top"]');
  const wbox = await pg.locator('#rec-obs-where svg').boundingBox();
  await pg.touchscreen.tap(wbox.x + wbox.width * 0.3, wbox.y + wbox.height * 0.5);
  check('…tapped: its tag says where', /Fungus · A few · top/.test(await pg.textContent('#rec-obs-tags')) && await pg.locator('#rec-obs-where circle[stroke-dasharray]').count() === 1, await pg.textContent('#rec-obs-tags'));
  await shot(pg, '20b-record-observations');
  await pg.tap('#rec-save');
  await pg.waitForFunction(() => document.getElementById('rec').hidden);
  const obsKept = data().log.filter(r => r.bale === lrBale('Bale 1')).slice(-1)[0];
  check('saved: what was seen, and where the fungus is', obsKept.observed.length === 2 && obsKept.observed[1].face === 'Top' && obsKept.observed[1].along > 0.2 && obsKept.observed[1].along < 0.4 && obsKept.notes === 'lots of small flies, and mushrooms on top', obsKept);
  check('…and the record says what was seen', /Flies · Lots, Fungus · A few/.test(await pg.textContent('#log-table tbody tr[data-id]:last-child')), await pg.textContent('#log-table tbody tr[data-id]:last-child'));
  await pg.tap('#log-table tbody tr[data-id]:last-child'); await pg.waitForSelector('#rec:not([hidden])');
  check('opened again, locked: its tags show, with no ✕ and no suggestions', /Flies · Lots/.test(await pg.textContent('#rec-obs-tags')) && !(await pg.isVisible('#rec-obs-tags .bg-obs-x')), '');
  await pg.tap('#rec-close');
  await pg.evaluate(() => { location.hash = '#/bale/' + document.querySelector('#log-filter [aria-pressed="true"]').getAttribute('data-go').split('/').pop(); });
  await pg.waitForSelector('#v-bale:not([hidden])');
  const seenNow = await pg.evaluate(() => ({ seen: document.getElementById('bale-seen').textContent, flies: document.querySelectorAll('#bale-art .bg-ob-flies').length, fungus: document.querySelectorAll('#bale-art .bg-ob-fungus').length }));
  check('the bale\'s picture has the flies and the fungus, and says what was seen', seenNow.flies === 1 && seenNow.fungus === 1 && seenNow.seen === 'Seen Dec 20: Flies, lots · Fungus, a few', seenNow);
  await shot(pg, '20c-bale-with-observations');
  // A plain note: "Is this a common observation?" walks you through making it one (|Q1247).
  await pg.evaluate(() => { location.hash = '#/log'; });
  await pg.waitForSelector('#v-log:not([hidden])');
  const gnatRow = pg.locator('#log-table tbody tr[data-id]', { hasText: 'gnats everywhere' });
  check('a plain note has "Is this a common observation?" under it', await gnatRow.locator('[data-common]').count() === 1, '');
  await gnatRow.locator('[data-common]').tap();
  await pg.waitForSelector('#obs-new:not([hidden])');
  await pg.fill('#on-name', 'Gnats'); await pg.selectOption('#on-kind', 'Insects'); await pg.fill('#on-l1', 'A few'); await pg.fill('#on-l2', 'Lots');
  await pg.selectOption('#on-level', 'Lots');
  await shot(pg, '20d-common-observation');
  await pg.tap('#on-save');
  await pg.waitForFunction(() => document.getElementById('obs-new').hidden);
  check('…saved: Gnats is on the list, and on that record at Lots', data().observations.some(o => o.name === 'Gnats') && data().log.find(r => r.notes === 'gnats everywhere').observed[0].level === 'Lots' &&
    /Gnats · Lots/.test(await gnatRow.textContent()) && await gnatRow.locator('[data-common]').count() === 0, await gnatRow.textContent());
  await pg.tap('#log-add'); await pg.waitForSelector('#rec:not([hidden])');
  await pg.fill('#rec-notes', 'a gnat or two');
  check('…and offered from then on, as its words are typed', (await pg.locator('#rec-obs-suggest .bg-obs-name').allTextContents()).join() === 'Gnats', await pg.locator('#rec-obs-suggest .bg-obs-name').allTextContents());
  await pg.tap('#rec-close');
  // |C1867: full grown three times as tall as it was, the seedling as it was; the picture grows taller to show it whole.
  await pg.evaluate(() => { location.hash = '#/'; });
  await pg.waitForSelector('#v-garden:not([hidden])');
  const big = await pg.evaluate(() => {
    const cell = [...document.querySelectorAll('#diagram .bg-cell')].find(c => c.querySelector('strong').textContent === 'Bale 1'), svg = cell.querySelector('svg.bg-art');
    const h = k => Number(cell.querySelector('[data-plant="' + k + '"]').getAttribute('height'));
    return { top: svg.viewBox.baseVal.y, romaine: h('romaine-4'), kale: h('kale-1'), plainTop: [...document.querySelectorAll('#diagram .bg-cell')].find(c => c.querySelector('strong').textContent === 'Bale 4').querySelector('svg.bg-art').viewBox.baseVal.y };
  });
  check('a full-grown romaine stands three times as tall as before, six times the seedling (|C1867)', Math.abs(big.romaine - 3 * 1.6 * 36) < 0.5 && Math.abs(big.kale - 0.5 * 1.6 * 36) < 0.5, big);
  check('…and the bale\'s picture grows taller to show it whole; one with no tall plant stays as it was', big.top < 0 && big.plainTop === 0, big);
  await shot(pg, '20e-plants-bigger');
  // |C1872: a new record starts with what its bale's last record saw, each asking "Still there?".
  await pg.evaluate(b1 => { location.hash = '#/bale/' + b1; }, lrBale('Bale 1'));
  await pg.waitForSelector('#v-bale:not([hidden])');
  await pg.tap('#bale-log'); await pg.waitForSelector('#v-log:not([hidden])');
  await pg.tap('#log-add'); await pg.waitForSelector('#rec:not([hidden])');
  const carried = await pg.evaluate(() => [...document.querySelectorAll('#rec-obs-tags [data-carry]')].map(r => r.querySelector('.bg-obs-name').textContent + '=' + r.querySelector('[aria-pressed="true"]').textContent));
  check('a new record starts with what the last one saw, each asking "Still there?" at its level (|C1872)', carried.join() === 'Flies=Lots,Fungus · top=A few' && /Still there\?/.test(await pg.textContent('#rec-obs-tags')), carried);
  await shot(pg, '20f-still-there');
  await pg.tap('#rec-obs-tags [data-carry="1"] [data-gone]');
  await pg.tap('#rec-obs-tags [data-carry="0"] [data-clevel="A few"]');
  check('…Gone takes one off; a level tapped keeps the other, at that level', (await pg.textContent('#rec-obs-tags')).startsWith('Flies · A few') && await pg.locator('#rec-obs-tags [data-carry]').count() === 0, await pg.textContent('#rec-obs-tags'));
  await pg.fill('#rec-notes', 'fewer flies today');
  await pg.tap('#rec-save'); await pg.waitForFunction(() => document.getElementById('rec').hidden);
  let lastB1 = data().log.filter(r => r.bale === lrBale('Bale 1')).slice(-1)[0];
  check('…saved: flies, a few, and no fungus', JSON.stringify(lastB1.observed) === '[{"name":"Flies","level":"A few"}]', lastB1.observed);
  await pg.tap('#log-add'); await pg.waitForSelector('#rec:not([hidden])');
  await pg.fill('#rec-notes', 'checked again');
  await pg.tap('#rec-save'); await pg.waitForFunction(() => document.getElementById('rec').hidden);
  lastB1 = data().log.filter(r => r.bale === lrBale('Bale 1')).slice(-1)[0];
  check('…a record saved without a tap keeps them: the flies are still there', lastB1.notes === 'checked again' && JSON.stringify(lastB1.observed) === '[{"name":"Flies","level":"A few"}]', lastB1);
  // In the garden's log, the bale picked says which record's are carried.
  await pg.evaluate(() => { location.hash = '#/log'; });
  await pg.waitForSelector('#v-log:not([hidden])');
  await pg.tap('#log-add'); await pg.waitForSelector('#rec:not([hidden])');
  const noneYet = await pg.locator('#rec-obs-tags [data-carry]').count();
  await pg.selectOption('#rec-bale', lrBale('Bale 2'));
  const forB2 = await pg.evaluate(() => [...document.querySelectorAll('#rec-obs-tags [data-carry] .bg-obs-name')].map(x => x.textContent).join());
  await pg.selectOption('#rec-bale', lrBale('Bale 1'));
  const forB1 = await pg.evaluate(() => [...document.querySelectorAll('#rec-obs-tags [data-carry] .bg-obs-name')].map(x => x.textContent).join());
  check('…in the garden\'s log, picking a bale carries that bale\'s: none, then Gnats for Bale 2, then Flies for Bale 1', noneYet === 0 && forB2 === 'Gnats' && forB1 === 'Flies', [noneYet, forB2, forB1]);
  await pg.tap('#rec-close');
  // Wilting is on a plant (Dec 30): tapped, it asks which plant, by number; that plant is drawn wilted.
  await pg.evaluate(b1 => { location.hash = '#/bale/' + b1; }, lrBale('Bale 1'));
  await pg.waitForSelector('#v-bale:not([hidden])');
  await pg.tap('#bale-log'); await pg.waitForSelector('#v-log:not([hidden])');
  await pg.tap('#log-add'); await pg.waitForSelector('#rec:not([hidden])');
  await pg.fill('#rec-notes', 'the romaine is drooping');
  await pg.tap('#rec-obs-suggest [data-obs="Wilting"][data-level="The whole plant"]');
  const plantsAsked = await pg.locator('#rec-obs-where [data-wplant]').allTextContents();
  check('Wilting asks which plant, each by its number (Dec 30)', /Which plant is wilting\?/.test(await pg.textContent('#rec-obs-where')) && plantsAsked.join() === '1 · Romaine lettuce,2 · Pak choi,3 · Marigold,4 · Kale', plantsAsked);
  await pg.tap('#rec-obs-where [data-wplant] >> nth=0');
  check('…tapped: its tag says which plant', /Wilting · The whole plant · plant 1/.test(await pg.textContent('#rec-obs-tags')), await pg.textContent('#rec-obs-tags'));
  await shot(pg, '20g-which-plant');
  await pg.tap('#rec-save'); await pg.waitForFunction(() => document.getElementById('rec').hidden);
  const romaineId = data().plantings.find(p => p.bale === lrBale('Bale 1') && p.what === 'Romaine lettuce').id;
  lastB1 = data().log.filter(r => r.bale === lrBale('Bale 1')).slice(-1)[0];
  check('…saved with that plant', lastB1.observed.some(x => x.name === 'Wilting' && x.plant === romaineId), lastB1.observed);
  await pg.evaluate(b1 => { location.hash = '#/bale/' + b1; }, lrBale('Bale 1'));
  await pg.waitForSelector('#v-bale:not([hidden])');
  const wilted = await pg.evaluate(() => ({ face: [...document.querySelectorAll('#bale-top [data-plant]')].map(u => u.getAttribute('data-plant')).sort().join(),
    art: [...document.querySelectorAll('#bale-art [data-plant]')].map(u => u.getAttribute('data-plant')).sort().join(), seen: document.getElementById('bale-seen').textContent }));
  check('…that plant, and only it, is drawn wilted, on the face and the bale\'s picture; Seen names it', wilted.face === 'kale-1,pak choi-3,romaine-5' && wilted.art === 'kale-1,pak choi-3,romaine-5' && /Wilting, the whole plant \(plant 1\)/.test(wilted.seen), wilted);
  await shot(pg, '20h-wilted-plant');
  // A compost pile has no plants to wilt.
  await pg.evaluate(() => { location.hash = '#/log'; });
  await pg.waitForSelector('#v-log:not([hidden])');
  await pg.tap('#log-add'); await pg.waitForSelector('#rec:not([hidden])');
  await pg.selectOption('#rec-bale', id('Pile 1'));
  await pg.fill('#rec-notes', 'wilting and lots of flies');
  check('…a pile\'s record isn\'t offered Wilting', (await pg.locator('#rec-obs-suggest .bg-obs-name').allTextContents()).join() === 'Flies', await pg.locator('#rec-obs-suggest .bg-obs-name').allTextContents());
  await pg.tap('#rec-close');
  // S12-U26: 10-10-10 pellets from the record that says so, asked after until they're dissolved; castings from EWC, staying.
  g.__run('logSaveMany', { rows: [{ key: 1, bale: lrBale('Bale 2'), date: '2026-12-18', time: '12:46', treatment: '1 cup 10-10-10; water in' }] });   // the clock is Dec 20
  g.__run('logSaveMany', { rows: [{ key: 1, bale: lrBale('Bale 1'), date: '2026-11-29', time: '10:00', treatment: 'EWC top dressing' }] });
  await pg.evaluate(() => { location.hash = '#/garden'; });
  await pg.reload(); await pg.waitForSelector('#v-garden:not([hidden])');
  await pg.selectOption('#garden-pick', LR);
  await pg.waitForFunction(() => document.getElementById('garden-name').textContent === 'Long row');
  const feedNow = () => pg.evaluate(() => [...document.querySelectorAll('#diagram .bg-cell')].map(c => c.querySelector('strong').textContent + ':' +
    (c.querySelector('.bg-feed-castings') ? 'castings' : '') + (c.querySelector('.bg-feed-pellets') ? 'pellets' + c.querySelector('.bg-feed-pellets').getAttribute('data-step') : '')));
  let fd = await feedNow();
  check('a bale fed 10-10-10 shows its pellets, not dissolved at all; one fed EWC, its castings (S12-U26)', fd.includes('Bale 2:pellets0') && fd.includes('Bale 1:castings'), fd);
  const under = await pg.evaluate(() => { const c = [...document.querySelectorAll('#diagram .bg-cell')].find(x => x.querySelector('.bg-feed-castings')), s = c && c.querySelector('svg');
    const kids = s ? [...s.children].map(k => k.classList.contains('bg-feed-castings') ? 'castings' : k.hasAttribute('data-plant') || k.querySelector('[data-plant]') ? 'plant' : '') .filter(Boolean) : [];
    return kids.join(','); });
  check('…the castings go under the plants', /^castings(,plant)+$/.test(under), under);
  await shot(pg, '21a-pellets-and-castings');
  await pg.evaluate(b2 => { location.hash = '#/bale/' + b2; }, lrBale('Bale 2'));
  await pg.waitForSelector('#v-bale:not([hidden])');
  await pg.tap('#bale-log'); await pg.waitForSelector('#v-log:not([hidden])');
  await pg.tap('#log-add'); await pg.waitForSelector('#rec:not([hidden])');
  const ask = await pg.evaluate(() => { const c = [...document.querySelectorAll('#rec-obs-tags [data-carry]')].find(x => /Not dissolved yet/.test(x.textContent));
    return c && { levels: [...c.querySelectorAll('[data-clevel]')].map(b => b.textContent).join('|'), on: (c.querySelector('[aria-pressed="true"]') || {}).textContent, gone: !!c.querySelector('[data-gone]') }; });
  check('…the next record asks how far they\'ve dissolved: Not dissolved yet, Still there?, its four levels, the first picked', !!ask && ask.levels === 'No dissolution at all|Dissolving|Almost dissolved|Dissolved' && ask.on === 'No dissolution at all', ask);
  check('…and no Gone beside them: Dissolved is their gone (|C1976)', ask && ask.gone === false, ask);
  await pg.tap('#rec-obs-tags [data-carry] [data-clevel="Almost dissolved"]');
  await pg.tap('#rec-save'); await pg.waitForFunction(() => document.getElementById('rec').hidden);
  await pg.evaluate(b2 => { location.hash = '#/bale/' + b2; }, lrBale('Bale 2'));
  await pg.waitForSelector('#v-bale:not([hidden])');
  check('…answered Almost dissolved: a few specks on its picture', await pg.evaluate(() => (document.querySelector('#bale-art .bg-feed-pellets') || {}).getAttribute && document.querySelector('#bale-art .bg-feed-pellets').getAttribute('data-step')) === '2', '');
  await shot(pg, '21b-almost-dissolved');
  g.__run('logSaveMany', { rows: [{ key: 1, bale: lrBale('Bale 2'), date: '2026-12-20', time: '21:00', temp: 80, observed: [{ name: 'Not dissolved yet', level: 'Dissolved' }] }] });
  await pg.reload(); await pg.waitForSelector('#v-bale:not([hidden])');
  check('…Dissolved takes them off', await pg.locator('#bale-art .bg-feed-pellets').count() === 0, '');
  await pg.tap('#bale-log'); await pg.waitForSelector('#v-log:not([hidden])');
  await pg.tap('#log-add'); await pg.waitForSelector('#rec:not([hidden])');
  check('…and the next record doesn\'t ask again', !/Not dissolved yet/.test(await pg.textContent('#rec-obs-tags')), await pg.textContent('#rec-obs-tags'));
  await pg.tap('#rec-close');
  fd = await feedNow().catch(() => []);
  check('observations: no page errors', errs.length === 0, errs);
  await ctx.close();

  await b.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
