import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, updateDoc, collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { toast } from "./toast.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = (t) => t?.toMillis?.() ?? Date.now();
const day = (t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const KIND = { question: "Question", suggestion: "Suggestion", thought: "Thought" };
const ROLE = { student: "User", moderator: "Moderator", admin: "Admin", main_admin: "Admin" };
let user = null, reports = [], posts = [], memos = [], filter = "all";

onAuthStateChanged(auth, async (u) => {
  if (!u || user) return;
  user = u;
  let d = {};
  try { d = (await getDoc(doc(db, "users", u.uid))).data() || {}; } catch {}
  const joined = d.createdAt?.toDate ? day(d.createdAt.toDate()) : "";
  $("acct").innerHTML = `<dl class="acct">
    <dt>Name</dt><dd>${esc(u.displayName || d.name)}</dd>
    <dt>Email</dt><dd>${esc(u.email)}</dd>
    ${d.studentId ? `<dt>Student ID</dt><dd>${esc(d.studentId)}</dd>` : ""}
    <dt>Role</dt><dd>${esc(ROLE[d.role] || "User")}</dd>
    ${joined ? `<dt>Joined</dt><dd>${esc(joined)}</dd>` : ""}</dl>`;

  const mine = (c) => query(collection(db, c), where("authorUid", "==", u.uid));
  onSnapshot(mine("reports"), s => { reports = s.docs.map(x => ({ id: x.id, ...x.data() })); render(); });
  onSnapshot(mine("corner"), s => { posts = s.docs.map(x => ({ id: x.id, ...x.data() })); render(); });
  onSnapshot(mine("memos"), s => { memos = s.docs.map(x => ({ id: x.id, ...x.data() })); render(); }, () => {});
});

function card(i) {
  if (i.kind === "lf") { const r = i.r; return `<article class="post">
    <div class="post-top"><span class="tag ${esc(r.type)}">${r.type === "lost" ? "Lost" : "Found"}</span><span class="tag ${esc(r.status)}">${esc(r.status)}</span><time>${esc(day(i.ts))}</time></div>
    <p class="post-text"><strong>${esc(r.title)}</strong></p>
    ${r.status === "active" ? `<button type="button" class="btn ghost" data-mark="${r.id}" data-type="${r.type}">Mark as ${r.type === "lost" ? "claimed" : "returned"}</button>` : `<button type="button" class="btn ghost" data-reopen="${r.id}">Mark as active again</button>`}</article>`; }
  if (i.kind === "memo") { const m = i.m; return `<article class="post">
    <div class="post-top"><span class="ref">${esc(m.refNo)}</span><span class="tag memo">Memo</span><time>${esc(day(i.ts))}</time></div>
    <p class="post-text"><strong>${esc(m.title)}</strong></p><a class="feed-link" href="memos.html#m-${esc(m.id)}">Open the memo</a></article>`; }
  const p = i.p; return `<article class="post">
    <div class="post-top"><span class="tag ${esc(p.kind)}">${esc(KIND[p.kind] || "Post")}</span><span class="tag ${esc(p.status)}">${esc(p.status)}</span><time>${esc(day(i.ts))}</time></div>
    <p class="post-text">${esc(p.text)}</p>
    ${p.status === "rejected" && p.rejectReason ? `<p class="meta">Reason: ${esc(p.rejectReason)}</p>` : ""}</article>`;
}
function render() {
  const all = [
    ...reports.map(r => ({ kind: "lf", ts: ms(r.createdAt), r })),
    ...posts.map(p => ({ kind: "corner", ts: ms(p.createdAt), p })),
    ...memos.map(m => ({ kind: "memo", ts: ms(m.createdAt), m }))
  ].filter(i => filter === "all" || i.kind === filter).sort((a, b) => b.ts - a.ts);
  $("hist").innerHTML = all.length ? all.map(card).join("") : `<p class="empty">Nothing here yet.</p>`;
}
document.querySelectorAll("[data-h]").forEach(b => b.addEventListener("click", () => {
  filter = b.dataset.h;
  document.querySelectorAll("[data-h]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  render();
}));
$("hist").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-mark]"); if (!b) return;
  b.disabled = true;
  try { await updateDoc(doc(db, "reports", b.dataset.mark), { status: b.dataset.type === "lost" ? "claimed" : "returned" }); toast("Report updated."); }
  catch { toast("Couldn’t update that report.", "error"); b.disabled = false; }
});

$("hist").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-reopen]"); if (!b) return;
  b.disabled = true;
  try { await updateDoc(doc(db, "reports", b.dataset.reopen), { status: "active" }); toast("Report is active again. Its conversation is open."); }
  catch { toast("Couldn’t update that report.", "error"); b.disabled = false; }
});