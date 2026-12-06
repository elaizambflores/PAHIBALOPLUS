import { auth } from "./firebase-config.js";
import { onAuthStateChanged, EmailAuthProvider, reauthenticateWithCredential, sendPasswordResetEmail }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getTheme, setTheme } from "./theme.js";
import { toast } from "./toast.js";

const $ = (id) => document.getElementById(id);
let user = null;
onAuthStateChanged(auth, u => { if (u) user = u; });

$("dark").checked = getTheme() === "dark";
$("dark").addEventListener("change", (e) => { setTheme(e.target.checked ? "dark" : "light"); toast(e.target.checked ? "Dark mode on." : "Dark mode off."); });

const dlg = $("pw-dialog");
$("open-pw").addEventListener("click", () => {
  if (!user) return;
  $("pw-email").textContent = user.email;
  $("pw-form").hidden = false; $("pw-done").hidden = true; $("pw-form").reset();
  dlg.showModal();
});
["pw-cancel", "pw-close"].forEach(id => $(id).addEventListener("click", () => dlg.close()));
$("show-pw").addEventListener("change", (e) => { $("cur").type = e.target.checked ? "text" : "password"; });

$("pw-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const cur = $("cur").value;
  if (!cur) return toast("Enter your current password.", "error");
  const btn = e.submitter; btn.disabled = true;
  try {
    // Step 1: confirm it's really them. Step 2: email a link. Step 3 happens when they open it.
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, cur));
    await sendPasswordResetEmail(auth, user.email);
    $("pw-form").hidden = true; $("pw-done").hidden = false;
    toast("Confirmation email sent to " + user.email + ".");
  } catch (err) {
    const map = {
      "auth/invalid-credential": "Your current password is incorrect.",
      "auth/wrong-password": "Your current password is incorrect.",
      "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
      "auth/network-request-failed": "No connection. Check your internet and try again."
    };
    toast(map[err.code] || "Couldn’t send the confirmation email. Try again.", "error");
  }
  btn.disabled = false;
});