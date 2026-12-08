/** @OnlyCurrentDoc */
// Sneaker stock backup. Paste into the Google Sheet: Extensions > Apps Script.
// Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone.
// Paste the /exec link into the app: Settings > Google Sheets backup.
// shortcut: the secret /exec link is the only access control; fine for personal stock data, add a key check if you share the sheet.
const COLS = ['id','brand','model','colour','sizeEU','sizeUS','sku','ean','boxed','cond','fake','bgrade','buy','list','listedOn','status','loc','platform','buyer','soldPrice','payout','img','sxAsk','sxBid','notes','soldAt','updatedAt','sxAt'];
const CHUNK = 40000; // a cell holds at most 50,000 characters

function doGet(e) {
  const q = (e && e.parameter) || {};
  if (q.action) return json_(agentGet_(JSON.parse(read_() || 'null'), q));
  return out_(read_() || 'null');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.action) return json_(agentPost_(body));
    const { base, db } = body;
    if (!db || !Array.isArray(db.pairs)) return out_('bad payload');
    const cur = JSON.parse(read_() || 'null');
    if (cur && cur.savedAt !== base) return out_('conflict'); // another device saved since this one last synced
    write_(JSON.stringify(db));
    writeSheet_(db);
    return out_('ok');
  } finally {
    lock.releaseLock();
  }
}

// The full data (incl. photos) is kept as JSON split over column A of a hidden "_data" sheet.
function data_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('_data');
  if (!sh) { sh = ss.insertSheet('_data'); sh.hideSheet(); }
  return sh;
}

function read_() {
  const sh = data_(), n = sh.getLastRow();
  if (!n) return '';
  return sh.getRange(1, 1, n, 1).getValues().map(r => String(r[0]).slice(1)).join('');
}

function write_(s) {
  const sh = data_(), parts = [];
  // Each chunk starts with "x" so Sheets never reads it as a number or formula.
  for (let i = 0; i < s.length; i += CHUNK) parts.push(['x' + s.slice(i, i + CHUNK)]);
  sh.clearContents();
  if (parts.length) sh.getRange(1, 1, parts.length, 1).setValues(parts);
}

// A readable copy for you (and Make.com) on the "Inventory" sheet.
function writeSheet_(db) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName('Inventory') || ss.insertSheet('Inventory', 0);
  const rows = [COLS].concat(db.pairs.map(p => COLS.map(k =>
    /At$/.test(k) && p[k] ? new Date(p[k]) : Array.isArray(p[k]) ? p[k].join(' | ') : (p[k] == null ? '' : p[k]))));
  sh.clearContents();
  sh.getRange(1, 1, rows.length, COLS.length).setValues(rows);
  sh.setFrozenRows(1);
}

// Run this once from the editor (select it, then Run) to check the setup before deploying.
function selfTest() {
  const before = read_();
  const sample = JSON.stringify({ savedAt: 1, pairs: [], note: '=1+1 -5 ' + 'a'.repeat(CHUNK * 2) });
  write_(sample);
  const ok = read_() === sample;
  write_(before);
  Logger.log(ok ? 'Self-test passed' : 'Self-test FAILED');
}

// ---- Agent API (e.g. the BlueStacks/Alias bot) ----
// GET  ?action=stock                      unsold pairs
// GET  ?action=find&sku=DD1391-100&size=42 unsold pairs matching sku and/or size (EU or US, any format)
// POST {action:'listed',   sku, size | id, platform:'Alias', price?}   mark one pair as listed there
// POST {action:'unlisted', sku, size | id, platform:'Alias'}
// POST {action:'sold',     sku, size | id, platform:'Alias', price, payout?, buyer?}
const ACTIVE = ['In stock', 'Listed', 'Returned'];
const SHOW = ['id','brand','model','colour','sizeEU','sizeUS','sku','status','loc','listedOn','list','sxAsk','sxBid','fake','bgrade','boxed'];
const slim_ = p => SHOW.reduce((o, k) => (o[k] = p[k] == null ? '' : p[k], o), {});
const norm_ = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function size_(s) { // "EU 36 2/3", "US M 9.5", "42,5" -> number
  const m = String(s || '').replace(',', '.').match(/(\d+(?:\.\d+)?)(?:\s+(\d)\/(\d))?/);
  return m ? +m[1] + (m[2] ? m[2] / m[3] : 0) : null;
}
function matches_(db, q) {
  const z = size_(q.size), us = /US/i.test(q.size || '');
  return db.pairs.filter(p => ACTIVE.includes(p.status) &&
    (!q.id || p.id === q.id) &&
    (!q.sku || norm_(p.sku) === norm_(q.sku)) &&
    (z == null || Math.abs((size_(us ? p.sizeUS : p.sizeEU) ?? -9) - z) < 0.2));
}
function agentGet_(db, q) {
  if (!db) return { ok: false, error: 'no data yet' };
  if (q.action === 'stock') return { ok: true, pairs: matches_(db, {}).map(slim_) };
  if (q.action === 'find') return { ok: true, pairs: matches_(db, q).map(slim_) };
  return { ok: false, error: 'unknown action' };
}
function agentPost_(b) {
  const db = JSON.parse(read_() || 'null');
  const r = agentApply_(db, b);
  if (r.ok) { db.savedAt = Date.now(); write_(JSON.stringify(db)); writeSheet_(db); } // the app loads it on its next open
  return r;
}
// Pure, so it can be tested without Google.
function agentApply_(db, b) {
  if (!db) return { ok: false, error: 'no data yet' };
  if (!b.id && !b.sku) return { ok: false, error: 'give id, or sku and size' };
  if (!b.platform) return { ok: false, error: 'give platform, e.g. Alias' };
  const on = p => (p.listedOn || []).includes(b.platform);
  const all = matches_(db, b);
  if (!all.length) return { ok: false, error: 'no unsold pair matches' };
  let p;
  if (b.action === 'listed') {
    p = all.find(x => !on(x) && x.status === 'In stock') || all.find(x => !on(x));
    if (!p) return { ok: false, error: 'every matching pair is already listed on ' + b.platform, pairs: all.map(slim_) };
    p.listedOn = (p.listedOn || []).concat(b.platform);
    if (p.status === 'In stock') p.status = 'Listed';
    if (b.price != null && b.price !== '') p.list = b.price;
  } else if (b.action === 'unlisted') {
    p = all.find(on);
    if (!p) return { ok: false, error: 'no matching pair is listed on ' + b.platform };
    p.listedOn = p.listedOn.filter(c => c !== b.platform);
    if (p.status === 'Listed' && !p.listedOn.length) p.status = 'In stock';
  } else if (b.action === 'sold') {
    if (b.price == null || b.price === '') return { ok: false, error: 'give price' };
    p = all.find(on) || all[0];
    Object.assign(p, { status: 'Sold', platform: b.platform, soldPrice: b.price, payout: b.payout || b.price, buyer: b.buyer || '', soldAt: Date.now() });
  } else return { ok: false, error: 'unknown action' };
  p.updatedAt = Date.now();
  return { ok: true, pair: slim_(p), notListedYet: matches_(db, b).filter(x => !on(x)).length };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function out_(s) {
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT);
}
