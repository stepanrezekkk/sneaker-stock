/** @OnlyCurrentDoc */
// Sneaker stock backup. Paste into the Google Sheet: Extensions > Apps Script.
// Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone.
// Paste the /exec link into the app: Settings > Google Sheets backup.
// shortcut: the secret /exec link is the only access control; fine for personal stock data, add a key check if you share the sheet.
const COLS = ['id','brand','model','colour','sizeEU','sizeUS','sku','ean','boxed','cond','fake','bgrade','buy','list','listedOn','status','loc','platform','buyer','soldPrice','payout','img','sxAsk','sxBid','notes','soldAt','updatedAt','sxAt'];
const CHUNK = 40000; // a cell holds at most 50,000 characters

function doGet() {
  return out_(read_() || 'null');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const { base, db } = JSON.parse(e.postData.contents);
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

function out_(s) {
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT);
}
