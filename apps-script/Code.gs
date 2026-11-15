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

function submit_(b) {
  var blob = Utilities.newBlob(Utilities.base64Decode(b.pdf), 'application/pdf', b.filename || 'visit.pdf');
  var file = folder_().createFile(blob);
  var xfile = null;
  if (b.xlsx) xfile = folder_().createFile(Utilities.newBlob(Utilities.base64Decode(b.xlsx), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b.xlsxName || 'report.xlsx'));
  var m = b.meta || {};
  var to = props_().getProperty('BACKOFFICE_EMAIL');
  if (to) {
    MailApp.sendEmail({
      to: to,
      subject: 'Site Visit: ' + (m.applicant || '') + ' - ' + (m.village || '') + ' (' + (m.bank || '') + ')',
      body: 'Naya site visit format aaya hai.\n\nApplicant: ' + (m.applicant || '') + '\nGaon/Jagah: ' + (m.village || '') +
        '\nBank: ' + (m.bank || '') + '\nDate: ' + (m.date || '') + '\nVisited by: ' + (m.visitBy || '') +
        (m.lat ? '\nLocation: https://www.google.com/maps?q=' + m.lat + ',' + m.lon : '') + '\n\nDrive: ' + file.getUrl(),
      attachments: xfile ? [blob, xfile.getBlob()] : [blob]
    });
  }
  try {   // simple log sheet
    var ss = props_().getProperty('LOG_SHEET_ID') ? SpreadsheetApp.openById(props_().getProperty('LOG_SHEET_ID')) : null;
    if (!ss) { ss = SpreadsheetApp.create('Site Visit Log'); props_().setProperty('LOG_SHEET_ID', ss.getId()); ss.getSheets()[0].appendRow(['Time', 'Applicant', 'Village', 'Bank', 'Date', 'Visited by', 'Lat', 'Lon', 'PDF url', 'PDF id', 'Excel id']); }
    ss.getSheets()[0].appendRow([new Date(), m.applicant, m.village, m.bank, m.date, m.visitBy, m.lat, m.lon, file.getUrl(), file.getId(), xfile ? xfile.getId() : '']);
  } catch (e2) { /* log is optional */ }
  return { ok: true, url: file.getUrl() };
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
function sheet_() { var id = props_().getProperty('LOG_SHEET_ID'); return id ? SpreadsheetApp.openById(id).getSheets()[0] : null; }
function list_(b) {
  var sh = sheet_(); if (!sh) return { ok: true, rows: [] };
  var v = sh.getDataRange().getValues(), rows = [];
  for (var i = v.length - 1; i >= 1 && rows.length < 300; i--) {
    var r = v[i];
    rows.push({ time: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), applicant: r[1], village: r[2], bank: r[3], date: String(r[4]), visitBy: r[5], lat: r[6], lon: r[7], pdfId: r[9] || '', xlsxId: r[10] || '' });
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
