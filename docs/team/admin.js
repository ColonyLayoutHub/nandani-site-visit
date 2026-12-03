import { CONFIG, db, fb, $, $$, esc, num, inr, km1, todayKey, fmtDT, fmtT, fmtD, toast, mapsLink, parseLatLng, haversine, getPos, routeKm, xlsx,
  requireUser, logout, changePassword, idToEmail, ROLES, STATUS, FORM, FLOOR_COLS, FLOOR_ROWS, plotArea } from "./core.js";

const S = { uid: null, me: null, users: {}, cases: [], trips: [], view: "dash", caseId: null, editUser: null,
  f: { q: "", status: "", eng: "" }, km: { from: todayKey().slice(0, 8) + "01", to: todayKey(), eng: "" }, todayTrips: [], open: {} };
window.S = S;
const app = $("#app");
const isAdmin = () => S.me.role === "admin";
const nameOf = u => (S.users[u] || {}).name || "—";
const field = () => Object.entries(S.users).filter(([, u]) => u.role === "field" && u.active !== false);

(async () => {
  const u = await requireUser(["admin", "office", "checker"]);
  S.uid = u.uid; S.me = u.profile;
  $("#who").innerHTML = '<span class="nm">' + esc(S.me.name) + ' · ' + esc(ROLES[S.me.role]) + '</span><br><a href="field.html">Field app</a><a id="cp">Password</a><a id="lo">Logout</a>';
  $("#lo").onclick = logout; $("#cp").onclick = changePassword;
  fb.onSnapshot(fb.collection(db, "users"), q => { S.users = {}; q.docs.forEach(d => S.users[d.id] = { id: d.id, ...d.data() }); soft(); });
  fb.onSnapshot(fb.query(fb.collection(db, "cases"), fb.orderBy("createdAt", "desc"), fb.limit(1500)), q => { S.cases = q.docs.map(d => ({ id: d.id, ...d.data() })); soft(); }, e => toast("Cases: " + e.code));
  fb.onSnapshot(fb.query(fb.collection(db, "trips"), fb.where("date", "==", todayKey())), q => { S.todayTrips = q.docs.map(d => ({ id: d.id, ...d.data() })); soft(); });
  window.addEventListener("hashchange", route); route();
})();
let typing = false;
document.addEventListener("focusin", e => { if (e.target.matches("input,textarea,select")) typing = true; });
document.addEventListener("focusout", () => { typing = false; });
function soft() { if (typing && ["new", "emp", "case"].includes(S.view)) return; render(); }

function route() {
  const h = location.hash.slice(1);
  if (h.startsWith("case-")) { S.view = "case"; S.caseId = h.slice(5); }
  else S.view = ["dash", "emp", "cases", "new", "km"].includes(h) ? h : "dash";
  render(); window.scrollTo(0, 0); if (S.view === "km") loadKm();
}
function render() {
  const tabs = [["dash", "Dashboard"], ["cases", "Cases"], ["new", "+ New Case"], ["km", "Km & TA"]]; if (isAdmin()) tabs.push(["emp", "Employees"]);
  $("#nav").innerHTML = tabs.map(t => '<a href="#' + t[0] + '" class="' + (S.view === t[0] || (S.view === "case" && t[0] === "cases") ? "on" : "") + '">' + t[1] + '</a>').join("");
  app.innerHTML = ({ dash: vDash, emp: vEmp, cases: vCases, new: vNew, km: vKm, case: vCase })[S.view]();
}

/* ================= DASHBOARD ================= */
function vDash() {
  const T = S.todayTrips, today = todayKey();
  const visitsToday = T.reduce((a, t) => a + (t.legs || []).filter(l => l.to && l.to.caseId).length, 0);
  const cnt = s => S.cases.filter(c => c.status === s).length;
  const over = S.cases.filter(c => ["assigned", "returned"].includes(c.status) && Date.now() - (c.createdAt || 0) > 864e5);
  let h = '<h1>Dashboard</h1><div class="kpis">' + [["Engineers on field today", T.filter(t => t.status === "open").length + " / " + field().length], ["Km today", km1(T.reduce((a, t) => a + num(t.totalKm), 0))], ["Visits today", visitsToday], ["Visit pending", cnt("assigned") + cnt("returned")], ["Waiting for review", cnt("visited")], ["Overdue (>24h)", over.length]].map(k => '<div class="kpi"><div class="v">' + esc(k[1]) + '</div><div class="l">' + esc(k[0]) + '</div></div>').join("") + '</div>';
  h += '<div class="card"><h3 style="margin-top:0">Today — field team live</h3><div class="tw"><table><tr><th>Engineer</th><th>Status</th><th>Started</th><th class="n">Visits</th><th class="n">Km</th><th>Last point</th></tr>' +
    field().map(([u, e]) => { const t = T.find(x => x.uid === u); const L = t ? (t.legs || []) : []; const last = L.length ? L[L.length - 1] : null;
      return '<tr><td>' + esc(e.name) + '</td><td>' + (!t ? '<span class="tag">Not started</span>' : t.status === "open" ? '<span class="pill" style="background:#2e7d32">On field</span>' : '<span class="pill" style="background:#e8772e">Day ended</span>') + '</td><td>' + esc(t ? fmtT(t.start && t.start.t) : "") + (t && t.startFromBaseKm > 1 ? ' <span class="tag">' + km1(t.startFromBaseKm) + ' km from base</span>' : '') + '</td><td class="n">' + L.filter(l => l.to && l.to.caseId).length + '</td><td class="n">' + km1(t ? t.totalKm : 0) + '</td><td>' + (last ? esc(last.to.label) + ' · ' + esc(fmtT(last.t)) + ' <a target="_blank" href="' + mapsLink(last.to) + '">map</a>' : '') + '</td></tr>'; }).join("") + '</table></div></div>';
  if (over.length) h += '<div class="card" style="padding:0"><h3 style="margin:12px">Overdue visits</h3>' + over.slice(0, 20).map(itemHtml).join("") + '</div>';
  h += '<div class="card" style="padding:0"><h3 style="margin:12px">Waiting for review</h3>' + (S.cases.filter(c => c.status === "visited").slice(0, 20).map(itemHtml).join("") || '<p class="muted" style="margin:12px">Nothing waiting.</p>') + '</div>';
  return h;
}
function itemHtml(c) { const st = STATUS[c.status] || [c.status, "#777"]; return '<a class="item" style="text-decoration:none;color:inherit" href="#case-' + esc(c.id) + '"><div class="sp"><div class="t">' + esc(c.applicant) + ' <span class="tag">' + esc(c.client) + '</span></div><div class="s">' + esc([c.leadId, c.village, c.tehsil, c.district].filter(Boolean).join(" · ")) + ' · ' + esc(nameOf(c.assignedTo)) + ' · ' + esc(fmtDT(c.createdAt)) + (c.km ? ' · ' + km1(c.km.leg) + ' km' : '') + '</div></div><span class="pill" style="background:' + st[1] + '">' + esc(st[0]) + '</span></a>'; }

/* ================= EMPLOYEES ================= */
const F = (k, l, v, o) => { o = o || {}; const inp = o.opts ? '<select data-k="' + k + '"><option value=""></option>' + o.opts.map(x => { const [val, lab] = Array.isArray(x) ? x : [x, x]; return '<option value="' + esc(val) + '"' + (String(val) === String(v) ? " selected" : "") + '>' + esc(lab) + '</option>'; }).join("") + '</select>'
  : o.area ? '<textarea data-k="' + k + '">' + esc(v) + '</textarea>' : '<input data-k="' + k + '" type="' + (o.type || "text") + '" value="' + esc(v == null ? "" : v) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.ro ? " disabled" : "") + '>';
  return '<div class="f' + (o.wide ? " wide" : "") + '"><label>' + esc(l) + '</label>' + inp + (o.hint ? '<span class="muted small">' + esc(o.hint) + '</span>' : '') + '</div>'; };
const collect = root => { const o = {}; $$("[data-k]", root).forEach(el => o[el.dataset.k] = el.type === "checkbox" ? el.checked : el.value.trim()); return o; };
function vEmp() {
  if (!isAdmin()) return '<div class="note">Admin only.</div>';
  const e = S.editUser ? S.users[S.editUser] : null; const b = (e && e.base) || {};
  let h = '<h1>Employees</h1><div class="card" id="ef"><h3 style="margin-top:0">' + (e ? "Edit " + esc(e.name) + " (" + esc(e.empId) + ")" : "Create employee ID") + '</h3><div class="grid">' +
    F("empId", "Employee ID (login)", e ? e.empId : "", { ph: "emp001", ro: !!e }) + (e ? "" : F("pw", "Password (min 6)", "", { type: "text", ph: "give to employee" })) +
    F("name", "Full name", e ? e.name : "") + F("mobile", "Mobile", e ? e.mobile : "", { type: "tel" }) + F("role", "Role", e ? e.role : "field", { opts: Object.entries(ROLES) }) +
    F("taRate", "TA rate ₹/km", e ? e.taRate : CONFIG.defaultTaRate, { type: "number" }) +
    '</div><h3>Base location (geo-tag)</h3><div class="grid">' + F("baseName", "Base name", b.name, { ph: "Mandsaur office / home" }) + F("baseLat", "Latitude", b.lat, { type: "number" }) + F("baseLng", "Longitude", b.lng, { type: "number" }) +
    '<div class="f"><label>Or paste Google Maps link / "lat, lng"</label><input id="bpaste" placeholder="https://maps.google.com/…@24.07,75.07"></div></div>' +
    '<div class="row" style="margin-top:10px"><button class="btn ghost sm" id="bhere">📍 Use this device\'s location</button>' + (b.lat ? '<a class="btn ghost sm" target="_blank" href="' + mapsLink(b) + '" style="text-decoration:none">Check on map</a>' : '') + '<span class="sp"></span>' + (e ? '<button class="btn ghost" id="ecancel">Cancel</button>' : '') + '<button class="btn g" id="esave">' + (e ? "Save changes" : "Create ID") + '</button></div>' +
    (e ? '<p class="muted small">Password reset: Firebase does not let the admin see/change another person\'s password from the website. If an employee forgets it, set them <b>Inactive</b> and create a new ID (their old cases &amp; km stay saved).</p>' : '') + '</div>';
  const list = Object.values(S.users).sort((a, b) => (a.active === false) - (b.active === false) || String(a.empId).localeCompare(b.empId));
  h += '<div class="card tw"><table><tr><th>ID</th><th>Name</th><th>Role</th><th>Mobile</th><th>Base</th><th class="n">TA ₹/km</th><th>Status</th><th></th></tr>' + list.map(u => '<tr><td>' + esc(u.empId) + '</td><td>' + esc(u.name) + '</td><td>' + esc(ROLES[u.role]) + '</td><td>' + esc(u.mobile || "") + '</td><td>' + (u.base && u.base.lat ? '<a target="_blank" href="' + mapsLink(u.base) + '">' + esc(u.base.name || "map") + '</a>' : '<span class="tag" style="background:#fdecec">not set</span>') + '</td><td class="n">' + esc(u.taRate || "") + '</td><td>' + (u.active === false ? '<span class="tag">Inactive</span>' : '<span class="tag" style="background:#e9f6ea">Active</span>') + '</td><td><button class="btn sm ghost" data-edit="' + esc(u.id) + '">Edit</button>' + (u.id !== S.uid ? ' <button class="btn sm ghost" data-act="' + esc(u.id) + '">' + (u.active === false ? "Activate" : "Deactivate") + '</button>' : '') + '</td></tr>').join("") + '</table></div>';
  return h;
}
app.addEventListener("click", async e => {
  const t = e.target;
  if (t.dataset.edit) { S.editUser = t.dataset.edit; render(); window.scrollTo(0, 0); }
  if (t.dataset.act) { const u = S.users[t.dataset.act]; if (!confirm((u.active === false ? "Activate " : "Deactivate ") + u.name + "?")) return; await fb.updateDoc(fb.doc(db, "users", u.id), { active: u.active === false }).then(() => toast("Updated")).catch(er => toast(er.code)); }
  if (t.id === "ecancel") { S.editUser = null; render(); }
  if (t.id === "bhere") { try { const p = await getPos(); $('[data-k="baseLat"]').value = p.lat; $('[data-k="baseLng"]').value = p.lng; toast("Location filled (±" + p.acc + " m)"); } catch (er) { toast(er.message); } }
  if (t.id === "esave") await saveEmp();
  if (t.id === "cnew") await createCase();
  if (t.dataset.leg) await adjustLeg(t.dataset.trip, +t.dataset.leg);
  if (t.dataset.recalc) await recalcTrip(t.dataset.recalc);
  const dayEl = t.closest("[data-day]"); if (dayEl) { S.open[dayEl.dataset.day] = !S.open[dayEl.dataset.day]; render(); }
  if (t.id === "kmGo") { S.km = { from: $("#kf").value, to: $("#kt").value, eng: $("#ke").value }; loadKm(); }
  if (t.id === "kmX") exportKm();
  if (t.dataset.cact) await caseAction(t.dataset.cact);
});
app.addEventListener("change", e => { if (e.target.id === "bpaste" || e.target.id === "ppaste") { const p = parseLatLng(e.target.value); if (!p) { toast("No coordinates found in that link"); return; } const pre = e.target.id === "bpaste" ? "base" : "prop"; $('[data-k="' + pre + 'Lat"]').value = p.lat; $('[data-k="' + pre + 'Lng"]').value = p.lng; toast("Filled " + p.lat + ", " + p.lng); } });
async function saveEmp() {
  const d = collect($("#ef")); const e = S.editUser ? S.users[S.editUser] : null;
  const base = d.baseLat && d.baseLng ? { name: d.baseName || "Base", lat: +num(d.baseLat).toFixed(6), lng: +num(d.baseLng).toFixed(6) } : null;
  const prof = { name: d.name, mobile: d.mobile, role: d.role || "field", taRate: num(d.taRate) || CONFIG.defaultTaRate, base };
  if (!d.name) { toast("Name required"); return; }
  if (e) { try { await fb.updateDoc(fb.doc(db, "users", e.id), prof); toast("Saved"); S.editUser = null; render(); } catch (er) { toast(er.code); } return; }
  const id = String(d.empId || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,}$/.test(id)) { toast("ID: at least 3 letters/numbers, no spaces"); return; }
  if (!d.pw || d.pw.length < 6) { toast("Password must be at least 6 characters"); return; }
  if (Object.values(S.users).some(u => u.empId === id)) { toast("This ID already exists"); return; }
  if (prof.role === "field" && !base) { if (!confirm("No base location set — km from base can't be counted. Create anyway?")) return; }
  $("#esave").disabled = true;
  const sec = fb.initializeApp(CONFIG.firebase, "sec" + Date.now());
  try {
    const sa = fb.getAuth(sec); const cred = await fb.createUserWithEmailAndPassword(sa, idToEmail(id), d.pw);
    await fb.setDoc(fb.doc(db, "users", cred.user.uid), { ...prof, empId: id, active: true, createdAt: Date.now(), createdBy: S.uid });
    await fb.signOut(sa);
    toast("ID created: " + id + " — share ID & password with " + d.name, 6000); render();
  } catch (er) { toast("Could not create: " + (er.code || er.message), 6000); $("#esave").disabled = false; }
  finally { fb.deleteApp(sec).catch(() => { }); }
}

/* ================= CASES ================= */
function vNew() {
  return '<h1>New Case</h1><div class="card" id="nf"><div class="grid">' + F("client", "Client / Bank", "", { opts: CONFIG.clients }) + F("leadId", "Lead / Application ID") + F("product", "Product", "", { opts: ["Home Loan", "LAP", "Construction", "Plot + Construction", "Top-up", "BT", "Other"] }) + F("branch", "Client branch") + F("visitType", "Visit type", "Fresh", { opts: ["Fresh", "Tranche", "Re-visit"] }) +
    F("assignedTo", "Assign to field engineer", "", { opts: field().map(([u, e]) => [u, e.name + (e.base && e.base.name ? " (" + e.base.name + ")" : "")]) }) + F("priority", "Priority", "Normal", { opts: ["Normal", "Urgent"] }) +
    '</div><h3>Customer</h3><div class="grid">' + F("applicant", "Applicant") + F("coApplicants", "Co-applicant(s)") + F("mobile", "Customer mobile", "", { type: "tel" }) +
    '</div><h3>Property (as per document)</h3><div class="grid">' + F("docAddress", "Address as per document", "", { area: 1, wide: 1 }) + F("village", "Village / Colony") + F("tehsil", "Tehsil") + F("district", "District") + F("propLat", "Property latitude (optional)", "", { type: "number" }) + F("propLng", "Property longitude", "", { type: "number" }) +
    '<div class="f"><label>Or paste location link</label><input id="ppaste"></div>' + F("docsProvided", "Documents provided", "", { area: 1, wide: 1 }) + F("notes", "Instructions for engineer", "", { area: 1, wide: 1 }) +
    '</div><div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn g" id="cnew">Create &amp; assign</button></div></div>';
}
async function createCase() {
  const d = collect($("#nf"));
  if (!d.client || !d.applicant) { toast("Client and applicant required"); return; }
  if (d.leadId && S.cases.some(c => (c.leadId || "").toLowerCase() === d.leadId.toLowerCase() && c.visitType === d.visitType) && !confirm("Lead ID " + d.leadId + " already exists. Create again?")) return;
  const propLoc = d.propLat && d.propLng ? { lat: num(d.propLat), lng: num(d.propLng) } : null; delete d.propLat; delete d.propLng;
  const doc = { ...d, propLoc, status: "assigned", createdAt: Date.now(), createdBy: S.uid, updatedAt: Date.now(), visit: {}, photos: [], history: [{ t: Date.now(), by: S.uid, name: S.me.name, a: "Created" + (d.assignedTo ? " & assigned to " + nameOf(d.assignedTo) : "") }] };
  try { const r = await fb.addDoc(fb.collection(db, "cases"), doc); toast("Case created"); location.hash = "case-" + r.id; } catch (er) { toast(er.code); }
}
function vCases() {
  const f = S.f; let L = S.cases;
  if (f.status) L = L.filter(c => c.status === f.status); if (f.eng) L = L.filter(c => c.assignedTo === f.eng);
  if (f.q) { const q = f.q.toLowerCase(); L = L.filter(c => [c.applicant, c.leadId, c.village, c.tehsil, c.district, c.client].join(" ").toLowerCase().includes(q)); }
  setTimeout(() => { const qi = $("#cq"); if (qi) qi.oninput = () => { S.f.q = qi.value; clearTimeout(S._t); S._t = setTimeout(() => { render(); const n = $("#cq"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); };
    const cs = $("#cs"); if (cs) cs.onchange = () => { S.f.status = cs.value; render(); }; const ce = $("#ce"); if (ce) ce.onchange = () => { S.f.eng = ce.value; render(); }; });
  return '<h1>Cases</h1><div class="card"><div class="grid"><div class="f"><label>Search</label><input id="cq" value="' + esc(f.q) + '"></div><div class="f"><label>Status</label><select id="cs"><option value="">All</option>' + Object.entries(STATUS).map(([k, v]) => '<option value="' + k + '"' + (f.status === k ? " selected" : "") + '>' + v[0] + '</option>').join("") + '</select></div><div class="f"><label>Engineer</label><select id="ce"><option value="">All</option>' + Object.values(S.users).map(u => '<option value="' + esc(u.id) + '"' + (f.eng === u.id ? " selected" : "") + '>' + esc(u.name) + '</option>').join("") + '</select></div></div></div><div class="card" style="padding:0">' + (L.map(itemHtml).join("") || '<p class="muted" style="margin:12px">No cases.</p>') + '</div>';
}
function vCase() {
  const c = S.cases.find(x => x.id === S.caseId); if (!c) return '<div class="note">Case not found. <a href="#cases">Back</a></div>';
  const v = c.visit || {}; const st = STATUS[c.status] || [c.status, "#777"];
  let h = '<div class="row"><a class="btn ghost sm" href="#cases" style="text-decoration:none">← Cases</a><span class="sp"></span><span class="pill" style="background:' + st[1] + '">' + esc(st[0]) + '</span></div><h1 style="margin-top:10px">' + esc(c.applicant) + ' <span class="tag">' + esc(c.client) + '</span></h1>';
  h += '<div class="card small"><div>' + esc([c.leadId && "Lead " + c.leadId, c.product, c.visitType, c.branch].filter(Boolean).join(" · ")) + '</div><div class="muted">Doc address: ' + esc(c.docAddress || "—") + '</div><div>Engineer: <b>' + esc(nameOf(c.assignedTo)) + '</b> · Created ' + esc(fmtDT(c.createdAt)) + '</div>' +
    (c.reached ? '<div>Reached: ' + esc(fmtDT(c.reached.t)) + ' · <a target="_blank" href="' + mapsLink(c.reached) + '">site GPS</a> (±' + esc(c.reached.acc) + ' m)' + (c.reached.offFromGivenKm > 0.5 ? ' · <b style="color:var(--red)">⚠ ' + km1(c.reached.offFromGivenKm) + ' km from given location</b>' : '') + '</div>' : '') +
    (c.km ? '<div>Km for this case: <b>' + km1(c.km.leg) + ' km</b> from ' + esc(c.km.from) + ' (' + esc(c.km.method) + ')</div>' : '') + '</div>';
  h += '<div class="card row">' + (c.status === "visited" ? '<button class="btn g" data-cact="approve">Approve</button>' : '') + (c.status !== "approved" ? '<button class="btn o" data-cact="return">Send for re-visit</button>' : '<button class="btn ghost" data-cact="reopen">Re-open</button>') +
    '<select id="reas"><option value="">Reassign to…</option>' + field().map(([u, e]) => '<option value="' + esc(u) + '">' + esc(e.name) + '</option>').join("") + '</select><button class="btn ghost sm" data-cact="reassign">Reassign</button><span class="sp"></span><button class="btn ghost sm" data-cact="json">⬇ JSON</button><button class="btn ghost sm" data-cact="xlsx">⬇ Excel</button>' + (isAdmin() ? '<button class="btn r sm" data-cact="delete">Delete</button>' : '') + '</div>';
  h += '<div class="card"><h3 style="margin-top:0">Photos (' + (c.photos || []).length + ')</h3><div class="photos">' + (c.photos || []).map(p => '<div class="ph"><a target="_blank" href="' + esc(p.url) + '"><img src="' + esc(p.url) + '" loading="lazy" alt=""></a><div>' + esc(p.cat) + ' · ' + esc(fmtT(p.t)) + '</div></div>').join("") + '</div></div>';
  FORM.forEach(sec => {
    const rows = sec.f.map(([k, l]) => [l, v[k]]).filter(r => r[1] !== "" && r[1] != null); const chks = (sec.chk || []).filter(([k]) => v[k]).map(([, l]) => l);
    if (!rows.length && !chks.length && sec.t !== "Plot") return;
    h += '<div class="card"><h3 style="margin-top:0">' + esc(sec.t) + '</h3>' + (chks.length ? '<div style="color:var(--red);font-weight:600;margin-bottom:6px">⚠ ' + esc(chks.join(", ")) + '</div>' : '') + '<table>' + rows.map(r => '<tr><td class="muted" style="width:40%">' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>').join("") + '</table>';
    if (sec.t === "Plot") { const fl = v.floors || {}; const cols = FLOOR_COLS.filter(cl => Object.values(fl[cl] || {}).some(Boolean)); if (cols.length) h += '<div class="tw"><table><tr><th></th>' + cols.map(x => '<th>' + x + '</th>').join("") + '</tr>' + FLOOR_ROWS.map(([rk, rl]) => '<tr><td class="muted">' + esc(rl) + '</td>' + cols.map(cl => '<td>' + esc((fl[cl] || {})[rk] || "") + '</td>').join("") + '</tr>').join("") + '</table></div>'; }
    h += '</div>';
  });
  if (v.visitBy) h += '<div class="card small">Visit done by <b>' + esc(v.visitBy) + '</b> on <b>' + esc(v.visitDate) + '</b></div>';
  h += '<div class="card"><h3 style="margin-top:0">History</h3>' + (c.history || []).slice().reverse().map(x => '<div class="leg"><span class="sp">' + esc(x.a) + (x.note ? ' — <i>' + esc(x.note) + '</i>' : '') + '</span><span class="muted">' + esc(x.name || nameOf(x.by)) + ' · ' + esc(fmtDT(x.t)) + '</span></div>').join("") + '</div>';
  return h;
}
const hist = (c, a, note) => { const h = (c.history || []).slice(-39); h.push({ t: Date.now(), by: S.uid, name: S.me.name, a, note: note || "" }); return h; };
async function caseAction(a) {
  const c = S.cases.find(x => x.id === S.caseId); const ref = fb.doc(db, "cases", c.id);
  try {
    if (a === "approve") await fb.updateDoc(ref, { status: "approved", approvedAt: Date.now(), approvedBy: S.uid, updatedAt: Date.now(), history: hist(c, "Approved") });
    if (a === "return") { const n = prompt("What should the engineer re-check?"); if (n == null) return; await fb.updateDoc(ref, { status: "returned", returnNote: n, updatedAt: Date.now(), history: hist(c, "Sent for re-visit", n) }); }
    if (a === "reopen") await fb.updateDoc(ref, { status: "visited", updatedAt: Date.now(), history: hist(c, "Re-opened") });
    if (a === "reassign") { const u = $("#reas").value; if (!u) { toast("Pick an engineer"); return; } await fb.updateDoc(ref, { assignedTo: u, updatedAt: Date.now(), history: hist(c, "Reassigned to " + nameOf(u)) }); }
    if (a === "delete") { if (!confirm("Delete this case for everyone?")) return; await fb.deleteDoc(ref); location.hash = "cases"; return; }
    if (a === "json") return dl(fileBase(c) + ".json", new Blob([JSON.stringify(caseExport(c), null, 2)], { type: "application/json" }));
    if (a === "xlsx") { const X = await xlsx(); const e = caseExport(c); const rows = [["Field", "Value"]]; const flat = (o, p) => Object.entries(o || {}).forEach(([k, v]) => { if (v && typeof v === "object" && !Array.isArray(v)) flat(v, p + k + "."); else rows.push([p + k, Array.isArray(v) ? v.map(x => x.cat + ": " + x.url).join("\n") : v]); }); flat(e, ""); const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), "Case"); X.writeFile(wb, fileBase(c) + ".xlsx"); return; }
    toast("Done");
  } catch (er) { toast(er.code || er.message); }
}
const fileBase = c => ((c.applicant || "Case") + " (" + (c.leadId || c.id) + ")").replace(/[^\p{L}\p{N} ()._-]/gu, "");
function caseExport(c) { const v = c.visit || {}; return { client: c.client, leadId: c.leadId, applicant: c.applicant, coApplicants: c.coApplicants, mobile: c.mobile, branch: c.branch, product: c.product, visitType: c.visitType, docAddress: c.docAddress, village: c.village, tehsil: c.tehsil, district: c.district, docsProvided: c.docsProvided, engineer: nameOf(c.assignedTo), reached: c.reached || null, km: c.km || null, visit: { ...v, plotSqft: plotArea(v.plotDims) || v.plotSqft }, photos: (c.photos || []).map(p => ({ cat: p.cat, url: p.url, time: p.t ? new Date(p.t).toISOString() : null, lat: p.lat, lng: p.lng })) }; }
function dl(name, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

/* ================= KM & TA ================= */
async function loadKm() {
  try { const q = await fb.getDocs(fb.query(fb.collection(db, "trips"), fb.where("date", ">=", S.km.from), fb.where("date", "<=", S.km.to), fb.orderBy("date", "desc")));
    S.trips = q.docs.map(d => ({ id: d.id, ...d.data() })); if (S.view === "km") render(); } catch (e) { toast("Km: " + e.code); }
}
function kmRows() { return S.trips.filter(t => !S.km.eng || t.uid === S.km.eng); }
function vKm() {
  const T = kmRows(); const by = {};
  T.forEach(t => { const e = by[t.uid] = by[t.uid] || { name: t.name || nameOf(t.uid), empId: t.empId, days: 0, visits: 0, km: 0, ta: 0 }; e.days++; e.visits += (t.legs || []).filter(l => l.to && l.to.caseId).length; e.km += num(t.totalKm); e.ta += num(t.ta); });
  let h = '<h1>Km &amp; TA</h1><div class="card"><div class="grid"><div class="f"><label>From</label><input type="date" id="kf" value="' + esc(S.km.from) + '"></div><div class="f"><label>To</label><input type="date" id="kt" value="' + esc(S.km.to) + '"></div><div class="f"><label>Engineer</label><select id="ke"><option value="">All</option>' + Object.values(S.users).map(u => '<option value="' + esc(u.id) + '"' + (S.km.eng === u.id ? " selected" : "") + '>' + esc(u.name) + '</option>').join("") + '</select></div><div class="f" style="justify-content:end"><div class="row"><button class="btn" id="kmGo">Show</button><button class="btn g" id="kmX">⬇ Monthly Excel</button></div></div></div></div>';
  h += '<div class="card tw"><h3 style="margin-top:0">Summary</h3><table><tr><th>Engineer</th><th class="n">Days</th><th class="n">Visits</th><th class="n">Km</th><th class="n">TA ₹</th><th class="n">Km / visit</th></tr>' + Object.values(by).sort((a, b) => b.km - a.km).map(e => '<tr><td>' + esc(e.name) + ' <span class="muted">' + esc(e.empId || "") + '</span></td><td class="n">' + e.days + '</td><td class="n">' + e.visits + '</td><td class="n"><b>' + km1(e.km) + '</b></td><td class="n"><b>' + inr(e.ta) + '</b></td><td class="n">' + (e.visits ? km1(e.km / e.visits) : "—") + '</td></tr>').join("") + '</table></div>';
  h += '<div class="card"><h3 style="margin-top:0">Daily trips (tap to see route)</h3>' + (T.map(t => { const open = S.open[t.id]; const approx = (t.legs || []).some(l => l.method !== "google" && l.method !== "same place");
    return '<div class="item" data-day="' + esc(t.id) + '"><div class="sp" style="pointer-events:none"><div class="t">' + esc(fmtD(t.date + "T00:00:00")) + ' · ' + esc(t.name || nameOf(t.uid)) + (t.status === "open" ? ' <span class="tag">running</span>' : '') + (approx ? ' <span class="tag" style="background:#fff6e5">has non-Google km</span>' : '') + (t.startFromBaseKm > 1 ? ' <span class="tag" style="background:#fdecec">started ' + km1(t.startFromBaseKm) + ' km from base</span>' : '') + '</div><div class="s">' + (t.legs || []).filter(l => l.to && l.to.caseId).length + ' visits · ' + esc(fmtT(t.start && t.start.t)) + '–' + esc(fmtT(t.endedAt)) + '</div></div><b>' + km1(t.totalKm) + ' km · ₹' + inr(t.ta) + '</b></div>' +
      (open ? '<div style="padding:4px 12px 12px">' + (t.legs || []).map((l, i) => '<div class="leg"><span class="muted">' + (i + 1) + '.</span><div class="sp">' + esc(l.from.label) + ' → <b style="min-width:0;text-align:left">' + esc(l.to.label) + '</b><div class="muted small">' + esc(fmtT(l.t)) + ' · ' + esc(l.method) + (l.adj ? ' · adjusted: ' + esc(l.adj.reason) + ' (was ' + km1(l.adj.was) + ')' : '') + ' · <a target="_blank" href="https://www.google.com/maps/dir/' + num(l.from.lat) + ',' + num(l.from.lng) + '/' + num(l.to.lat) + ',' + num(l.to.lng) + '">route</a></div></div><b>' + km1(l.km) + '</b>' + (isAdmin() ? '<button class="btn sm ghost" data-trip="' + esc(t.id) + '" data-leg="' + i + '">Edit</button>' : '') + '</div>').join("") + (isAdmin() && approx ? '<button class="btn sm o" style="margin-top:8px" data-recalc="' + esc(t.id) + '">Recalculate non-Google legs with Google</button>' : '') + '</div>' : '');
  }).join("") || '<p class="muted">No trips in this period.</p>') + '</div>';
  return h;
}
async function saveTrip(t, legs) { const total = +legs.reduce((a, l) => a + num(l.km), 0).toFixed(2); const rate = num(t.taRate) || num((S.users[t.uid] || {}).taRate) || CONFIG.defaultTaRate; await fb.updateDoc(fb.doc(db, "trips", t.id), { legs, totalKm: total, ta: Math.round(total * rate), updatedAt: Date.now() }); await loadKm(); }
async function adjustLeg(tid, i) {
  const t = S.trips.find(x => x.id === tid); const legs = (t.legs || []).map(l => ({ ...l })); const l = legs[i];
  const v = prompt("Correct km for: " + l.from.label + " → " + l.to.label, km1(l.km)); if (v == null) return; const r = prompt("Reason for change"); if (!r) { toast("Reason required"); return; }
  legs[i] = { ...l, km: num(v), adj: { was: l.adj ? l.adj.was : l.km, reason: r, by: S.me.name, t: Date.now() } };
  try { await saveTrip(t, legs); toast("Km updated"); } catch (e) { toast(e.code); }
}
async function recalcTrip(tid) {
  const t = S.trips.find(x => x.id === tid); const legs = (t.legs || []).map(l => ({ ...l })); let n = 0;
  for (const l of legs) { if (l.method === "google" || l.method === "same place" || l.adj) continue; const r = await routeKm(l.from, l.to); if (r.method === "google") { l.km = r.km; l.mins = r.mins; l.method = "google"; n++; } }
  if (!n) { toast("Google route not available — check Maps key"); return; }
  try { await saveTrip(t, legs); toast(n + " leg(s) recalculated"); } catch (e) { toast(e.code); }
}
async function exportKm() {
  const X = await xlsx(); const T = kmRows().slice().sort((a, b) => a.date < b.date ? -1 : 1); const by = {};
  const daily = [["Date", "Emp ID", "Engineer", "Start", "End", "Visits", "Km", "TA rate", "TA ₹", "Start from base km", "Status"]];
  const legs = [["Date", "Engineer", "#", "From", "To", "Lead ID / case", "Km", "Minutes", "Km source", "Time", "Adjusted reason"]];
  const cases = [["Date", "Engineer", "Applicant / Lead", "Km from previous point", "From", "Km source"]];
  T.forEach(t => { const nm = t.name || nameOf(t.uid); const v = (t.legs || []).filter(l => l.to && l.to.caseId).length; const e = by[t.uid] = by[t.uid] || [t.empId, nm, 0, 0, 0, 0]; e[2]++; e[3] += v; e[4] += num(t.totalKm); e[5] += num(t.ta);
    daily.push([t.date, t.empId, nm, fmtT(t.start && t.start.t), fmtT(t.endedAt), v, +km1(t.totalKm), num(t.taRate), num(t.ta), t.startFromBaseKm, t.status]);
    (t.legs || []).forEach((l, i) => { legs.push([t.date, nm, i + 1, l.from.label, l.to.label, l.to.caseId || "", +km1(l.km), l.mins || "", l.method, fmtT(l.t), l.adj ? l.adj.reason : ""]); if (l.to.caseId) cases.push([t.date, nm, l.to.label, +km1(l.km), l.from.label, l.method]); }); });
  const sum = [["Emp ID", "Engineer", "Days", "Visits", "Total km", "TA ₹"]].concat(Object.values(by).map(e => [e[0], e[1], e[2], e[3], +km1(e[4]), Math.round(e[5])]));
  const wb = X.utils.book_new(); [["Summary", sum], ["Daily", daily], ["Case-wise km", cases], ["Route legs", legs]].forEach(([n, r]) => { const ws = X.utils.aoa_to_sheet(r); ws["!cols"] = r[0].map(() => ({ wch: 18 })); X.utils.book_append_sheet(wb, ws, n); });
  X.writeFile(wb, "Nandani Km TA " + S.km.from + " to " + S.km.to + ".xlsx");
}
