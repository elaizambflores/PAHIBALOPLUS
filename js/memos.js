import { auth, db } from "./firebase-config.js";
import { logActivity } from "./activity.js";
import { toast } from "./toast.js";
import { PROGRAMS } from "./campus-data.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, addDoc, updateDoc, deleteDoc, getDocs, doc, onSnapshot, query, orderBy, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const CATEGORIES = ["Academic", "Events", "Policy", "Schedule & Exams", "Student Services", "Other"];
const SEEN_KEY = "pahibalo_memos_seen";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safePhoto = (p) => (typeof p === "string" && p.startsWith("data:image/jpeg;base64,")) ? p : "";
// Newer memos have a list of photos; older ones have a single photo
const photosOf = (m) => (Array.isArray(m.photos) ? m.photos : m.photo ? [m.photo] : []).map(safePhoto).filter(Boolean);
const stamp = (t) => new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

let user = null, memos = [], firstLoad = true, hashDone = false;
const open = new Set(), subs = {}, comments = {};
onAuthStateChanged(auth, u => { user = u; });

const now = new Date(), y = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1;
const YEARS = [y - 1, y, y + 1].map(s => `${s}-${s + 1}`), CURRENT_AY = `${y}-${y + 1}`;

function options(el, first, items, selected) {
  el.innerHTML = (first ? `<option value="">${first}</option>` : "") +
    items.map(v => `<option${v === selected ? " selected" : ""}>${esc(v)}</option>`).join("");
}
options($("f-cat"), "All categories", CATEGORIES);
options($("f-prog"), "All programs", PROGRAMS.slice(1));
options($("f-ay"), "All academic years", YEARS);
options($("m-cat"), "", CATEGORIES);
options($("m-ay"), "", YEARS, CURRENT_AY);
options($("m-prog"), "", PROGRAMS);
["f-q", "f-cat", "f-prog", "f-ay", "f-arch"].forEach(id => $(id).addEventListener("input", render));

let lastSeen = 0;
try { lastSeen = Number(localStorage.getItem(SEEN_KEY) || 0); } catch {}

function render() {
  const q = $("f-q").value.trim().toLowerCase(), c = $("f-cat").value, p = $("f-prog").value, ay = $("f-ay").value, arch = $("f-arch").checked;
  const list = memos.filter(m =>
    (arch ? m.archived : !m.archived) && (!c || m.category === c) && (!ay || m.academicYear === ay) &&
    (!p || (m.program || "All programs") === "All programs" || m.program === p) &&
    (!q || (m.title + " " + m.refNo + " " + m.body).toLowerCase().includes(q)));
  $("memo-list").innerHTML = list.length ? list.map(m => {
    const isNew = !m.archived && m.created > lastSeen, photos = photosOf(m);
    return `<details class="memo" id="m-${esc(m.id)}" data-id="${esc(m.id)}"${open.has(m.id) ? " open" : ""}>
      <summary><span class="ref">${esc(m.refNo)}</span><strong>${esc(m.title)}</strong>
        ${isNew ? `<span class="tag found">New</span>` : ""}<span class="tag prog">${esc(m.program || "All programs")}</span>
        <span class="meta">${esc(stamp(m.created))} · ${esc(m.category)}</span></summary>
      <div class="memo-body">
        <p>${esc(m.body)}</p>
        ${photos.length ? `<div class="memo-gallery${photos.length === 1 ? " one" : ""}">${photos.map((p, i) => `<img src="${p}" alt="Attachment ${i + 1} for ${esc(m.title)}">`).join("")}</div>` : ""}
        <p class="meta">Published by ${esc(m.authorName)}</p>
        <div class="memo-actions">
          <button class="btn ghost staff-only" type="button" data-archive="${m.id}" data-to="${m.archived ? "false" : "true"}">${m.archived ? "Restore from archive" : "Move to archive"}</button>
          <button class="btn ghost staff-only" type="button" data-delete="${m.id}">Delete memo</button>
        </div>
        <div class="memo-comments" data-comments="${m.id}"></div>
      </div></details>`;
  }).join("") : `<p class="empty">No memos match.</p>`;
  open.forEach(renderComments);
  openFromHash();
}

// "Read the memo" links point to memos.html#m-<id>: open that memo and scroll to it
function openFromHash() {
  if (hashDone || !location.hash.startsWith("#m-")) return;
  const d = document.getElementById(location.hash.slice(1)); if (!d) return;
  hashDone = true; d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ---------- Comments (anonymous) ---------- */
function subscribe(id) {
  if (subs[id]) return;
  subs[id] = onSnapshot(query(collection(db, "memos", id, "comments"), orderBy("createdAt")),
    s => { comments[id] = s.docs.map(d => ({ id: d.id, ...d.data() })); renderComments(id); }, () => {});
}
function renderComments(id) {
  const box = document.querySelector(`[data-comments="${id}"]`); if (!box) return;
  const keep = box.querySelector("input")?.value || "", list = comments[id] || [];
  box.innerHTML = `<h4>Comments</h4>` + (list.length ? list.map(c => `<div class="comment">
      <span class="meta"><strong>Anonymous</strong> · ${esc(stamp(c.createdAt?.toMillis?.() ?? Date.now()))}</span><p>${esc(c.text)}</p>
      <button type="button" class="link-btn staff-only" data-delc="${c.id}">Delete</button></div>`).join("") : `<p class="empty">No comments yet.</p>`) +
    `<form class="cform" data-cform="${id}"><input maxlength="300" placeholder="Add an anonymous comment" aria-label="Comment"><button class="btn inline" type="submit">Post</button></form>`;
  box.querySelector("input").value = keep;
}
$("memo-list").addEventListener("toggle", (e) => {
  const d = e.target; if (!(d instanceof HTMLDetailsElement)) return;
  const id = d.dataset.id;
  if (d.open) { open.add(id); subscribe(id); } else { open.delete(id); subs[id]?.(); delete subs[id]; }
}, true);
$("memo-list").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target.closest("[data-cform]"), input = f.querySelector("input"), text = input.value.trim();
  if (!text) return;
  input.value = "";
  try { await addDoc(collection(db, "memos", f.dataset.cform, "comments"), { text, authorUid: user.uid, createdAt: serverTimestamp() }); }
  catch { input.value = text; toast("Couldn’t post your comment.", "error"); }
});

/* ---------- Archive, delete, delete comment ---------- */
$("memo-list").addEventListener("click", async (e) => {
  const a = e.target.closest("[data-archive]"), d = e.target.closest("[data-delete]"), c = e.target.closest("[data-delc]");
  try {
    if (a) {
      a.disabled = true;
      const m = memos.find(x => x.id === a.dataset.archive), to = a.dataset.to === "true";
      await updateDoc(doc(db, "memos", a.dataset.archive), { archived: to });
      logActivity("memo", `${to ? "Archived" : "Restored"} ${m?.refNo || "a memo"}`);
      toast(to ? "Memo moved to the archive." : "Memo restored.");
    }
    if (d) {
      const m = memos.find(x => x.id === d.dataset.delete); if (!m) return;
      if (!confirm(`Delete ${m.refNo}: ${m.title}? Its comments are deleted too.`)) return;
      d.disabled = true;
      const cs = await getDocs(collection(db, "memos", m.id, "comments"));
      await Promise.all(cs.docs.map(x => deleteDoc(x.ref)));
      await deleteDoc(doc(db, "memos", m.id));
      logActivity("memo", `Deleted ${m.refNo}: ${m.title}`);
      toast("Memo deleted.");
    }
    if (c) { await deleteDoc(doc(db, "memos", c.closest("[data-comments]").dataset.comments, "comments", c.dataset.delc)); toast("Comment deleted."); }
  } catch { toast("That didn’t work. Check your connection and permissions.", "error"); }
});

/* ---------- Publish (moderators and admins; Firestore rules enforce it too) ---------- */
const dlg = $("memo-dialog");
$("open-memo").addEventListener("click", () => {
  const prefix = `MEMO-${now.getFullYear()}-`;
  $("m-ref").value = prefix + String(memos.filter(m => m.refNo?.startsWith(prefix)).length + 1).padStart(3, "0");
  $("memo-msg").hidden = true; dlg.showModal();
});
$("cancel-memo").addEventListener("click", () => dlg.close());

// Shrinks a photo until it fits its share of the size budget (a Firestore document holds about 1 MB)
function shrinkTo(file, budget) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let out = "";
      for (const max of [1000, 800, 640, 480, 360]) {
        const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        for (const q of [0.75, 0.6, 0.5]) { out = c.toDataURL("image/jpeg", q); if (out.length <= budget) return resolve(out); }
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error("bad image"));
    img.src = url;
  });
}

$("m-photo").addEventListener("change", () => {
  const n = $("m-photo").files.length;
  $("m-photo-note").textContent = n ? `${n} photo${n > 1 ? "s" : ""} selected` : "";
});

$("memo-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = (t) => { $("memo-msg").textContent = t; $("memo-msg").hidden = false; toast(t, "error"); };
  const refNo = $("m-ref").value.trim(), title = $("m-title").value.trim(), body = $("m-body").value.trim();
  if (!refNo || !title || !body) return msg("Reference no., title, and message are required.");
  const files = [...$("m-photo").files];
  if (files.length > 20) return msg("Choose up to 20 photos.");
  if (files.some(f => !f.type.startsWith("image/"))) return msg("Attachments must be photos.");
  const btn = e.submitter; btn.disabled = true;
  try {
    const budget = Math.floor(880000 / Math.max(1, files.length)), photos = [];
    for (const f of files) photos.push(await shrinkTo(f, budget));
    if (photos.join("").length > 940000) { btn.disabled = false; return msg("Those photos are too large together. Try fewer or smaller photos."); }
    await addDoc(collection(db, "memos"), {
      refNo, title, body, date: new Date().toLocaleDateString("en-CA"), // set automatically
      category: $("m-cat").value, academicYear: $("m-ay").value, program: $("m-prog").value, photos, archived: false,
      authorName: user.displayName || "Staff", authorUid: user.uid, createdAt: serverTimestamp()
    });
    logActivity("memo", `Published ${refNo}: ${title}`);
    e.target.reset(); $("m-photo-note").textContent = ""; dlg.close(); toast("Memo published.");
  } catch { msg("Couldn’t publish. Only moderators and admins can publish memos."); }
  btn.disabled = false;
});

/* ---------- Live data ---------- */
onSnapshot(query(collection(db, "memos"), orderBy("createdAt", "desc")), snap => {
  memos = snap.docs.map(d => { const x = d.data(); return { id: d.id, ...x, created: x.createdAt?.toMillis?.() ?? Date.now() }; });
  render();
  if (firstLoad) { firstLoad = false; try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch {} }
}, () => { $("memo-list").innerHTML = `<p class="empty">Couldn’t load memos. Check your Firestore rules.</p>`; });