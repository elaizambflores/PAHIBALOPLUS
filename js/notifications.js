// Builds a person's notifications: new memos, decisions on their Anonymous Corner posts,
// and people messaging them about a Lost & Found report.
// What counts as "read" is kept in this browser (localStorage): "Mark all as read" or opening one notification.
import { db } from "./firebase-config.js";
import { collection, query, where, orderBy, limit, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const KEY = "pahibalo_notif_seen", RKEY = "pahibalo_notif_read";
const ms = (t) => t?.toMillis?.() ?? 0;
const getSeen = () => { try { return Number(localStorage.getItem(KEY) || 0); } catch { return 0; } };
const getRead = () => { try { return new Set(JSON.parse(localStorage.getItem(RKEY) || "[]")); } catch { return new Set(); } };

export function markSeen() {
  try { localStorage.setItem(KEY, String(Date.now())); } catch {}
  window.dispatchEvent(new Event("pahibalo-notif"));
}
// Called when someone opens a single notification
export function markRead(id) {
  const s = getRead(); s.add(id);
  try { localStorage.setItem(RKEY, JSON.stringify([...s].slice(-300))); } catch {}
  window.dispatchEvent(new Event("pahibalo-notif"));
}

export function watch(user, cb) {
  try { if (localStorage.getItem(KEY) === null) localStorage.setItem(KEY, String(Date.now())); } catch {}
  let memos = [], mine = [], contacts = [];
  const emit = () => {
    const seen = getSeen(), read = getRead(), notes = [];
    memos.forEach(m => { if (!m.archived && ms(m.createdAt)) notes.push({ id: `memo:${m.id}`, ts: ms(m.createdAt), text: `New memo ${m.refNo}: ${m.title}`, href: `memos.html#m-${m.id}` }); });
    mine.forEach(p => {
      if ((p.status === "approved" || p.status === "rejected") && p.reviewedAt)
        notes.push({ id: `corner:${p.id}:${p.status}`, ts: ms(p.reviewedAt), href: "corner.html",
          text: p.status === "approved" ? `Your ${p.kind} was approved and is now in the feed`
            : `Your ${p.kind} was not approved${p.rejectReason ? " (" + p.rejectReason + ")" : ""}` });
    });
    contacts.forEach(n => { if (ms(n.createdAt)) notes.push({ id: `msg:${n.id}`, ts: ms(n.createdAt),
      text: `${n.fromName} messaged you about “${n.title}”. Tap to open the chat.`,
      href: `messages.html?to=${encodeURIComponent(n.fromUid)}&name=${encodeURIComponent(n.fromName)}` }); });
    notes.sort((a, b) => b.ts - a.ts);
    notes.forEach(n => n.unread = n.ts > seen && !read.has(n.id));
    cb({ notes, myPosts: mine, unread: notes.filter(n => n.unread).length });
  };
  onSnapshot(query(collection(db, "memos"), orderBy("createdAt", "desc"), limit(15)),
    s => { memos = s.docs.map(d => ({ id: d.id, ...d.data() })); emit(); }, () => {});
  onSnapshot(query(collection(db, "corner"), where("authorUid", "==", user.uid)),
    s => { mine = s.docs.map(d => ({ id: d.id, ...d.data() })); emit(); }, () => {});
  onSnapshot(query(collection(db, "notifications"), where("toUid", "==", user.uid)),
    s => { contacts = s.docs.map(d => ({ id: d.id, ...d.data() })); emit(); }, () => {});
  window.addEventListener("pahibalo-notif", emit);
}