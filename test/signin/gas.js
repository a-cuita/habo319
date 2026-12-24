// A stand-in for Apps Script, enough for the volunteer check-in's backend
// (backend/): its bound Sheet in memory (values and the text the Sheet would
// show), the cache, the lock, ids, dates and fingerprints, and HtmlService for
// the page it serves. load() runs the backend in it and returns the context.
// Adapted from test/bale/gas.js (S12-P3).
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function load({ now = Date.now(), tz = 'America/Chicago' } = {}) {
  let clock = now;
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) { super(...(a.length ? a : [clock])); }
    static now() { return clock; }
  }

  // Dates written as Apps Script would: in the script's time zone.
  const parts = (d, zone) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'long', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const formatDate = (d, zone, f) => {
    const p = parts(d, zone), h = Number(p.hour);
    return f.replace(/'[^']*'|yyyy|MMMM|MM|dd|EEEE|HH|mm|ss|d|h|a/g, t => ({
      yyyy: p.year, MMMM: MONTHS[Number(p.month) - 1], MM: p.month, dd: p.day, EEEE: p.weekday, HH: p.hour, mm: p.minute, ss: p.second,
      d: String(Number(p.day)), h: String(h % 12 || 12), a: h < 12 ? 'AM' : 'PM' }[t] || t.slice(1, -1)));
  };
  // "2026-12-23 10:00" in a zone, as an instant.
  const parseDate = (s, zone) => {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(s);
    let guess = RealDate.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
    for (let i = 0; i < 2; i++) {
      const p = parts(new RealDate(guess), zone);
      const shown = RealDate.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute);
      guess += RealDate.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) - shown;
    }
    return new FakeDate(guess);
  };
  const display = v => v instanceof RealDate ? formatDate(v, tz, 'yyyy-MM-dd HH:mm') : v === true ? 'TRUE' : v === false ? 'FALSE' : v == null ? '' : String(v);

  function sheet(name) {
    const sh = { name, data: [], frozen: 0, formats: {}, checks: {} };
    const put = (r, c, v) => { while (sh.data.length <= r) sh.data.push([]); const row = sh.data[r]; while (row.length <= c) row.push(''); row[c] = v; };
    const get = (r, c) => { const v = (sh.data[r] || [])[c]; return v == null ? '' : v; };
    const lastRow = () => { let n = sh.data.length; while (n && !sh.data[n - 1].some(v => v !== '' && v != null)) n--; return n; };
    const lastCol = () => Math.max(0, ...sh.data.map(r => { let n = r.length; while (n && (r[n - 1] === '' || r[n - 1] == null)) n--; return n; }));
    const range = (r, c, nr = 1, nc = 1) => {
      const grid = fn => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => fn(get(r - 1 + i, c - 1 + j))));
      const rg = {
        getValues: () => grid(v => v),
        getDisplayValues: () => grid(display),
        getValue: () => get(r - 1, c - 1),
        getDisplayValue: () => display(get(r - 1, c - 1)),
        setValues: vals => {
          if (vals.length !== nr || vals.some(row => row.length !== nc)) throw new Error('The number of rows or columns in the data does not match the range.');
          vals.forEach((row, i) => row.forEach((v, j) => put(r - 1 + i, c - 1 + j, v))); return rg;
        },
        setValue: v => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) put(r - 1 + i, c - 1 + j, v); return rg; },
        setNumberFormat: f => { for (let j = 0; j < nc; j++) sh.formats[c + j] = f; return rg; },
        insertCheckboxes: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) sh.checks[(r + i) + ':' + (c + j)] = true; return rg; },
        setWrap: () => rg, setFontWeight: () => rg
      };
      return rg;
    };
    Object.assign(sh, {
      getName: () => name, getRange: range, getLastRow: lastRow, getLastColumn: lastCol, getMaxRows: () => 1000,
      getDataRange: () => range(1, 1, Math.max(1, lastRow()), Math.max(1, lastCol())),
      appendRow: vals => { const r = lastRow(); vals.forEach((v, j) => put(r, j, v)); return sh; },
      setFrozenRows: n => { sh.frozen = n; return sh; }, setColumnWidth: () => sh
    });
    return sh;
  }

  let zone = 'Etc/UTC';
  const book = { sheets: {} }, cache = {};
  book.getSheetByName = n => book.sheets[n] || null;
  book.insertSheet = n => (book.sheets[n] = sheet(n));
  book.getSheets = () => Object.values(book.sheets);
  book.getSpreadsheetTimeZone = () => zone;
  book.setSpreadsheetTimeZone = z => { zone = z; };
  const ctx = {
    console: { log: console.log, warn: () => {}, error: e => { ctx.__errors.push(String(e)); } }, JSON, Math, Object, Array, String, Number, Boolean, RegExp, Error,
    parseFloat, parseInt, isNaN, isFinite, encodeURIComponent,
    Date: FakeDate,
    SpreadsheetApp: { getActiveSpreadsheet: () => book },
    Session: { getScriptTimeZone: () => tz },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = String(v); } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ s, setMimeType() { return this; } }) },
    HtmlService: { createHtmlOutputFromFile: n => {
      const f = path.join(__dirname, '..', '..', 'backend', n + '.html');
      if (!fs.existsSync(f)) throw new Error('No HTML file named ' + n + ' was found.');
      const page = { html: fs.readFileSync(f, 'utf8'), title: '', meta: {} };
      page.setTitle = t => { page.title = t; return page; };
      page.addMetaTag = (k, v) => { page.meta[k] = v; return page; };
      return page;
    } },
    Utilities: {
      getUuid: () => crypto.randomUUID(), formatDate, parseDate,
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, text) => [...crypto.createHash('sha256').update(String(text), 'utf8').digest()].map(b => (b > 127 ? b - 256 : b))
    }
  };
  vm.createContext(ctx);
  const dir = path.join(__dirname, '..', '..', 'backend');
  fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()
    .forEach(f => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  ctx.__book = book;
  ctx.__cache = cache;
  ctx.__errors = [];
  ctx.__clock = ms => { clock = ms; };
  ctx.__tab = n => book.sheets[n];
  // An action, as the public site sends it (doPost), and as the dev link's page does (api through google.script.run).
  ctx.__post = (action, body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ action }, body || {})) } }).s);
  ctx.__run = (action, body) => JSON.parse(ctx.api(JSON.stringify(Object.assign({ action }, body || {}))));
  return ctx;
}
module.exports = { load };
