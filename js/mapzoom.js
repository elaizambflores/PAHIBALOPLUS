// Adds zoom (buttons or Ctrl + scroll), drag-to-pan, and a full-screen button to a campus map element.
// Buildings are positioned in percentages, so zooming just makes the map wider and everything scales with it.
// The returned setBase(n) sets the map's default size (saved by the admin and used for every student).
const ICON = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

export function enableZoom(map, { pan = true } = {}) {
  const none = { setBase() {} };
  if (!map || map.closest(".map-frame")) return none;

  const frame = document.createElement("div");
  frame.className = "map-frame" + (map.classList.contains("small") ? " small" : "");
  const vp = document.createElement("div");
  vp.className = "map-viewport";
  map.before(frame); vp.append(map); frame.append(vp);

  const ctl = document.createElement("div");
  ctl.className = "zoom-ctl";
  ctl.innerHTML =
    `<button type="button" data-z="out" title="Zoom out" aria-label="Zoom out">${svg("minus")}</button>` +
    `<span class="zlabel" aria-live="polite">100%</span>` +
    `<button type="button" data-z="in" title="Zoom in" aria-label="Zoom in">${svg("plus")}</button>` +
    `<span class="sep"></span>` +
    `<button type="button" data-z="fit" title="Reset to default size" aria-label="Reset to default size">${svg("reset")}</button>` +
    `<button type="button" data-z="full" title="Full screen" aria-label="Full screen">${svg("full")}</button>`;
  frame.append(ctl);
  const label = ctl.querySelector(".zlabel"), fullBtn = ctl.querySelector('[data-z="full"]');
  let z = 1, base = 1, touched = false, panning = null;

  function setZoom(next, ax, ay) {
    next = Math.min(4, Math.max(1, next));
    const r = map.getBoundingClientRect();
    z = next; map.style.width = z * 100 + "%"; label.textContent = Math.round(z * 100) + "%";
    vp.classList.toggle("zoomed", pan && z > 1);
    if (!r.width) return; // map is hidden right now (inactive tab)
    const v = vp.getBoundingClientRect();
    ax = ax ?? v.left + vp.clientWidth / 2; ay = ay ?? v.top + vp.clientHeight / 2;
    const fx = (ax - r.left) / r.width, fy = (ay - r.top) / r.height, r2 = map.getBoundingClientRect();
    vp.scrollLeft += r2.left + fx * r2.width - ax;   // keep the point under the cursor in place
    vp.scrollTop += r2.top + fy * r2.height - ay;
  }
  function toggleFull(on) {
    const open = on ?? !frame.classList.contains("full");
    frame.classList.toggle("full", open);
    document.documentElement.style.overflow = open ? "hidden" : "";
    fullBtn.innerHTML = svg(open ? "close" : "full");
    const t = open ? "Close full screen" : "Full screen";
    fullBtn.title = t; fullBtn.setAttribute("aria-label", t);
  }

  ctl.addEventListener("click", (e) => {
    const k = e.target.closest("[data-z]")?.dataset.z;
    if (k === "in") { touched = true; setZoom(z * 1.5); }
    if (k === "out") { touched = true; setZoom(z / 1.5); }
    if (k === "fit") { touched = false; setZoom(base); vp.scrollTo(0, 0); }
    if (k === "full") toggleFull();
  });
  vp.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); touched = true;
    setZoom(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
  }, { passive: false });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && frame.classList.contains("full")) toggleFull(false); });

  if (pan) {
    map.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || z <= 1 || e.target.closest("button,[data-id]")) return;
      panning = { x: e.clientX, y: e.clientY, l: vp.scrollLeft, t: vp.scrollTop };
      map.setPointerCapture(e.pointerId); vp.classList.add("panning");
    });
    map.addEventListener("pointermove", (e) => {
      if (!panning) return;
      vp.scrollLeft = panning.l - (e.clientX - panning.x);
      vp.scrollTop = panning.t - (e.clientY - panning.y);
    });
    ["pointerup", "pointercancel"].forEach(t => map.addEventListener(t, () => { panning = null; vp.classList.remove("panning"); }));
  }

  return {
    // Applies the default size unless the person has already zoomed on their own (or force is true)
    setBase(b, force) { base = Math.min(4, Math.max(1, +b || 1)); if (force || !touched) { setZoom(base); vp.scrollTo(0, 0); } }
  };
}