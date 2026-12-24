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
    if (slow && /WorkshopStaff|WorkshopPin/.test(name)) await new Promise(r => setTimeout(r, slow));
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
  // Its own staff (Dec 24): a Workshop leader, with their own PIN; the screen dims while it's saved (|S0-U40).
  check('Workshop staff, under its registration link: no one yet', await pg.locator('#ws-staff').isVisible() && (await pg.textContent('#ws-list')).includes('No one yet'), await pg.textContent('#ws-list'));
  await pg.fill('#ws-name', 'Lena Leader');
  await pg.fill('#ws-email', 'lena.leader@example.org');
  await pg.selectOption('#ws-role', 'Workshop leader');
  slow = 900;
  await pg.click('#ws-add');
  await pg.waitForSelector('#admin-scrim:not([hidden])');
  const dimmed = await pg.evaluate(() => { const s = document.getElementById('admin-scrim'), r = s.getBoundingClientRect(), cs = getComputedStyle(s);
    return { text: s.textContent, w: r.width, h: r.height, blur: cs.backdropFilter || cs.webkitBackdropFilter }; });
  check('Add to the staff: the whole window dims, "Adding them to the staff…"', dimmed.text === 'Adding them to the staff…' && dimmed.w >= 1200 && dimmed.h >= 900 && /blur/.test(dimmed.blur), dimmed);
  await pg.waitForFunction(() => /Lena Leader · Workshop leader · PIN \d{6}/.test(document.getElementById('ws-list').textContent));
  slow = 0;
  check('…then Lena is on its staff, Workshop leader, with her PIN', g.__tab('Workshop Staff').data.slice(1).some(r => r[4] === 'Lena Leader' && r[6] === 'Workshop leader' && /^\d{6}$/.test(r[7])), g.__tab('Workshop Staff').data);
  if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'admin-staff.png') });
  // Round 3 (|Q1193 (a)): Change PIN, typed or New PIN, with the window dimmed.
  await pg.click('#ws-list .ws-row button:has-text("Change PIN")');
  await pg.fill('.ws-pin-form input', '5791');
  slow = 900;
  await pg.click('.ws-pin-form button:has-text("Save PIN")');
  await pg.waitForSelector('#admin-scrim:not([hidden])');
  check('Change PIN, Save PIN: the window dims, "Saving the PIN…"', (await pg.textContent('#admin-scrim')) === 'Saving the PIN…', await pg.textContent('#admin-scrim'));
  await pg.waitForFunction(() => /PIN 5791/.test(document.getElementById('ws-list').textContent));
  slow = 0;
  check('…then Lena\'s PIN is 5791, changed by Admin', g.__tab('Workshop Staff').data.slice(1).some(r => r[4] === 'Lena Leader' && r[7] === '5791' && r[10] === 'Admin'), g.__tab('Workshop Staff').data);
  await pg.click('#ws-list .ws-row button:has-text("Change PIN")');
  await pg.click('.ws-pin-form button:has-text("New PIN")');
  await pg.waitForFunction(() => /PIN \d{6}/.test(document.getElementById('ws-list').textContent));
  check('New PIN: a new 6-digit one, 2 admin changes', g.__tab('Workshop Staff').data.slice(1).some(r => r[4] === 'Lena Leader' && /^\d{6}$/.test(r[7]) && r[11] === 2), g.__tab('Workshop Staff').data);
  await pg.fill('#ws-name', 'No Email');
  await pg.click('#ws-add');
  await pg.waitForFunction(() => document.getElementById('ws-error').textContent !== '');
  check('without an email, it says why', /their email/.test(await pg.textContent('#ws-error')), await pg.textContent('#ws-error'));
  pg.once('dialog', d => d.accept());
  await pg.click('#ws-list .ws-row button:has-text("Remove")');
  await pg.waitForFunction(() => /No one yet/.test(document.getElementById('ws-list').textContent));
  check('Remove takes her off (and her PIN stops working)', g.readWorkshopStaff_().length === 0, g.readWorkshopStaff_());
  await saveEvent('Litter cleanup');
  check('an event that isn\'t a workshop: no registration link or workshop staff, and its links stay on the public site', await pg.locator('#reg-row').isHidden() && await pg.locator('#ws-staff').isHidden() && (await pg.inputValue('#qr-url')).startsWith(SITE), await pg.inputValue('#qr-url'));
  check('no errors in the window', errs.length === 0, errs);
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
