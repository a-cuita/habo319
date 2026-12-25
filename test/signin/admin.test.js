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
g.Drive = g.Drive || {};
const read = n => fs.readFileSync(path.join(ROOT, 'backend', n + '.html'), 'utf8');
const page = () => read('AdminModal').replace(/<\?!= include\('(\w+)'\); \?>/g, (m, n) => read(n)).replace('<?!= JSON.stringify(startView) ?>', '"events"');

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  let slow = 0;
  await ctx.exposeFunction('__gs', async (name, args) => {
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
  // Round 4 (|Q1202 (a), |Q1203 (a)): workshop staff are people in People, picked on the workshop's form.
  check('round 4: Links has no staff part, only where they\'re picked now', !(await pg.$('#ws-staff')) && /picked on its form, under Workshop staff, from People/.test(await pg.textContent('#reg-staff-note')), '');
  await pg.click('[data-mode="people"]');
  await pg.click('#new-btn');
  await pg.fill('#p-name', 'Lena Leader');
  await pg.fill('#p-email', 'lena.leader@example.org');
  check('People: no Staff PIN until a workshop role is picked', await pg.locator('#p-staff-pin-field').isHidden(), '');
  await pg.selectOption('#p-role', 'Workshop leader');
  check('…a Workshop role: the Staff PIN box, "Made when you save"', await pg.locator('#p-staff-pin-field').isVisible() && (await pg.getAttribute('#p-staff-pin', 'placeholder')) === 'Made when you save', '');
  slow = 900;
  await pg.click('#p-save');
  await pg.waitForSelector('#admin-scrim:not([hidden])');
  const dimmed = await pg.evaluate(() => { const s = document.getElementById('admin-scrim'), r = s.getBoundingClientRect(), cs = getComputedStyle(s);
    return { text: s.textContent, w: r.width, h: r.height, blur: cs.backdropFilter || cs.webkitBackdropFilter }; });
  check('Save person: the whole window dims, "Saving…" (|S0-U40)', dimmed.text === 'Saving…' && dimmed.w >= 1200 && dimmed.h >= 900 && /blur/.test(dimmed.blur), dimmed);
  await pg.waitForFunction(() => document.getElementById('admin-scrim').hidden);
  slow = 0;
  const lenaRow = () => g.__tab('People').data.slice(1).find(r => r[1] === 'Lena Leader');
  check('…then Lena is in People, Workshop leader, with a 6-digit Staff PIN', !!lenaRow() && lenaRow()[12] === 'Workshop leader' && /^\d{6}$/.test(String(lenaRow()[13])), lenaRow());
  // Her PIN, typed, then New PIN.
  check('…the People list shows her role', /Workshop leader/.test(await pg.locator('.item', { hasText: 'Lena Leader' }).textContent()), '');
  await pg.locator('.item', { hasText: 'Lena Leader' }).locator('.edit').click();
  await pg.waitForSelector('#p-staff-pin', { state: 'visible' }).catch(() => {});
  const editing = await pg.locator('#p-staff-pin').isVisible();
  if (editing) {
    check('…her form says her PIN is set', /^Set\. Type one to change it$/.test(await pg.getAttribute('#p-staff-pin', 'placeholder')), await pg.getAttribute('#p-staff-pin', 'placeholder'));
    await pg.fill('#p-staff-pin', '5791');
    await pg.click('#p-save');
    await pg.waitForFunction(() => document.getElementById('admin-scrim').hidden);
    await pg.waitForTimeout(200);
    check('…a PIN you type: 5791, changed by Admin, 1 admin change', String(lenaRow()[13]) === '5791' && lenaRow()[15] === 'Admin' && lenaRow()[16] === 1, lenaRow());
  } else check('…her form opens to change her PIN', false, await pg.innerText('body'));
  // The workshop's form: Workshop staff, picked from People.
  await pg.click('[data-mode="events"]');
  await pg.locator('.item', { hasText: 'Bale Gardening Workshop' }).first().locator('.edit').click();
  await pg.waitForSelector('#e-staff-field:not([hidden])');
  const opts = await pg.$$eval('#e-staff-add option', os => os.map(o => o.textContent));
  check('its form: Workshop staff beside the co-hosts, offering Lena Leader · Workshop leader', opts.includes('Lena Leader · Workshop leader'), opts);
  await pg.selectOption('#e-staff-add', { label: 'Lena Leader · Workshop leader' });
  check('…picked: a chip with her name and role', /Lena Leader · Workshop leader/.test(await pg.textContent('#e-staff')), await pg.textContent('#e-staff'));
  if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'admin-staff.png') });
  await pg.click('#e-save');
  await pg.waitForFunction(() => document.getElementById('admin-scrim').hidden);
  await pg.waitForTimeout(200);
  check('…saved: the Events tab\'s Workshop staff has her, as "Lena Leader (P…)"', /^Lena Leader \(P\d+\)$/.test(g.__tab('Events').data.slice(1).find(r => r[0] === id)[18]), g.__tab('Events').data.slice(1).find(r => r[0] === id)[18]);
  await saveEvent('Litter cleanup');
  check('an event that isn\'t a workshop: no registration link or workshop staff, and its links stay on the public site', await pg.locator('#reg-row').isHidden() && await pg.locator('#e-staff-field').isHidden() && (await pg.inputValue('#qr-url')).startsWith(SITE), await pg.inputValue('#qr-url'));
  check('no errors in the window', errs.length === 0, errs);
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
