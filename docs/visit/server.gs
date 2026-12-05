/**
 * Nandani Simple Visit — server (Google Apps Script + Google Sheet). Free, no card.
 *
 * SETUP (one time, 5 minutes):
 * 1. https://script.google.com  →  New project  →  delete everything  →  paste this whole file  →  Save.
 * 2. Change TEAM_KEY below to your own secret word (same word goes in the app Settings).
 * 3. Deploy → New deployment → type "Web app" → Execute as: Me → Who has access: Anyone → Deploy
 *    → Authorize (Advanced → Go to project → Allow).
 * 4. Copy the "Web app URL" (ends with /exec) and paste it in the app → Settings → Server URL.
 * A Google Sheet named "Nandani Visit Log" is created in your Drive on the first visit.
 */
var TEAM_KEY = 'nandani-2026';
var ADMIN_KEY = 'nandani-admin-2026';   // admin app → Settings → Admin key (koi bhi visit edit kar sake)

var HEAD = ['Visit ID', 'Saved at', 'Visit date', 'Applicant', 'Mobile', 'Latitude', 'Longitude', 'Accuracy (m)',
  'Village', 'Tehsil', 'District', 'Bank', 'Visit type', 'Geo source', 'Visit by', 'Google Map', 'Full data (JSON)'];

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function sheet_() {
  var ps = PropertiesService.getScriptProperties(), id = ps.getProperty('SHEET_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('Nandani Visit Log'); ps.setProperty('SHEET_ID', ss.getId());
    var sh = ss.getSheets()[0]; sh.setName('Visits'); sh.appendRow(HEAD); sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEAD.length).setFontWeight('bold').setBackground('#1b2a4a').setFontColor('#ffffff');
  }
  return ss.getSheets()[0];
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.key !== TEAM_KEY) return out_({ ok: false, error: 'Team key galat hai' });
  if (p.action === 'list') return out_({ ok: true, rows: list_() });
  return out_({ ok: true, msg: 'Nandani visit server OK', sheet: sheet_().getParent().getUrl() });
}

function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents);
    if (b.key !== TEAM_KEY) return out_({ ok: false, error: 'Team key galat hai' });
    if (b.action === 'save') return out_(save_(b.visit || {}));
    if (b.action === 'update') return out_(update_(b.visit || {}, b.by, b.akey));
    if (b.action === 'delete') return out_(delete_(b.id, b.akey));
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) { return out_({ ok: false, error: String(err) }); }
}

function save_(v) {
  if (!v.id || !v.applicant || !v.mobile) return { ok: false, error: 'Applicant, mobile required' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = sheet_();
    var found = sh.getRange('A:A').createTextFinder(v.id).matchEntireCell(true).findNext();
    if (found) return { ok: true, duplicate: true, existing: v.id };   // same visit never saved twice
    var g = v.geo || {};
    var dupId = sameCaseNear_(sh, v, g);                            // same case at same location (within 100 m)
    if (dupId) return { ok: true, duplicate: true, existing: dupId };
    sh.appendRow([v.id, new Date(), v.visitDate || '', v.applicant, "'" + v.mobile, g.lat || '', g.lng || '', g.acc || '',
      v.village || '', v.teh || '', v.dist || '', v.bank || '', v.visitType || '', g.manual ? 'Manual' : 'Auto GPS', v.visitBy || '',
      g.lat ? 'https://www.google.com/maps?q=' + g.lat + ',' + g.lng : '', JSON.stringify(v)]);
    return { ok: true };
  } finally { lock.releaseLock(); }
}

function delete_(id, akey) {
  if (!akey || akey !== ADMIN_KEY) return { ok: false, error: 'Delete sirf admin kar sakta hai (Settings me Admin key bharein)' };
  if (!id) return { ok: false, error: 'id missing' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = sheet_();
    var found = sh.getRange('A:A').createTextFinder(id).matchEntireCell(true).findNext();
    if (!found) return { ok: true, deleted: false };
    sh.deleteRow(found.getRow());
    return { ok: true, deleted: true };
  } finally { lock.releaseLock(); }
}

function update_(v, by, akey) {
  if (!v.id || !v.applicant || !v.mobile) return { ok: false, error: 'Applicant, mobile required' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = sheet_();
    var found = sh.getRange('A:A').createTextFinder(v.id).matchEntireCell(true).findNext();
    if (!found) { lock.releaseLock(); delete v._upd; return save_(v); }   // edit of a visit never saved yet
    var row = found.getRow(), old = {};
    try { old = JSON.parse(sh.getRange(row, 17).getValue()); } catch (e) { old = {}; }
    var nm = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
    var isAdmin = akey && akey === ADMIN_KEY;
    if (!isAdmin && (!nm(by) || nm(by) !== nm(old.visitBy))) return { ok: false, denied: true, error: 'Ye visit sirf submit karne wala ya admin edit kar sakta hai' };
    var g = v.geo || {}; delete v._upd;
    sh.getRange(row, 3, 1, 15).setValues([[v.visitDate || '', v.applicant, "'" + v.mobile, g.lat || '', g.lng || '', g.acc || '',
      v.village || '', v.teh || '', v.dist || '', v.bank || '', v.visitType || '', g.manual ? 'Manual' : 'Auto GPS', v.visitBy || '',
      g.lat ? 'https://www.google.com/maps?q=' + g.lat + ',' + g.lng : '', JSON.stringify(v)]]);
    return { ok: true, updated: true };
  } finally { lock.releaseLock(); }
}

function sameCaseNear_(sh, v, g) {
  var n = sh.getLastRow(); if (n < 2 || !g.lat) return null;
  var vals = sh.getRange(2, 1, n - 1, 7).getValues();
  var nm = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/g, ''); };
  for (var i = 0; i < vals.length; i++) {
    var r = vals[i];
    if (!r[5]) continue;
    var same = String(r[4]).replace(/^'/, '') === String(v.mobile) || (nm(r[3]) && nm(r[3]) === nm(v.applicant));
    if (same && distM_(+r[5], +r[6], +g.lat, +g.lng) < 100) return r[0];
  }
  return null;
}
function distM_(a1, o1, a2, o2) {
  var R = 6371000, rd = function (x) { return x * Math.PI / 180; }, dA = rd(a2 - a1), dO = rd(o2 - o1);
  var h = Math.sin(dA / 2) * Math.sin(dA / 2) + Math.cos(rd(a1)) * Math.cos(rd(a2)) * Math.sin(dO / 2) * Math.sin(dO / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function list_() {
  var sh = sheet_(), n = sh.getLastRow(); if (n < 2) return [];
  var vals = sh.getRange(2, 1, n - 1, HEAD.length).getValues(), rows = [];
  for (var i = 0; i < vals.length; i++) {
    var r = vals[i], data = {};
    try { data = JSON.parse(r[16]); } catch (e) { data = {}; }
    data.id = r[0]; data.savedAt = r[1] ? new Date(r[1]).getTime() : null; data.server = true;
    rows.push(data);
  }
  return rows;
}
