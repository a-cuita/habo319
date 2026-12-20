// The Bale Gardener Class's page in a browser, at phone width, against the backend in the stand-in
// (test/bale/gas.js): as the dev link serves it (Page.html, calling api through google.script.run),
// and on the public site (bale/, POSTing to config.js's API_URL). The clock is Dec 20, 2026.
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

async function open(b, { preview = false, connected = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, timezoneId: 'America/Chicago' });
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

(async () => {
  const b = await chromium.launch();

  // The public site, before the backend is connected.
  let { pg, errs, ctx } = await open(b);
  check('public page, not connected: coming soon', await visible(pg, 'v-soon') && !(await visible(pg, 'v-garden')), '');
  await ctx.close();

  // The dev link: setting up the garden.
  ({ pg, errs, ctx } = await open(b, { preview: true }));
  await pg.waitForSelector('#v-setup:not([hidden])');
  check('no garden yet: set it up', await visible(pg, 'v-setup') && (await pg.textContent('#setup-title')) === 'Set up your garden', '');
  check('the art is on the page, three stages', await pg.locator('#bale-art-defs symbol').count() === 3, await pg.locator('#bale-art-defs symbol').count());
  check('the grid preview shows 2 by 2', await pg.locator('#setup-preview span').count() === 4, '');
  await pg.fill('#g-name', 'ASU greenhouse');
  await pg.fill('#g-place', 'ASU greenhouse');
  await pg.fill('#g-start', '2026-12-14');
  await shot(pg, '1-setup');
  await pg.click('#setup-save');
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('the garden: four bales in the diagram', await pg.locator('#diagram .bg-cell').count() === 4, await pg.locator('#diagram .bg-cell').count());
  check('two in a row', (await pg.locator('#diagram').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length)) === 2, '');
  check('conditioning started Dec 14, so each is drawn cooking', await pg.locator('#diagram use[href="#bale-cooking"]').count() === 4, '');
  check('today asks for each bale\'s fertilizer first', (await pg.textContent('#today-list')).includes('Set its fertilizer to see its steps.'), await pg.textContent('#today-list'));
  check('the chart says there are no readings yet', (await pg.textContent('#garden-chart')).includes('No readings yet'), '');
  check('the chart is credited', (await pg.textContent('#credit')).includes('At-a-Glance Conditioning Summary Chart'), '');
  check('nothing runs off the side', await wide(pg) <= 390, await wide(pg));
  await shot(pg, '2-garden');

  // A bale added over time, at the end of row 1 (|Q1115 (a)).
  await pg.click('#add-open');
  check('adding a bale offers each row, or a new row', (await pg.locator('#add-row option').allTextContents()).join('|') === 'At the end of row 1 (2 bales)|At the end of row 2 (2 bales)|In a new row', await pg.locator('#add-row option').allTextContents());
  await pg.selectOption('#add-row', '1');
  await pg.click('#add-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#diagram .bg-cell').length === 5);
  const b5 = await pg.locator('#diagram .bg-cell >> nth=2').evaluate(e => [e.textContent, e.style.gridRow, e.style.gridColumn]);
  check('Bale 5 sits at the end of row 1', /Bale 5/.test(b5[0]) && b5[1].startsWith('1') && b5[2].startsWith('3'), b5);
  check('the row of three still fits the phone', await wide(pg) <= 390, await wide(pg));

  // Bale 1: organic, earthworm castings. Today is day 7.
  await pg.click('#diagram .bg-cell >> nth=0');
  await pg.waitForSelector('#v-bale:not([hidden])');
  check('a bale opens', (await pg.textContent('#bale-name')) === 'Bale 1', await pg.textContent('#bale-name'));
  await pg.fill('#b-name', 'Castings');
  await pg.click('[data-fert="Organic"]');
  await pg.fill('#b-fname', 'earthworm castings');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#bale-name').textContent === 'Castings');
  const today1 = await pg.textContent('#cond-today');
  check('day 7, organic: 1½ cups, water (warm is best)', today1.includes('Day 7') && today1.includes('Fertilizer: 1½ cups · Water (warm is best)'), today1);
  check('its days run to 17, organic\'s planting day', await pg.locator('#cond-days li').count() === 17, await pg.locator('#cond-days li').count());
  check('day 13 waits; day 17 is planting', (await pg.textContent('#cond-days li >> nth=12')).includes('Waiting to plant: 4 more days') && (await pg.textContent('#cond-days li >> nth=16')).includes('Plant today'),
    [await pg.textContent('#cond-days li >> nth=12'), await pg.textContent('#cond-days li >> nth=16')]);
  check('organic day 12 reads as the book has it: wait 5 more days', (await pg.textContent('#cond-days li >> nth=11')).includes('Wait 5 more days') && !(await pg.textContent('#cond-days li >> nth=11')).includes('Fertilizer: Wait'), await pg.textContent('#cond-days li >> nth=11'));
  check('days not yet come can\'t be ticked', await pg.locator('#cond-days li >> nth=7').locator('button').isDisabled(), '');
  check('the bale\'s page fits the phone', await wide(pg) <= 390, await wide(pg));
  await shot(pg, '3-bale');

  // A planting: tap the bale where it went.
  await pg.locator('#bale-top').scrollIntoViewIfNeeded();
  const top = await pg.locator('#bale-top svg').boundingBox();
  await pg.mouse.click(top.x + top.width * 0.25, top.y + top.height * 0.5);
  check('a tap opens the planting form, with the spot', await visible(pg, 'plant-form') && (await pg.textContent('#plant-where')).includes('on the top: 24% across, 50% down'), await pg.textContent('#plant-where'));
  await pg.fill('#p-what', 'Roma tomato');
  await pg.click('#plant-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#bale-plantings li').length === 1);
  check('the planting is listed, and drawn as dot 1', (await pg.textContent('#bale-plantings')).includes('1. Roma tomato') && await pg.locator('#bale-top text.bg-dot-n').count() === 1, '');
  // Turning the bale to plant on a side (|Q1114 (a)).
  await pg.click('[data-face="Front side"]');
  check('the front side is drawn for tapping, in proportion', (await pg.getAttribute('#bale-top svg', 'viewBox')) === '0 0 360 180' && await pg.locator('#bale-top text.bg-dot-n').count() === 0, await pg.getAttribute('#bale-top svg', 'viewBox'));
  await pg.locator('#bale-top').scrollIntoViewIfNeeded();
  const front = await pg.locator('#bale-top svg').boundingBox();
  await pg.mouse.click(front.x + front.width * 0.6, front.y + front.height * 0.4);
  check('a tap on the side says so', (await pg.textContent('#plant-where')).includes('on the front side'), await pg.textContent('#plant-where'));
  await pg.fill('#p-what', 'Marigold');
  await pg.click('#plant-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#bale-plantings li').length === 2);
  check('the side planting is listed with its face, and drawn as dot 2 on that face', (await pg.textContent('#bale-plantings')).includes('2. Marigold · Front side') && (await pg.textContent('#bale-top text.bg-dot-n')) === '2', await pg.textContent('#bale-plantings'));
  await pg.click('[data-face="Left end"]');
  check('an end is drawn narrower, in proportion', (await pg.getAttribute('#bale-top svg', 'viewBox')) === '0 0 140 180' && (await pg.getAttribute('#bale-top', 'class')).includes('is-end'), '');
  await pg.click('[data-face="Top"]');
  await shot(pg, '3b-faces');
  const spot = g.__run('load').data.plantings.find(p => p.what === 'Roma tomato');
  check('its spot is kept: a quarter along, halfway across, on the top', Math.abs(spot.along - 0.25) < 0.03 && Math.abs(spot.across - 0.5) < 0.05 && spot.face === 'Top', spot);
  check('the side planting kept its face', g.__run('load').data.plantings.find(p => p.what === 'Marigold').face === 'Front side', '');

  // A note on the bale.
  await pg.fill('#n-text', 'Smells earthy.');
  await pg.click('#note-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#bale-notes li').length === 1);
  check('a note is saved on the bale', (await pg.textContent('#bale-notes')).includes('Smells earthy.'), '');

  // Bale 2: traditional, its own start date, Dec 16: today is its day 5.
  await pg.click('#v-bale [data-back]');
  await pg.click('#diagram .bg-cell >> nth=1');
  await pg.click('[data-fert="Traditional"]');
  await pg.fill('#b-start', '2026-12-16');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#cond-today').textContent.includes('Day 5'));
  check('its own start: day 5, traditional, ½ cup', (await pg.textContent('#cond-today')).includes('Fertilizer: ½ cup · Water (warm is best)'), await pg.textContent('#cond-today'));
  check('traditional plants on day 12', await pg.locator('#cond-days li').count() === 12 && (await pg.textContent('#cond-days li >> nth=11')).includes('Plant today'), '');

  // Its details (|Q1116), and a detail added as you go, keeping what's typed.
  check('the bale asks where it came from, its cost and its watering', (await pg.locator('#b-details label').allTextContents()).join('|') === 'Came from|Cost ($)|Watering', await pg.locator('#b-details label').allTextContents());
  await pg.fill('[data-detail="Came from"]', 'Hwy 31 farm');
  await pg.fill('[data-detail="Cost"]', '7.50');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#bale-sub').textContent.includes('Came from'));
  check('the details show under its name', (await pg.textContent('#bale-sub')).includes('Came from: Hwy 31 farm · Cost: $7.50'), await pg.textContent('#bale-sub'));
  await pg.fill('[data-detail="Watering"]', 'by hand');
  await pg.click('#field-open');
  await pg.fill('#f-name', 'Bale size');
  await pg.click('#field-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelectorAll('#b-details [data-detail]').length === 4);
  check('a new detail is added for every bale', (await pg.locator('#b-details label >> nth=3').textContent()) === 'Bale size' && g.__run('load').data.fields.length === 4, '');
  check('what was typed but not saved is kept', (await pg.inputValue('[data-detail="Watering"]')) === 'by hand', await pg.inputValue('[data-detail="Watering"]'));
  await shot(pg, '3c-details');

  // Ticking off today, from the garden.
  await pg.click('#v-bale [data-back]');
  const tick = pg.locator('#today-list [data-tick] >> nth=0');
  await tick.click();
  await pg.waitForFunction(() => document.querySelector('#today-list [data-tick]').getAttribute('aria-pressed') === 'true');
  check('today\'s step is ticked off', (await pg.textContent('#today-list [data-tick] >> nth=0')).includes('Done'), '');
  check('and kept', g.__run('load').data.steps.length === 1, g.__run('load').data.steps);

  // Entering readings one after another, from notes on paper.
  await pg.click('#go-entry');
  await pg.waitForSelector('#v-entry:not([hidden])');
  check('the first bale is picked', (await pg.getAttribute('[data-entry] >> nth=0', 'aria-pressed')) === 'true', '');
  check('today\'s date is filled in', (await pg.inputValue('#e-day')) === '2026-12-20', await pg.inputValue('#e-day'));
  await pg.fill('#e-day', '2026-12-15');
  await pg.fill('#e-time', '09:00');
  for (const t of ['118', '121', '99.5', '95']) {
    await pg.fill('#e-temp', t);
    await pg.click('#e-save');
    await pg.waitForFunction(n => document.querySelectorAll('#entry-done li').length === n, ['118', '121', '99.5', '95'].indexOf(t) + 1);
  }
  check('four readings saved in a row', g.__run('load').data.readings.length === 4, g.__run('load').data.readings.length);
  check('each to the next bale in turn', g.__run('load').data.readings.map(r => r.temp).join() === '118,121,99.5,95', g.__run('load').data.readings.map(r => r.temp));
  check('the date and time stay; the temperature clears', (await pg.inputValue('#e-day')) === '2026-12-15' && (await pg.inputValue('#e-time')) === '09:00' && (await pg.inputValue('#e-temp')) === '', '');
  check('the fifth bale is picked next', (await pg.getAttribute('[data-entry] >> nth=4', 'aria-pressed')) === 'true', await pg.locator('[data-entry][aria-pressed="true"]').textContent());
  check('the temperature box is ready for the next', await pg.evaluate(() => document.activeElement.id) === 'e-temp', await pg.evaluate(() => document.activeElement.id));
  const card = await pg.locator('#entry-form').boundingBox(), time = await pg.locator('#e-time').boundingBox();
  check('the time box stays inside its card', time.x + time.width <= card.x + card.width + 0.5, [time, card]);
  check('the entry screen fits the phone', await wide(pg) <= 390, await wide(pg));
  await shot(pg, '4-entry');

  // The garden's graph, and each bale's latest temperature.
  await pg.click('#v-entry [data-back]');
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('a line for each bale on the garden\'s graph', await pg.locator('#garden-chart polyline').count() === 4 && await pg.locator('#garden-chart .bg-key li').count() === 4, '');
  check('each bale shows its latest temperature', (await pg.textContent('#diagram .bg-cell >> nth=0')).includes('118°F'), await pg.textContent('#diagram .bg-cell >> nth=0'));

  // A bale finished for the season is drawn spent.
  await pg.click('#diagram .bg-cell >> nth=2');
  await pg.fill('#b-finished', '2026-12-19');
  await pg.click('#bale-form button[type=submit]');
  await pg.waitForFunction(() => document.querySelector('#bale-art use').getAttribute('href') === '#bale-spent');
  check('a finished bale is drawn spent', true, '');
  await pg.click('#v-bale [data-back]');
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('in the diagram too', await pg.locator('#diagram use[href="#bale-spent"]').count() === 1, '');
  await shot(pg, '5-garden-after');

  // Everything recorded, newest first; removing a reading.
  await pg.click('#go-log');
  await pg.waitForSelector('#v-log:not([hidden])');
  const log = await pg.locator('#log-list li').allTextContents();
  check('the log lists readings, the plantings, the note and the tick', log.length === 8, log);
  check('newest first', /Note/.test(log[0]) && /Reading/.test(log[log.length - 1]), log);
  await pg.click('#log-list [data-remove="readingRemove"] >> nth=0');
  await pg.waitForFunction(() => document.querySelectorAll('#log-list li').length === 7);
  check('a removed reading leaves the log', g.__run('load').data.readings.length === 3, '');
  check('the log fits the phone', await wide(pg) <= 390, await wide(pg));
  await shot(pg, '6-log');
  check('no errors on the dev link\'s page', errs.length === 0, errs);
  await ctx.close();

  // The public site, connected: the same garden, through POST.
  ({ pg, errs, ctx } = await open(b, { connected: true }));
  await pg.waitForSelector('#v-garden:not([hidden])');
  check('public page, connected: the same garden', (await pg.textContent('#garden-name')) === 'ASU greenhouse' && await pg.locator('#diagram .bg-cell').count() === 5, '');
  check('no errors on the public page', errs.length === 0, errs);
  await ctx.close();

  await b.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
