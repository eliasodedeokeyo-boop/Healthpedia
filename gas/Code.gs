/**
 * Healthpedia – Google Apps Script backend (free; no paid hosting).
 *
 * Turns a Google Sheet into the cloud database and a Drive folder into the media store.
 *
 * ONE-TIME SETUP (≈3 minutes, see docs/INSTALL.md):
 *  1. Create a Google Sheet. Extensions ▸ Apps Script. Paste this file as Code.gs.
 *  2. Run the function  setup()  once and approve the permissions. Open View ▸ Logs and copy the SECRET TOKEN.
 *  3. Deploy ▸ New deployment ▸ type "Web app" ▸ Execute as: Me ▸ Who has access: Anyone ▸ Deploy.
 *  4. Copy the Web app URL. In the app: Settings ▸ Google connection ▸ paste URL + token.
 *
 * Security: the URL alone does nothing – every request must carry the secret token stored in Script Properties.
 * No credentials are ever stored in the distributed application.
 */

var TABS = {
  disease: 'Diseases', anatomy: 'Anatomy', organ: 'Organs', category: 'Body Systems', physiology: 'Physiology',
  biochemistry: 'Biochemistry', food: 'Foods', herb: 'Herbs', vitamin: 'Vitamins', mineral: 'Minerals',
  supplement: 'Supplements', medicine: 'Medicines', chapter: 'Educational Chapters', reference: 'References',
  quiz: 'Quizzes', media: 'Media Metadata'
};
var EXTRA_TABS = ['Languages', 'Application Settings', 'Content History', 'Synchronization Log'];
var HEADERS = ['id', 'type', 'status', 'title_en', 'title_sw', 'updatedAt', 'deleted', 'serverRev', 'seq', 'json_1', 'json_2', 'json_3', 'json_4'];
var JSON_PARTS = 4, CELL_MAX = 45000;
var COL = { id: 0, type: 1, status: 2, tEn: 3, tSw: 4, updated: 5, deleted: 6, rev: 7, seq: 8, json: 9 };

function setup() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('TOKEN');
  if (!token) { token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, ''); props.setProperty('TOKEN', token); }
  initStructure_();
  Logger.log('SECRET TOKEN (paste into the app): ' + token);
  Logger.log('Spreadsheet: ' + SpreadsheetApp.getActive().getUrl());
  Logger.log('Now deploy as a Web app (Execute as: Me, Access: Anyone) and copy the URL.');
}

function doGet() { return json_({ ok: true, service: 'healthpedia', note: 'POST only' }); }

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var req = JSON.parse(e.postData.contents);
    if (!authOk_(req.token)) return json_({ ok: false, code: 'AUTH', error: 'Invalid token. Re-copy it from the Apps Script log (run setup()).' });
    lock.waitLock(25000);
    switch (req.action) {
      case 'ping': return json_({ ok: true, initialized: isInit_(), spreadsheetUrl: SpreadsheetApp.getActive().getUrl(), driveFolderId: folderId_() || '' });
      case 'init': return json_(Object.assign({ ok: true }, initStructure_()));
      case 'pull': return json_(pull_(Number(req.cursor) || 0, Math.min(Number(req.limit) || 200, 500)));
      case 'push': return json_(push_(req.items || []));
      case 'verify': return json_(verify_());
      case 'uploadMedia': return json_(uploadMedia_(req));
      case 'downloadMedia': return json_(downloadMedia_(req.driveFileId));
      default: return json_({ ok: false, code: 'BAD_REQUEST', error: 'Unknown action ' + req.action });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally { try { lock.releaseLock(); } catch (x) {} }
}

function authOk_(t) {
  var real = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!real || !t || t.length !== real.length) return false;
  var d = 0; for (var i = 0; i < real.length; i++) d |= real.charCodeAt(i) ^ t.charCodeAt(i);
  return d === 0;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function isInit_() { var ss = SpreadsheetApp.getActive(); return !!ss.getSheetByName('Diseases') && !!ss.getSheetByName('Synchronization Log'); }
function folderId_() { return PropertiesService.getScriptProperties().getProperty('FOLDER_ID'); }

function initStructure_() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(TABS).forEach(function (t) {
    var sh = ss.getSheetByName(TABS[t]) || ss.insertSheet(TABS[t]);
    if (sh.getLastRow() === 0) { sh.appendRow(HEADERS); sh.setFrozenRows(1); sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#0f5c63').setFontColor('#ffffff'); }
  });
  var extra = { 'Languages': [['code', 'name'], ['en', 'English'], ['sw', 'Kiswahili']], 'Application Settings': [['key', 'value']], 'Content History': [['at', 'id', 'type', 'serverRev', 'title']], 'Synchronization Log': [['at', 'action', 'detail']] };
  EXTRA_TABS.forEach(function (n) { var sh = ss.getSheetByName(n) || ss.insertSheet(n); if (sh.getLastRow() === 0) sh.getRange(1, 1, extra[n].length, extra[n][0].length).setValues(extra[n]); });
  var def = ss.getSheetByName('Sheet1'); if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  var props = PropertiesService.getScriptProperties(), fid = props.getProperty('FOLDER_ID');
  if (!fid) { fid = DriveApp.createFolder('Healthpedia Media').getId(); props.setProperty('FOLDER_ID', fid); }
  return { spreadsheetUrl: ss.getUrl(), driveFolderId: fid, tabs: Object.keys(TABS).map(function (k) { return TABS[k]; }).concat(EXTRA_TABS) };
}

function sheetFor_(type) { var n = TABS[type]; if (!n) throw new Error('Unknown content type ' + type); var s = SpreadsheetApp.getActive().getSheetByName(n); if (!s) throw new Error('Run init first (missing tab ' + n + ')'); return s; }
function log_(action, detail) { SpreadsheetApp.getActive().getSheetByName('Synchronization Log').appendRow([new Date().toISOString(), action, detail]); }

/** id → {sheet,row,rev} index built from the two narrow columns we need. */
function index_() {
  var idx = {};
  Object.keys(TABS).forEach(function (t) {
    var sh = sheetFor_(t), n = sh.getLastRow() - 1; if (n < 1) return;
    var ids = sh.getRange(2, 1, n, 1).getValues(), revs = sh.getRange(2, COL.rev + 1, n, 1).getValues();
    for (var i = 0; i < n; i++) idx[ids[i][0]] = { type: t, row: i + 2, rev: Number(revs[i][0]) || 0 };
  });
  return idx;
}
function nextSeq_(count) {
  var p = PropertiesService.getScriptProperties(), s = Number(p.getProperty('SEQ') || 0);
  p.setProperty('SEQ', String(s + count)); return s;
}

function rowToWire_(r) {
  var js = ''; for (var i = 0; i < JSON_PARTS; i++) js += r[COL.json + i] || '';
  return { id: r[COL.id], type: r[COL.type], json: js, updatedAt: r[COL.updated], deleted: r[COL.deleted] === true || r[COL.deleted] === 'TRUE', serverRev: Number(r[COL.rev]), seq: Number(r[COL.seq]) };
}

function pull_(cursor, limit) {
  var found = [];
  Object.keys(TABS).forEach(function (t) {
    var sh = sheetFor_(t), n = sh.getLastRow() - 1; if (n < 1) return;
    var seqs = sh.getRange(2, COL.seq + 1, n, 1).getValues();
    for (var i = 0; i < n; i++) if (Number(seqs[i][0]) > cursor) found.push({ t: t, row: i + 2, seq: Number(seqs[i][0]) });
  });
  found.sort(function (a, b) { return a.seq - b.seq; });
  var page = found.slice(0, limit), out = [];
  page.forEach(function (f) { out.push(rowToWire_(sheetFor_(f.t).getRange(f.row, 1, 1, HEADERS.length).getValues()[0])); });
  return { ok: true, records: out, cursor: page.length ? page[page.length - 1].seq : cursor, more: found.length > limit };
}

function push_(items) {
  var idx = index_(), accepted = [], conflicts = [], pending = {}, titles = [];
  var seq0 = nextSeq_(items.length), k = 0;
  items.forEach(function (it) {
    var cur = idx[it.id], curRev = cur ? cur.rev : 0;
    if (cur && curRev !== Number(it.expectedServerRev)) {
      conflicts.push(rowToWire_(sheetFor_(cur.type).getRange(cur.row, 1, 1, HEADERS.length).getValues()[0])); return;
    }
    var rec = JSON.parse(it.json), d = rec.data || {}, tk = titleOf_(rec);
    var js = it.json; if (js.length > CELL_MAX * JSON_PARTS) throw new Error('Record ' + it.id + ' is too large for a sheet row (' + js.length + ' chars). Move large text into smaller records.');
    var parts = []; for (var i = 0; i < JSON_PARTS; i++) parts.push(js.substr(i * CELL_MAX, CELL_MAX));
    var rev = curRev + 1, seq = seq0 + (++k);
    var row = [it.id, it.type, rec.status, tk.en, tk.sw, it.updatedAt, !!it.deleted, rev, seq].concat(parts);
    var sh = sheetFor_(it.type);
    if (cur) sh.getRange(cur.row, 1, 1, HEADERS.length).setValues([row]); else { (pending[it.type] = pending[it.type] || []).push(row); }
    idx[it.id] = { type: it.type, row: cur ? cur.row : -1, rev: rev };
    accepted.push({ id: it.id, serverRev: rev }); titles.push([new Date().toISOString(), it.id, it.type, rev, tk.en || tk.sw]);
  });
  Object.keys(pending).forEach(function (t) { var sh = sheetFor_(t), rows = pending[t]; sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEADERS.length).setValues(rows); });
  if (titles.length) { var h = SpreadsheetApp.getActive().getSheetByName('Content History'); h.getRange(h.getLastRow() + 1, 1, titles.length, 5).setValues(titles); }
  log_('push', 'accepted ' + accepted.length + ', conflicts ' + conflicts.length);
  return { ok: true, accepted: accepted, conflicts: conflicts };
}

function titleOf_(rec) {
  var d = rec.data || {}, k = ['name', 'title', 'question'].filter(function (x) { return d[x] !== undefined; })[0];
  var v = k ? d[k] : ''; if (typeof v === 'string') return { en: v, sw: '' };
  return { en: (v && v.en) || '', sw: (v && v.sw) || '' };
}

function verify_() {
  var lines = [];
  Object.keys(TABS).forEach(function (t) {
    var sh = sheetFor_(t), n = sh.getLastRow() - 1; if (n < 1) return;
    var ids = sh.getRange(2, 1, n, 1).getValues(), revs = sh.getRange(2, COL.rev + 1, n, 1).getValues();
    for (var i = 0; i < n; i++) lines.push(ids[i][0] + ':' + Number(revs[i][0]));
  });
  lines.sort();
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, lines.join('\n'), Utilities.Charset.UTF_8);
  var hex = bytes.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
  return { ok: true, count: lines.length, checksum: hex };
}

function uploadMedia_(req) {
  var folder = DriveApp.getFolderById(folderId_());
  var blob = Utilities.newBlob(Utilities.base64Decode(req.base64), req.mime, req.name || req.id);
  var f = folder.createFile(blob); f.setDescription('healthpedia media ' + req.id);
  log_('uploadMedia', req.id + ' ' + f.getId());
  return { ok: true, driveFileId: f.getId() };
}
function downloadMedia_(fileId) {
  var f = DriveApp.getFileById(fileId);
  var inFolder = false, parents = f.getParents(); while (parents.hasNext()) if (parents.next().getId() === folderId_()) inFolder = true;
  if (!inFolder) throw new Error('File is not in the Healthpedia media folder.');
  var b = f.getBlob(); return { ok: true, base64: Utilities.base64Encode(b.getBytes()), mime: b.getContentType() };
}
