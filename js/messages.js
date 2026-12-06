import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, doc, setDoc, addDoc, updateDoc, onSnapshot, query, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { chatId, isUnread, watchChats } from "./inbox.js";
import { toast } from "./toast.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let me = null, chats = [], active = null, unsub = null, unsubReport = null, watchedRid = "", msgs = [], about = null, closed = false;
const params = new URLSearchParams(location.search);
const otherOf = (c) => c.members.find(x => x !== me.uid);
const nameOf = (c) => c.names?.[otherOf(c)] || "Student";

onAuthStateChanged(auth, (u) => {
  if (!u || me) return;
  me = u;
  // Arriving from "Contact the poster" or from a notification: open (or start) a chat with that person
  const to = params.get("to");
  if (to && to !== me.uid) {
    active = { id: chatId(me.uid, to), other: { uid: to, name: params.get("name") || "Student" }, re: params.get("re") || "" };
    if (params.get("about")) {
      about = { title: params.get("about"), id: params.get("re") };
      $("msg").value = `Hi! I’m messaging about “${params.get("about")}”.`;
    }
    history.replaceState(null, "", "messages.html");
  }
  watchChats(me, (list) => {
    chats = list.sort((a, b) => (b.lastMs || 0) - (a.lastMs || 0));
    renderConvos(); markRead();
    if (active && reportIdFor() !== watchedRid) watchReport();   // the chat's item may have just been learned
  });
  if (active) openThread(); else renderConvos();
});

function renderConvos() {
  const items = chats.map(c => ({ id: c.id, other: { uid: otherOf(c), name: nameOf(c) }, text: c.lastText || "", unread: isUnread(c, me.uid) }));
  if (active && !items.some(i => i.id === active.id)) items.unshift({ id: active.id, other: active.other, text: "New conversation", unread: false });
  $("convos").innerHTML = items.length ? items.map(i => `
    <button type="button" class="convo${i.unread ? " unread" : ""}" data-id="${esc(i.id)}" data-uid="${esc(i.other.uid)}" data-name="${esc(i.other.name)}" aria-current="${active?.id === i.id}">
      <strong>${esc(i.other.name)}</strong><span>${esc(i.text)}</span></button>`).join("")
    : `<p class="empty pad">No conversations yet. Use “Contact the poster” on a Lost &amp; Found report to start one.</p>`;
}
$("convos").addEventListener("click", (e) => {
  const b = e.target.closest(".convo"); if (!b) return;
  active = { id: b.dataset.id, other: { uid: b.dataset.uid, name: b.dataset.name }, re: "" };
  about = null; $("msg").value = "";
  openThread();
});

// A chat is about one Lost & Found item. When that item is marked claimed or returned, the chat closes.
const reportIdFor = () => active ? (active.re || chats.find(x => x.id === active.id)?.reportId || "") : "";
function watchReport() {
  unsubReport?.(); unsubReport = null; closed = false;
  watchedRid = reportIdFor();
  applyClosed();
  if (!watchedRid) return;
  unsubReport = onSnapshot(doc(db, "reports", watchedRid), s => {
    const r = s.data();
    closed = !!r && r.status !== "active";
    applyClosed(r);
  }, () => {});
}
function applyClosed(r) {
  $("send").hidden = !active || closed;
  const n = $("closed"); n.hidden = !closed;
  if (closed) {
    n.textContent = `This conversation is closed because “${r?.title || "the item"}” was marked as ${r?.status}. You can still read your messages.`;
    if (r && r.authorUid === me.uid) {   // the poster can reopen it if the item is lost again
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn ghost"; b.style.marginTop = ".6rem"; b.textContent = "Reopen (item is lost again)";
      b.onclick = async () => {
        try { await updateDoc(doc(db, "reports", watchedRid), { status: "active" }); toast("Item marked as active again. The conversation is open."); }
        catch { toast("Couldn’t reopen the conversation.", "error"); }
      };
      n.append(document.createElement("br"), b);
    }
  }
}

function openThread() {
  unsub?.(); msgs = [];
  $("thread-head").textContent = active.other.name;
  renderConvos(); renderMsgs(); watchReport();
  unsub = onSnapshot(query(collection(db, "chats", active.id, "messages"), orderBy("createdAt")),
    s => { msgs = s.docs.map(d => d.data()); renderMsgs(); markRead(); }, () => {});
}
function renderMsgs() {
  const box = $("msgs");
  box.innerHTML = msgs.length ? msgs.map(m => `<div class="bubble${m.from === me.uid ? " mine" : ""}">${esc(m.text)}</div>`).join("")
    : `<p class="empty">No messages yet.</p>`;
  box.scrollTop = box.scrollHeight;
}
function markRead() {
  const c = active && chats.find(x => x.id === active.id);
  if (c && isUnread(c, me.uid)) setDoc(doc(db, "chats", c.id), { seen: { [me.uid]: Date.now() } }, { merge: true }).catch(() => {});
}

$("send").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("msg").value.trim(); if (!text || !active || closed) return;
  const ref = doc(db, "chats", active.id), now = Date.now();
  $("msg").value = "";
  try {
    // Reuse the chat's existing member list exactly, so replying from either side is allowed
    const existing = chats.find(c => c.id === active.id);
    const data = {
      members: existing ? existing.members : [me.uid, active.other.uid].sort(),
      names: { [me.uid]: me.displayName || "Student", [active.other.uid]: active.other.name },
      lastText: text.slice(0, 80), lastFrom: me.uid, lastMs: now, lastAt: serverTimestamp(), seen: { [me.uid]: now }
    };
    if (about?.id) { data.reportId = about.id; data.reportTitle = about.title; }
    await setDoc(ref, data, { merge: true });
    await addDoc(collection(ref, "messages"), { from: me.uid, text, createdAt: serverTimestamp() });
    if (about?.id) {   // tell the poster about the item (shows in their notifications)
      addDoc(collection(db, "notifications"), { toUid: active.other.uid, fromUid: me.uid, fromName: me.displayName || "A student",
        reportId: about.id, title: about.title, message: text.slice(0, 300), createdAt: serverTimestamp() }).catch(() => {});
      about = null;
    }
  } catch { $("msg").value = text; toast("Couldn’t send your message. Try again.", "error"); }
});