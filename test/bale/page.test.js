// The Bale Gardener Class's page in a browser, at phone width, against the backend in the stand-in
// (test/bale/gas.js): as the dev link serves it (Page.html, calling api through google.script.run),
// and on the public site (bale/, POSTing to config.js's API_URL); then the log at a computer's width,
// typed into with the keyboard alone. The clock is Dec 20, 2026.
// Run: node test/bale/page.test.js   (SHOTS=<folder> saves screenshots there)
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { load } = require('./gas');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + '  → ' + JSON.stringify(got)); } };
const ROOT = path.join(__dirname, '..', '..'), SITE = 'https://bale.test/', API = 'https://api.test/exec';
const NOW = Date.parse('2026-12-20T18:00:00Z');   // noon in Montgomery
const SHOTS = process.env.SHOTS;
const g = load({ now: NOW });
const data = () => g.__run('load').data;

async function open(b, { preview = false, connected = false, width = 390, height = 844 } = {}) {
  const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, timezoneId: 'America/Chicago' });
  if (preview) {
    // google.script.run, as Apps Script gives it to a page it serves, answered by the stand-in's api().
    await ctx.exposeFunction('__api', body => g.api(body));
    await ctx.addInitScript(() => {
      const runner = (ok, no) => ({ withSuccessHandler: f => runner(f, no), withFailureHandler: f => runner(ok, f),
        api: body => { window.__api(body).then(s => ok && ok(s), e => no && no(e)); } });
      window.google = { script: { run: runner(null, null) } };
    });
  }
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(String(e)));
  pg.on('dialog', d => d.accept());
  await pg.clock.install({ time: new Date(NOW) });
  await pg.route(SITE + '**', rt => {
    const u = new URL(rt.request().url());
    if (u.pathname === '/bale/config.js') return rt.fulfill({ contentType: 'text/javascript', body: 'window.BALE_CONFIG = ' + JSON.stringify({ API_URL: connected ? API : '' }) + ';' });
    const f = path.join(ROOT, u.pathname === '/preview' ? 'bale-backend/Page.html' : u.pathname);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return rt.fulfill({ status: 404, body: '' });
    rt.fulfill({ contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html', body: fs.readFileSync(f) });
  });
  await pg.route(API, rt => rt.fulfill({ contentType: 'application/json', body: g.doPost({ postData: { contents: rt.request().postData() } }).s }));
  await pg.goto(preview ? SITE + 'preview' : SITE + 'bale/index.html');
  return { pg, errs, ctx };
}
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
const visible = (pg, id) => pg.locator('#' + id).isVisible();
const wide = pg => pg.evaluate(() => document.documentElement.scrollWidth);
const row = (pg, table, n) => pg.locator('#' + table + ' tbody tr').nth(n);
const cell = (pg, table, n, key) => row(pg, table, n).locator('[data-col="' + key + '"]');
// Waits for row n to show it's saved; if it doesn't, says what each row shows.
const saved = (pg, table, n) => pg.waitForFunction(([t, i]) => (document.querySelectorAll('#' + t + ' tbody tr')[i].querySelector('.bg-st') || {}).textContent === '✓ Saved', [table, n], { timeout: 10000 })
  .catch(async e => {
    console.log(await pg.evaluate(t => [...document.querySelectorAll('#' + t + ' tbody tr')].map(tr => tr.className + ' | ' + [...tr.querySelectorAll('input')].map(i => i.value).join(', ') + ' | ' + (tr.querySelector('.bg-st') || {}).textContent), table));
    throw e;
  });

(async () => {
  const b = await chromium.launch();

  // The public site, before the backend is connected.
  let { pg, errs, ctx } = await open(b);
  check('public page, not connected: coming soon', await visible(pg, 'v-soon') && !(await visible(pg, 'v-garden')), '');
  await ctx.close();

  // The dev link: setting up the garden, with no start date: each bale has its own.
  ({ pg, errs, ctx } = await open(b, { preview: true }));
  await pg.waitForSelector('#v-setup:not([hidden])');
  check('no garden yet: set it up', (await pg.textContent('#setup-title')) === 'Set up your garden', '');
  check('setting up asks for no start date', await pg.locator('#g-start').count() === 0, '');
  await pg.fill('#g-name', 'Greenhouse garden');
  await pg.fill('#g-place', 'The greenhouse');
  await pg.click('#setup-save');
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('the garden: four bales in the diagram, two in a row', await pg.locator('#diagram .bg-cell').count() === 4 &&
    (await pg.locator('#diagram').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length)) === 2, '');
  check('with no plan or start yet, each is drawn fresh', await pg.locator('#diagram use[href="#bale-fresh"]').count() === 4, '');
  check('today asks for each bale\'s plan first', (await pg.textContent('#today-list')).includes('Choose its plan to see its steps.'), await pg.textContent('#today-list'));
  check('the garden\'s buttons: The log, Plans, Everything recorded', (await pg.textContent('#go-log')) === 'The log' && (await pg.textContent('#go-plans')) === 'Plans' && (await pg.textContent('#go-all')) === 'Everything recorded', '');
  check('nothing runs off the side', await wide(pg) <= 390, await wide(pg));
  await shot(pg, '1-garden');

  // A bale added over time, at the end of row 1 (|Q1115 (a)).
  await pg.click('#add-open');
  await pg.selectOption('#add-row', '1');
  await pg.click('#add-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#diagram .bg-cell').length === 5);
  check('Bale 5 sits at the end of row 1', /Bale 5/.test(await pg.locator('#diagram .bg-cell').nth(2).textContent()), '');

  // Bale 1: on the book's organic plan, its own start, Dec 14: today is its day 7.
  await pg.click('#diagram .bg-cell >> nth=0');
  await pg.waitForSelector('#v-bale:not([hidden])');
  check('a bale\'s plan is chosen from the templates and your own', (await pg.locator('#b-plan option').allTextContents()).join('|') === 'None yet|The book\'s traditional (template)|The book\'s organic (template)', await pg.locator('#b-plan option').allTextContents());
  await pg.fill('#b-name', 'Castings');
  await pg.selectOption('#b-plan', 'T-organic');
  await pg.fill('#b-start', '2026-12-14');
  await pg.fill('#b-fname', 'earthworm castings');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#bale-name').textContent === 'Castings' && document.querySelector('#cond-today').textContent.includes('Day 7'));
  const today1 = await pg.textContent('#cond-today');
  check('day 7 of the organic plan: 1½ cups · Water (warm is best)', today1.includes('1½ cups · Water (warm is best)'), today1);
  check('its plan, day by day: days 1 to 12, and 17', await pg.locator('#cond-days li').count() === 13, await pg.locator('#cond-days li').count());
  check('day 12 waits, as the book has it; day 17 is planting', (await pg.textContent('#cond-days li >> nth=11')).includes('Wait 5 more days') && (await pg.textContent('#cond-days li >> nth=12')).includes('Plant today'),
    [await pg.textContent('#cond-days li >> nth=11'), await pg.textContent('#cond-days li >> nth=12')]);
  check('days not yet come can\'t be ticked', await pg.locator('#cond-days li >> nth=7').locator('button').isDisabled(), '');
  check('the bale\'s page fits the phone', await wide(pg) <= 390, await wide(pg));

  // A planting, tapped on the top, and one on a side (|Q1114 (a)).
  await pg.locator('#bale-top').scrollIntoViewIfNeeded();
  const top = await pg.locator('#bale-top svg').boundingBox();
  await pg.mouse.click(top.x + top.width * 0.25, top.y + top.height * 0.5);
  check('a tap opens the planting form, with the spot', /on the top: 2[45]% across, (49|50|51)% down/.test(await pg.textContent('#plant-where')), await pg.textContent('#plant-where'));
  await pg.fill('#p-what', 'Roma tomato');
  await pg.click('#plant-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#bale-plantings li').length === 1);
  await pg.click('[data-face="Front side"]');
  await pg.locator('#bale-top').scrollIntoViewIfNeeded();
  const front = await pg.locator('#bale-top svg').boundingBox();
  await pg.mouse.click(front.x + front.width * 0.6, front.y + front.height * 0.4);
  await pg.fill('#p-what', 'Marigold');
  await pg.click('#plant-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#bale-plantings li').length === 2);
  check('the side planting is listed with its face', (await pg.textContent('#bale-plantings')).includes('2. Marigold · Front side'), await pg.textContent('#bale-plantings'));
  await pg.click('[data-face="Top"]');
  await pg.fill('#n-text', 'Smells earthy.');
  await pg.click('#note-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#bale-notes li').length === 1);
  check('a note is saved on the bale', (await pg.textContent('#bale-notes')).includes('Smells earthy.'), '');
  await shot(pg, '2-bale');

  // Bale 2: the book's traditional, from Dec 16: today is its day 5. And its details.
  await pg.click('#v-bale [data-back]');
  await pg.click('#diagram .bg-cell >> nth=1');
  await pg.selectOption('#b-plan', 'T-traditional');
  await pg.fill('#b-start', '2026-12-16');
  await pg.fill('[data-detail="Came from"]', 'Hwy 31 farm');
  await pg.fill('[data-detail="Cost"]', '7.50');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#cond-today').textContent.includes('Day 5'));
  check('its own plan and start: day 5, ½ cup · Water (warm is best)', (await pg.textContent('#cond-today')).includes('½ cup · Water (warm is best)'), await pg.textContent('#cond-today'));
  check('the details show under its name', (await pg.textContent('#bale-sub')).includes('Came from: Hwy 31 farm · Cost: $7.50'), await pg.textContent('#bale-sub'));
  await pg.fill('[data-detail="Watering"]', 'by hand');
  await pg.click('#field-open');
  await pg.fill('#f-name', 'Bale size');
  await pg.click('#field-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#b-details [data-detail]').length === 4);
  check('a detail added for every bale keeps what was typed', (await pg.inputValue('[data-detail="Watering"]')) === 'by hand' && (await pg.inputValue('#b-plan')) === 'T-traditional', '');

  // Plans: the book's templates, read only; your own copy, typed into like the log.
  await pg.click('#v-bale [data-back]');
  await pg.click('#go-plans');
  await pg.waitForSelector('#v-plans:not([hidden])');
  check('two templates, and none of your own yet', await pg.locator('#plans-templates li').count() === 2 && (await pg.textContent('#plans-mine')).includes('None yet'), '');
  check('a template says which bales are on it', (await pg.textContent('#plans-templates li >> nth=1')).includes('13 steps · Castings'), await pg.textContent('#plans-templates li >> nth=1'));
  await pg.click('#plans-templates li >> nth=1 >> [data-go]');
  await pg.waitForSelector('#v-plan:not([hidden])');
  check('a template is read only: 13 steps, nothing to type in', await pg.locator('#plan-table tbody tr').count() === 13 && await pg.locator('#plan-table input').count() === 0 && !(await visible(pg, 'plan-rename')), '');
  check('day 17: Plant today', (await pg.textContent('#plan-table tbody tr >> nth=12')).includes('17Plant today'), await pg.textContent('#plan-table tbody tr >> nth=12'));
  await pg.fill('#c-name', 'Water soak, then organic');
  await pg.click('#copy-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#plan-name').textContent === 'Water soak, then organic' && document.querySelectorAll('#plan-table input').length > 0);
  check('your copy: its 13 steps to change, and a blank row for a new one, day 18', await pg.locator('#plan-table tbody tr').count() === 14 && (await cell(pg, 'plan-table', 13, 'day').inputValue()) === '18', await pg.locator('#plan-table tbody tr').count());
  check('it says where it came from', (await pg.textContent('#plan-sub')).includes('copied from The book\'s organic'), await pg.textContent('#plan-sub'));
  await cell(pg, 'plan-table', 0, 'treatment').fill('Water only');
  await pg.keyboard.press('Enter');
  await saved(pg, 'plan-table', 0);
  const myPlan = () => data().plans.find(p => p.name === 'Water soak, then organic');
  check('a step changed, saved as you leave its row', myPlan().steps[0].treatment === 'Water only' && myPlan().steps.length === 13, myPlan().steps[0]);
  check('Enter went down to the next row', await pg.evaluate(() => document.activeElement.closest('tr') === document.querySelectorAll('#plan-table tbody tr')[1]), '');
  await cell(pg, 'plan-table', 13, 'treatment').click();
  await pg.keyboard.type('Check for mushrooms');
  await pg.click('#plan-name');
  await saved(pg, 'plan-table', 13);
  check('a new step, on day 18', myPlan().steps.length === 14 && myPlan().steps[13].day === 18 && myPlan().steps[13].treatment === 'Check for mushrooms', myPlan().steps.slice(-1));
  check('and another blank row waits, day 19', await pg.locator('#plan-table tbody tr').count() === 15 && (await cell(pg, 'plan-table', 14, 'day').inputValue()) === '19', '');
  await row(pg, 'plan-table', 13).locator('[data-rm]').click();
  await pg.waitForFunction(() => document.querySelectorAll('#plan-table tbody tr').length === 14);
  check('a step removed', myPlan().steps.length === 13, myPlan().steps.length);
  check('the plan fits the phone, its table scrolling inside its card', await wide(pg) <= 390, await wide(pg));
  await shot(pg, '3-plan');
  // Bale 4 on your own plan, from Dec 18: day 3.
  await pg.click('#v-plan [data-go="#/plans"]');
  await pg.click('#v-plans [data-back]');
  await pg.click('#diagram .bg-cell >> nth=4');
  await pg.selectOption('#b-plan', { label: 'Water soak, then organic' });
  await pg.fill('#b-start', '2026-12-18');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#cond-today').textContent.includes('Day 3'));
  check('a bale on your own plan follows it', (await pg.textContent('#bale-sub')).includes('Water soak, then organic') && (await pg.textContent('#cond-days li >> nth=0')).includes('Water only'), await pg.textContent('#cond-days li >> nth=0'));

  // The log, from the cardboard: date, time, bale, temperature, treatment, notes.
  await pg.click('#v-bale [data-back]');
  await pg.click('#go-log');
  await pg.waitForSelector('#v-log:not([hidden])');
  check('the log starts with a blank row, dated today', await pg.locator('#log-table tbody tr').count() === 1 && (await cell(pg, 'log-table', 0, 'date').inputValue()) === 'Dec 20', await cell(pg, 'log-table', 0, 'date').inputValue());
  await cell(pg, 'log-table', 0, 'date').fill('12/15');
  await pg.keyboard.press('Tab');
  await pg.keyboard.type('9');
  await pg.keyboard.press('Tab');
  await pg.keyboard.type('cas');
  check('the bale fills in as you type', (await cell(pg, 'log-table', 0, 'bale').inputValue()) === 'Castings', await cell(pg, 'log-table', 0, 'bale').inputValue());
  await pg.keyboard.press('Tab');
  check('the date and time read as typed: Dec 15, 9:00 AM', (await cell(pg, 'log-table', 0, 'date').inputValue()) === 'Dec 15' && (await cell(pg, 'log-table', 0, 'time').inputValue()) === '9:00 AM', '');
  await pg.keyboard.type('118');
  await pg.keyboard.press('Tab');
  check('the plan\'s step for that day is offered in Treatment', (await cell(pg, 'log-table', 0, 'treatment').getAttribute('placeholder')) === 'Plan: No fertilizer; water to saturation' && await row(pg, 'log-table', 0).locator('[data-use]').isVisible(),
    await cell(pg, 'log-table', 0, 'treatment').getAttribute('placeholder'));
  await row(pg, 'log-table', 0).locator('[data-use]').click();
  check('Use plan fills it in, to change or keep', (await cell(pg, 'log-table', 0, 'treatment').inputValue()) === 'No fertilizer; water to saturation', '');
  await pg.keyboard.press('Tab');
  await pg.keyboard.type('steaming');
  await pg.keyboard.press('Enter');
  await saved(pg, 'log-table', 0);
  let log = data().log;
  check('the row saved as you left it', log.length === 1 && log[0].date === '2026-12-15' && log[0].time === '09:00' && log[0].temp === 118 && log[0].treatment === 'No fertilizer; water to saturation' && log[0].notes === 'steaming', log);
  check('the next row carries the date down', (await cell(pg, 'log-table', 1, 'date').inputValue()) === 'Dec 15', await cell(pg, 'log-table', 1, 'date').inputValue());
  await cell(pg, 'log-table', 1, 'bale').click();
  await pg.keyboard.type('2');
  await pg.keyboard.press('Tab');
  check('a word of its name will do: "2" is Bale 2', (await cell(pg, 'log-table', 1, 'bale').inputValue()) === 'Bale 2', await cell(pg, 'log-table', 1, 'bale').inputValue());
  await pg.keyboard.type('121');
  await pg.keyboard.press('Enter');
  await saved(pg, 'log-table', 1);
  check('a row with no time saves', data().log.some(x => x.temp === 121 && x.time === '' && x.date === '2026-12-15'), data().log);
  await cell(pg, 'log-table', 2, 'bale').click();
  await pg.keyboard.type('zzz');
  await pg.keyboard.press('Tab');
  await pg.keyboard.type('90');
  await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => document.querySelectorAll('#log-table tbody tr')[2].classList.contains('is-err'));
  check('a bale that isn\'t there is marked, and the row isn\'t saved', (await row(pg, 'log-table', 2).textContent()).includes('No bale here is named "zzz"') && data().log.length === 2 && await visible(pg, 'notice'), await row(pg, 'log-table', 2).textContent());
  await cell(pg, 'log-table', 2, 'bale').fill('Bale 5');
  await cell(pg, 'log-table', 2, 'notes').click();
  await pg.keyboard.type('mushrooms on the north side');
  await pg.keyboard.press('Enter');
  await saved(pg, 'log-table', 2);
  check('fixed, it saves, and the notice of its error goes', data().log.length === 3 && data().log.some(x => x.temp === 90 && x.notes === 'mushrooms on the north side') && !(await visible(pg, 'notice')), data().log);
  await cell(pg, 'log-table', 0, 'temp').fill('119');
  await pg.keyboard.press('Enter');
  await saved(pg, 'log-table', 0);
  check('any cell can be fixed later, in place', data().log.length === 3 && data().log.find(x => x.notes === 'steaming').temp === 119, data().log);
  check('the log fits the phone, its table scrolling inside its card', await wide(pg) <= 390, await wide(pg));
  await shot(pg, '4-log');
  await row(pg, 'log-table', 2).locator('[data-rm]').click();
  await pg.waitForFunction(() => document.querySelectorAll('#log-table tbody tr').length === 3);
  check('a row removed leaves the log', data().log.length === 2, data().log.length);

  // The garden's graph, and each bale's latest temperature, from the log.
  await pg.click('#v-log [data-back]');
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('a line for each bale with temperatures on the garden\'s graph', await pg.locator('#garden-chart polyline').count() === 2, await pg.locator('#garden-chart polyline').count());
  check('each bale shows its latest temperature', (await pg.textContent('#diagram .bg-cell >> nth=0')).includes('119°F · Dec 15'), await pg.textContent('#diagram .bg-cell >> nth=0'));
  const tick = pg.locator('#today-list [data-tick] >> nth=0');
  await tick.click();
  await pg.waitForFunction(() => document.querySelector('#today-list [data-tick]').getAttribute('aria-pressed') === 'true');
  check('the Done ticks are as they were', data().steps.length === 1 && data().steps[0].day === 7, data().steps);

  // A bale's page: the plan beside the record, day by day.
  await pg.click('#diagram .bg-cell >> nth=0');
  await pg.waitForSelector('#v-bale:not([hidden])');
  const day2 = await pg.textContent('#cond-days li >> nth=1');
  check('day 2: the plan, and the record from the log', day2.includes('PlanNo fertilizer · Water to saturation') && day2.includes('Record9:00 AM · 119°F · No fertilizer; water to saturation · steaming'), day2);
  check('and the bale\'s temperature graph', await pg.locator('#bale-chart polyline').count() === 1, '');
  await shot(pg, '5-plan-and-record');

  // A bale finished for the season is drawn spent.
  await pg.click('#v-bale [data-back]');
  await pg.click('#diagram .bg-cell >> nth=2');
  await pg.fill('#b-finished', '2026-12-19');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#bale-art use').getAttribute('href') === '#bale-spent');
  await pg.click('#v-bale [data-back]');
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('a finished bale is drawn spent', await pg.locator('#diagram use[href="#bale-spent"]').count() === 1, '');

  // Everything recorded, newest first.
  await pg.click('#go-all');
  await pg.waitForSelector('#v-all:not([hidden])');
  const all = await pg.locator('#all-list li').allTextContents();
  check('everything: the log\'s rows, the plantings, the note and the tick', all.length === 6, all);
  check('newest first', /Note/.test(all[0]) && /Log/.test(all[all.length - 1]), all);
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
  check('the garden keeps its phone width on a computer', (await pg.evaluate(() => document.body.getBoundingClientRect().width)) <= 480, '');
  await pg.click('#go-log');
  await pg.waitForSelector('#v-log:not([hidden])');
  const sizes = await pg.evaluate(() => { const w = document.querySelector('#log-table').closest('.bg-sheet-wrap'); return [document.body.getBoundingClientRect().width, w.scrollWidth, w.clientWidth]; });
  check('the log gets the screen\'s width, with no scrolling sideways', sizes[0] > 1000 && sizes[1] <= sizes[2], sizes);
  check('ready to type: the blank row\'s bale', await pg.evaluate(() => document.activeElement.getAttribute('data-col')) === 'bale', await pg.evaluate(() => document.activeElement.outerHTML));
  await pg.keyboard.type('Bale 3');
  await pg.keyboard.press('Tab');
  await pg.keyboard.type('100');
  await pg.keyboard.press('Tab');
  await pg.keyboard.press('Tab');
  await pg.keyboard.type('checked by hand');
  await pg.keyboard.press('Enter');
  await saved(pg, 'log-table', 2);
  const b6 = data().log.find(x => x.notes === 'checked by hand');
  check('a row typed with the keyboard alone, its date carried from the row above', b6 && b6.date === '2026-12-15' && b6.temp === 100 && data().bales.find(x => x.id === b6.bale).name === 'Bale 3', b6);
  await shot(pg, '6-log-computer');
  check('no errors at a computer\'s width', errs.length === 0, errs);
  await ctx.close();

  await b.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
