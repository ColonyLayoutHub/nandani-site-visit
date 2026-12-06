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
var ADMIN_KEY = 'nandani-admin-2026';   // admin app → Settings → Admin key (lets admin edit any visit)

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
  if (p.key !== TEAM_KEY) return out_({ ok: false, error: 'Wrong team key' });
  if (p.action === 'time') return out_({ ok: true, now: Date.now(), date: istDate_(0) });
  if (p.action === 'list') return out_({ ok: true, rows: list_() });
  return out_({ ok: true, msg: 'Nandani visit server OK', sheet: sheet_().getParent().getUrl() });
}

function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents);
    if (b.key !== TEAM_KEY) return out_({ ok: false, error: 'Wrong team key' });
    if (b.action === 'login') return out_(login_(b.uid, b.pw));
    if (b.action === 'chpw') return out_(chpw_(b.uid, b.pw, b.npw));
    if (b.action === 'kmList') return out_(kmList_(b));
    if (b.action === 'kmSave') return out_(kmSave_(b));
    if (b.action === 'kmDel') return out_(kmDel_(b));
    if (b.action === 'users') return out_(users_(b.akey));
    if (b.action === 'userSave') return out_(userSave_(b.user || {}, b.akey));
    if (b.action === 'userDel') return out_(userDel_(b.uid, b.akey));
    if ((b.action === 'save' || b.action === 'update') && !auth_(b)) return out_({ ok: false, authfail: true, error: 'Please log in again' });
    if (b.action === 'save') { var sv = b.visit || {}; if (b.akey !== ADMIN_KEY) sv.visitDate = clampDate_(sv.visitDate); return out_(save_(sv)); }
    if (b.action === 'update') return out_(update_(b.visit || {}, b.by, b.akey));
    if (b.action === 'delete') return out_(delete_(b.id, b.akey));
    if (b.action === 'ai') return out_(ai_(b));
    if (b.action === 'renameBy') return out_(renameBy_(b.map || {}, b.akey));
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) { return out_({ ok: false, error: String(err) }); }
}

function istDate_(daysAgo) { return Utilities.formatDate(new Date(Date.now() - (daysAgo || 0) * 864e5), 'Asia/Kolkata', 'yyyy-MM-dd'); }
// employee visit date = server date (phone clock not trusted); offline-synced entries may be up to 2 days old
function clampDate_(d) { d = String(d || ''); var t = istDate_(0), m = istDate_(2); return (/^\d{4}-\d{2}-\d{2}$/.test(d) && d <= t && d >= m) ? d : t; }

function save_(v) {
  if (!v.id || !v.applicant || !v.mobile) return { ok: false, error: 'Applicant and mobile are required' };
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
  if (!akey || akey !== ADMIN_KEY) return { ok: false, error: 'Only admin can delete (enter the Admin key in Settings)' };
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
  if (!v.id || !v.applicant || !v.mobile) return { ok: false, error: 'Applicant and mobile are required' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = sheet_();
    var found = sh.getRange('A:A').createTextFinder(v.id).matchEntireCell(true).findNext();
    if (!found) { lock.releaseLock(); delete v._upd; return save_(v); }   // edit of a visit never saved yet
    var row = found.getRow(), old = {};
    try { old = JSON.parse(sh.getRange(row, 17).getValue()); } catch (e) { old = {}; }
    var nm = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
    var isAdmin = akey && akey === ADMIN_KEY;
    if (!isAdmin) v.visitDate = old.visitDate || v.visitDate;   // employee date lock
    if (!isAdmin && (!nm(by) || nm(by) !== nm(old.visitBy))) return { ok: false, denied: true, error: 'Only the person who submitted this visit, or admin, can edit it' };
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


/* ===== employee accounts (Users sheet) ===== */
var UHEAD = ['ID', 'Name', 'Salt', 'Password hash', 'Base place', 'Base lat', 'Base lng', 'Rate per km', 'Active', 'Created'];
var SECRET = ADMIN_KEY + '|tok-v1';
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join(''); }
function hash_(salt, pw) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pw, Utilities.Charset.UTF_8)); }
function tok_(uid, hash) { return hex_(Utilities.computeHmacSha256Signature(String(uid).toLowerCase() + ':' + hash, SECRET)); }
function usersSheet_() {
  var ss = sheet_().getParent(), sh = ss.getSheetByName('Users');
  if (!sh) { sh = ss.insertSheet('Users'); sh.appendRow(UHEAD); sh.setFrozenRows(1); sh.getRange(1, 1, 1, UHEAD.length).setFontWeight('bold').setBackground('#1b2a4a').setFontColor('#ffffff'); }
  return sh;
}
function userFind_(uid) {
  var sh = usersSheet_(), n = sh.getLastRow(); if (n < 2) return null;
  var vals = sh.getRange(2, 1, n - 1, UHEAD.length).getValues(), k = String(uid || '').trim().toLowerCase();
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0]).trim().toLowerCase() === k) return { row: i + 2, v: vals[i] };
  return null;
}
function userObj_(r) { return { uid: String(r[0]), name: r[1], baseName: r[4], baseLat: r[5] === '' ? '' : +r[5], baseLng: r[6] === '' ? '' : +r[6], rate: +r[7] || 3, active: r[8] !== 'N' }; }
function hasUsers_() { return usersSheet_().getLastRow() > 1; }
function auth_(b) {
  if (!hasUsers_()) return true;                       // no accounts created yet
  if (b.akey && b.akey === ADMIN_KEY) return true;
  var u = userFind_(b.uid); if (!u || u.v[8] === 'N') return false;
  return !!b.token && b.token === tok_(u.v[0], u.v[3]);
}
function login_(uid, pw) {
  var u = userFind_(uid);
  if (!u || u.v[8] === 'N' || hash_(u.v[2], String(pw || '')) !== u.v[3]) return { ok: false, error: 'Wrong ID or password' };
  return { ok: true, user: userObj_(u.v), token: tok_(u.v[0], u.v[3]) };
}
function users_(akey) {
  if (akey !== ADMIN_KEY) return { ok: false, error: 'Wrong Admin key (enter the Admin key in Settings)' };
  var sh = usersSheet_(), n = sh.getLastRow(), out = [];
  if (n > 1) { var vals = sh.getRange(2, 1, n - 1, UHEAD.length).getValues(); for (var i = 0; i < vals.length; i++) out.push(userObj_(vals[i])); }
  return { ok: true, users: out };
}
function userSave_(u, akey) {
  if (akey !== ADMIN_KEY) return { ok: false, error: 'Wrong Admin key' };
  var uid = String(u.uid || '').trim(); if (!uid || !u.name) return { ok: false, error: 'ID and name are required' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var f = userFind_(uid), sh = usersSheet_(), row;
    var lat = u.baseLat === '' || u.baseLat == null ? '' : +u.baseLat, lng = u.baseLng === '' || u.baseLng == null ? '' : +u.baseLng;
    if (f) {
      var salt = f.v[2], hash = f.v[3];
      if (u.pw) { salt = Utilities.getUuid(); hash = hash_(salt, String(u.pw)); }
      row = [f.v[0], u.name, salt, hash, u.baseName || '', lat, lng, +u.rate || 3, u.active === false ? 'N' : 'Y', f.v[9]];
      sh.getRange(f.row, 1, 1, UHEAD.length).setValues([row]);
    } else {
      if (!u.pw) return { ok: false, error: 'A password is required for a new employee' };
      var s2 = Utilities.getUuid();
      sh.appendRow([uid, u.name, s2, hash_(s2, String(u.pw)), u.baseName || '', lat, lng, +u.rate || 3, u.active === false ? 'N' : 'Y', new Date()]);
    }
    return { ok: true };
  } finally { lock.releaseLock(); }
}
function userDel_(uid, akey) {
  if (akey !== ADMIN_KEY) return { ok: false, error: 'Wrong Admin key' };
  var f = userFind_(uid); if (!f) return { ok: true };
  usersSheet_().deleteRow(f.row); return { ok: true };
}

/* one-off admin tool: merge duplicate "Visit by" spellings. Old values are saved in sheet "Backup_VisitBy". */
function renameBy_(map, akey) {
  if (akey !== ADMIN_KEY) return { ok: false, error: 'Wrong Admin key' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = sheet_(), n = sh.getLastRow(); if (n < 2) return { ok: true, changed: 0 };
    var vals = sh.getRange(2, 1, n - 1, 17).getValues(), colO = [], colQ = [], bk = [], changed = 0;
    for (var i = 0; i < vals.length; i++) {
      var r = vals[i], o = String(r[14]), q = r[16];
      if (Object.prototype.hasOwnProperty.call(map, o) && map[o] !== o) {
        bk.push([r[0], o, map[o], new Date()]);
        try { var d = JSON.parse(q); d.visitBy = map[o]; q = JSON.stringify(d); } catch (e) { }
        o = map[o]; changed++;
      }
      colO.push([o]); colQ.push([q]);
    }
    if (changed) {
      sh.getRange(2, 15, colO.length, 1).setValues(colO);
      sh.getRange(2, 17, colQ.length, 1).setValues(colQ);
      var ss = sh.getParent(), b = ss.getSheetByName('Backup_VisitBy');
      if (!b) { b = ss.insertSheet('Backup_VisitBy'); b.appendRow(['Visit ID', 'Old visit by', 'New visit by', 'Changed at']); }
      b.getRange(b.getLastRow() + 1, 1, bk.length, 4).setValues(bk);
    }
    return { ok: true, changed: changed };
  } finally { lock.releaseLock(); }
}

function chpw_(uid, oldpw, newpw) {
  var u = userFind_(uid);
  if (!u || u.v[8] === 'N' || hash_(u.v[2], String(oldpw || '')) !== u.v[3]) return { ok: false, error: 'Wrong current password' };
  if (String(newpw || '').length < 4) return { ok: false, error: 'New password must be at least 4 characters' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var salt = Utilities.getUuid(), hash = hash_(salt, String(newpw));
    usersSheet_().getRange(u.row, 3, 1, 2).setValues([[salt, hash]]);
    return { ok: true, token: tok_(u.v[0], hash) };
  } finally { lock.releaseLock(); }
}

/* ===== frozen day-wise km (sheet "KM"): a completed day is calculated once and then never changes ===== */
var KMHEAD = ['Key', 'ID', 'Name', 'Date', 'Rows (JSON)', 'Total km', 'Saved at'];
function kmSheet_() {
  var ss = sheet_().getParent(), sh = ss.getSheetByName('KM');
  if (!sh) { sh = ss.insertSheet('KM'); sh.appendRow(KMHEAD); sh.setFrozenRows(1); sh.getRange(1, 1, 1, KMHEAD.length).setFontWeight('bold').setBackground('#1b2a4a').setFontColor('#ffffff'); }
  return sh;
}
function ymd_(x) { return x instanceof Date ? Utilities.formatDate(x, 'Asia/Kolkata', 'yyyy-MM-dd') : String(x).slice(0, 10); }
function isAdmin_(b) { return !!b.akey && b.akey === ADMIN_KEY; }
function kmList_(b) {
  if (!auth_(b)) return { ok: false, authfail: true, error: 'Please log in again' };
  var sh = kmSheet_(), n = sh.getLastRow(), out = [], mo = String(b.mo || ''), me = String(b.uid || '').toLowerCase();
  if (n > 1) {
    var v = sh.getRange(2, 1, n - 1, KMHEAD.length).getValues();
    for (var i = 0; i < v.length; i++) {
      var d = ymd_(v[i][3]); if (d.indexOf(mo) !== 0) continue;
      if (!isAdmin_(b) && String(v[i][1]).toLowerCase() !== me) continue;
      var rows = []; try { rows = JSON.parse(v[i][4]); } catch (e) { }
      out.push({ uid: String(v[i][1]), date: d, rows: rows, total: +v[i][5] });
    }
  }
  return { ok: true, days: out };
}
function kmSave_(b) {
  if (!auth_(b)) return { ok: false, authfail: true, error: 'Please log in again' };
  var days = b.days || [], today = istDate_(0), me = String(b.uid || '').toLowerCase(), adm = isAdmin_(b);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = kmSheet_(), n = sh.getLastRow(), have = {};
    if (n > 1) { var k = sh.getRange(2, 1, n - 1, 1).getValues(); for (var i = 0; i < k.length; i++) have[k[i][0]] = true; }
    var add = [];
    for (var j = 0; j < days.length; j++) {
      var d = days[j], uid = String(d.uid || '').toLowerCase(), date = String(d.date || '');
      if (!uid || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= today) continue;   // only completed days
      if (!adm && uid !== me) continue;
      var key = uid + '|' + date; if (have[key]) continue; have[key] = true;
      add.push([key, d.uid, d.name || '', "'" + date, JSON.stringify(d.rows || []), +d.total || 0, new Date()]);
    }
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, KMHEAD.length).setValues(add);
    return { ok: true, saved: add.length };
  } finally { lock.releaseLock(); }
}
function kmDel_(b) {
  if (!isAdmin_(b)) return { ok: false, error: 'Wrong Admin key' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = kmSheet_(), n = sh.getLastRow(), mo = String(b.mo || ''), uid = String(b.uid || '').toLowerCase(), del = 0;
    if (n < 2 || !mo) return { ok: true, deleted: 0 };
    var v = sh.getRange(2, 1, n - 1, KMHEAD.length).getValues();
    for (var i = v.length - 1; i >= 0; i--) {
      if (ymd_(v[i][3]).indexOf(mo) === 0 && (!uid || String(v[i][1]).toLowerCase() === uid)) { sh.deleteRow(i + 2); del++; }
    }
    return { ok: true, deleted: del };
  } finally { lock.releaseLock(); }
}


/* ===== AI (Google Gemini, free tier) =====
 * One-time: Project Settings (gear) → Script properties → Add: GEMINI_KEY = <key from https://aistudio.google.com/apikey>
 * The key stays here on the server; the app never sees it. Optional property GEMINI_MODEL overrides the model. */
var AI_DAILY_CAP = 400;
function ai_(b) {
  if (!auth_(b)) return { ok: false, authfail: true, error: 'Please log in again' };
  var ps = PropertiesService.getScriptProperties(), key = ps.getProperty('GEMINI_KEY');
  if (!key) return { ok: false, error: 'AI is not set up yet (admin: add GEMINI_KEY in Script properties)' };
  var cache = CacheService.getScriptCache(), ck = 'AI_' + istDate_(0), n = +(cache.get(ck) || 0);
  if (n >= AI_DAILY_CAP) return { ok: false, error: 'Daily AI limit reached — try tomorrow' };
  cache.put(ck, String(n + 1), 86400);
  var parts, cfgGen = {};
  if (b.task === 'bill') {
    if (!b.img || String(b.img).length > 4000000) return { ok: false, error: 'Photo missing or too large' };
    parts = [{ text: 'This is a photo of an Indian (Madhya Pradesh) electricity bill. Read it and return JSON with exactly these keys: ' +
      '"customerNo" (the main consumer number: Service Connection No / SC No / Consumer No / K No / IVRS No — pick the one printed as the primary consumer number), ' +
      '"meterNo" (the meter number), "name" (consumer name). Use an empty string for anything not clearly visible. Never guess. Return only JSON.' },
      { inline_data: { mime_type: b.mime || 'image/jpeg', data: b.img } }];
    cfgGen = { responseMimeType: 'application/json', temperature: 0 };
  } else if (b.task === 'remark') {
    var d = String(b.data || '').slice(0, 5000), tx = String(b.text || '').slice(0, 3000).trim();
    if (tx) parts = [{ text: 'Correct the grammar, spelling and wording of this site-visit remark written by a field engineer. ' +
      'Keep the same language as written: Hindi stays Hindi (Devanagari), English stays English, mixed Hindi-English stays mixed. ' +
      'Keep the meaning and facts exactly; do not add or remove any fact. Keep it short and formal. If it has numbered points keep the numbering. ' +
      'Plain text only, no markdown, no explanation.\n\nTEXT:\n' + tx }];
    else if (!d) return { ok: false, error: 'No details to write remarks from' };
    else parts = [{ text: 'You help a property valuation field engineer in India write the "Remarks of visitor" for a site visit report. ' +
      'Use ONLY the facts below; never invent or assume anything that is not listed. Write 5 to 6 short numbered points in simple formal English, one line each ' +
      '(property type and construction/floors, road and locality, boundaries, risks if any, general observation). Skip a point if there are no facts for it. ' +
      'No heading, no markdown, no bold. Plain text, each point like "1. ...".\n\nFACTS:\n' + d }];
    cfgGen = { temperature: 0.3 };
  } else return { ok: false, error: 'unknown AI task' };
  var model = ps.getProperty('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
  try {
    var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, muteHttpExceptions: true,
      payload: JSON.stringify({ contents: [{ parts: parts }], generationConfig: cfgGen }) });
    var code = r.getResponseCode(), j = JSON.parse(r.getContentText());
    if (code === 429) return { ok: false, error: 'AI is busy (free limit) — try again in a minute' };
    if (code !== 200) return { ok: false, error: 'AI error ' + code + ': ' + String((j.error && j.error.message) || '').slice(0, 150) };
    var t = (((j.candidates || [])[0] || {}).content || {}).parts; t = t && t.map(function (x) { return x.text || ''; }).join('');
    if (!t) return { ok: false, error: 'AI returned nothing — try again' };
    if (b.task === 'bill') { var o = {}; try { o = JSON.parse(t); } catch (e) { return { ok: false, error: 'Could not read the bill clearly' }; } return { ok: true, bill: { customerNo: String(o.customerNo || '').trim(), meterNo: String(o.meterNo || '').trim(), name: String(o.name || '').trim() } }; }
    return { ok: true, text: t.replace(/\*\*/g, '').trim() };
  } catch (err) { return { ok: false, error: 'AI call failed: ' + String(err).slice(0, 120) }; }
}
