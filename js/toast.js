// Pop-up messages: toast("Saved.") or toast("Couldn’t save.", "error"). Also available as window.toast.
export function toast(message, type = "success") {
  let box = document.getElementById("toasts");
  if (!box) { box = document.createElement("div"); box.id = "toasts"; box.setAttribute("aria-live", "polite"); document.body.append(box); }
  const t = document.createElement("div");
  t.className = "toast " + type; t.setAttribute("role", type === "error" ? "alert" : "status");
  t.textContent = message; box.append(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, 4500);
}
window.toast = toast;

// A yes/no pop-up: const ok = await confirmBox("Are you sure?", "Yes", "Cancel")
export function confirmBox(message, ok = "Yes", cancel = "Cancel") {
  return new Promise((resolve) => {
    const d = document.createElement("dialog"); d.className = "confirm";
    const p = document.createElement("p"); p.textContent = message;
    const row = document.createElement("div"); row.className = "actions";
    const yes = document.createElement("button"); yes.type = "button"; yes.className = "btn"; yes.textContent = ok;
    const no = document.createElement("button"); no.type = "button"; no.className = "btn ghost"; no.textContent = cancel;
    row.append(yes, no); d.append(p, row); document.body.append(d);
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    yes.onclick = () => done(true); no.onclick = () => done(false);
    d.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
    d.showModal(); no.focus();
  });
}
window.confirmBox = confirmBox;

// A pop-up with a list to choose from: const reason = await pickBox("Why?", ["A", "B"], "Report"). Returns null if cancelled.
export function pickBox(message, choices, ok = "Submit", cancel = "Cancel") {
  return new Promise((resolve) => {
    const d = document.createElement("dialog"); d.className = "confirm";
    const p = document.createElement("p"); p.textContent = message;
    const sel = document.createElement("select"); sel.setAttribute("aria-label", message);
    choices.forEach(c => { const o = document.createElement("option"); o.textContent = c; sel.append(o); });
    const row = document.createElement("div"); row.className = "actions";
    const yes = document.createElement("button"); yes.type = "button"; yes.className = "btn"; yes.textContent = ok;
    const no = document.createElement("button"); no.type = "button"; no.className = "btn ghost"; no.textContent = cancel;
    row.append(yes, no); d.append(p, sel, row); document.body.append(d);
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    yes.onclick = () => done(sel.value); no.onclick = () => done(null);
    d.addEventListener("cancel", (e) => { e.preventDefault(); done(null); });
    d.showModal(); sel.focus();
  });
}
window.pickBox = pickBox;