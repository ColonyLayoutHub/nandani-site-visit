/**
 * Nandani Site Visit - back office receiver (Google Apps Script).
 * Deploy: Extensions > Apps Script > paste this file > Deploy > New deployment > Web app
 *         Execute as: Me   |   Who has access: Anyone
 * Then set Script properties (Project Settings > Script properties):
 *   APP_SECRET         any long random text (same text goes into the app Settings)
 *   BACKOFFICE_EMAIL   comma separated email ids that should receive every PDF
 *   ANTHROPIC_API_KEY  (optional) key for AI sketch redraw
 *   DRIVE_FOLDER_ID    (optional) Drive folder to store PDFs, else a folder "Site Visits" is created
 *   MODEL              (optional) default claude-sonnet-5-5
 */
function props_() { return PropertiesService.getScriptProperties(); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet() { return ContentService.createTextOutput('Site Visit receiver OK'); }

function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents);
    var secret = props_().getProperty('APP_SECRET');
    if (!secret || b.secret !== secret) return out_({ ok: false, error: 'Secret key galat hai' });
    if (b.action === 'ping') return out_({ ok: true });
    if (b.action === 'submit') return out_(submit_(b));
    if (b.action === 'update') return out_(update_(b));
    if (b.action === 'sketch') return out_(sketch_(b));
    if (b.action === 'list') return out_(list_(b));
    if (b.action === 'file') return out_(file_(b));
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) { return out_({ ok: false, error: String(err) }); }
}

function folder_() {
  var id = props_().getProperty('DRIVE_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  var it = DriveApp.getFoldersByName('Site Visits');
  return it.hasNext() ? it.next() : DriveApp.createFolder('Site Visits');
}

// Log sheet columns: Time, Applicant, Village, Bank, Date, Visited by, Lat, Lon, PDF url, PDF id, Excel id, CaseId, Data(JSON), Updated, Edits, Key
var HEAD_ = ['Time', 'Applicant', 'Village', 'Bank', 'Date', 'Visited by', 'Lat', 'Lon', 'PDF url', 'PDF id', 'Excel id', 'CaseId', 'Data', 'Updated', 'Edits', 'Key'];
function logSheet_() {
  var id = props_().getProperty('LOG_SHEET_ID'), ss;
  if (id) ss = SpreadsheetApp.openById(id);
  else { ss = SpreadsheetApp.create('Site Visit Log'); props_().setProperty('LOG_SHEET_ID', ss.getId()); }
  var sh = ss.getSheets()[0];
  if (sh.getLastColumn() < HEAD_.length || sh.getRange(1, 1).getValue() !== 'Time') sh.getRange(1, 1, 1, HEAD_.length).setValues([HEAD_]);
  return sh;
}
function keyOf_(m) { return [m.applicant, m.bank, m.date, m.applNo].map(function (x) { return String(x || '').trim().toLowerCase(); }).join('|'); }
function pdfBlob_(b) { return Utilities.newBlob(Utilities.base64Decode(b.pdf), 'application/pdf', b.filename || 'visit.pdf'); }
function xlsxBlob_(b) { return b.xlsx ? Utilities.newBlob(Utilities.base64Decode(b.xlsx), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b.xlsxName || 'report.xlsx') : null; }
function findRow_(sh, caseId) {
  var n = sh.getLastRow(); if (n < 2) return 0;
  var v = sh.getRange(2, 12, n - 1, 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === String(caseId)) return i + 2;
  return 0;
}

// Pehli baar submit: files Drive mein, sheet mein entry. Koi mail nahi.
function submit_(b) {
  if (!b.caseId) return { ok: false, error: 'caseId nahi mila (app update karo)' };
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var sh = logSheet_(), m = b.meta || {};
    var row = findRow_(sh, b.caseId);
    if (row) return { ok: false, code: 'EXISTS', error: 'Ye case pehle hi submit ho chuka hai - badlav ke liye History se Edit karo' };
    var key = keyOf_(m), n = sh.getLastRow();
    if (n >= 2) { var ks = sh.getRange(2, 16, n - 1, 1).getValues(); for (var i = 0; i < ks.length; i++) if (ks[i][0] && ks[i][0] === key) return { ok: false, code: 'DUP', error: 'Is applicant ka isi date ka case pehle se submit hai - badlav ke liye us visit ko History se Edit karo' }; }
    var file = folder_().createFile(pdfBlob_(b)), xb = xlsxBlob_(b), xfile = xb ? folder_().createFile(xb) : null;
    sh.appendRow([new Date(), m.applicant, m.villageOrGali || m.village, m.bank, m.date, m.visitBy, m.lat, m.lon, file.getUrl(), file.getId(), xfile ? xfile.getId() : '', b.caseId, JSON.stringify(b.data || {}).slice(0, 49000), '', 0, key]);
    return { ok: true, url: file.getUrl() };
  } finally { lock.releaseLock(); }
}

function flat_(o, pre, out) {
  out = out || {};
  if (o && typeof o === 'object') { for (var k in o) { if (k.charAt(0) === '_') continue; flat_(o[k], pre ? pre + '.' + k : k, out); } }
  else out[pre] = (o === undefined || o === null) ? '' : String(o);
  return out;
}
function diff_(oldD, newD) {
  var a = flat_(oldD, '', {}), c = flat_(newD, '', {}), keys = {}, out = [], k;
  for (k in a) keys[k] = 1; for (k in c) keys[k] = 1;
  for (k in keys) { if (k === 'caseId' || k === 'aiSketch') continue; var x = a[k] || '', y = c[k] || ''; if (x !== y) out.push('- ' + k + ':  pehle = "' + x.slice(0, 200) + '"  ->  ab = "' + y.slice(0, 200) + '"'); }
  return out;
}

// Edit: files replace, sheet update, aur mail (pehle kya tha / kya badla)
function update_(b) {
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var sh = logSheet_(), row = findRow_(sh, b.caseId), m = b.meta || {};
    if (!row) return { ok: false, error: 'Ye case server par nahi mila' };
    var r = sh.getRange(row, 1, 1, HEAD_.length).getValues()[0];
    var oldD = {}; try { oldD = JSON.parse(r[12] || '{}'); } catch (e) { oldD = {}; }
    var ch = diff_(oldD, b.data || {});
    try { if (r[9]) DriveApp.getFileById(r[9]).setTrashed(true); } catch (e1) { }
    try { if (r[10]) DriveApp.getFileById(r[10]).setTrashed(true); } catch (e2) { }
    var file = folder_().createFile(pdfBlob_(b)), xb = xlsxBlob_(b), xfile = xb ? folder_().createFile(xb) : null;
    var edits = (Number(r[14]) || 0) + 1, now = new Date(), key = keyOf_(m);
    sh.getRange(row, 2, 1, 7).setValues([[m.applicant, m.villageOrGali || m.village, m.bank, m.date, m.visitBy || r[5], m.lat, m.lon]]);
    sh.getRange(row, 9, 1, 3).setValues([[file.getUrl(), file.getId(), xfile ? xfile.getId() : '']]);
    sh.getRange(row, 13, 1, 4).setValues([[JSON.stringify(b.data || {}).slice(0, 49000), now, edits, key]]);
    var to = props_().getProperty('BACKOFFICE_EMAIL');
    if (to) MailApp.sendEmail({
      to: to,
      subject: 'Site Visit EDIT #' + edits + ': ' + (m.applicant || '') + ' - ' + (m.villageOrGali || m.village || '') + ' (' + (m.bank || '') + ')',
      body: 'Is site visit mein badlav kiya gaya hai.\n\nApplicant: ' + (m.applicant || '') + '\nBank: ' + (m.bank || '') + '\nEdit kisne kiya: ' + (m.visitBy || '') +
        '\nKab: ' + Utilities.formatDate(now, 'Asia/Kolkata', 'dd-MM-yyyy HH:mm') + '\nEdit number: ' + edits +
        '\n\nKYA BADLA (pehle -> ab):\n' + (ch.length ? ch.join('\n') : '(koi form field nahi badli - sirf PDF/Excel dobara bani)') + '\n\nNayi PDF: ' + file.getUrl()
    });
    return { ok: true, url: file.getUrl(), changes: ch.length };
  } finally { lock.releaseLock(); }
}

var PROMPT_ = 'You read a hand-drawn site sketch of a property (photo of a paper) made by a property valuer in India and return a clean machine-readable plan.\n' +
'RULES:\n' +
'1. Read the compass drawn on the paper (letters N/E/S/W, sometimes rotated or mirrored). Re-orient everything so that NORTH IS UP and EAST IS RIGHT. Never trust the paper orientation.\n' +
'2. Use feet. Coordinate system: origin = north-west corner of the plot, x grows towards EAST, y grows towards SOUTH.\n' +
'3. plot.width_ft = east-west length, plot.depth_ft = north-south length. If the plot is not a rectangle give plot.polygon as [[x,y],...] clockwise from NW corner and plot.edge_labels (one label per edge, same order) when the paper shows different side lengths. For a rectangle with different opposite sides you may give plot.side_labels {N,E,S,W}.\n' +
'4. blocks = every drawn sub-area inside the plot (rooms, hall, shed, parking, open area, stairs, toilet...) as rectangles {label,x,y,w,h,note}. Use the dimensions written on the paper; when the paper is not to scale, keep proportions sensible and make blocks tile the plot without overlap. label = short text as written (R, Hall, Kitchen, Tin shed, open, Parking...). note = size text like "26 x 14" if written.\n' +
'5. road = [{side:"N|E|S|W", text:"e.g. Road 12 ft RCC"}] for each road/rasta drawn. neighbours = {N,E,S,W} text of adjoining plots/houses/land as written (names, plot numbers). Leave a side out if unknown.\n' +
'6. notes = up to 3 short lines worth showing under the sketch (areas written on the paper, e.g. "Plot area 40x26 = 1040 sq.ft").\n' +
'7. Never invent numbers that are not on the paper; if unsure leave the field out. Return ONLY one JSON object, no prose, no markdown fences.\n' +
'Schema: {"plot":{"width_ft":number,"depth_ft":number,"polygon":[[x,y]],"edge_labels":[string],"side_labels":{"N":string,"E":string,"S":string,"W":string}},"road":[{"side":string,"text":string}],"neighbours":{"N":string,"E":string,"S":string,"W":string},"blocks":[{"label":string,"x":number,"y":number,"w":number,"h":number,"note":string}],"notes":[string]}';

function sketch_(b) {
  var key = props_().getProperty('ANTHROPIC_API_KEY');
  if (!key) return { ok: false, error: 'AI key set nahi hai' };
  var model = props_().getProperty('MODEL') || 'claude-sonnet-5-5';
  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', muteHttpExceptions: true, contentType: 'application/json',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({
      model: model, max_tokens: 3000, system: PROMPT_,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b.image } },
        { type: 'text', text: 'Extra info typed by the visitor (may help, paper wins on conflict): ' + JSON.stringify(b.context || {}) + '\nReturn the JSON now.' }
      ] }]
    })
  });
  var code = res.getResponseCode(), txt = res.getContentText();
  if (code !== 200) return { ok: false, error: 'AI error ' + code + ': ' + txt.slice(0, 160) };
  var j = JSON.parse(txt), t = (j.content && j.content[0] && j.content[0].text) || '';
  var s = t.indexOf('{'), e = t.lastIndexOf('}');
  if (s < 0 || e < 0) return { ok: false, error: 'AI ne JSON nahi diya' };
  try { return { ok: true, sketch: JSON.parse(t.slice(s, e + 1)) }; } catch (err) { return { ok: false, error: 'AI JSON padh nahi paya' }; }
}

// ---- back office page: list of visits and file download ----
function list_(b) {
  var sh = logSheet_(); var v = sh.getDataRange().getValues(), rows = [];
  for (var i = v.length - 1; i >= 1 && rows.length < 300; i--) {
    var r = v[i];
    rows.push({ time: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), applicant: r[1], village: r[2], bank: r[3], date: String(r[4]), visitBy: r[5], lat: r[6], lon: r[7], pdfId: r[9] || '', xlsxId: r[10] || '', caseId: r[11] || '', edits: Number(r[14]) || 0, updated: r[13] instanceof Date ? r[13].toISOString() : '' });
  }
  return { ok: true, rows: rows };
}
function file_(b) {
  var f = DriveApp.getFileById(b.id), ok = false, ps = f.getParents();
  var fid = folder_().getId();
  while (ps.hasNext()) if (ps.next().getId() === fid) ok = true;
  if (!ok) return { ok: false, error: 'file allowed nahi' };
  return { ok: true, name: f.getName(), mime: f.getMimeType(), data: Utilities.base64Encode(f.getBlob().getBytes()) };
}
