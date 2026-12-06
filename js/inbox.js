// Shared helpers for direct messages. A chat between two people has the id "uidA_uidB" (sorted).
import { db } from "./firebase-config.js";
import { collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const chatId = (a, b) => [a, b].sort().join("_");
export const isUnread = (c, uid) => !!c.lastFrom && c.lastFrom !== uid && (c.lastMs || 0) > ((c.seen || {})[uid] || 0);

export function watchChats(user, cb) {
  return onSnapshot(query(collection(db, "chats"), where("members", "array-contains", user.uid)),
    s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => cb([]));
}
export function watchUnread(user, cb) { watchChats(user, list => cb(list.filter(c => isUnread(c, user.uid)).length)); }