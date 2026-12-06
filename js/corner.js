import { auth, db } from "./firebase-config.js";
import { logActivity } from "./activity.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, addDoc, setDoc, updateDoc, deleteDoc, doc, onSnapshot, query, where, serverTimestamp, arrayUnion, arrayRemove }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KINDS = { question: "Question", suggestion: "Suggestion", thought: "Thought" };
const snip = (t) => String(t || "").slice(0, 50) + (String(t || "").length > 50 ? "…" : "");
const ms = (p) => p.createdAt?.toMillis?.() ?? Date.now();
const when = (p) => new Date(ms(p)).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const wrap = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));
const newest = (a, b) => ms(b) - ms(a);

let user = null, feed = [], mine = [], queue = [], reps = [];
let open = new Set(), comments = {}, subs = {}, reported = new Set(), started = {};
let kindFilter = "";

/* ---------- Data ---------- */
onAuthStateChanged(auth, u => {
  if (!u || user) return;
  user = u;
  onSnapshot(query(collection(db, "corner"), where("status", "==", "approved")),
    s => { feed = wrap(s).sort(newest); renderFeed(); renderReports(); },
    () => { $("feed").innerHTML = `<p class="empty">Couldn’t load posts. Check your Firestore rules.</p>`; });
  onSnapshot(query(collection(db, "corner"), where("authorUid", "==", u.uid)),
    s => { mine = wrap(s).sort(newest); renderMine(); });
});

function startQueue() {
  if (started.queue) return; started.queue = true;
  onSnapshot(query(collection(db, "corner"), where("status", "==", "pending")),
    s => { queue = wrap(s).sort((a, b) => ms(a) - ms(b)); renderQueue(); },
    () => { $("queue").innerHTML = `<p class="empty">Only administrators can review submissions.</p>`; });
}
function startReports() {
  if (started.reports) return; started.reports = true;
  onSnapshot(collection(db, "corner_reports"),
    s => { reps = wrap(s); renderReports(); },
    () => { $("reports").innerHTML = `<p class="empty">Only administrators can see reports.</p>`; });
}

/* ---------- Tabs ---------- */
document.querySelectorAll(".tabs button").forEach(t => t.addEventListener("click", () => {
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", String(b === t)));
  ["feed", "mine", "queue", "reports"].forEach(v => $("view-" + v).hidden = v !== t.dataset.view);
  if (t.dataset.view === "queue") startQueue();
  if (t.dataset.view === "reports") startReports();
}));

/* ---------- Compose ---------- */
function note(text, type) { const m = $("c-msg"); m.textContent = text; m.className = "message " + type; m.hidden = false; window.toast?.(text, type); }
$("compose").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("c-text").value.trim();
  if (text.length < 5) return note("Write at least 5 characters.", "error");
  const btn = e.submitter; btn.disabled = true;
  try {
    await addDoc(collection(db, "corner"), {
      kind: $("c-kind").value, text, status: "pending", rejectReason: "",
      authorUid: user.uid, likes: [], createdAt: serverTimestamp()
    });
    $("c-text").value = "";
    note("Sent for review. It appears in the feed once an administrator approves it. Track it under My submissions.", "success");
  } catch { note("Couldn’t send your post. Try again.", "error"); }
  btn.disabled = false;
});

/* ---------- Feed ---------- */
function commentsHtml(id) {
  const list = comments[id] || [];
  return `<div class="comments">
    ${list.map(c => `<div class="comment"><span class="meta"><strong>Anonymous</strong> · ${when(c)}</span>
      <p>${esc(c.text)}</p><button type="button" class="link-btn admin-only" data-act="delc" data-cid="${c.id}">Delete</button></div>`).join("") || `<p class="empty">No comments yet.</p>`}
    <form class="cform" data-cform="${id}"><input data-cin="${id}" maxlength="300" placeholder="Add an anonymous comment" aria-label="Comment">
    <button class="btn inline" type="submit">Post</button></form></div>`;
}
function postHtml(p) {
  const liked = p.likes?.includes(user?.uid), n = p.likes?.length || 0, isOpen = open.has(p.id), rep = reported.has(p.id);
  return `<article class="post" data-id="${p.id}">
    <div class="post-top"><span class="tag ${p.kind}">${KINDS[p.kind] || "Post"}</span><time>${when(p)}</time></div>
    <p class="post-text">${esc(p.text)}</p>
    <div class="post-actions">
      <button type="button" class="chip" data-act="like" aria-pressed="${!!liked}">♥ Relate${n ? " · " + n : ""}</button>
      <button type="button" class="chip" data-act="comments" aria-expanded="${isOpen}">Comments</button>
      <button type="button" class="chip" data-act="report"${rep ? " disabled" : ""}>${rep ? "Reported" : "Report"}</button>
    </div>${isOpen ? commentsHtml(p.id) : ""}</article>`;
}
function renderFeed() {
  const keep = {};
  document.querySelectorAll("[data-cin]").forEach(i => keep[i.dataset.cin] = i.value);
  const shown = feed.filter(p => !kindFilter || p.kind === kindFilter);
  $("feed").innerHTML = shown.length ? shown.map(postHtml).join("") : `<p class="empty">${feed.length ? "No posts of this type yet." : "No posts yet. Be the first to share."}</p>`;
  document.querySelectorAll("[data-cin]").forEach(i => { if (keep[i.dataset.cin]) i.value = keep[i.dataset.cin]; });
}
function toggleComments(id) {
  if (open.has(id)) { open.delete(id); subs[id]?.(); delete subs[id]; }
  else {
    open.add(id);
    subs[id] = onSnapshot(collection(db, "corner", id, "comments"),
      s => { comments[id] = wrap(s).sort((a, b) => ms(a) - ms(b)); renderFeed(); });
  }
  renderFeed();
}
$("feed").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const id = b.closest(".post").dataset.id, p = feed.find(x => x.id === id); if (!p) return;
  if (b.dataset.act === "like")
    await updateDoc(doc(db, "corner", id), { likes: p.likes?.includes(user.uid) ? arrayRemove(user.uid) : arrayUnion(user.uid) });
  if (b.dataset.act === "comments") toggleComments(id);
  if (b.dataset.act === "report") {
    const reason = await window.pickBox("Why are you reporting this post?", ["Offensive or hateful content", "Harassment or bullying", "Spam or advertising", "False or misleading information", "Other"], "Report post");
    if (!reason) return;
    reported.add(id); renderFeed();
    try { await setDoc(doc(db, "corner_reports", `${id}_${user.uid}`), { postId: id, reporterUid: user.uid, reason, createdAt: serverTimestamp() }); window.toast?.("Thanks. An admin will review this post."); }
    catch { window.toast?.("Couldn’t send your report. You may have already reported this post.", "error"); }
  }
  if (b.dataset.act === "delc") { await deleteDoc(doc(db, "corner", id, "comments", b.dataset.cid)); logActivity("corner", `Deleted a comment on “${snip(p.text)}”`); }
});
$("feed").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target.closest("[data-cform]"), input = f.querySelector("input"), text = input.value.trim();
  if (!text) return;
  input.value = "";
  try { await addDoc(collection(db, "corner", f.dataset.cform, "comments"), { text, authorUid: user.uid, createdAt: serverTimestamp() }); }
  catch { input.value = text; }
});

/* ---------- My submissions (status tracker) ---------- */
function renderMine() {
  $("mine").innerHTML = mine.length ? mine.map(p => `<article class="post">
    <div class="post-top"><span class="tag ${p.kind}">${KINDS[p.kind] || "Post"}</span><span class="tag ${p.status}">${esc(p.status)}</span><time>${when(p)}</time></div>
    <p class="post-text">${esc(p.text)}</p>
    ${p.status === "rejected" ? `<p class="meta">${p.rejectReason ? "Reason: " + esc(p.rejectReason) : "Not approved by an administrator."}</p>` : ""}
    ${p.status === "pending" ? `<p class="meta">Waiting for review.</p>` : ""}</article>`).join("")
    : `<p class="empty">You haven’t submitted anything yet.</p>`;
}

/* ---------- Admin: review queue ---------- */
function renderQueue() {
  $("queue").innerHTML = queue.length ? queue.map(p => `<article class="post" data-id="${p.id}">
    <div class="post-top"><span class="tag ${p.kind}">${KINDS[p.kind] || "Post"}</span><time>${when(p)}</time></div>
    <p class="post-text">${esc(p.text)}</p>
    <div class="post-actions">
      <button type="button" class="btn inline" data-mod="approve">Approve</button>
      <input class="reason" placeholder="Reason if rejecting (optional)" maxlength="120" aria-label="Rejection reason">
      <button type="button" class="btn ghost" data-mod="reject">Reject</button>
    </div></article>`).join("") : `<p class="empty">Nothing waiting for review.</p>`;
}
$("queue").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-mod]"); if (!b) return;
  const card = b.closest(".post"), ref = doc(db, "corner", card.dataset.id);
  const p = queue.find(x => x.id === card.dataset.id);
  b.disabled = true;
  await updateDoc(ref, b.dataset.mod === "approve"
    ? { status: "approved", rejectReason: "", reviewedAt: serverTimestamp() }
    : { status: "rejected", rejectReason: card.querySelector(".reason").value.trim(), reviewedAt: serverTimestamp() });
  window.toast?.(b.dataset.mod === "approve" ? "Post approved." : "Post rejected.");
  logActivity("corner", `${b.dataset.mod === "approve" ? "Approved" : "Rejected"} a ${KINDS[p?.kind] || "post"}: “${snip(p?.text)}”`);
});

/* ---------- Admin: reported posts ---------- */
function renderReports() {
  const groups = {};
  reps.forEach(r => (groups[r.postId] = groups[r.postId] || []).push(r));
  const ids = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length);
  $("reports").innerHTML = ids.length ? ids.map(id => {
    const p = feed.find(x => x.id === id), n = groups[id].length;
    return `<article class="post" data-pid="${id}">
      <div class="post-top"><span class="tag rejected">${n} report${n > 1 ? "s" : ""}</span></div>
      <p class="post-text">${p ? esc(p.text) : "This post is no longer public."}</p>
      <p class="meta">Reasons: ${esc(reasonsOf(groups[id]))}</p>
      <div class="post-actions">
        ${p ? `<button type="button" class="btn inline" data-rep="remove">Remove post</button>` : ""}
        <button type="button" class="btn ghost" data-rep="dismiss">Dismiss reports</button>
      </div></article>`;
  }).join("") : `<p class="empty">No reported posts.</p>`;
}
$("reports").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-rep]"); if (!b) return;
  const pid = b.closest(".post").dataset.pid; b.disabled = true;
  const p = feed.find(x => x.id === pid);
  if (b.dataset.rep === "remove") {
    await updateDoc(doc(db, "corner", pid), { status: "rejected", rejectReason: "Removed after being reported.", reviewedAt: serverTimestamp() });
    logActivity("corner", `Removed a reported post: “${snip(p?.text)}”`);
  } else logActivity("corner", `Dismissed reports on a post: “${snip(p?.text)}”`);
  await Promise.all(reps.filter(r => r.postId === pid).map(r => deleteDoc(doc(db, "corner_reports", r.id))));
});

document.querySelectorAll("[data-k]").forEach(b => b.addEventListener("click", () => {
  kindFilter = b.dataset.k;
  document.querySelectorAll("[data-k]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  renderFeed();
}));

function reasonsOf(list) {
  const c = {};
  list.forEach(r => { const k = r.reason || "No reason given"; c[k] = (c[k] || 0) + 1; });
  return Object.entries(c).map(([k, v]) => `${k} (${v})`).join(", ");
}