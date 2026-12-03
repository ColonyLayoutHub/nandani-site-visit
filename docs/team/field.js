import { CONFIG, db, storage, fb, $, $$, esc, num, inr, km1, todayKey, fmtDT, fmtT, fmtD, toast, mapsLink, haversine, getPos, routeKm, stampPhoto,
  requireUser, logout, changePassword, FORM, FLOOR_COLS, FLOOR_ROWS, PHOTO_CATS, STATUS, plotArea } from "./core.js";

const S = { uid: null, me: null, cases: [], trip: null, trips: [], view: "today", caseId: null, busy: false, dirty: false };
window.S = S;
const app = $("#app");
const tripId = d => S.uid + "_" + (d || todayKey());
const taRate = () => num(S.me.taRate) || CONFIG.defaultTaRate;
const baseP = () => S.me.base && S.me.base.lat ? { label: "Base: " + (S.me.base.name || "Base"), lat: S.me.base.lat, lng: S.me.base.lng } : null;

(async () => {
  const u = await requireUser(["field", "admin", "office", "checker"]);
  S.uid = u.uid; S.me = u.profile;
  $("#who").innerHTML = '<span class="nm">' + esc(S.me.name) + ' · ' + esc(S.me.empId) + '</span><br><a id="cp">Password</a><a id="lo">Logout</a>';
  $("#lo").onclick = logout; $("#cp").onclick = changePassword;
  fb.onSnapshot(fb.doc(db, "users", S.uid), s => { if (s.exists()) { S.me = s.data(); if (S.me.active === false) logout(); } });
  fb.onSnapshot(fb.query(fb.collection(db, "cases"), fb.where("assignedTo", "==", S.uid)), q => {
    S.cases = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!S.dirty) render();
  }, e => toast("Cases: " + e.code));
  fb.onSnapshot(fb.doc(db, "trips", tripId()), s => { S.trip = s.exists() ? { id: s.id, ...s.data() } : null; if (!S.dirty) render(); });
  window.addEventListener("hashchange", route); route();
})();

function route() {
  const h = location.hash.slice(1);
  if (h.startsWith("case-")) { S.view = "case"; S.caseId = h.slice(5); }
  else { S.view = ["today", "cases", "history"].includes(h) ? h : "today"; S.caseId = null; }
  S.dirty = false; render(); window.scrollTo(0, 0);
  if (S.view === "history") loadHistory();
}
function render() {
  const pend = S.cases.filter(c => ["assigned", "returned"].includes(c.status)).length;
  $("#nav").innerHTML = [["today", "Today"], ["cases", "My Cases" + (pend ? " (" + pend + ")" : "")], ["history", "Km History"]]
    .map(t => '<a href="#' + t[0] + '" class="' + ((S.view === t[0] || (S.view === "case" && t[0] === "cases")) ? "on" : "") + '">' + t[1] + '</a>').join("");
  app.innerHTML = ({ today: vToday, cases: vCases, history: vHistory, case: vCase })[S.view]();
  if (S.view === "case") bindCase();
}

/* ================= TODAY / KM ================= */
function vToday() {
  const t = S.trip, b = baseP();
  let h = '';
  if (!b) h += '<div class="note err">Admin ne aapki <b>base location</b> set nahi ki hai. Start Day par aapki abhi ki location ko start maana jayega.</div>';
  h += '<div class="day"><div class="row"><div><div class="muted small">' + esc(fmtD(Date.now())) + '</div><div class="v">' + km1(t ? t.totalKm : 0) + ' km</div><div class="muted small">TA ₹' + inr(t ? t.ta : 0) + ' @ ₹' + taRate() + '/km · ' + (t ? (t.legs || []).filter(l => l.to && l.to.caseId).length : 0) + ' visits</div></div><span class="sp"></span><span class="pill" style="background:' + (!t ? "#6b7690" : t.status === "open" ? "#2e7d32" : "#e8772e") + '">' + (!t ? "Not started" : t.status === "open" ? "Day running" : "Day ended") + '</span></div></div>';
  if (!t) h += '<button class="btn g big" id="startDay">▶ Start Day' + (b ? ' (from ' + esc(S.me.base.name || "base") + ')' : '') + '</button>';
  const pending = S.cases.filter(c => ["assigned", "returned"].includes(c.status));
  if (t && t.status === "open") {
    h += '<h2>Pending visits</h2>' + (pending.length ? '<div class="card" style="padding:0">' + pending.map(c => {
      const reachedToday = c.reached && todayKey(c.reached.t) === todayKey();
      return '<div class="item"><div class="sp" onclick="location.hash=\'case-' + esc(c.id) + '\'"><div class="t">' + esc(c.applicant) + ' <span class="tag">' + esc(c.client) + '</span></div><div class="s">' + esc([c.village, c.tehsil, c.district].filter(Boolean).join(", ")) + '</div></div>' +
        (reachedToday ? '<span class="pill" style="background:#2e7d32">Reached ' + esc(fmtT(c.reached.t)) + '</span>' : '<button class="btn o sm" data-reach="' + esc(c.id) + '">📍 Reached</button>') + '</div>';
    }).join("") + '</div>' : '<div class="card muted">No pending cases.</div>');
    h += '<button class="btn big" id="endDay" style="margin-top:6px">🏠 Return to base · End day</button>';
  }
  if (t && t.status === "closed") h += '<button class="btn ghost big" id="reopen">↺ Re-open day (one more visit)</button>';
  if (t) h += '<h2>Route today</h2><div class="card">' + legsHtml(t) + '</div>';
  return h;
}
export function legsHtml(t) {
  const L = t.legs || [];
  if (!L.length) return '<div class="muted">Started ' + esc(fmtT(t.start && t.start.t)) + ' — no movement yet.</div>';
  return L.map((l, i) => '<div class="leg"><span class="muted">' + (i + 1) + '.</span><div class="sp"><div>' + esc(l.from.label) + ' → <b style="min-width:0">' + esc(l.to.label) + '</b></div><div class="muted small">' + esc(fmtT(l.t)) + (l.mins ? ' · ' + l.mins + ' min' : '') + ' · ' + esc(l.method) + (l.adj ? ' · adjusted' : '') + '</div></div><b>' + km1(l.km) + ' km</b></div>').join("") +
    '<div class="leg"><div class="sp"><b style="text-align:left">Total</b></div><b>' + km1(t.totalKm) + ' km</b></div>';
}
app.addEventListener("click", async e => {
  const r = e.target.closest("[data-reach]"); if (r) { await reach(r.dataset.reach); return; }
  if (e.target.id === "startDay") await startDay();
  if (e.target.id === "endDay") await endDay();
  if (e.target.id === "reopen") await reopenDay();
});
function lock(on, msg) { S.busy = on; $$("button").forEach(b => b.disabled = on); if (msg) toast(msg, 20000); }
async function startDay(silent) {
  if (S.trip) return S.trip;
  lock(true, "Getting GPS…");
  try {
    const p = await getPos(); const b = baseP();
    const doc = { uid: S.uid, empId: S.me.empId, name: S.me.name, date: todayKey(), status: "open", base: b, start: p, startFromBaseKm: b ? +haversine(b, p).toFixed(2) : null, legs: [], totalKm: 0, ta: 0, taRate: taRate(), createdAt: Date.now(), updatedAt: Date.now() };
    await fb.setDoc(fb.doc(db, "trips", tripId()), doc);
    S.trip = { id: tripId(), ...doc };
    toast(doc.startFromBaseKm > 1 ? "Day started — note: you are " + km1(doc.startFromBaseKm) + " km away from base" : "Day started ✓", 4000);
    return S.trip;
  } catch (e) { toast(e.message, 5000); return null; } finally { lock(false); render(); }
}
function lastPoint(t) { const L = t.legs || []; if (L.length) return L[L.length - 1].to; return baseP() || { label: "Start point", lat: t.start.lat, lng: t.start.lng }; }
async function addLeg(to, pos) {
  const t = S.trip; const from = lastPoint(t);
  const r = await routeKm(from, to);
  const leg = { from: { label: from.label, lat: from.lat, lng: from.lng, caseId: from.caseId || null }, to, km: r.km, mins: r.mins, method: r.method, t: Date.now(), acc: pos ? pos.acc : null };
  const legs = (t.legs || []).concat([leg]); const total = +legs.reduce((a, l) => a + num(l.km), 0).toFixed(2);
  await fb.updateDoc(fb.doc(db, "trips", t.id), { legs, totalKm: total, ta: Math.round(total * taRate()), taRate: taRate(), updatedAt: Date.now() });
  S.trip = { ...t, legs, totalKm: total };
  return leg;
}
async function reach(caseId) {
  if (S.busy) return;
  const c = S.cases.find(x => x.id === caseId); if (!c) return;
  if (c.reached && todayKey(c.reached.t) === todayKey()) { location.hash = "case-" + caseId; return; }
  let t = S.trip || await startDay(true); if (!t) return;
  if (t.status === "closed") { toast("Day already ended — tap Re-open day first", 4000); return; }
  lock(true, "Getting GPS & road km…");
  try {
    const p = await getPos();
    const leg = await addLeg({ label: (c.applicant || "Case") + (c.leadId ? " (" + c.leadId + ")" : ""), lat: p.lat, lng: p.lng, caseId: c.id }, p);
    const off = c.propLoc && c.propLoc.lat ? +haversine(c.propLoc, p).toFixed(2) : null;
    await fb.updateDoc(fb.doc(db, "cases", c.id), { reached: { ...p, offFromGivenKm: off }, km: { leg: leg.km, method: leg.method, from: leg.from.label, date: todayKey() }, updatedAt: Date.now(), history: hist(c, "Reached site (" + km1(leg.km) + " km from " + leg.from.label + ")") });
    toast("Reached ✓ " + km1(leg.km) + " km from " + leg.from.label + (off > 0.5 ? " — ⚠ " + km1(off) + " km away from given location" : ""), 5000);
    location.hash = "case-" + c.id;
  } catch (e) { toast(e.message, 5000); } finally { lock(false); render(); }
}
async function endDay() {
  if (S.busy || !S.trip) return;
  lock(true, "Getting GPS & road km to base…");
  try {
    const p = await getPos(); const b = baseP();
    const to = b ? { ...b, label: b.label } : { label: "End point", lat: p.lat, lng: p.lng };
    await addLeg({ label: to.label, lat: to.lat, lng: to.lng, caseId: null, end: true }, p);
    await fb.updateDoc(fb.doc(db, "trips", S.trip.id), { status: "closed", end: p, endFromBaseKm: b ? +haversine(b, p).toFixed(2) : null, endedAt: Date.now() });
    toast("Day ended ✓ Total " + km1(S.trip.totalKm) + " km", 5000);
  } catch (e) { toast(e.message, 5000); } finally { lock(false); render(); }
}
async function reopenDay() {
  const t = S.trip; if (!t) return;
  const legs = (t.legs || []).slice(); if (legs.length && legs[legs.length - 1].to.end) legs.pop();
  const total = +legs.reduce((a, l) => a + num(l.km), 0).toFixed(2);
  try { await fb.updateDoc(fb.doc(db, "trips", t.id), { legs, totalKm: total, ta: Math.round(total * taRate()), status: "open", endedAt: null, updatedAt: Date.now() }); toast("Day re-opened"); } catch (e) { toast(e.code); }
}
function hist(c, a) { const h = (c.history || []).slice(-39); h.push({ t: Date.now(), by: S.uid, name: S.me.name, a }); return h; }

/* ================= CASES ================= */
function vCases() {
  const grp = [["Pending", c => ["assigned", "returned"].includes(c.status)], ["Submitted", c => c.status === "visited"], ["Approved", c => c.status === "approved"]];
  return '<h1>My Cases</h1>' + grp.map(([t, fn]) => { const L = S.cases.filter(fn); return L.length ? '<h2>' + t + ' (' + L.length + ')</h2><div class="card" style="padding:0">' + L.map(itemHtml).join("") + '</div>' : ""; }).join("") || '<div class="card muted">No cases assigned yet.</div>';
}
function itemHtml(c) { const st = STATUS[c.status] || [c.status, "#777"]; return '<a class="item" style="text-decoration:none;color:inherit" href="#case-' + esc(c.id) + '"><div class="sp"><div class="t">' + esc(c.applicant) + ' <span class="tag">' + esc(c.client) + '</span></div><div class="s">' + esc([c.leadId, c.village, c.tehsil].filter(Boolean).join(" · ")) + (c.km ? ' · ' + km1(c.km.leg) + ' km' : '') + '</div></div><span class="pill" style="background:' + st[1] + '">' + esc(st[0]) + '</span></a>'; }

function fInput(key, label, type, val, ro) {
  const d = ro ? " disabled" : "";
  let inp;
  if (Array.isArray(type)) inp = '<select data-k="' + key + '"' + d + '><option value=""></option>' + type.map(o => '<option' + (o === val ? " selected" : "") + '>' + esc(o) + '</option>').join("") + '</select>';
  else if (type === "area") inp = '<textarea data-k="' + key + '"' + d + '>' + esc(val) + '</textarea>';
  else inp = '<input data-k="' + key + '"' + d + ' type="' + (type === "num" ? "number" : type === "tel" ? "tel" : "text") + '"' + (type === "num" ? ' inputmode="decimal" step="any"' : '') + ' value="' + esc(val == null ? "" : val) + '">';
  return '<div class="f' + (type === "area" ? " wide" : "") + '"><label>' + esc(label) + '</label>' + inp + '</div>';
}
function vCase() {
  const c = S.cases.find(x => x.id === S.caseId);
  if (!c) return '<div class="note">Case not found. <a href="#cases">Back</a></div>';
  const v = c.visit || {}, ro = c.status === "approved" || c.status === "visited" && !S.editSubmitted;
  const reachedToday = c.reached && todayKey(c.reached.t) === todayKey();
  let h = '<div class="row"><a class="btn ghost sm" href="#cases">← Back</a><span class="sp"></span><span class="pill" style="background:' + (STATUS[c.status] || [0, "#777"])[1] + '">' + esc((STATUS[c.status] || [c.status])[0]) + '</span></div>';
  h += '<h1 style="margin-top:10px">' + esc(c.applicant) + '</h1><div class="card small">' +
    '<div><b>' + esc(c.client) + '</b>' + (c.leadId ? ' · Lead ' + esc(c.leadId) : '') + (c.coApplicants ? ' · Co-app: ' + esc(c.coApplicants) : '') + '</div>' +
    '<div class="muted">Doc address: ' + esc(c.docAddress || "—") + '</div>' +
    (c.mobile ? '<div>Customer: <a href="tel:' + esc(c.mobile) + '">' + esc(c.mobile) + '</a></div>' : '') +
    (c.propLoc && c.propLoc.lat ? '<div><a target="_blank" href="' + mapsLink(c.propLoc) + '">📍 Navigate to given location</a></div>' : '') +
    (c.notes ? '<div class="note" style="margin:8px 0 0">' + esc(c.notes) + '</div>' : '') + (c.returnNote && c.status === "returned" ? '<div class="note err" style="margin:8px 0 0"><b>Re-visit:</b> ' + esc(c.returnNote) + '</div>' : '') + '</div>';
  if (!ro && !reachedToday) h += '<button class="btn o big" data-reach="' + esc(c.id) + '" style="margin-bottom:12px">📍 I have reached site (GPS + km)</button>';
  if (c.reached) h += '<div class="note ok">Reached ' + esc(fmtDT(c.reached.t)) + ' · ' + km1(c.km && c.km.leg) + ' km from ' + esc(c.km && c.km.from) + ' · <a target="_blank" href="' + mapsLink(c.reached) + '">map</a>' + (c.reached.offFromGivenKm > 0.5 ? ' · ⚠ ' + km1(c.reached.offFromGivenKm) + ' km from given location' : '') + '</div>';
  h += '<div id="vf">';
  // photos first
  h += '<div class="card"><h3 style="margin-top:0">Photos (GPS + time stamped)</h3>' + (!ro ? '<div class="row"><select id="pcat">' + PHOTO_CATS.map(x => '<option>' + esc(x) + '</option>').join("") + '</select><label class="btn o">📷 Camera<input type="file" accept="image/*" capture="environment" style="display:none" data-up></label><label class="btn ghost">🖼 Gallery<input type="file" accept="image/*" multiple style="display:none" data-up></label></div><div class="muted small" id="upst" style="margin-top:6px"></div>' : '') +
    '<div class="photos" style="margin-top:10px">' + (c.photos || []).map((p, i) => '<div class="ph"><a href="' + esc(p.url) + '" target="_blank"><img src="' + esc(p.url) + '" loading="lazy" alt=""></a><div>' + esc(p.cat) + '</div></div>').join("") + '</div>' +
    '<div class="muted small" style="margin-top:6px">Needed: ' + ["External", "Approach road", "Selfie at site", "Kitchen", "Rooms", "Toilet"].map(x => ((c.photos || []).some(p => p.cat === x) ? "✅ " : "⬜ ") + x).join(" · ") + '</div></div>';
  FORM.forEach(sec => {
    h += '<div class="card"><h3 style="margin-top:0">' + esc(sec.t) + '</h3>';
    if (sec.chk) h += '<div class="grid">' + sec.chk.map(([k, l]) => '<label class="chk"><input type="checkbox" data-k="' + k + '"' + (v[k] ? " checked" : "") + (ro ? " disabled" : "") + '> ' + esc(l) + '</label>').join("") + '</div>';
    h += '<div class="grid">' + sec.f.map(([k, l, t]) => fInput(k, l, t, k === "visitType" ? (v[k] || c.visitType) : v[k], ro || k === "plotSqft")).join("") + '</div>';
    if (sec.t === "Plot") {
      const fl = v.floors || {};
      h += '<h3>Floor-wise details</h3><div class="tw"><table class="fl"><tr><th></th>' + FLOOR_COLS.map(x => '<th>' + x + '</th>').join("") + '</tr>' + FLOOR_ROWS.map(([rk, rl]) => '<tr><th>' + esc(rl) + '</th>' + FLOOR_COLS.map(cl => '<td><input data-k="floors.' + cl + '.' + rk + '" value="' + esc((fl[cl] || {})[rk] || "") + '"' + (ro ? " disabled" : "") + (rk === "bua" ? ' placeholder="20x30"' : rk === "struct" ? ' placeholder="RCC/Tin"' : '') + '></td>').join("") + '</tr>').join("") + '</table></div>';
    }
    h += '</div>';
  });
  h += '<div class="card small muted">Visit done by: <b>' + esc(S.me.name) + '</b> · Date: <b>' + esc(fmtD(v.visitDate || Date.now())) + '</b> · Bank: <b>' + esc(c.client) + '</b></div></div>';
  if (!ro) h += '<div class="card row sticky"><span class="muted small" id="dm"></span><span class="sp"></span><button class="btn ghost" id="saveV">Save</button><button class="btn g" id="subV">Submit visit</button></div>';
  return h;
}
function collect() {
  const o = {};
  $$("#vf [data-k]").forEach(el => {
    let val = el.type === "checkbox" ? el.checked : el.value;
    const p = el.dataset.k.split("."); let x = o; for (let i = 0; i < p.length - 1; i++) { x[p[i]] = x[p[i]] || {}; x = x[p[i]]; } x[p[p.length - 1]] = val;
  });
  o.plotSqft = plotArea(o.plotDims) || "";
  return o;
}
function bindCase() {
  const vf = $("#vf"); if (!vf) return;
  vf.addEventListener("input", e => { S.dirty = true; const dm = $("#dm"); if (dm) dm.textContent = "Unsaved changes"; if (e.target.dataset.k === "plotDims") { const a = plotArea(e.target.value); const o = $('[data-k="plotSqft"]'); if (o) o.value = a || ""; } });
  vf.addEventListener("change", async e => { if (e.target.hasAttribute("data-up")) { await upload(e.target); } else S.dirty = true; });
  const sv = $("#saveV"), sb = $("#subV");
  if (sv) sv.onclick = () => saveVisit(false);
  if (sb) sb.onclick = () => saveVisit(true);
}
async function saveVisit(submit) {
  const c = S.cases.find(x => x.id === S.caseId); const v = { ...collect(), visitBy: S.me.name, visitByUid: S.uid, visitDate: (c.visit && c.visit.visitDate) || todayKey() };
  if (submit) {
    const miss = [];
    if (!c.reached) miss.push("'Reached site' GPS");
    if ((c.photos || []).length < 3) miss.push("at least 3 photos");
    if (!v.plotDims) miss.push("plot size");
    if (!v.propType) miss.push("type of property");
    if (!v.bE || !v.bW || !v.bN || !v.bS) miss.push("all 4 boundaries");
    if (miss.length) { toast("Please complete: " + miss.join(", "), 5000); return; }
  }
  const upd = { visit: v, updatedAt: Date.now() };
  if (submit) { upd.status = "visited"; upd.submittedAt = Date.now(); upd.history = hist(c, "Visit submitted"); }
  try { await fb.updateDoc(fb.doc(db, "cases", c.id), upd); S.dirty = false; toast(submit ? "Visit submitted to office ✓" : "Saved ✓"); if (submit) location.hash = "today"; else render(); }
  catch (e) { toast("Could not save: " + e.code, 5000); }
}
async function upload(inp) {
  const files = [...inp.files]; inp.value = ""; if (!files.length) return;
  const c = S.cases.find(x => x.id === S.caseId); const cat = $("#pcat").value; const st = $("#upst");
  let p = null; try { st.textContent = "Getting GPS…"; p = await getPos(15000); } catch (e) { toast("No GPS — photo will be stamped without location", 3000); }
  const keep = S.dirty ? collect() : null;
  for (let i = 0; i < files.length; i++) {
    st.textContent = "Uploading " + (i + 1) + " / " + files.length + "…";
    try {
      const lines = [CONFIG.company + " · " + (c.applicant || "") + (c.leadId ? " (" + c.leadId + ")" : ""), new Date().toLocaleString("en-IN") + (p ? " · " + p.lat + ", " + p.lng + " ±" + p.acc + "m" : " · GPS not available"), "By " + S.me.name + " · " + cat];
      const blob = await stampPhoto(files[i], lines);
      const path = "photos/" + c.id + "/" + Date.now() + "_" + i + ".jpg";
      const r = fb.ref(storage, path); await fb.uploadBytes(r, blob, { contentType: "image/jpeg" });
      const url = await fb.getDownloadURL(r);
      await fb.updateDoc(fb.doc(db, "cases", c.id), { photos: fb.arrayUnion({ url, path, cat, t: Date.now(), lat: p ? p.lat : null, lng: p ? p.lng : null }), updatedAt: Date.now() });
    } catch (e) { toast("Upload failed: " + (e.code || e.message), 5000); }
  }
  st.textContent = "";
  if (keep) { // restore unsaved typing after re-render
    setTimeout(() => { const flat = (o, pre) => Object.entries(o).forEach(([k, val]) => { const key = pre ? pre + "." + k : k; if (val && typeof val === "object") flat(val, key); else { const el = $('#vf [data-k="' + key + '"]'); if (el) { if (el.type === "checkbox") el.checked = !!val; else el.value = val; } } }); flat(keep, ""); S.dirty = true; }, 300);
  }
  S.dirty = false; render();
}

/* ================= HISTORY ================= */
async function loadHistory() {
  try { const q = await fb.getDocs(fb.query(fb.collection(db, "trips"), fb.where("uid", "==", S.uid))); S.trips = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.date < a.date ? -1 : 1).slice(0, 62); render(); }
  catch (e) { toast("History: " + e.code); }
}
function vHistory() {
  const m = todayKey().slice(0, 7); const mon = S.trips.filter(t => t.date.startsWith(m));
  const tk = mon.reduce((a, t) => a + num(t.totalKm), 0), ta = mon.reduce((a, t) => a + num(t.ta), 0);
  return '<h1>Km History</h1><div class="kpis"><div class="kpi"><div class="v">' + km1(tk) + '</div><div class="l">km this month</div></div><div class="kpi"><div class="v">₹' + inr(ta) + '</div><div class="l">TA this month</div></div><div class="kpi"><div class="v">' + mon.length + '</div><div class="l">working days</div></div></div>' +
    '<div class="card tw"><table><tr><th>Date</th><th class="n">Visits</th><th class="n">Km</th><th class="n">TA ₹</th></tr>' + (S.trips.map(t => '<tr><td>' + esc(fmtD(t.date + "T00:00:00")) + (t.status === "open" ? ' <span class="tag">running</span>' : '') + '</td><td class="n">' + (t.legs || []).filter(l => l.to && l.to.caseId).length + '</td><td class="n">' + km1(t.totalKm) + '</td><td class="n">' + inr(t.ta) + '</td></tr>').join("") || '<tr><td colspan="4" class="muted">No trips yet.</td></tr>') + '</table></div>';
}
