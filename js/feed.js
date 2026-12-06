import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, query, where, orderBy, limit, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { BUILDINGS as STARTER } from "./campus-data.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safePhoto = (p) => (typeof p === "string" && p.startsWith("data:image/jpeg;base64,")) ? p : "";
const ms = (t) => t?.toMillis?.() ?? Date.now();
const firstPhoto = (m) => safePhoto((Array.isArray(m.photos) && m.photos[0]) || m.photo);
const cut = (t, n = 180) => String(t || "").length > n ? String(t).slice(0, n).trimEnd() + "…" : String(t || "");
const KIND = { question: "Question", suggestion: "Suggestion", thought: "Thought" };
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "Just now"; if (m < 60) return m + " min ago";
  const h = Math.round(m / 60); if (h < 24) return h + " h ago";
  const d = Math.round(h / 24); if (d < 7) return d + " d ago";
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

let memos = [], reports = [], posts = [], filter = "all", shown = 15, started = false;
const names = Object.fromEntries(STARTER.map(b => [b.id, b.name]));

onAuthStateChanged(auth, (u) => {
  if (!u || started) return; started = true;
  const fail = () => { $("feed").innerHTML = `<p class="empty">Couldn’t load the feed. Check your connection and Firestore rules.</p>`; };
  onSnapshot(query(collection(db, "memos"), orderBy("createdAt", "desc"), limit(30)),
    s => { memos = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(m => !m.archived); render(); }, fail);
  onSnapshot(query(collection(db, "reports"), orderBy("createdAt", "desc"), limit(40)),
    s => { reports = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.status === "active"); render(); }, fail);
  onSnapshot(query(collection(db, "corner"), where("status", "==", "approved")),
    s => { posts = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, fail);
  onSnapshot(collection(db, "buildings"), s => { s.docs.forEach(d => names[d.id] = d.data().name); render(); }, () => {});
});

function card(i) {
  if (i.kind === "memo") { const m = i.m; return `<article class="post feed-card memo-card">
    <div class="post-top"><span class="ref">${esc(m.refNo)}</span><span class="tag memo">Memo</span><time>${esc(ago(i.ts))}</time></div>
    <h3>${esc(m.title)}</h3><p class="post-text clamp">${esc(cut(m.body))}</p>
    ${firstPhoto(m) ? `<img class="feed-photo" src="${firstPhoto(m)}" alt="">` : ""}<p class="meta">${esc(m.program || "All programs")} · ${esc(m.category)}</p><a class="feed-link" href="memos.html#m-${esc(m.id)}">Read the memo</a></article>`; }
  if (i.kind === "lf") { const r = i.r, where_ = [names[r.buildingId] || "Outdoors", r.floor ? "floor " + r.floor : "", r.room].filter(Boolean).join(", ");
    return `<article class="post feed-card lf-card">
    <div class="post-top"><span class="tag ${esc(r.type)}">${r.type === "lost" ? "Lost" : "Found"}</span><time>${esc(ago(i.ts))}</time></div>
    <div class="feed-row">${safePhoto(r.photo) ? `<img src="${safePhoto(r.photo)}" alt="">` : ""}
      <div><h3>${esc(r.title)}</h3><p class="meta">${esc(where_)} · ${esc(r.category)}</p>
      ${r.description ? `<p class="post-text clamp">${esc(cut(r.description, 120))}</p>` : ""}</div></div>
    <a class="feed-link" href="lost-found.html">See it on the map</a></article>`; }
  const p = i.p; return `<article class="post feed-card corner-card">
    <div class="post-top"><span class="tag ${esc(p.kind)}">${esc(KIND[p.kind] || "Post")}</span><time>${esc(ago(i.ts))}</time></div>
    <p class="post-text">${esc(cut(p.text, 260))}</p>
    <p class="meta">♥ ${p.likes?.length || 0} · <a class="feed-link" href="corner.html">Join the conversation</a></p></article>`;
}
function render() {
  const all = [
    ...memos.map(m => ({ kind: "memo", ts: ms(m.createdAt), m })),
    ...reports.map(r => ({ kind: "lf", ts: ms(r.createdAt), r })),
    ...posts.map(p => ({ kind: "corner", ts: ms(p.reviewedAt || p.createdAt), p }))
  ].filter(i => filter === "all" || i.kind === filter).sort((a, b) => b.ts - a.ts);
  $("feed").innerHTML = all.length ? all.slice(0, shown).map(card).join("") : `<p class="empty">Nothing here yet.</p>`;
  $("more").hidden = all.length <= shown;
}
document.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => {
  filter = b.dataset.f; shown = 15;
  document.querySelectorAll("[data-f]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  render();
}));
$("more").addEventListener("click", () => { shown += 15; render(); });