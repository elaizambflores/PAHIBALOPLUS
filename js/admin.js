import { auth, db } from "./firebase-config.js";
import { addDoc, setDoc, deleteDoc, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { BUILDINGS as STARTER } from "./campus-data.js";
import { logActivity } from "./activity.js";
import { toast } from "./toast.js";
import { enableZoom } from "./mapzoom.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, doc, getDoc, getDocs, updateDoc, query, where, orderBy, limit, getCountFromServer }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const col = (n) => collection(db, n);

let me = null, myRole = "", people = [], nominated = new Set(), userTab = "student";
const canEdit = () => ["admin", "main_admin", "moderator"].includes(myRole);   // who can edit the campus map

// Only admins stay on this page
onAuthStateChanged(auth, async (u) => {
  if (!u || me) return;
  let role = "student";
  try { role = (await getDoc(doc(db, "users", u.uid))).data()?.role; } catch {}
  if (!["admin", "moderator", "main_admin"].includes(role)) { location.href = "index.html"; return; }
  me = u; myRole = role;
  $("map-section").hidden = !canEdit();
  $("admin-main").hidden = false;
  loadStats();
  loadUsers();
  if (canEdit()) startEditor();
  startLog();
  startNominations();
});

/* ---------- Statistics ---------- */
async function loadStats() {
  const n = (q) => getCountFromServer(q).then(s => s.data().count).catch(() => "–");
  const [users, admins, reports, active, memos, published, pending, flags] = await Promise.all([
    n(col("users")), n(query(col("users"), where("role", "in", ["admin", "moderator", "main_admin"]))),
    n(col("reports")), n(query(col("reports"), where("status", "==", "active"))),
    n(col("memos")),
    n(query(col("corner"), where("status", "==", "approved"))),
    n(query(col("corner"), where("status", "==", "pending"))),
    n(col("corner_reports"))
  ]);
  const cards = [
    ["Registered users", users], ["Admins and moderators", admins],
    ["Lost & Found reports", reports], ["Still active", active],
    ["Memos published", memos],
    ["Corner posts live", published], ["Posts awaiting review", pending], ["Open reports on posts", flags]
  ];
  $("stats").innerHTML = cards.map(([label, v]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(label)}</span></div>`).join("");
}

/* ---------- Users ---------- */
async function loadUsers() {
  try {
    const snap = await getDocs(query(col("users"), orderBy("createdAt", "desc"), limit(200)));
    people = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderUsers();
  } catch {
    $("users").innerHTML = `<tr><td colspan="5">Couldn’t load users. Check that the Firestore rules are published.</td></tr>`;
  }
}
function renderUsers() {
  const q = $("u-q").value.trim().toLowerCase();
  const tabOf = (p) => p.role === "main_admin" ? "admin" : p.role, cnt = {};
  people.forEach(p => cnt[tabOf(p)] = (cnt[tabOf(p)] || 0) + 1);
  document.querySelectorAll("#user-tabs button").forEach(b => {
    b.textContent = ({ student: "Users", moderator: "Moderators", admin: "Admins" })[b.dataset.tab] + ` (${cnt[b.dataset.tab] || 0})`;
    b.setAttribute("aria-selected", String(b.dataset.tab === userTab));
  });
  const list = people.filter(p => tabOf(p) === userTab && (!q || (p.name + " " + p.email + " " + (p.studentId || "")).toLowerCase().includes(q)));
  $("users").innerHTML = list.length ? list.map(p => {
    const joined = p.createdAt?.toDate ? p.createdAt.toDate().toLocaleDateString() : "";
    const self = p.id === me.uid;
    return `<tr>
      <td>${esc(p.name)}${self ? " (you)" : ""}</td><td>${esc(p.studentId || "—")}</td><td>${esc(p.email)}</td><td>${esc(joined)}</td>
      <td>${roleCell(p, self)}</td></tr>`;
  }).join("") : `<tr><td colspan="5">No users match.</td></tr>`;
}
$("u-q").addEventListener("input", renderUsers);

$("users").addEventListener("change", async (e) => {
  const sel = e.target.closest("select[data-uid]"); if (!sel) return;
  const person = people.find(p => p.id === sel.dataset.uid), role = sel.value, msg = $("user-msg");
  msg.hidden = true;
  if (!confirm(`Change ${person.name}’s role to ${ROLE[role]}?`)) { sel.value = sel.dataset.prev; return; }
  sel.disabled = true;
  try {
    await updateDoc(doc(db, "users", person.id), { role });
    logActivity("role", `Changed ${person.name}’s role to ${role}`);
    person.role = role; sel.dataset.prev = role;
    loadStats(); renderUsers(); toast(`${person.name} is now ${ROLE[role] === "User" ? "a user" : "a " + ROLE[role].toLowerCase()}.`);
  } catch {
    sel.value = sel.dataset.prev;
    msg.textContent = "Couldn’t change that role. Make sure the latest Firestore rules are published."; toast(msg.textContent, "error");
    msg.hidden = false;
  }
  sel.disabled = false;
});

/* ---------- Campus map editor ---------- */
const em = $("edit-map");
const mapZoom = enableZoom(em);
let mapScale = 1, scaleDirty = false;
let items = [], sel = null, drag = null, seq = 0;
const dirty = new Set();
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, d) => (v !== "" && Number.isFinite(+v)) ? +v : d;
const current = () => items.find(i => i.id === sel);
function note(text, type) { const m = $("map-msg"); m.textContent = text; m.className = "message " + type; m.hidden = false; toast(text, type); }

function startEditor() {
  onSnapshot(doc(db, "settings", "map"), s => {
    if (scaleDirty) return;
    mapScale = s.data()?.scale || 1;
    $("map-size").value = String(mapScale); mapZoom.setBase(mapScale, true);
  }, () => {});
  onSnapshot(col("buildings"), snap => {
    const local = new Map(items.map(i => [i.id, i]));
    items = snap.docs.map(d => dirty.has(d.id) && local.has(d.id) ? local.get(d.id) : { id: d.id, ...d.data() });
    [...dirty].filter(id => id.startsWith("new-") && local.has(id)).forEach(id => items.push(local.get(id)));
    if (!current()) sel = null;
    $("seed").hidden = items.length > 0;
    drawEditor(); fillForm();
  }, () => note("Couldn’t load the map. Publish the latest Firestore rules.", "error"));
}

function drawEditor() {
  em.innerHTML = items.map(i => i.kind === "landmark"
    ? `<div class="landmark${i.id === sel ? " sel" : ""}" data-id="${i.id}" style="left:${i.x}%;top:${i.y}%"><i></i><span>${esc(i.name)}</span></div>`
    : `<div class="bldg${i.id === sel ? " sel" : ""}" data-id="${i.id}" title="${esc(i.name)}" style="left:${i.x}%;top:${i.y}%;width:${i.w}%;height:${i.h}%"><span>${esc(i.name)}</span><b class="rz" data-rz></b></div>`).join("");
}
function syncNums() { const it = current(); if (it) ["x", "y", "w", "h"].forEach(k => $("e-" + k).value = it[k] ?? ""); }
function fillForm() {
  const it = current();
  $("edit-form").hidden = !it; $("edit-empty").hidden = !!it;
  if (!it) return;
  document.querySelectorAll("[data-for=building]").forEach(el => el.hidden = it.kind === "landmark");
  $("e-name").value = it.name || ""; $("e-floors").value = it.floors || 1; $("e-rooms").value = (it.rooms || []).join(", ");
  syncNums();
}

em.addEventListener("pointerdown", (e) => {
  const el = e.target.closest("[data-id]"); if (!el) return;
  const it = items.find(i => i.id === el.dataset.id); sel = it.id;
  drag = { it, mode: e.target.dataset.rz !== undefined ? "resize" : "move", sx: e.clientX, sy: e.clientY, ox: it.x, oy: it.y, ow: it.w, oh: it.h, rect: em.getBoundingClientRect() };
  em.setPointerCapture(e.pointerId); drawEditor(); fillForm(); e.preventDefault();
});
em.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = (e.clientX - drag.sx) / drag.rect.width * 100, dy = (e.clientY - drag.sy) / drag.rect.height * 100, it = drag.it;
  if (drag.mode === "move") { it.x = clamp(r1(drag.ox + dx), 0, 100 - (it.w || 0)); it.y = clamp(r1(drag.oy + dy), 0, 100 - (it.h || 0)); }
  else { it.w = clamp(r1(drag.ow + dx), 5, 100 - it.x); it.h = clamp(r1(drag.oh + dy), 5, 100 - it.y); }
  dirty.add(it.id); drawEditor(); syncNums();
});
["pointerup", "pointercancel"].forEach(t => em.addEventListener(t, () => { drag = null; }));

$("edit-form").addEventListener("input", () => {
  const it = current(); if (!it) return;
  it.name = $("e-name").value;
  it.x = clamp(num($("e-x").value, it.x), 0, 100); it.y = clamp(num($("e-y").value, it.y), 0, 100);
  if (it.kind !== "landmark") {
    it.floors = clamp(Math.round(num($("e-floors").value, 1)), 1, 20);
    it.rooms = $("e-rooms").value.split(",").map(s => s.trim()).filter(Boolean);
    it.w = clamp(num($("e-w").value, it.w), 5, 100); it.h = clamp(num($("e-h").value, it.h), 5, 100);
  }
  dirty.add(it.id); drawEditor();
});

function addItem(kind) {
  const id = "new-" + (++seq);
  items.push(kind === "landmark" ? { id, kind, name: "New landmark", x: 50, y: 50 }
    : { id, kind: "building", name: "New building", floors: 1, rooms: [], x: 40, y: 40, w: 20, h: 18 });
  sel = id; dirty.add(id); drawEditor(); fillForm();
}
$("add-bldg").addEventListener("click", () => addItem("building"));
$("add-lm").addEventListener("click", () => addItem("landmark"));

$("save-map").addEventListener("click", async (e) => {
  const btn = e.currentTarget; btn.disabled = true;
  try {
    const changed = [...dirty].map(id => items.find(i => i.id === id)?.name).filter(Boolean);
    for (const id of [...dirty]) {
      const it = items.find(i => i.id === id); if (!it) { dirty.delete(id); continue; }
      if (!it.name.trim()) throw new Error("Every item needs a name.");
      const { id: _drop, ...data } = it;
      if (id.startsWith("new-")) await addDoc(col("buildings"), data); else await setDoc(doc(db, "buildings", id), data);
      dirty.delete(id);
    }
    if (scaleDirty) {
      await setDoc(doc(db, "settings", "map"), { scale: mapScale });
      scaleDirty = false; logActivity("map", `Set the map size to ${Math.round(mapScale * 100)}%`);
    }
    if (changed.length) logActivity("map", "Saved campus map: " + changed.join(", "));
    note("Saved. The Lost & Found map now uses this layout.", "success");
  } catch (err) { note(err.message.startsWith("Every") ? err.message : "Couldn’t save. Check your connection and the Firestore rules.", "error"); }
  btn.disabled = false;
});

$("del-item").addEventListener("click", async () => {
  const it = current(); if (!it) return;
  if (!confirm(`Delete “${it.name}”? Existing reports there will show as Outdoors.`)) return;
  try { if (!it.id.startsWith("new-")) await deleteDoc(doc(db, "buildings", it.id)); }
  catch { return note("Couldn’t delete that item.", "error"); }
  if (!it.id.startsWith("new-")) logActivity("map", `Deleted map item “${it.name}”`);
  items = items.filter(i => i.id !== it.id); dirty.delete(it.id); sel = null; drawEditor(); fillForm();
});

// Keeps the same ids as the sample layout so existing reports stay linked
$("seed").addEventListener("click", async () => {
  for (const b of STARTER) await setDoc(doc(db, "buildings", b.id), { kind: "building", name: b.name, floors: b.floors, rooms: [], x: b.x, y: b.y, w: b.w, h: b.h });
  logActivity("map", "Loaded the sample buildings");
});

/* ---------- Activity log ---------- */
const LABEL = { role: "Role", map: "Map", memo: "Memo", corner: "Corner" };
let log = [];
function startLog() {
  onSnapshot(query(col("activity"), orderBy("createdAt", "desc"), limit(50)),
    s => { log = s.docs.map(d => d.data()); renderLog(); },
    () => { $("activity").innerHTML = `<tr><td colspan="4">Couldn’t load the log. Publish the latest Firestore rules.</td></tr>`; });
}
function renderLog() {
  const t = $("a-type").value, rows = log.filter(r => !t || r.action === t);
  $("activity").innerHTML = rows.length ? rows.map(r => {
    const when = r.createdAt?.toDate ? r.createdAt.toDate().toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Just now";
    return `<tr><td>${esc(when)}</td><td>${esc(r.actorName)}</td><td><span class="tag ${esc(r.action)}">${esc(LABEL[r.action] || r.action)}</span></td><td>${esc(r.summary)}</td></tr>`;
  }).join("") : `<tr><td colspan="4">No activity yet.</td></tr>`;
}
$("a-type").addEventListener("change", renderLog);

$("map-size").addEventListener("change", (e) => { mapScale = +e.target.value; scaleDirty = true; mapZoom.setBase(mapScale, true); });

/* ---------- Roles: main admin assigns, moderators nominate ---------- */
const ROLE = { student: "User", moderator: "Moderator", admin: "Admin", main_admin: "Admin" };
function roleCell(p, self) {
  const label = esc(ROLE[p.role] || p.role);
  if (self || p.role === "main_admin") return label;
  if (myRole === "main_admin") {
    return `<select data-uid="${p.id}" data-prev="${esc(p.role)}" aria-label="Role for ${esc(p.name)}">` +
      ["student", "moderator", ...(p.role === "admin" ? ["admin"] : [])].map(r => `<option value="${r}"${p.role === r ? " selected" : ""}>${ROLE[r]}</option>`).join("") + `</select>`;
  }
  if (myRole === "moderator" && p.role === "student")
    return nominated.has(p.id) ? "Nomination pending" : `<button type="button" class="btn ghost" data-nominate="${p.id}">Nominate as moderator</button>`;
  return label;
}

$("users").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-nominate]"); if (!b) return;
  const p = people.find(x => x.id === b.dataset.nominate); if (!p) return;
  if (!confirm(`Nominate ${p.name} as a moderator? The Admin has to approve it.`)) return;
  b.disabled = true;
  try {
    await addDoc(col("roleRequests"), { targetUid: p.id, targetName: p.name, targetEmail: p.email,
      requestedBy: me.uid, requestedByName: me.displayName || me.email, status: "pending", createdAt: serverTimestamp() });
    logActivity("role", `Nominated ${p.name} as moderator (awaiting the Admin’s approval)`); toast("Nomination sent to the Admin.");
  } catch { $("user-msg").textContent = "Couldn’t send the nomination."; $("user-msg").hidden = false; b.disabled = false; }
});

let noms = [];
function startNominations() {
  if (myRole === "admin") return;
  const q = myRole === "main_admin" ? query(col("roleRequests"), where("status", "==", "pending"))
                                    : query(col("roleRequests"), where("requestedBy", "==", me.uid));
  $("nom-section").hidden = false;
  onSnapshot(q, s => {
    noms = s.docs.map(d => ({ id: d.id, ...d.data() }));
    nominated = new Set(noms.filter(n => n.status === "pending").map(n => n.targetUid));
    renderNoms(); renderUsers();
  }, () => {});
}
function renderNoms() {
  const main = myRole === "main_admin";
  const list = [...noms].sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  $("noms").innerHTML = list.length ? list.map(n => `<article class="post" data-nid="${n.id}">
    <div class="post-top"><span class="tag ${esc(n.status)}">${esc(n.status)}</span></div>
    <p class="post-text"><strong>${esc(n.targetName)}</strong> (${esc(n.targetEmail)})</p>
    <p class="meta">Nominated as moderator by ${esc(n.requestedByName)}</p>
    ${main && n.status === "pending" ? `<div class="post-actions"><button type="button" class="btn inline" data-nom="approve">Approve</button><button type="button" class="btn ghost" data-nom="reject">Decline</button></div>` : ""}
  </article>`).join("") : `<p class="empty">No nominations right now.</p>`;
}
$("noms").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-nom]"); if (!b) return;
  const n = noms.find(x => x.id === b.closest("[data-nid]").dataset.nid); if (!n) return;
  const ok = b.dataset.nom === "approve";
  if (!confirm(ok ? `Make ${n.targetName} a moderator?` : `Decline the nomination of ${n.targetName}?`)) return;
  b.disabled = true;
  try {
    await updateDoc(doc(db, "roleRequests", n.id), { status: ok ? "approved" : "rejected", decidedAt: serverTimestamp() });
    if (ok) await updateDoc(doc(db, "users", n.targetUid), { role: "moderator" });
    logActivity("role", `${ok ? "Approved" : "Declined"} ${n.targetName} as moderator (nominated by ${n.requestedByName})`);
    toast(ok ? `${n.targetName} is now a moderator.` : "Nomination declined.");
    if (ok) { loadUsers(); loadStats(); }
  } catch { alert("Couldn’t save that decision."); b.disabled = false; }
});

document.querySelectorAll("#user-tabs button").forEach(b => b.addEventListener("click", () => { userTab = b.dataset.tab; renderUsers(); }));