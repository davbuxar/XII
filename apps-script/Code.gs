/**
 * Sent-Up Marks Register – Google Apps Script backend
 * --------------------------------------------------
 * Bound to the Google Sheet that holds the tabs:
 *   Config | Subjects | Students | Marks
 * The web app (GitHub Pages) calls this script with a PIN; the script reads the masters
 * and reads/writes the Marks tab. Nothing is public without the PIN.
 *
 * Setup: see README.md  (Extensions ▸ Apps Script ▸ paste this file ▸ Deploy ▸ Web app)
 */

var TAB = { config: 'Config', subjects: 'Subjects', students: 'Students', marks: 'Marks' };

/* ---------- menu inside the Sheet (set PIN, lock / unlock entry) ---------- */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Sent-Up')
    .addItem('Set / change PIN…', 'setPin')
    .addSeparator()
    .addItem('Lock marks entry', 'lockEntry')
    .addItem('Unlock marks entry', 'unlockEntry')
    .addToUi();
}

function setPin() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Set PIN', 'Choose a PIN (6+ characters). Teachers must type it to open the app.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pin = String(r.getResponseText()).trim();
  if (pin.length < 4) { ui.alert('PIN is too short.'); return; }
  PropertiesService.getScriptProperties().setProperty('PIN', pin);
  ui.alert('PIN saved.');
}
function lockEntry() { setConfig_('EntryLocked', 'TRUE'); SpreadsheetApp.getActive().toast('Marks entry is LOCKED'); }
function unlockEntry() { setConfig_('EntryLocked', 'FALSE'); SpreadsheetApp.getActive().toast('Marks entry is UNLOCKED'); }

/* ---------- web app entry points ---------- */
function doGet() {
  return out_({ ok: true, message: 'Sent-Up Marks API is running. Open the web app instead of this link.' });
}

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

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- helpers ---------- */
function cell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy');
  return v;
}

function sheet_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error('Tab "' + name + '" not found in the Google Sheet');
  return sh;
}

// reads a tab whose first row is the header row -> {headers, rows:[{header:value}]}
function table_(name) {
  var v = sheet_(name).getDataRange().getValues();
  var headers = (v[0] || []).map(function (h) { return String(h).trim(); });
  var rows = v.slice(1).map(function (r) {
    var o = {};
    headers.forEach(function (h, i) { if (h) o[h] = cell_(r[i]); });
    return o;
  });
  return { headers: headers, rows: rows };
}

function config_() {
  var cfg = {};
  table_(TAB.config).rows.forEach(function (r) {
    if (r.Key !== undefined && String(r.Key).trim() !== '') cfg[String(r.Key).trim()] = r.Value;
  });
  return cfg;
}

function setConfig_(key, value) {
  var sh = sheet_(TAB.config);
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][0]).trim() === key) { sh.getRange(i + 1, 2).setValue(value); return; }
  }
  sh.appendRow([key, value]);
}

/* ---------- action: masters ---------- */
function getMasters_() {
  var cfg = config_();
  var subjects = table_(TAB.subjects).rows.filter(function (r) { return String(r.Key || '').trim() !== ''; });
  var students = table_(TAB.students).rows.filter(function (r) { return String(r.RegNo || '').trim() !== ''; });

  var m = table_(TAB.marks);
  var skip = { RegNo: 1, UpdatedAt: 1, UpdatedBy: 1 };
  var marks = {};
  m.rows.forEach(function (r) {
    var reg = String(r.RegNo || '').trim();
    if (!reg) return;
    var o = {};
    m.headers.forEach(function (h) { if (h && !skip[h]) o[h] = r[h] === undefined ? '' : r[h]; });
    marks[reg] = o;
  });
  // Dates inside Config (if any) are already converted by cell_()
  return { ok: true, config: cfg, subjects: subjects, students: students, marks: marks };
}

/* ---------- action: save ---------- */
function saveMarks_(req) {
  var cfg = config_();
  if (String(cfg.EntryLocked).toUpperCase() === 'TRUE') return { ok: false, code: 'LOCKED', error: 'Marks entry is locked' };

  var rows = req.rows || [];
  if (!rows.length) return { ok: true, saved: 0 };

  // full marks per column key, and the list of valid students
  var full = {};
  table_(TAB.subjects).rows.forEach(function (r) { if (String(r.Key || '').trim()) full[String(r.Key).trim()] = Number(r.FullMarks) || 0; });
  var valid = {};
  table_(TAB.students).rows.forEach(function (r) { if (String(r.RegNo || '').trim()) valid[String(r.RegNo).trim()] = true; });

  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sh = sheet_(TAB.marks);
    var data = sh.getDataRange().getValues();
    if (!data.length) data = [['RegNo']];
    var headers = data[0].map(function (h) { return String(h).trim(); });

    // make sure every needed column exists
    var need = {};
    rows.forEach(function (r) { Object.keys(r.values || {}).forEach(function (k) { if (full.hasOwnProperty(k)) need[k] = 1; }); });
    Object.keys(need).forEach(function (k) {
      if (headers.indexOf(k) < 0) { headers.push(k); data[0].push(k); for (var i = 1; i < data.length; i++) data[i].push(''); }
    });
    ['UpdatedAt', 'UpdatedBy'].forEach(function (k) {
      if (headers.indexOf(k) < 0) { headers.push(k); data[0].push(k); for (var i = 1; i < data.length; i++) data[i].push(''); }
    });
    var regCol = headers.indexOf('RegNo');
    var atCol = headers.indexOf('UpdatedAt');
    var byCol = headers.indexOf('UpdatedBy');

    var index = {};
    for (var i = 1; i < data.length; i++) index[String(data[i][regCol]).trim()] = i;

    var now = new Date();
    var saved = 0;
    rows.forEach(function (r) {
      var reg = String(r.reg || '').trim();
      if (!valid[reg]) throw new Error('Unknown registration no. ' + reg);
      var idx = index[reg];
      if (idx === undefined) {
        var blank = []; for (var c = 0; c < headers.length; c++) blank.push('');
        blank[regCol] = reg;
        data.push(blank); idx = data.length - 1; index[reg] = idx;
      }
      Object.keys(r.values || {}).forEach(function (k) {
        if (!full.hasOwnProperty(k)) return;
        data[idx][headers.indexOf(k)] = clean_(r.values[k], full[k], k, reg);
      });
      data[idx][atCol] = now;
      data[idx][byCol] = String(req.user || '').slice(0, 60);
      saved++;
    });

    sh.getRange(1, 1, data.length, headers.length).setValues(data);
    return { ok: true, saved: saved };
  } finally {
    lock.releaseLock();
  }
}

// '' -> '', 'AB' -> 'AB', numbers validated against full marks
function clean_(v, max, key, reg) {
  var s = String(v === null || v === undefined ? '' : v).trim().toUpperCase();
  if (s === '') return '';
  if (s === 'AB') return 'AB';
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error('Invalid value "' + s + '" for ' + key + ' (' + reg + ')');
  var n = Number(s);
  if (n > max) throw new Error(key + ' for ' + reg + ' cannot exceed ' + max);
  return n;
}
