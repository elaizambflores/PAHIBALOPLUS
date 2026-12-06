import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, addDoc, updateDoc, doc, onSnapshot, query, orderBy, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { BUILDINGS as STARTER, CATEGORIES } from "./campus-data.js";
import { enableZoom } from "./mapzoom.js";
const toast = (m, t) => window.toast?.(m, t);

// Starts with the sample layout, then the admin's map from Firestore replaces it
const BUILDINGS = [...STARTER], LANDMARKS = [];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const bName = (id) => BUILDINGS.find(b => b.id === id)?.name || "Outdoors";
const safePhoto = (p) => (typeof p === "string" && p.startsWith("data:image/jpeg;base64,")) ? p : "";

let user = null, reports = [], view = "map", selectedId = null, pin = null;

// Zoom, pan and expand on the main map, the hotspot map, and the pin picker
const bigMaps = [enableZoom($("map")), enableZoom($("hot"))];
enableZoom($("pick"), { pan: false });
// The admin chooses how large the map is by default
onSnapshot(doc(db, "settings", "map"), s => bigMaps.forEach(m => m.setBase(s.data()?.scale || 1)), () => {});

onAuthStateChanged(auth, u => { user = u; });

/* ---------- Selects ---------- */
function options(el, first, items) {
  el.innerHTML = `<option value="">${first}</option>` + items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("");
}
function floorItems(bid) {
  const max = bid ? BUILDINGS.find(b => b.id === bid).floors : Math.max(1, ...BUILDINGS.map(b => b.floors));
  return Array.from({ length: max }, (_, i) => [String(i + 1), "Floor " + (i + 1)]);
}
options($("f-cat"), "All categories", CATEGORIES.map(c => [c, c]));
function syncRooms() {
  const rooms = BUILDINGS.find(b => b.id === $("p-bldg").value)?.rooms || [];
  options($("p-room"), "No specific room", rooms.map(r => [r, r]));
}
function fillBuildingSelects() {
  const fb = $("f-bldg").value, ff = $("f-floor").value;
  options($("f-bldg"), "All buildings", BUILDINGS.map(b => [b.id, b.name]));
  $("f-bldg").value = fb;
  options($("f-floor"), "All floors", floorItems($("f-bldg").value));
  $("f-floor").value = ff;
  const pb = $("p-bldg").value;
  options($("p-bldg"), "Outdoors", BUILDINGS.map(b => [b.id, b.name]));
  $("p-bldg").value = pb;
  options($("p-floor"), "No floor", floorItems($("p-bldg").value));
  syncRooms();
}
fillBuildingSelects();
options($("p-cat"), "Choose a category", CATEGORIES.map(c => [c, c]));
$("p-date").value = new Date().toISOString().slice(0, 10);

$("f-bldg").addEventListener("change", () => { options($("f-floor"), "All floors", floorItems($("f-bldg").value)); render(); });
$("p-bldg").addEventListener("change", () => { options($("p-floor"), "No floor", floorItems($("p-bldg").value)); syncRooms(); });
["f-q", "f-type", "f-cat", "f-floor", "f-done"].forEach(id => $(id).addEventListener("input", render));

/* ---------- Map drawing ---------- */
function drawMap(el) {
  el.innerHTML = BUILDINGS.map(b =>
    `<div class="bldg" title="${esc(b.name)}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%"><span>${esc(b.name)}</span></div>`).join("")
    + LANDMARKS.map(l => `<div class="landmark" style="left:${l.x}%;top:${l.y}%"><i></i><span>${esc(l.name)}</span></div>`).join("");
  return el;
}
function buildingAt(x, y) {
  return BUILDINGS.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
}

/* ---------- Filtering ---------- */
function filtered() {
  const q = $("f-q").value.trim().toLowerCase(), t = $("f-type").value, c = $("f-cat").value,
        b = $("f-bldg").value, f = $("f-floor").value, showDone = $("f-done").checked;
  return reports.filter(r =>
    (showDone || r.status === "active") &&
    (!t || r.type === t) && (!c || r.category === c) && (!b || r.buildingId === b) && (!f || String(r.floor) === f) &&
    (!q || (r.title + " " + r.description).toLowerCase().includes(q)));
}

/* ---------- Render ---------- */
function render() {
  const list = filtered();
  // Map
  const map = drawMap($("map"));
  list.forEach(r => {
    if (typeof r.x !== "number") return;
    const m = document.createElement("button");
    m.type = "button";
    m.className = `marker ${r.type}${r.status !== "active" ? " done" : ""}${r.id === selectedId ? " sel" : ""}`;
    m.style.left = r.x + "%"; m.style.top = r.y + "%";
    m.title = `${r.type === "lost" ? "Lost" : "Found"}: ${r.title}`;
    m.setAttribute("aria-label", m.title);
    m.addEventListener("click", () => select(r.id));
    map.appendChild(m);
  });
  // List
  $("list").innerHTML = list.length ? list.map(r => `
    <button type="button" class="card${r.status !== "active" ? " done" : ""}" data-id="${r.id}">
      ${safePhoto(r.photo) ? `<img src="${safePhoto(r.photo)}" alt="">` : `<div class="noimg"></div>`}
      <div><span class="tag ${r.type}">${r.type === "lost" ? "Lost" : "Found"}</span>
      <h3>${esc(r.title)}</h3><p>${esc(bName(r.buildingId))}${r.floor ? ", floor " + esc(r.floor) : ""} · ${esc(r.date)}</p>
      ${r.status !== "active" ? `<p class="status">${esc(r.status)}</p>` : ""}</div>
    </button>`).join("") : `<p class="empty">No reports match. Try clearing a filter.</p>`;
  document.querySelectorAll("#list .card").forEach(c => c.addEventListener("click", () => select(c.dataset.id)));
  // Hotspots (counts every report that passes the filters)
  const hot = drawMap($("hot")), counts = {};
  list.forEach(r => { if (r.buildingId) counts[r.buildingId] = (counts[r.buildingId] || 0) + 1; });
  const max = Math.max(1, ...Object.values(counts));
  BUILDINGS.forEach(b => {
    const n = counts[b.id]; if (!n) return;
    const h = document.createElement("div");
    h.className = "heat";
    const size = 30 + 40 * (n / max);
    h.style.cssText = `left:${b.x + b.w / 2}%;top:${b.y + b.h / 2}%;width:${size}%;padding-bottom:${size}%;opacity:${0.35 + 0.5 * (n / max)}`;
    hot.prepend(h);
  });
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  $("hot-list").innerHTML = ranked.length
    ? ranked.map(([id, n]) => `<li><strong>${esc(bName(id))}</strong>: ${n} report${n > 1 ? "s" : ""}</li>`).join("")
    : `<li class="empty">No data yet.</li>`;
  if (selectedId) showDetail(selectedId);
}

function select(id) { selectedId = id; render(); $("detail").scrollIntoView({ block: "nearest", behavior: "smooth" }); }

function showDetail(id) {
  const r = reports.find(x => x.id === id), box = $("detail");
  if (!r) { box.innerHTML = `<p class="empty">Select a marker or report to see details.</p>`; return; }
  const mine = user && (r.authorUid === user.uid || ["admin", "main_admin"].includes(document.body.dataset.role));
  const subject = encodeURIComponent(`Pahibalo+: ${r.type === "lost" ? "Lost" : "Found"} ${r.title}`);
  box.innerHTML = `
    ${safePhoto(r.photo) ? `<img class="photo" src="${safePhoto(r.photo)}" alt="Photo of ${esc(r.title)}">` : ""}
    <span class="tag ${r.type}">${r.type === "lost" ? "Lost" : "Found"}</span>
    <h2>${esc(r.title)}</h2>
    <p class="meta">${esc(r.category)} · ${esc(r.date)}<br>${esc(bName(r.buildingId))}${r.floor ? ", floor " + esc(r.floor) : ""}${r.room ? ", " + esc(r.room) : ""}</p>
    <p>${esc(r.description) || "No description."}</p>
    <p class="meta">Posted by ${esc(r.authorName)}</p>
    ${r.status === "active"
      ? (user && r.authorUid === user.uid
          ? `<p class="meta">This is your report. People who contact you will message you in Messages.</p>`
          : `<a class="btn inline" href="messages.html?to=${encodeURIComponent(r.authorUid)}&name=${encodeURIComponent(r.authorName || "Student")}&about=${encodeURIComponent(r.title)}&re=${encodeURIComponent(r.id)}">Contact the poster</a>
             <p class="meta">This opens a chat with the poster. Meet in a public, busy spot on campus, like the guard house or library desk.</p>`)
      : `<p class="status">This item is ${esc(r.status)}.</p>`}
    ${mine && r.status === "active"
      ? `<button class="btn ghost" id="mark">Mark as ${r.type === "lost" ? "claimed" : "returned"}</button>` : (mine ? `<button class="btn ghost" id="reopen">Mark as active again</button>` : "")}`;
  $("reopen")?.addEventListener("click", async () => { await updateDoc(doc(db, "reports", r.id), { status: "active" }); toast("Report is active again."); });
  $("mark")?.addEventListener("click", async () => {
    await updateDoc(doc(db, "reports", r.id), { status: r.type === "lost" ? "claimed" : "returned" }); toast("Report updated.");
  });
}

/* ---------- Tabs ---------- */
document.querySelectorAll(".tabs button").forEach(t => t.addEventListener("click", () => {
  view = t.dataset.view;
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", String(b === t)));
  ["map", "list", "hot"].forEach(v => $("view-" + v).hidden = v !== view);
}));

/* ---------- Report dialog ---------- */
const dlg = $("post-dialog"), pick = $("pick");
function drawPicker() {
  drawMap(pick);
  if (pin) { const m = document.createElement("span"); m.className = "marker lost sel"; m.style.left = pin.x + "%"; m.style.top = pin.y + "%"; pick.appendChild(m); }
}
$("open-post").addEventListener("click", () => { pin = null; $("post-msg").hidden = true; drawPicker(); dlg.showModal(); });
$("cancel-post").addEventListener("click", () => dlg.close());
pick.addEventListener("click", (e) => {
  const r = pick.getBoundingClientRect();
  pin = { x: +(((e.clientX - r.left) / r.width) * 100).toFixed(1), y: +(((e.clientY - r.top) / r.height) * 100).toFixed(1) };
  const b = buildingAt(pin.x, pin.y);
  $("p-bldg").value = b ? b.id : "";
  options($("p-floor"), "No floor", floorItems(b ? b.id : ""));
  if (!b) options($("p-floor"), "No floor", []);
  syncRooms();
  drawPicker();
});

function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 640 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = img.width * s; c.height = img.height * s;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL("image/jpeg", 0.7));
    };
    img.onerror = () => reject(new Error("bad image"));
    img.src = url;
  });
}

$("post-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = (t) => { $("post-msg").textContent = t; $("post-msg").hidden = false; };
  const title = $("p-title").value.trim();
  if (!title) return msg("Enter the item name.");
  if (!$("p-cat").value) return msg("Choose a category.");
  if (!pin) return msg("Click the map to pin the spot.");
  const btn = e.submitter; btn.disabled = true;
  try {
    const file = $("p-photo").files[0];
    const photo = file ? await shrink(file) : "";
    await addDoc(collection(db, "reports"), {
      type: new FormData(e.target).get("type"), title, description: $("p-desc").value.trim(),
      category: $("p-cat").value, date: $("p-date").value,
      buildingId: $("p-bldg").value, room: $("p-room").value, floor: $("p-floor").value ? Number($("p-floor").value) : "",
      x: pin.x, y: pin.y, photo, status: "active",
      authorUid: user.uid, authorName: user.displayName || "Student", authorEmail: user.email,
      createdAt: serverTimestamp()
    });
    e.target.reset(); $("p-date").value = new Date().toISOString().slice(0, 10); options($("p-floor"), "No floor", []); syncRooms(); dlg.close(); toast("Report posted.");
  } catch { msg("Couldn’t post your report. Check your connection and try again."); toast("Couldn’t post your report.", "error"); }
  btn.disabled = false;
});

/* ---------- Live data ---------- */
onSnapshot(query(collection(db, "reports"), orderBy("createdAt", "desc")),
  snap => { reports = snap.docs.map(d => ({ id: d.id, ...d.data() })); render(); },
  () => { $("list").innerHTML = `<p class="empty">Couldn’t load reports. Check your Firestore rules.</p>`; });
render();

/* ---------- Campus map from Firestore (edited in the admin dashboard) ---------- */
onSnapshot(collection(db, "buildings"), snap => {
  const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  if (!all.length) return; // nothing saved yet: keep the sample layout
  BUILDINGS.length = 0; BUILDINGS.push(...all.filter(x => x.kind !== "landmark"));
  LANDMARKS.length = 0; LANDMARKS.push(...all.filter(x => x.kind === "landmark"));
  fillBuildingSelects(); render();
});