import "./theme.js";
import { toast, confirmBox } from "./toast.js";
import { auth, db, isSchoolEmail, ALLOWED_EMAIL_DOMAINS } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, updateProfile, signOut, onAuthStateChanged, deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, serverTimestamp, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { initSidebarUI } from "./sidebar.js";

const $ = (id) => document.getElementById(id);
const domainHint = "@" + ALLOWED_EMAIL_DOMAINS[0];
const isSchoolDomain = (email) => {
  const d = String(email).split("@")[1] || "";
  return ALLOWED_EMAIL_DOMAINS.some(x => d === x || d.endsWith("." + x));
};
const say = (msg, type = "error") => toast(msg, type);
function busy(btn, on, label) { btn.disabled = on; btn.textContent = on ? "Please wait…" : label; }

// A message saved before a redirect (for example, after signing up)
try {
  const f = sessionStorage.getItem("pahibalo_flash");
  if (f) { sessionStorage.removeItem("pahibalo_flash"); const { m, t } = JSON.parse(f); toast(m, t); }
} catch {}

function friendly(err) {
  const map = {
    "auth/email-already-in-use": "That email already has an account. Log in instead.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/user-not-found": "Email or password is incorrect.",
    "auth/wrong-password": "Email or password is incorrect.",
    "auth/weak-password": "Use a password with at least 8 characters.",
    "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
    "auth/network-request-failed": "No connection. Check your internet and try again.",
    "app/student-id-taken": "That student ID already has an account.",
    "app/save-failed": "Couldn’t finish creating your account. Try again."
  };
  return map[err.code] || "Something went wrong. Try again.";
}

/* ---------- Sign up ---------- */
function initSignup() {
  const form = $("signup-form");
  const btn = form.querySelector("button[type=submit]");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("name").value.trim(), sid = $("studentId").value.trim();
    const email = $("email").value.trim().toLowerCase(), password = $("password").value;
    const needsId = isSchoolDomain(email);
    if (!name) return say("Enter your full name.");
    if (!isSchoolEmail(email)) return say(`Use your school email (ending in ${domainHint}).`);
    if (needsId && !/^82\d{5}$/.test(sid)) return say("Your student ID must be 7 digits and start with 82.");
    if (password.length < 8) return say("Use a password with at least 8 characters.");
    if (password !== $("confirm").value) return say("Passwords don’t match.");

    busy(btn, true);
    try {
      const { user } = await createUserWithEmailAndPassword(auth, email, password);
      // One account per student ID: the ID is a document that can only be created once
      const batch = writeBatch(db);
      if (needsId) batch.set(doc(db, "studentIds", sid), { uid: user.uid });
      batch.set(doc(db, "users", user.uid), { name, email, role: "student", ...(needsId ? { studentId: sid } : {}), createdAt: serverTimestamp() });
      try { await batch.commit(); }
      catch (err) {
        await deleteUser(user).catch(() => {});
        throw Object.assign(new Error("claim"), { code: err.code === "permission-denied" ? "app/student-id-taken" : "app/save-failed" });
      }
      await updateProfile(user, { displayName: name });
      await sendEmailVerification(user);
      await signOut(auth);
      sessionStorage.setItem("pahibalo_flash", JSON.stringify({ m: `Account created. We sent a verification link to ${email}. Verify it, then log in.`, t: "success" }));
      location.href = "login.html";
      return;
    } catch (err) { say(friendly(err)); }
    busy(btn, false, "Create account");
  });
}

/* ---------- Log in ---------- */
function initLogin() {
  const form = $("login-form");
  const btn = form.querySelector("button[type=submit]");
  const resend = $("resend");
  let lastCreds = null;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    resend.hidden = true;
    const email = $("email").value.trim().toLowerCase();
    const password = $("password").value;
    if (!isSchoolEmail(email)) return say(`Use your school email (ending in ${domainHint}).`);

    busy(btn, true);
    try {
      const { user } = await signInWithEmailAndPassword(auth, email, password);
      if (!user.emailVerified) {
        await signOut(auth);
        lastCreds = { email, password };
        resend.hidden = false;
        say("Verify your email first. Open the link we sent you, then log in.");
      } else {
        location.href = "index.html";
        return;
      }
    } catch (err) { say(friendly(err)); }
    busy(btn, false, "Log in");
  });

  resend.addEventListener("click", async () => {
    if (!lastCreds) return;
    try {
      const { user } = await signInWithEmailAndPassword(auth, lastCreds.email, lastCreds.password);
      await sendEmailVerification(user);
      await signOut(auth);
      say("Verification link sent again. Check your inbox and spam folder.", "success");
    } catch (err) { say(friendly(err)); }
  });

  // Forgot password: a small pop-up asks for the school email and sends the reset link
  const dlg = $("forgot-dialog");
  $("forgot").addEventListener("click", (e) => { e.preventDefault(); $("fp-email").value = $("email").value.trim(); dlg.showModal(); });
  $("fp-cancel").addEventListener("click", () => dlg.close());
  $("forgot-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("fp-email").value.trim().toLowerCase();
    if (!isSchoolEmail(email)) return say(`Enter your school email (ending in ${domainHint}).`);
    const b = e.submitter; b.disabled = true;
    try {
      await sendPasswordResetEmail(auth, email);
      dlg.close();
      say(`If ${email} has an account, a reset link is on its way. Check your spam folder too.`, "success");
    } catch (err) { say(friendly(err)); }
    b.disabled = false;
  });
}

/* ---------- Protected pages ---------- */
const ICON = {
  msg: "M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.5A8 8 0 1 1 21 12z",
  bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"
};
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

// Header: messages, notifications, and the initials avatar with its menu
function buildHeader(user) {
  const who = document.querySelector(".who");
  if (!who || who.dataset.built) return;
  who.dataset.built = "1";
  const name = (user.displayName || user.email || "?").trim(), parts = name.split(/\s+/);
  const initials = (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  who.classList.add("who-bar");
  who.innerHTML = `
    <a class="icon-btn" href="messages.html" aria-label="Messages" title="Messages">${svg(ICON.msg)}<span class="badge" data-msg-badge hidden></span></a>
    <div class="dd">
      <button type="button" class="icon-btn" aria-label="Notifications" title="Notifications" aria-expanded="false">${svg(ICON.bell)}<span class="badge" data-bell-badge hidden></span></button>
      <div class="panel" data-panel hidden>
        <div class="panel-head"><strong>Notifications</strong><button type="button" class="link-btn" data-markread>Mark all as read</button></div>
        <div data-notes></div>
      </div>
    </div>
    <div class="dd">
      <button type="button" class="avatar" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu"></button>
      <div class="menu" data-panel role="menu" hidden>
        <div class="menu-name"></div>
        <a role="menuitem" href="profile.html">Profile</a>
        <a role="menuitem" href="settings.html">Settings</a>
        <button type="button" role="menuitem" data-signout>Log out</button>
      </div>
    </div>`;
  who.querySelector(".avatar").textContent = initials;
  who.querySelector(".menu-name").textContent = name;

  const dds = [...who.querySelectorAll(".dd")];
  const closeAll = () => dds.forEach(d => { d.querySelector("[data-panel]").hidden = true; d.querySelector("button").setAttribute("aria-expanded", "false"); });
  dds.forEach(d => d.querySelector("button").addEventListener("click", (e) => {
    e.stopPropagation();
    const p = d.querySelector("[data-panel]"), open = p.hidden;
    closeAll(); p.hidden = !open; e.currentTarget.setAttribute("aria-expanded", String(open));
  }));
  document.addEventListener("click", (e) => { if (!who.contains(e.target)) closeAll(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAll(); });
  who.querySelector("[data-signout]").addEventListener("click", async () => {
    if (!(await confirmBox("Are you sure you want to log out?", "Yes, log out", "Stay logged in"))) return;
    await signOut(auth); location.href = "login.html";
  });

  const list = who.querySelector("[data-notes]"), bellBadge = who.querySelector("[data-bell-badge]");
  import("./notifications.js").then(m => {
    who.querySelector("[data-markread]").addEventListener("click", m.markSeen);
    m.watch(user, ({ notes, unread }) => {
      bellBadge.textContent = unread; bellBadge.hidden = !unread;
      list.textContent = "";
      if (!notes.length) { const p = document.createElement("p"); p.className = "empty pad"; p.textContent = "No notifications yet."; list.append(p); }
      notes.slice(0, 15).forEach(n => {
        const a = document.createElement("a");
        a.className = "note-item" + (n.unread ? " unread" : ""); a.href = n.href; a.textContent = n.text;
        a.addEventListener("click", () => m.markRead(n.id));
        list.append(a);
      });
    });
  });
  import("./inbox.js").then(m => m.watchUnread(user, (n) => {
    const b = who.querySelector("[data-msg-badge]"); b.textContent = n; b.hidden = !n;
  }));
}

function initGuard() {
  onAuthStateChanged(auth, (user) => {
    if (!user || !user.emailVerified) { location.href = "login.html"; return; }

    const first = (user.displayName || user.email).split(" ")[0];
    document.querySelectorAll("[data-user-name]").forEach(el => el.textContent = first);

    // Render the protected page immediately. Role data can load after navigation is usable.
    document.body.dataset.role = "student";
    buildHeader(user);
    document.body.hidden = false;
    initSidebarUI();

    getDoc(doc(db, "users", user.uid)).then((snap) => {
      if (!snap.exists()) return;
      const role = snap.data().role || "student";
      document.body.dataset.role = role;
      if (role === "moderator") document.querySelectorAll('a[href="admin.html"]').forEach(a => a.classList.remove("admin-only"));
    }).catch(() => { /* keep the student role fallback */ });
  });
}

const page = document.body.dataset.page;
if (page === "signup") initSignup();
if (page === "login") initLogin();
if (page === "app") initGuard();