/**
 * Class 12 Sent-Up Marks Register – Google Apps Script backend
 * ------------------------------------------------------------
 * Paste into the CLASS 12 Google Sheet (Extensions ▸ Apps Script) – this is a separate file/script
 * from the Class 10 one. Tabs: Config | Subjects | Students | Marks
 *
 * Marks columns: L1, L2 (languages) and E1_T, E1_P, E2_T, E2_P, E3_T, E3_P, A1_T, A1_P, A2_T, A2_P
 * (theory / practical of elective and additional subjects). Full marks of each cell come from the
 * student's subject in the Subjects tab, so the script validates every value on the server too.
 */

var TAB = { config: 'Config', subjects: 'Subjects', students: 'Students', marks: 'Marks' };
var SLOT_FIELD = { L1: 'Lang1', L2: 'Lang2', E1: 'Elective1', E2: 'Elective2', E3: 'Elective3', A1: 'Additional1', A2: 'Additional2' };

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Sent-Up')
    .addItem('Set / change PIN…', 'setPin').addSeparator()
    .addItem('Lock marks entry', 'lockEntry').addItem('Unlock marks entry', 'unlockEntry').addToUi();
}
function setPin() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Set PIN', 'Choose a PIN (6+ characters). Teachers type it to open the app.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pin = String(r.getResponseText()).trim();
  if (pin.length < 4) { ui.alert('PIN is too short.'); return; }
  PropertiesService.getScriptProperties().setProperty('PIN', pin);
  ui.alert('PIN saved.');
}
function lockEntry() { setConfig_('EntryLocked', 'TRUE'); SpreadsheetApp.getActive().toast('Marks entry is LOCKED'); }
function unlockEntry() { setConfig_('EntryLocked', 'FALSE'); SpreadsheetApp.getActive().toast('Marks entry is UNLOCKED'); }

function doGet() { return out_({ ok: true, message: 'Class 12 Sent-Up API is running. Open the web app instead of this link.' }); }

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var pin = PropertiesService.getScriptProperties().getProperty('PIN');
    if (!pin) return out_({ ok: false, code: 'SETUP', error: 'PIN not set yet. In the Sheet use menu Sent-Up ▸ Set / change PIN.' });
    if (String(req.pin || '') !== String(pin)) return out_({ ok: false, code: 'AUTH', error: 'Wrong PIN' });
    if (req.action === 'masters') return out_(getMasters_());
    if (req.action === 'save') return out_(saveMarks_(req));
    return out_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String((err && err.message) || err) });
  }
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- helpers ---------- */
function cell_(v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy') : v; }
function sheet_(n) { var sh = SpreadsheetApp.getActive().getSheetByName(n); if (!sh) throw new Error('Tab "' + n + '" not found in the Google Sheet'); return sh; }
function table_(n) {
  var v = sheet_(n).getDataRange().getValues();
  var headers = (v[0] || []).map(function (h) { return String(h).trim(); });
  var rows = v.slice(1).map(function (r) { var o = {}; headers.forEach(function (h, i) { if (h) o[h] = cell_(r[i]); }); return o; });
  return { headers: headers, rows: rows };
}
function config_() {
  var c = {};
  table_(TAB.config).rows.forEach(function (r) { if (r.Key !== undefined && String(r.Key).trim() !== '') c[String(r.Key).trim()] = r.Value; });
  return c;
}
function setConfig_(key, value) {
  var sh = sheet_(TAB.config), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (String(v[i][0]).trim() === key) { sh.getRange(i + 1, 2).setValue(value); return; }
  sh.appendRow([key, value]);
}

/* ---------- masters ---------- */
function getMasters_() {
  var subjects = table_(TAB.subjects).rows.filter(function (r) { return String(r.SubjectName || '').trim() !== ''; });
  var students = table_(TAB.students).rows.filter(function (r) { return String(r.RegNo || '').trim() !== ''; });
  var m = table_(TAB.marks), skip = { RegNo: 1, UpdatedAt: 1, UpdatedBy: 1 }, marks = {};
  m.rows.forEach(function (r) {
    var reg = String(r.RegNo || '').trim(); if (!reg) return;
    var o = {}; m.headers.forEach(function (h) { if (h && !skip[h]) o[h] = r[h] === undefined ? '' : r[h]; });
    marks[reg] = o;
  });
  return { ok: true, config: config_(), subjects: subjects, students: students, marks: marks };
}

/* ---------- save ---------- */
// full marks allowed for `key` (e.g. E2_P) of one student row, or 0 when not applicable
function fullFor_(key, st, subj) {
  var m = /^(L[12]|[EA][1-3])(?:_([TP]))?$/.exec(key);
  if (!m) return 0;
  var slot = m[1], part = m[2];
  var nm = String(st[SLOT_FIELD[slot]] || '').trim().toLowerCase();
  var sb = nm ? subj[nm] : null;
  if (!sb) return 0;
  if (slot.charAt(0) === 'L') return part ? 0 : sb.t + sb.p;
  if (!part) return 0;
  return part === 'P' ? sb.p : sb.t;
}

function saveMarks_(req) {
  var cfg = config_();
  if (String(cfg.EntryLocked).toUpperCase() === 'TRUE') return { ok: false, code: 'LOCKED', error: 'Marks entry is locked' };
  var rows = req.rows || [];
  if (!rows.length) return { ok: true, saved: 0 };

  var subj = {};
  table_(TAB.subjects).rows.forEach(function (r) {
    var n = String(r.SubjectName || '').trim().toLowerCase();
    if (n) subj[n] = { t: Number(r.TheoryFull) || 0, p: Number(r.PracticalFull) || 0 };
  });
  var students = {};
  table_(TAB.students).rows.forEach(function (r) { var k = String(r.RegNo || '').trim(); if (k) students[k] = r; });

  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sh = sheet_(TAB.marks);
    var data = sh.getDataRange().getValues();
    if (!data.length) data = [['RegNo']];
    var headers = data[0].map(function (h) { return String(h).trim(); });
    function addCol(k) { if (headers.indexOf(k) < 0) { headers.push(k); data[0].push(k); for (var i = 1; i < data.length; i++) data[i].push(''); } }
    rows.forEach(function (r) { Object.keys(r.values || {}).forEach(function (k) { if (/^(L[12]|[EA][1-3]_[TP]|[EA][1-3])$/.test(k)) addCol(k); }); });
    addCol('UpdatedAt'); addCol('UpdatedBy');
    var regCol = headers.indexOf('RegNo'), atCol = headers.indexOf('UpdatedAt'), byCol = headers.indexOf('UpdatedBy');

    var index = {};
    for (var i = 1; i < data.length; i++) index[String(data[i][regCol]).trim()] = i;

    var now = new Date(), saved = 0;
    rows.forEach(function (r) {
      var reg = String(r.reg || '').trim(), st = students[reg];
      if (!st) throw new Error('Unknown registration no. ' + reg);
      var idx = index[reg];
      if (idx === undefined) {
        var blank = []; for (var c = 0; c < headers.length; c++) blank.push('');
        blank[regCol] = reg; data.push(blank); idx = data.length - 1; index[reg] = idx;
      }
      Object.keys(r.values || {}).forEach(function (k) {
        var full = fullFor_(k, st, subj);
        if (!full) throw new Error(k + ' is not applicable for ' + reg + ' (check the student\'s subjects)');
        data[idx][headers.indexOf(k)] = clean_(r.values[k], full, k, reg);
      });
      data[idx][atCol] = now; data[idx][byCol] = String(req.user || '').slice(0, 60);
      saved++;
    });
    sh.getRange(1, 1, data.length, headers.length).setValues(data);
    return { ok: true, saved: saved };
  } finally {
    lock.releaseLock();
  }
}

function clean_(v, max, key, reg) {
  var s = String(v === null || v === undefined ? '' : v).trim().toUpperCase();
  if (s === '') return '';
  if (s === 'AB') return 'AB';
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error('Invalid value "' + s + '" for ' + key + ' (' + reg + ')');
  var n = Number(s);
  if (n > max) throw new Error(key + ' for ' + reg + ' cannot exceed ' + max);
  return n;
}
