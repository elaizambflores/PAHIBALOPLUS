// Shared helper: records an admin action in the "activity" collection.
// Failures are ignored on purpose, so a logging problem never blocks the action itself.
import { auth, db } from "./firebase-config.js";
import { collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export async function logActivity(action, summary) {
  const u = auth.currentUser;
  if (!u) return;
  try {
    await addDoc(collection(db, "activity"), {
      action, summary: String(summary).slice(0, 200),
      actorUid: u.uid, actorName: u.displayName || u.email, createdAt: serverTimestamp()
    });
  } catch { /* ignore */ }
}