// The volunteer check-in's admin window (backend/AdminModal.html, opened from the Sheet's menu) in a browser,
// its google.script.run answered by the stand-in (test/signin/gas.js): a workshop's links (S12-P3 round 1).
// While workshops are tried, its registration link and its check-in links and QR code go to Settings'
// Workshop pages link (the check-in's dev link); the window's preview stays on the public site.
// Run: node test/signin/admin.test.js   (SHOTS=<folder> saves a screenshot)
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { load } = require('./gas');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + '  → ' + JSON.stringify(got)); } };
const ROOT = path.join(__dirname, '..', '..');
const DEV = 'https://script.google.com/macros/s/AKfycbzDyO2LjZ95ph6zSjtIAYgwUOGUa-9bPwWo6jj7Qak/dev';
const SITE = 'https://a-cuita.github.io/habo319/';
const g = load({ now: Date.parse('2026-12-22T16:00:00Z') });   // Tuesday Dec 22, 10 AM in Montgomery
g.__post('health');
// |S12-P4: the litter page's sayings, from a stand-in litter Sheet, under the window's waits.
const SAYS = ['Every piece counts.', 'Leave it better than you found it.'];
g.SpreadsheetApp.openById = id => ({ getSheetByName: n => n !== 'Settings' ? null : { getDataRange: () => ({ getDisplayValues: () => [['Setting', 'Value'], ['Sayings while a collection starts', SAYS.join('\n')]] }) } });
g.setSetting_('Sayings: the litter page Sheet', 'https://docs.google.com/spreadsheets/d/LITTERSHEETTESTID0000000000/edit');
g.Drive = g.Drive || {};
const read = n => fs.readFileSync(path.join(ROOT, 'backend', n + '.html'), 'utf8');
const page = () => read('AdminModal').replace(/<\?!= include\('(\w+)'\); \?>/g, (m, n) => read(n)).replace('<?!= JSON.stringify(startView) ?>', '"events"')
  .replace("<?!= JSON.stringify(typeof sayings === 'undefined' ? [] : sayings) ?>", () => JSON.stringify(g.sayings_()));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  let slow = 0, slowLoad = 900;
  await ctx.exposeFunction('__gs', async (name, args) => {
    if (slowLoad && name === 'adminLoad') await new Promise(r => setTimeout(r, slowLoad));
    if (slow && /WorkshopStaff|WorkshopPin|adminSavePerson|adminSaveEvent/.test(name)) await new Promise(r => setTimeout(r, slow));
    try { return JSON.stringify({ value: g[name].apply(null, JSON.parse(args)) }); } catch (e) { return JSON.stringify({ error: e.message || String(e) }); }
  });
  await ctx.addInitScript(() => {
    const mk = (ok, no) => new Proxy({}, { get: (_, name) => {
      if (name === 'withSuccessHandler') return f => mk(f, no);
      if (name === 'withFailureHandler') return f => mk(ok, f);
      return (...args) => { window.__gs(name, JSON.stringify(args)).then(s => { const r = JSON.parse(s); if ('error' in r) { if (no) no(new Error(r.error)); } else if (ok) ok(r.value); }); };
    } });
    window.google = { script: { run: mk(null, null), host: { close() {}, setHeight() {}, setWidth() {} } } };
  });
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.route('https://admin.test/**', rt => rt.fulfill({ contentType: 'text/html', body: page() }));
  await pg.route(/a-cuita\.github\.io|script\.google\.com/, rt => rt.fulfill({ contentType: 'text/html', body: '<p>page</p>' }));
  await pg.goto('https://admin.test/');
  await pg.waitForSelector('#new-btn');
  // Round 7 (|C1648): opening the window dims it at once, with a spinner and what's loading, as a save does.
  await pg.waitForSelector('#admin-scrim:not([hidden])', { timeout: 3000 }).catch(() => {});
  const opening = await pg.evaluate(() => { const s = document.getElementById('admin-scrim'); if (!s || s.hidden) return null; const r = s.getBoundingClientRect(), cs = getComputedStyle(s);
    const sp = s.querySelector('.admin-spinner'), say = s.querySelector('.admin-scrim-saying'); return { saying: say && !say.hidden ? say.textContent : '', text: s.querySelector('.admin-scrim-text').textContent, w: r.width, h: r.height, blur: cs.backdropFilter || cs.webkitBackdropFilter, spin: !!sp && getComputedStyle(sp).animationName === 'admin-spin' }; });
  check('round 7: opening the window dims it, spinner and "Loading events, people, waivers and cards…" (|C1648), a saying under it from the start (|S12-P4)', !!opening && opening.text === 'Loading events, people, waivers and cards…' && SAYS.includes(opening.saying) &&
    opening.w >= 1200 && opening.h >= 900 && /blur/.test(opening.blur) && opening.spin, opening);
  await pg.waitForFunction(() => document.getElementById('admin-scrim').hidden, null, { timeout: 5000 });
  check('and it lifts once they\'re in', (await pg.textContent('#events-list')).trim() !== 'Loading…' || g.readEvents_([], []).length === 0, await pg.textContent('#events-list'));
  slowLoad = 0;
  const saveEvent = async (name) => {
    await pg.click('#new-btn');
    await pg.fill('#e-name', name);
    await pg.fill('#e-date', '2026-12-22');
    await pg.fill('#e-start', '10:30');
    await pg.fill('#e-end', '12:00');
    await pg.click('#e-save');
    await pg.waitForFunction(n => [...document.querySelectorAll('*')].some(x => x.children.length <= 1 && x.textContent.startsWith(n + ' ') && x.textContent.includes('· code')), name, { timeout: 10000 })
      .catch(async e => { console.log('error:', await pg.textContent('#e-error'), errs, (await pg.innerText('body')).slice(0, 800)); throw e; });
  };
  await saveEvent('Bale Gardening Workshop');
  const ev = g.__tab('Events').data.slice(1).find(r => r[1] === 'Bale Gardening Workshop');
  const id = ev && ev[0];
  const code = g.readEvents_([], []).find(e => e.id === id).code;
  const frame = await pg.getAttribute('#frame', 'src');
  check('the window\'s preview stays on the public site (an Apps Script link can\'t show inside it)', !!frame && frame.startsWith(SITE) && frame.includes('preview=1'), frame);
  check('round 3: the view beside Preview is Links (|Q1194)', (await pg.textContent('[data-view="qr"]')) === 'Links', await pg.textContent('[data-view="qr"]'));
  await pg.click('[data-view="qr"]');
  await pg.waitForSelector('#reg-row:not([hidden])');
  check('a workshop: its registration link is on the check-in\'s dev link, while workshops are tried', (await pg.inputValue('#reg-url')) === DEV + '?w=' + id && (await pg.getAttribute('#reg-link', 'href')) === DEV + '?w=' + id, await pg.inputValue('#reg-url'));
  check('and it says those links are the dev link, only the owner\'s to open, until Workshop pages link is cleared', await pg.locator('#reg-trying').isVisible() && (await pg.textContent('#reg-trying')).includes('only you can open'), '');
  check('and its iPad check-in link', (await pg.inputValue('#kiosk-url')) === DEV + '?e=' + code + '&kiosk=1', await pg.inputValue('#kiosk-url'));
  check('and its check-in link, for its QR code', (await pg.inputValue('#qr-url')) === DEV + '?e=' + code, await pg.inputValue('#qr-url'));
  if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'admin-workshop.png') });
  check('its Banner card is made, Active', g.__tab('Banner Cards').data.slice(1).some(r => r.includes(id)), g.__tab('Banner Cards').data);
  // Round 4, merged (Dec 25): one list of people at the event, each with a role; one PIN per person, with an Admin tick.
  check('round 4: Links has no staff part, only where they\'re picked now', !(await pg.$('#ws-staff')) && /picked on its form/.test(await pg.textContent('#reg-staff-note')), '');
  await pg.click('[data-mode="people"]');
  await pg.click('#new-btn');
  await pg.fill('#p-name', 'Lena Leader');
  await pg.fill('#p-email', 'lena.leader@example.org');
  check('People: one PIN box, "None yet: type one, or New PIN", with New PIN and an Admin tick, unticked', await pg.locator('#p-pin').isVisible() &&
    (await pg.getAttribute('#p-pin', 'placeholder')) === 'None yet: type one, or New PIN' && await pg.locator('#p-pin-new').isVisible() && !(await pg.isChecked('#p-admin')) &&
    !(await pg.$('#p-role')) && !(await pg.$('#p-staff-pin')), await pg.getAttribute('#p-pin', 'placeholder'));
  slow = 900;
  await pg.click('#p-save');
  await pg.waitForSelector('#admin-scrim:not([hidden])');
  const dimmed = await pg.evaluate(() => { const s = document.getElementById('admin-scrim'), r = s.getBoundingClientRect(), cs = getComputedStyle(s);
    const say = s.querySelector('.admin-scrim-saying');
    return { text: s.querySelector('.admin-scrim-text').textContent, saying: say && !say.hidden ? say.textContent : '', w: r.width, h: r.height, blur: cs.backdropFilter || cs.webkitBackdropFilter }; });
  check('Save person: the whole window dims, "Saving…" (|S0-U40), with one of the litter page\'s sayings under it (|M2068)', dimmed.text === 'Saving…' && SAYS.includes(dimmed.saying) && dimmed.w >= 1200 && dimmed.h >= 900 && /blur/.test(dimmed.blur), dimmed);
  await pg.waitForFunction(() => document.getElementById('admin-scrim').hidden);
  slow = 0;
  const lenaRow = () => g.__tab('People').data.slice(1).find(r => r[1] === 'Lena Leader');
  check('…then Lena is in People, with no PIN yet', !!lenaRow() && String(lenaRow()[16] || '') === '', lenaRow());
  // The workshop's form: People at this event, each with a role.
  await pg.click('[data-mode="events"]');
  await pg.locator('.item', { hasText: 'Bale Gardening Workshop' }).first().locator('.edit').click();
  await pg.waitForSelector('#e-person-add');
  const opts = await pg.$$eval('#e-person-add option', os => os.map(o => o.textContent));
  const roles = await pg.$$eval('#e-person-role option', os => os.map(o => o.textContent));
  check('its form: People at this event, from People, with the four roles; a workshop\'s first suggested as Workshop leader', opts.includes('Lena Leader') &&
    roles.join('|') === 'Host|Co-host|Workshop leader|Workshop assistant' && (await pg.inputValue('#e-person-role')) === 'Workshop leader' && !(await pg.$('#e-host')), [opts, roles]);
  await pg.selectOption('#e-person-add', { label: 'Lena Leader' });
  await pg.click('#e-person-btn');
  check('…Add: a chip with her name and role, and the next suggested as Workshop assistant', /Lena Leader · Workshop leader/.test(await pg.textContent('#e-people')) &&
    (await pg.inputValue('#e-person-role')) === 'Workshop assistant', await pg.textContent('#e-people'));
  if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'admin-people-at-event.png') });
  await pg.click('#e-save');
  await pg.waitForFunction(() => document.getElementById('admin-scrim').hidden);
  await pg.waitForTimeout(200);
  check('…saved: "Lena Leader (P…): Workshop leader" in its Workshop staff, and a 6-digit PIN made for her', /^Lena Leader \(P\d+\): Workshop leader$/.test(g.__tab('Events').data.slice(1).find(r => r[0] === id)[18]) &&
    /^\d{6}$/.test(String(lenaRow()[16])), [g.__tab('Events').data.slice(1).find(r => r[0] === id)[18], lenaRow()]);
  check('…and the list shows her with her role', /Workshop leader: Lena Leader/.test(await pg.locator('.item', { hasText: 'Bale Gardening Workshop' }).first().textContent()), '');
  // Her PIN, typed.
  await pg.click('[data-mode="people"]');
  await pg.locator('#people-list .item', { hasText: 'Lena Leader' }).locator('.edit').click();
  await pg.waitForSelector('#p-pin', { state: 'visible' });
  check('…her form says her PIN is set, and one-time (|Q1209): made for her, until she picks her own', (await pg.getAttribute('#p-pin', 'placeholder')) === 'Set (one-time, until they pick their own). Type one to change it', await pg.getAttribute('#p-pin', 'placeholder'));
  await pg.fill('#p-pin', '5791');
  await pg.click('#p-save');
  await pg.waitForFunction(() => document.getElementById('admin-scrim').hidden);
  await pg.waitForTimeout(200);
  check('…a PIN you type: 5791, changed by Admin, 1 admin change', String(lenaRow()[16]) === '5791' && lenaRow()[14] === 'Admin' && lenaRow()[15] === 1, lenaRow());
  await pg.click('[data-mode="events"]');
  await saveEvent('Litter cleanup');
  check('an event that isn\'t a workshop: no registration link or workshop staff, and its links stay on the public site', await pg.locator('#reg-row').isHidden() && (await pg.inputValue('#qr-url')).startsWith(SITE), await pg.inputValue('#qr-url'));
  check('no errors in the window', errs.length === 0, errs);
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
