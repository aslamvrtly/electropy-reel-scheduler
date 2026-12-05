/**
 * Electropy reel scheduler <-> Google Sheet bridge (free).
 * Paste into the sheet: Extensions -> Apps Script, replace everything with this file, Save.
 * Then Project Settings -> Script properties -> add  TOKEN = <a long random password>.
 * Deploy -> New deployment -> type "Web app" -> Execute as: Me, Who has access: Anyone -> Deploy.
 * Copy the web app URL into the GitHub secret SHEET_WEBAPP_URL, and the same TOKEN into SHEET_TOKEN.
 *
 * The first row must hold the headers: Date, Topic, Post Time, Status (any order, any case).
 * Reads the first sheet tab unless a tab name is set in script property SHEET_NAME.
 */
function sheet_() {
  var name = PropertiesService.getScriptProperties().getProperty('SHEET_NAME');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return name ? ss.getSheetByName(name) : ss.getSheets()[0];
}
function cols_(sh) {
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var map = { headers: head };
  head.forEach(function (h, i) {
    var k = String(h).toLowerCase().replace(/[^a-z]/g, '');
    if (map.status === undefined && k.indexOf('status') >= 0) map.status = i;
    else if (map.post_time === undefined && k.indexOf('time') >= 0) map.post_time = i;      // "Post Time", "Posting time (IST)"
    else if (map.date === undefined && (k.indexOf('date') >= 0 || k === 'day')) map.date = i;
    else if (map.topic === undefined && (k.indexOf('topic') >= 0 || k.indexOf('title') >= 0)) map.topic = i;
  });
  return map;
}
function ok_(e, body) {
  var t = PropertiesService.getScriptProperties().getProperty('TOKEN');
  var given = (body && body.token) || (e && e.parameter && e.parameter.token);
  return t && given === t;
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fmt_(v, kind) {
  if (v instanceof Date) {
    var tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    return Utilities.formatDate(v, tz, kind === 'time' ? 'HH:mm' : 'yyyy-MM-dd');
  }
  return String(v);
}
function doGet(e) {
  if (!ok_(e)) return out_({ ok: false, error: 'bad token' });
  var sh = sheet_(), c = cols_(sh), n = sh.getLastRow();
  if (c.date === undefined || c.topic === undefined || c.status === undefined)
    return out_({ ok: false, error: 'need Date, Topic and Status headers', headers: c.headers });
  var vals = n > 1 ? sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues() : [];
  var rows = vals.map(function (r, i) {
    return { row: i + 2, date: fmt_(r[c.date], 'date'), topic: String(r[c.topic]),
             post_time: c.post_time === undefined ? '' : fmt_(r[c.post_time], 'time'), status: String(r[c.status]) };
  });
  return out_({ ok: true, headers: c.headers, rows: rows });
}
function doPost(e) {
  var body = JSON.parse(e.postData.contents);
  if (!ok_(e, body)) return out_({ ok: false, error: 'bad token' });
  if (body.action !== 'status') return out_({ ok: false, error: 'unknown action' });
  var sh = sheet_(), c = cols_(sh);
  var row = parseInt(body.row, 10);
  if (!(row >= 2) || row > sh.getLastRow()) return out_({ ok: false, error: 'bad row' });
  sh.getRange(row, c.status + 1).setValue(String(body.status).slice(0, 200));
  return out_({ ok: true });
}
