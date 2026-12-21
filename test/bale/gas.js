// A small stand-in for Apps Script, enough for the Bale Gardener Class's backend
// (bale-backend/): its bound Sheet in memory, the lock, ids and dates, and
// HtmlService for the page it serves. load() runs the backend in it and returns the context.
// Adapted from MCEW's test/gas.js.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function sheet(name) {
  const sh = { name, data: [], frozen: 0, formats: {} };
  const put = (r, c, v) => { while (sh.data.length <= r) sh.data.push([]); const row = sh.data[r]; while (row.length <= c) row.push(''); row[c] = v; };
  const lastRow = () => { let n = sh.data.length; while (n && !sh.data[n - 1].some(v => v !== '' && v != null)) n--; return n; };
  const lastCol = () => Math.max(0, ...sh.data.map(r => { let n = r.length; while (n && (r[n - 1] === '' || r[n - 1] == null)) n--; return n; }));
  const range = (r, c, nr = 1, nc = 1) => {
    const rg = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (sh.data[r - 1 + i] || [])[c - 1 + j]; return v == null ? '' : v; })),
      getValue: () => { const v = (sh.data[r - 1] || [])[c - 1]; return v == null ? '' : v; },
      setValues: vals => {
        if (vals.length !== nr || vals.some(row => row.length !== nc)) throw new Error('The number of rows or columns in the data does not match the range.');
        vals.forEach((row, i) => row.forEach((v, j) => put(r - 1 + i, c - 1 + j, v))); return rg;
      },
      setValue: v => { put(r - 1, c - 1, v); return rg; },
      setNumberFormat: f => { for (let j = 0; j < nc; j++) sh.formats[c + j] = f; return rg; }
    };
    return rg;
  };
  Object.assign(sh, {
    getName: () => name, getRange: range, getLastRow: lastRow, getLastColumn: lastCol, getMaxRows: () => 1000,
    getDataRange: () => range(1, 1, Math.max(1, lastRow()), Math.max(1, lastCol())),
    setFrozenRows: n => { sh.frozen = n; return sh; }
  });
  return sh;
}

function load({ now = Date.now(), tz = 'America/Chicago' } = {}) {
  let clock = now;
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) { super(...(a.length ? a : [clock])); }
    static now() { return clock; }
  }
  const book = { sheets: {} }, cache = {};
  book.getSheetByName = n => book.sheets[n] || null;
  book.insertSheet = n => (book.sheets[n] = sheet(n));
  book.getSheets = () => Object.values(book.sheets);
  const fmt = (d, zone, f) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).map(x => [x.type, x.value]));
    return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace(/'([^']*)'/g, '$1');
  };
  const ctx = {
    // The backend's console: errors it logs on a refused action are kept, not printed.
    console: { log: console.log, warn: () => {}, error: e => { ctx.__errors.push(String(e)); } }, JSON, Math, Object, Array, String, Number, Boolean, RegExp, Error, parseFloat, parseInt, isNaN, isFinite,
    Date: FakeDate,
    SpreadsheetApp: { getActiveSpreadsheet: () => book },
    Session: { getScriptTimeZone: () => tz },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    // The script's cache, in memory; __cache lets a test empty it, as six hours would.
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = String(v); } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ s, setMimeType() { return this; } }) },
    HtmlService: { createHtmlOutputFromFile: n => {
      const f = path.join(__dirname, '..', '..', 'bale-backend', n + '.html');
      if (!fs.existsSync(f)) throw new Error('No HTML file named ' + n + ' was found.');
      const page = { html: fs.readFileSync(f, 'utf8'), title: '', meta: {} };
      page.setTitle = t => { page.title = t; return page; };
      page.addMetaTag = (k, v) => { page.meta[k] = v; return page; };
      return page;
    } },
    Utilities: { getUuid: () => crypto.randomUUID(), formatDate: fmt }
  };
  vm.createContext(ctx);
  const dir = path.join(__dirname, '..', '..', 'bale-backend');
  fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()
    .forEach(f => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  ctx.__book = book;
  ctx.__cache = cache;
  ctx.__errors = [];
  ctx.__clock = ms => { clock = ms; };
  // An action, as the public page sends it (doPost), and as the dev link's page does (api through google.script.run).
  ctx.__post = (action, body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ action }, body || {})) } }).s);
  ctx.__run = (action, body) => JSON.parse(ctx.api(JSON.stringify(Object.assign({ action }, body || {}))));
  return ctx;
}
module.exports = { load };
