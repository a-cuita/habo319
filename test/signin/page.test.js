// The volunteer check-in's pages in a browser, against the backend in the stand-in (test/signin/gas.js),
// for S12-P3's round 1: a workshop's registration page (register/), its after survey (survey/), and
// check-in with email or phone first, on a phone and on the iPad; on the public site (POSTing to
// config.js's API_URL) and as the backend's dev link serves it (Page.html, through google.script.run).
// Every press that waits is tried with the server slowed: the whole screen dims and blurs (S0-U40).
// The clock is Wednesday, Dec 23, 2026, 10:15 AM in Montgomery.
// Run: node test/signin/page.test.js   (SHOTS=<folder> saves screenshots there)
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { load } = require('./gas');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + '  → ' + JSON.stringify(got)); } };
const ROOT = path.join(__dirname, '..', '..'), SITE = 'https://site.test/', API = 'https://api.test/exec';
const NOW = Date.parse('2026-12-23T16:15:00Z');
const SHOTS = process.env.SHOTS;
const g = load({ now: NOW });
let slowAll = 0;   // ms the stand-in takes to answer, to see the page show it's working
const calls = [];

// The Sheet: a workshop now, a cleanup now, and a workshop next week.
g.__post('health');
// |S12-P4: the litter page's sayings, from a stand-in litter Sheet, under every wait.
const SAYS = ['Every piece counts.', 'Leave it better than you found it.'];
g.SpreadsheetApp.openById = id => ({ getSheetByName: n => n !== 'Settings' ? null : { getDataRange: () => ({ getDisplayValues: () => [['Setting', 'Value'], ['Sayings while a collection starts', SAYS.join('\n')]] }) } });
g.setSetting_('Sayings: the litter page Sheet', 'https://docs.google.com/spreadsheets/d/LITTERSHEETTESTID0000000000/edit');
const save = ev => g.adminSaveEvent(Object.assign({ start: '10:00', end: '12:00', location: 'Trinity Presbyterian Church' }, ev));
save({ name: 'Bale Gardening Workshop 1', date: '2026-12-23', description: 'Hands in a bale.' });
save({ name: 'Litter cleanup', date: '2026-12-23', start: '09:30', end: '11:30' });
save({ name: 'Bale Gardening Workshop 2', date: '2026-12-30' });
g.__tab('Events').data.slice(1).forEach(r => { r[5] = 2; });
const tab = n => g.__tab(n).data.slice(1).filter(r => r.some(v => v !== '' && v != null));
const codeOf = id => tab('Events').find(r => r[0] === id)[7];
g.__post('checkIn', { code: codeOf('E002'), firstName: 'Ron', lastName: 'Neighbor', email: 'ron@example.org', phone: '', decisions: {} });

async function open(b, url, { dev = false, width = 390, height = 844 } = {}) {
  const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, timezoneId: 'America/Chicago' });
  const answer = async body => {
    calls.push(JSON.parse(body).action);
    if (slowAll) await new Promise(r => setTimeout(r, slowAll));
    return body;
  };
  if (dev) {
    // google.script.run and google.script.url, as Apps Script gives them to a page it serves.
    await ctx.exposeFunction('__api', async body => g.api(await answer(body)));
    const q = Object.fromEntries(new URL(url, SITE).searchParams);
    await ctx.addInitScript(params => {
      const runner = (ok, no) => ({ withSuccessHandler: f => runner(f, no), withFailureHandler: f => runner(ok, f),
        api: body => { window.__api(body).then(s => ok && ok(s), e => no && no(e)); } });
      window.google = { script: { run: runner(null, null), url: { getLocation: cb => setTimeout(() => cb({ parameter: params }), 0) } } };
    }, q);
  }
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.clock.install({ time: new Date(NOW) });
  await pg.route(SITE + '**', rt => {
    const u = new URL(rt.request().url());
    if (u.pathname.endsWith('/config.js')) return rt.fulfill({ contentType: 'text/javascript', body: 'window.APP_CONFIG = ' + JSON.stringify({ API_URL: API }) + ';' });
    let f = path.join(ROOT, u.pathname === '/dev' ? 'backend/Page.html' : u.pathname);
    if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return rt.fulfill({ status: 404, body: '' });
    rt.fulfill({ contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.jpg') ? 'image/jpeg' : 'text/html', body: fs.readFileSync(f) });
  });
  await pg.route(API, async rt => {
    const body = await answer(rt.request().postData());
    rt.fulfill({ contentType: 'application/json', body: g.doPost({ postData: { contents: body } }).s });
  });
  await pg.goto(dev ? SITE + 'dev' : SITE + url);
  return { pg, errs, ctx };
}
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
const wide = pg => pg.evaluate(() => document.documentElement.scrollWidth);
// A press that waits, with the server slowed: the whole screen dims and blurs at once, with the words in the middle.
async function waits(pg, press, words, name) {
  slowAll = 1200;
  await press();
  const on = await pg.waitForSelector('.app-working.on', { timeout: 800 }).then(() => true, () => false);
  const look = on ? await pg.evaluate(() => {
    const s = document.querySelector('.app-working'), r = s.getBoundingClientRect(), cs = getComputedStyle(s);
    const say = s.querySelector('.app-working-saying');
    return { full: r.width >= innerWidth - 1 && r.height >= innerHeight - 1, blur: /blur\(3px\)/.test(cs.backdropFilter || cs.webkitBackdropFilter), text: s.querySelector('.app-working-text').textContent,
      saying: say && !say.hidden ? say.textContent : '' };
  }) : null;
  check(name + ': the whole screen dims and blurs at once, saying "' + words + '", with one of the litter page\'s sayings under it', on && look.full && look.blur && look.text === words && SAYS.includes(look.saying), look);
  await pg.waitForSelector('.app-working.on', { state: 'detached', timeout: 5000 }).catch(() => pg.waitForFunction(() => !document.querySelector('.app-working.on'), null, { timeout: 5000 }));
  slowAll = 0;
}

(async () => {
  const b = await chromium.launch();

  // ── Registering, on a phone, from the shared link ──
  {
    const { pg, errs, ctx } = await open(b, 'register/?w=E001');
    await pg.waitForSelector('#rg-form');
    check('register: a quiet note that HABO Bale Gardener needs an email (your words, Dec 24; the name, |Q1189 (a))', /Email required for the HABO Bale Gardener web app\./.test(await pg.textContent('#rg-form')), await pg.textContent('#rg-form'));
    check('register: the workshop\'s name, day and place', await pg.textContent('.reg-card h2') === 'Bale Gardening Workshop 1' &&
      /Wednesday, December 23 · 10:00 AM – 12:00 PM/.test(await pg.textContent('.reg-card')) && /Trinity/.test(await pg.textContent('.reg-card')), await pg.textContent('.reg-card'));
    const og = await pg.evaluate(() => [...document.querySelectorAll('meta[property^="og:"]')].map(m => m.getAttribute('property') + '=' + m.content));
    check('register: the page carries the share card (picture, title) for Facebook', og.includes('og:image=https://a-cuita.github.io/habo319/register/card.jpg') &&
      og.includes('og:title=Register for a Bale Gardening Workshop'), og);
    await pg.fill('#rg-first', 'Pat'); await pg.fill('#rg-last', 'Sample'); await pg.fill('#rg-email', 'pat.sample@example.org');
    await pg.click('#rg-form button[type=submit]');
    check('register: no ZIP is asked for', /5-digit ZIP/.test(await pg.textContent('#rg-err')), await pg.textContent('#rg-err'));
    await pg.fill('#rg-zip', '36104');
    await shot(pg, 'register-form');
    await waits(pg, () => pg.click('#rg-form button[type=submit]'), 'Registering…', 'Register');
    await pg.waitForSelector('.done');
    check('register: "You\'re registered", with the confirmation to come', /You're registered, Pat!/.test(await pg.textContent('.done')) && /confirmation email shortly/.test(await pg.textContent('.done')), await pg.textContent('.done'));
    check('register: Pat\'s row is in the Sheet', tab('Registrations').some(r => r[4] === 'Pat' && r[8] === '36104' && r[9] === 'Online'), tab('Registrations'));
    await pg.evaluate(() => { navigator.clipboard.writeText = t => { window.__copied = t; return Promise.resolve(); }; });
    await pg.click('#rg-copy');
    check('register: Copy link copies this workshop\'s link', await pg.evaluate(() => window.__copied) === SITE + 'register/?w=E001' && /Link copied/.test(await pg.textContent('#rg-shared')), await pg.evaluate(() => window.__copied));
    await pg.evaluate(() => { navigator.share = d => { window.__shared = d; return Promise.resolve(); }; });
    await pg.click('#rg-share');
    const shared = await pg.evaluate(() => window.__shared);
    check('register: Share hands the phone\'s share sheet the link itself', shared && shared.url === SITE + 'register/?w=E001' && /Bale Gardening Workshop 1/.test(shared.text), shared);
    await shot(pg, 'register-done');
    check('register: fits a phone', await wide(pg) <= 390, await wide(pg));
    check('register: no page errors', errs.length === 0, errs);
    await ctx.close();
  }
  {
    const { pg, ctx } = await open(b, 'register/?w=E002');
    await pg.waitForSelector('.card h2');
    check('register: a non-workshop link says it isn\'t found', /Workshop not found/.test(await pg.textContent('main')), await pg.textContent('main'));
    await ctx.close();
  }

  // ── Check-in on the iPad: email first, "Pat S." to tap ──
  {
    const { pg, errs, ctx } = await open(b, '?e=' + codeOf('E001') + '&kiosk=1', { width: 1180, height: 820 });
    await pg.waitForSelector('#ci-manual-toggle');
    await pg.click('#ci-manual-toggle');
    check('iPad: the form starts with one box, email or phone, and no name boxes', await pg.isVisible('#ci-contact') && !(await pg.$('#ci-first')) && await pg.isHidden('#ci-rest'), '');
    check('iPad, at a workshop: under it, "Email required for the HABO Bale Gardener web app."', (await pg.textContent('.ci-email-note')) === 'Email required for the HABO Bale Gardener web app.', null);
    await pg.fill('#ci-contact', 'PAT.SAMPLE@example.org');
    await waits(pg, () => pg.click('#ci-lookup'), 'Looking you up…', 'Next');
    await pg.waitForSelector('.who-btn');
    check('iPad: "Pat S." to tap, and nothing more about Pat', (await pg.$$eval('.who-btn', bs => bs.map(x => x.textContent))).join() === 'Pat S.' && !/Sample|36104/.test(await pg.textContent('#ci-who')), await pg.textContent('#ci-who'));
    await pg.click('.who-btn');
    check('iPad: Pat is registered, so no ZIP is asked', /Checking in as Pat S\./.test(await pg.textContent('#ci-who')) && !(await pg.$('#ci-zip')) && await pg.isVisible('#ci-submit'), await pg.textContent('#ci-who'));
    await shot(pg, 'ipad-chosen');
    await waits(pg, () => pg.click('#ci-submit'), 'Checking you in…', 'Check in');
    await pg.waitForSelector('.done');
    check('iPad: checked in, with the survey coming "soon" (your words, Dec 24)', /Welcome, Pat!/.test(await pg.textContent('.done')) && /We'll email you a short survey about today soon\./.test(await pg.textContent('.done')) && !/Tomorrow/.test(await pg.textContent('.done')), await pg.textContent('.done'));
    check('iPad: Pat\'s survey link is made', tab('Survey Links').some(r => r[7] === 'Pat Sample'), tab('Survey Links'));
    await shot(pg, 'ipad-done');
    // The next person: a walk-in, new to HABO.
    await pg.click('#ci-next');
    await pg.click('#ci-manual-toggle');
    await pg.fill('#ci-contact', 'deb.walker@example.org');
    await pg.press('#ci-contact', 'Enter');
    await pg.waitForSelector('#ci-first');
    check('iPad: someone new types their name, with the email already in, and a ZIP for the workshop',
      await pg.inputValue('#ci-email') === 'deb.walker@example.org' && await pg.isVisible('#ci-zip') && await pg.isVisible('#ci-submit'), await pg.inputValue('#ci-email'));
    await pg.fill('#ci-first', 'Deb'); await pg.fill('#ci-last', 'Walker');
    await pg.click('#ci-submit');
    check('iPad: Check in asks for the walk-in\'s ZIP', /5-digit ZIP/.test(await pg.textContent('#ci-err')), await pg.textContent('#ci-err'));
    await pg.fill('#ci-zip', '36116');
    await pg.click('#ci-submit');
    await pg.waitForSelector('.done');
    check('iPad: the walk-in is registered at the table', tab('Registrations').some(r => r[4] === 'Deb' && r[9] === 'At the table'), tab('Registrations').map(r => r[4] + ' ' + r[9]));
    check('iPad: no page errors', errs.length === 0, errs);
    await ctx.close();
  }

  // ── Check-in on a phone at the cleanup: Ron, who's been before ──
  {
    const { pg, errs, ctx } = await open(b, '?e=' + codeOf('E002'));
    await pg.waitForSelector('#ci-contact');
    check('phone, at a cleanup (not a workshop): no note about the Bale Class', !(await pg.$('.ci-email-note')) && !/Bale Gardener Class/.test(await pg.textContent('main')), null);
    await pg.fill('#ci-contact', 'ron@example.org');
    await pg.click('#ci-lookup');
    await pg.waitForSelector('.who-btn');
    await pg.click('#ci-change');
    check('phone: "Use a different email or phone" goes back to the box', await pg.isVisible('#ci-contact') && await pg.inputValue('#ci-contact') === 'ron@example.org', '');
    await pg.click('#ci-lookup');
    await pg.waitForSelector('.who-btn');
    await pg.click('#ci-none');
    check('phone: "Not me" gives the name boxes, with the email in', await pg.inputValue('#ci-email') === 'ron@example.org' && !(await pg.$('#ci-zip')), '');
    check('…and their hint has no Bale Class note at a cleanup', !/Bale Gardener Class/.test(await pg.textContent('#ci-who')), await pg.textContent('#ci-who'));
    await pg.reload();
    await pg.waitForSelector('#ci-contact');
    await pg.fill('#ci-contact', 'ron@example.org');
    await pg.click('#ci-lookup');
    await pg.waitForSelector('.who-btn');
    await pg.click('.who-btn');
    await pg.click('#ci-submit');
    await pg.waitForSelector('.done');
    check('phone: Ron, already checked in, and no survey line at a cleanup', /already checked in, Ron/.test(await pg.textContent('.done')) && !/survey/.test(await pg.textContent('.done')), await pg.textContent('.done'));
    check('phone: fits a phone', await wide(pg) <= 390, await wide(pg));
    check('phone: no page errors', errs.length === 0, errs);
    await ctx.close();
  }

  // ── The workshop's Staff screen, with a Workshop leader's own PIN, and its roll (Dec 24, |C1467) ──
  {
    // Round 4 (|Q1202 (a), |Q1203 (a)): Lena in People with a workshop role and her Staff PIN, picked on the workshop.
    // Merged (Dec 25): Lena in People, given the role Workshop leader at the workshop; her one PIN is made then.
    const lena = g.adminSavePerson({ name: 'Lena Leader', email: 'lena.leader@example.org', active: true }).people.find(x => x.name === 'Lena Leader');
    { const e = g.adminLoad().events.find(x => x.id === 'E001');
      g.adminSaveEvent(Object.assign({}, e, { people: [{ id: lena.id, role: 'Workshop leader' }] })); }
    lena.pin = String(tab('People').find(r => r[0] === lena.id)[16]);
    const { pg, errs, ctx } = await open(b, '?e=' + codeOf('E001'));
    await pg.waitForSelector('#ci-staff');
    await pg.click('#ci-staff');
    // Round 4 (|Q1204): the Staff sign-in's PIN on its own number pad, with nothing to type into.
    check('Staff: a number pad for the PIN, and no box to type in', (await pg.$$('#st-code-form input')).length === 0 && (await pg.$$('#st-code-pad .pin-key')).length === 12, '');
    for (const d of '1') await pg.click('#st-code-pad [data-key="' + d + '"]');
    await pg.click('#st-code-pad [data-key="Clear"]');
    for (const d of lena.pin) await pg.click('#st-code-pad [data-key="' + d + '"]');
    check('…its dots show what\'s typed', (await pg.textContent('#st-code-dots')) === '●'.repeat(lena.pin.length), await pg.textContent('#st-code-dots'));
    if (SHOTS) await pg.locator('#st-code-form').screenshot({ path: path.join(SHOTS, 'staff-sign-in-pad.png') });
    await pg.click('#st-code-open');
    // |Q1209: the PIN made for her works once: first, she picks her own, on the same pad, twice.
    await pg.waitForSelector('#st-own-form');
    check('Q1209: her first PIN works once: "Pick your own PIN", on a pad, 4 to 8 numbers', /Pick your own PIN/.test(await pg.textContent('#st-own-form')) &&
      /The PIN from your email works once/.test(await pg.textContent('#st-own-form')) && (await pg.$$('#st-own-pad .pin-key')).length === 12 && (await pg.$$('#st-own-form input')).length === 0, await pg.textContent('#st-own-form'));
    for (const d of '864201') await pg.click('#st-own-pad [data-key="' + d + '"]');
    await pg.click('#st-own-next');
    check('…then "The same again"', (await pg.textContent('#st-own-step')) === 'The same again' && (await pg.textContent('#st-own-next')) === 'Save my PIN', '');
    for (const d of '864201') await pg.click('#st-own-pad [data-key="' + d + '"]');
    await waits(pg, () => pg.click('#st-own-next'), 'Saving your PIN…', 'picking her own PIN');
    await pg.waitForSelector('.staff');
    check('…saved: it\'s hers in People, picked by Themselves', String(tab('People').find(r => r[0] === lena.id)[16]) === '864201' && tab('People').find(r => r[0] === lena.id)[14] === 'Themselves', tab('People').find(r => r[0] === lena.id));
    lena.pin = '864201';
    check('Staff, with Lena\'s own PIN: "Signed in as Lena Leader, Workshop leader", and the roll, everyone ticked', /Signed in as Lena Leader, Workshop leader\./.test(await pg.textContent('.staff')) &&
      (await pg.textContent('#checkin')).includes('The roll') && (await pg.$$('[data-present]')).length >= 2 && (await pg.$$eval('[data-present]', bs => bs.every(x => x.checked))), await pg.textContent('#checkin'));
    check('round 3: a workshop\'s Staff screen is the roll, with no head count to record (|Q1195)', !(await pg.$('#st-record')) && !(await pg.textContent('#checkin')).includes('Record a head count'), '');
    const debBox = await pg.$$eval('.st-roll', ls => ls.findIndex(l => /Deb Walker/.test(l.textContent)));
    await waits(pg, () => pg.locator('.st-roll').nth(debBox).locator('input').uncheck(), 'Marking them not here…', 'the roll: unticking Deb');
    await pg.waitForFunction(() => /1 not here/.test(document.querySelector('.st-count').textContent));
    check('Deb is marked Not here, and the count says 1 not here', /Deb Walker Not here/.test(await pg.locator('.st-roll').nth(debBox).textContent()) &&
      tab('Check-ins').find(r => r[5] === 'Deb Walker')[13] === 'No', await pg.textContent('.st-count'));
    await shot(pg, 'staff-roll');
    await waits(pg, () => pg.locator('.st-roll').nth(debBox).locator('input').check(), 'Marking them here…', 'the roll: ticking Deb again');
    check('ticked again, she\'s here', tab('Check-ins').find(r => r[5] === 'Deb Walker')[13] === '', tab('Check-ins').find(r => r[5] === 'Deb Walker'));
    // Round 3 (|Q1193 (a)): Change my PIN.
    await pg.click('#st-pin-open');
    // Round 4 (|C1610): its own number pad, with no box to type in: no keyboard, no saved-password box.
    const pad = async digits => { for (const d of digits) await pg.click('#st-pin-pad [data-key="' + d + '"]'); };
    check('Change my PIN: a number pad, and nothing to type into', (await pg.$$('#st-pin-form input')).length === 0 && (await pg.$$('#st-pin-pad .pin-key')).length === 12 &&
      (await pg.textContent('#st-pin-step')) === 'New PIN: 4 to 8 numbers', await pg.textContent('#st-pin-form'));
    await pad('864');
    await pg.click('#st-pin-next');
    check('…three numbers are too few', /4 to 8 numbers/.test(await pg.textContent('#st-pin-err')), await pg.textContent('#st-pin-err'));
    await pad('29');
    await pg.click('#st-pin-pad [aria-label="Delete"]');
    check('…the dots show four typed, after ⌫ took one back', (await pg.textContent('#st-pin-dots')) === '●●●●', await pg.textContent('#st-pin-dots'));
    await pg.click('#st-pin-next');
    check('…Next: "The same again", and Save my PIN', (await pg.textContent('#st-pin-step')) === 'The same again' && (await pg.textContent('#st-pin-next')) === 'Save my PIN', '');
    await pad('8643');
    await pg.click('#st-pin-next');
    check('…two that don\'t match are caught, and it starts again', /didn't match/.test(await pg.textContent('#st-pin-err')) && (await pg.textContent('#st-pin-step')) === 'New PIN: 4 to 8 numbers', await pg.textContent('#st-pin-err'));
    await pad('8642'); await pg.click('#st-pin-next'); await pad('8642');
    if (SHOTS) await pg.locator('#st-pin-form').screenshot({ path: path.join(SHOTS, 'staff-pin-pad.png') });
    await waits(pg, () => pg.click('#st-pin-next'), 'Changing your PIN…', 'Change my PIN');
    await pg.waitForSelector('#st-pin-done:not([hidden])');
    check('…saved: "Your PIN is changed", and it\'s her PIN in People, changed by Themselves', String(tab('People').find(r => r[0] === lena.id)[16]) === '8642' &&
      tab('People').find(r => r[0] === lena.id)[14] === 'Themselves' && await pg.locator('#st-pin-done').isVisible(), tab('People').find(r => r[0] === lena.id));
    await shot(pg, 'staff-pin');
    check('Staff: fits a phone, no page errors', await wide(pg) <= 390 && errs.length === 0, errs);
    await ctx.close();
  }

  // ── The after survey, from the email's link ──
  const patLink = tab('Survey Links').find(r => r[7] === 'Pat Sample')[0];
  {
    const { pg, errs, ctx } = await open(b, 'survey/?s=' + patLink);
    await pg.waitForSelector('#sv-send');
    check('survey: thanks Pat, and six questions', /Thanks for coming, Pat!/.test(await pg.textContent('main')) && (await pg.$$('.q-card')).length === 6, '');
    await pg.click('#sv-send');
    check('survey: a needed answer left out is asked for', /Please answer: How much did the workshop add/.test(await pg.textContent('#sv-err')), await pg.textContent('#sv-err'));
    await pg.click('.q-card[data-q="A1"] [data-v="4"]');
    await pg.click('.q-card[data-q="A2"] [data-v="5"]');
    await pg.click('.q-card[data-q="A3"] [data-v="5"]');
    await pg.click('.q-card[data-q="A4"] [data-v="Yes"]');
    await pg.fill('#q-A5', 'Start two bales');
    check('survey: a picked number shows as picked', await pg.getAttribute('.q-card[data-q="A1"] [data-v="4"]', 'aria-pressed') === 'true', '');
    await shot(pg, 'survey-form');
    await waits(pg, () => pg.click('#sv-send'), 'Sending…', 'Send');
    await pg.waitForSelector('.congrats');
    const href = await pg.getAttribute('#sv-bale', 'href');
    check('survey: the green congratulations, and Open the Bale Class with the survey\'s link', /You're a bale gardener, Pat!/.test(await pg.textContent('.congrats')) && href.endsWith('?pass=' + patLink), href);
    check('survey: it\'s green', await pg.evaluate(() => /22, 163, 74|74, 222, 128/.test(getComputedStyle(document.querySelector('.congrats')).backgroundImage)), '');
    check('survey: the answers are in the Sheet', tab('Survey Answers').filter(r => r[6] === 'Pat Sample').length === 5, tab('Survey Answers').length);
    await pg.waitForTimeout(900);   // its fade-in
    await shot(pg, 'survey-congrats');
    check('survey: fits a phone', await wide(pg) <= 390, await wide(pg));
    check('survey: no page errors', errs.length === 0, errs);
    await ctx.close();
  }
  {
    const { pg, ctx } = await open(b, 'survey/?s=' + patLink);
    await pg.waitForSelector('.congrats');
    check('survey: opening it again goes straight to the Bale Class link', /already sent your answers/.test(await pg.textContent('.congrats')), '');
    await ctx.close();
  }

  // ── Round 2: the later surveys, from links HABO Invoicing makes ──
  const patRow = tab('Survey Links').find(r => r[7] === 'Pat Sample');
  const laterLink = (kind, link) => { g.__tab('Survey Links').data.push([link, new Date(), kind].concat(patRow.slice(3, 9), [''])); return link; };
  {
    const fu = laterLink('Follow-up', 'cd'.repeat(16));
    const { pg, errs, ctx } = await open(b, 'survey/?s=' + fu);
    await pg.waitForSelector('#sv-send');
    check('follow-up: asks how Pat\'s bale garden is going, with its six questions', /How's your bale garden, Pat\?/.test(await pg.textContent('main')) && (await pg.$$('.q-card')).length === 6 &&
      !/opens the Bale Class/.test(await pg.textContent('main')), await pg.textContent('main'));
    await pg.click('.q-card[data-q="F1"] [data-v="4"]');
    await pg.click('.q-card[data-q="F3"] [data-v="Saved money"]');
    await pg.click('.q-card[data-q="F5"] [data-v="5"]');
    await shot(pg, 'follow-up-form');
    await waits(pg, () => pg.click('#sv-send'), 'Sending…', 'follow-up: Send');
    await pg.waitForSelector('.sv-thanks');
    const href = await pg.getAttribute('#sv-bale', 'href');
    check('follow-up: a plain thank-you (no congratulations), and the Bale Class\'s own link', /Thank you, Pat!/.test(await pg.textContent('.sv-thanks')) && !(await pg.$('.congrats')) && !/pass=/.test(href), href);
    check('follow-up: the answers are in the Sheet as Follow-up', tab('Survey Answers').filter(r => r[1] === 'Follow-up').length === 3, tab('Survey Answers').length);
    await shot(pg, 'follow-up-thanks');
    check('follow-up: fits a phone, no page errors', await wide(pg) <= 390 && errs.length === 0, errs);
    await ctx.close();
  }
  {
    const nd = laterLink('90-day', 'ef'.repeat(16));
    const { pg, errs, ctx } = await open(b, 'survey/?s=' + nd);
    await pg.waitForSelector('#sv-send');
    check('90-day: its own words, and what kept them from planting', /Hi, Pat!/.test(await pg.textContent('main')) && /the months since the workshop/.test(await pg.textContent('main')) &&
      /kept you from planting/.test(await pg.textContent('main')), await pg.textContent('main'));
    await pg.click('.q-card[data-q="N1"] [data-v="2"]');
    await pg.click('.q-card[data-q="N3"] [data-v="Not yet"]');
    await pg.click('.q-card[data-q="N5"] [data-v="No time"]');
    await shot(pg, 'ninety-form');
    await waits(pg, () => pg.click('#sv-send'), 'Sending…', '90-day: Send');
    await pg.waitForSelector('.sv-thanks');
    check('90-day: the thank-you says the Bale Class is there when they\'re ready', /ready to plant/.test(await pg.textContent('.sv-thanks')), await pg.textContent('.sv-thanks'));
    check('90-day: no page errors', errs.length === 0, errs);
    await ctx.close();
  }

  // ── The dev link: the same pages through google.script.run ──
  {
    const { pg, errs, ctx } = await open(b, '?w=E003', { dev: true });
    await pg.waitForSelector('#rg-form');
    check('dev link: ?w= opens the registration', await pg.textContent('.reg-card h2') === 'Bale Gardening Workshop 2', '');
    await pg.fill('#rg-first', 'Lee'); await pg.fill('#rg-last', 'Tester'); await pg.fill('#rg-phone', '334 555 0199'); await pg.fill('#rg-zip', '36106');
    await waits(pg, () => pg.click('#rg-form button[type=submit]'), 'Registering…', 'dev link: Register');
    await pg.waitForSelector('.done');
    check('dev link: registered through google.script.run, and no email line for a phone', /You're registered, Lee!/.test(await pg.textContent('.done')) && !/confirmation email/.test(await pg.textContent('.done')), '');
    check('dev link: no page errors', errs.length === 0, errs);
    await ctx.close();
  }
  {
    const { pg, errs, ctx } = await open(b, '?e=' + codeOf('E002') + '&kiosk=1', { dev: true, width: 1180, height: 820 });
    await pg.waitForSelector('#ci-banner .bv');
    // Turn to the workshop's card.
    let qr = false;
    for (let i = 0; i < 6 && !qr; i++) {
      qr = !!(await pg.$('#ci-banner .bn-reg-qr svg'));
      if (!qr) await pg.clock.runFor(8000);
    }
    check('dev link iPad: the workshop\'s card shows a QR code to register', qr, await pg.textContent('#ci-banner'));
    await shot(pg, 'ipad-workshop-card');
    check('dev link iPad: no page errors', errs.length === 0, errs);
    await ctx.close();
  }

  await b.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
