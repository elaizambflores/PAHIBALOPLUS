/* sidebar.js: PAHIBALO+ sidebar presentation layer.
 *
 * UI only. It never creates, replaces or re-binds the existing header
 * elements: it adds icons, label spans, a toggle, a drawer button and an
 * active pill AROUND what auth.js already rendered, so every ID, data-role
 * hook, badge, onSnapshot subscription and click handler keeps working.
 *
 * Usage (in auth.js, once, right after the header is in the DOM and
 * before the page is un-hidden):
 *     import { initSidebarUI } from './sidebar.js';
 *     initSidebarUI();
 */

const COLLAPSE_KEY = 'pahibalo.sidebar';       // 'collapsed' | 'expanded'
const PILL_KEY = 'pahibalo.sidebar.pillY';     // sessionStorage: lets the pill glide between pages
const MOBILE_QUERY = '(max-width: 760px)';
const AUTO_RAIL_BELOW = 1100;                  // first visit on a narrower screen starts as a rail

/* Stroke icons (24x24 viewBox), keyed by the page a link points to */
const ICONS = {
  'index.html':      ['M3 11.5 12 4l9 7.5', 'M5.5 10v9.5h4.5V14h4v5.5h4.5V10'],
  'lost-found.html': ['M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z', 'M12 8.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6z'],
  'memos.html':      ['M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z', 'M14 3.5V8h4.5', 'M9 13h6', 'M9 16.5h4'],
  'corner.html':     ['M20.5 12a7.5 7.5 0 0 1-10.9 6.7L4.5 20l1.3-4.4A7.5 7.5 0 1 1 20.5 12z', 'M9 12h.01', 'M12 12h.01', 'M15 12h.01'],
  'admin.html':      ['M12 3.2 19.5 6v5.6c0 4.3-3 7.7-7.5 9.2-4.5-1.5-7.5-4.9-7.5-9.2V6z', 'M9 12l2.2 2.2L15.2 10'],
  fallback:          ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z']
};

function makeIcon(paths) {
  const host = document.createElement('span');
  host.innerHTML = '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    paths.map((d) => '<path d="' + d + '"/>').join('') + '</svg>';
  return host.firstChild;
}

function pageOf(link) {
  try {
    const name = new URL(link.getAttribute('href') || '', location.href).pathname.split('/').pop();
    return name || 'index.html';
  } catch (e) { return ''; }
}

/* Wrap an element's own text in .nav-label (once) and remember it for the tooltip */
function ensureLabel(el, fallbackText) {
  let label = el.querySelector(':scope > .nav-label');
  if (!label) {
    label = document.createElement('span');
    label.className = 'nav-label';
    const texts = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    if (texts.length) texts.forEach((n) => label.append(n));
    else label.textContent = fallbackText || '';
    const icon = el.querySelector(':scope > svg');
    if (icon) icon.after(label); else el.prepend(label);
  }
  if (!el.dataset.tip) el.dataset.tip = label.textContent.trim();
}

export function initSidebarUI() {
  const bar = document.querySelector('.topbar');
  const nav = bar && bar.querySelector('nav');
  if (!bar || !nav || bar.dataset.sidebar === 'ready') return;
  bar.dataset.sidebar = 'ready';

  const body = document.body;
  const mobile = window.matchMedia(MOBILE_QUERY);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const whoBar = bar.querySelector('.who-bar');
  const brand = bar.querySelector('.brand');
  if (!bar.id) bar.id = 'sidebar';

  /* ---------- Static pieces (created once) ---------- */
  const head = document.createElement('div');
  head.className = 'sb-head';
  bar.prepend(head);
  if (brand) {
    const text = document.createElement('span');
    text.className = 'brand-text';
    while (brand.firstChild) text.append(brand.firstChild);
    const mark = document.createElement('i');
    mark.className = 'brand-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = 'P';
    brand.append(mark, text);
    brand.dataset.tip = 'Pahibalo+ home';
    brand.classList.add('sb-item');
    head.append(brand);
  }

  const pill = document.createElement('span');
  pill.className = 'nav-pill';
  pill.setAttribute('aria-hidden', 'true');
  nav.prepend(pill);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sb-toggle';
  toggle.setAttribute('aria-controls', bar.id);
  toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
  bar.append(toggle);

  const burger = document.createElement('button');
  burger.type = 'button';
  burger.className = 'sb-burger';
  burger.setAttribute('aria-label', 'Open menu');
  burger.setAttribute('aria-controls', bar.id);
  burger.setAttribute('aria-expanded', 'false');
  burger.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>';

  const backdrop = document.createElement('div');
  backdrop.className = 'sb-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');

  const tip = document.createElement('div');
  tip.className = 'sb-tip';
  tip.setAttribute('role', 'presentation');

  body.append(burger, backdrop, tip);

  /* ---------- Idempotent enhancement of whatever auth.js rendered ---------- */
  function enhance() {
    nav.querySelectorAll('a').forEach((a) => {
      a.classList.add('sb-item');
      if (!a.querySelector(':scope > svg')) {
        a.prepend(makeIcon(ICONS[pageOf(a)] || ICONS.fallback));
      }
      ensureLabel(a);
    });

    if (!whoBar) return;
    whoBar.querySelectorAll('.icon-btn').forEach((btn) => {
      btn.classList.add('sb-item');
      const name = btn.getAttribute('aria-label') || btn.getAttribute('title') || '';
      if (btn.hasAttribute('title')) btn.removeAttribute('title');   // our tooltip replaces the native one
      ensureLabel(btn, name);
      if (name && !btn.dataset.tip) btn.dataset.tip = name;
    });

    const avatar = whoBar.querySelector('.avatar');
    const menu = avatar && (avatar.closest('.user-menu') || avatar.closest('.dd'));
    if (avatar && menu) {
      menu.classList.add('user-menu');
      let label = menu.querySelector(':scope > .user-label');
      if (!label) {
        label = document.createElement('span');
        label.className = 'user-label nav-label';
        label.addEventListener('click', () => avatar.click());   // reuses the existing open/close handler
        avatar.after(label);
      }
      const nameEl = menu.querySelector('.menu-name');
      const name = ((nameEl && nameEl.textContent) || '').trim();
      if (label.textContent !== name) label.textContent = name;
      avatar.classList.add('sb-item');
      avatar.dataset.tip = name || 'Account';
    }
  }

  /* ---------- Collapse / expand (persisted) ---------- */
  let stored = null;
  try { stored = localStorage.getItem(COLLAPSE_KEY); } catch (e) { /* storage blocked: fall back to defaults */ }
  let collapsed = stored ? stored === 'collapsed' : window.innerWidth < AUTO_RAIL_BELOW;

  function setCollapsed(next, persist) {
    collapsed = next;
    body.classList.toggle('sb-collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    hideTip();
    if (persist) {
      try { localStorage.setItem(COLLAPSE_KEY, collapsed ? 'collapsed' : 'expanded'); } catch (e) { /* ignore */ }
    }
  }

  /* ---------- Mobile drawer ---------- */
  function setOpen(open) {
    body.classList.toggle('sb-open', open);
    burger.setAttribute('aria-expanded', String(open));
    bar.inert = mobile.matches && !open;      // closed drawer must not be tabbable
    hideTip();
  }
  function syncViewport() {
    if (!mobile.matches) body.classList.remove('sb-open');
    bar.inert = mobile.matches && !body.classList.contains('sb-open');
    burger.setAttribute('aria-expanded', String(body.classList.contains('sb-open')));
  }

  /* ---------- Tooltips on the collapsed rail ---------- */
  function showTip(el) {
    if (!body.classList.contains('sb-collapsed') || mobile.matches || !el.dataset.tip) return hideTip();
    const r = el.getBoundingClientRect();
    tip.textContent = el.dataset.tip;
    tip.style.top = r.top + r.height / 2 + 'px';
    tip.style.left = r.right + 14 + 'px';
    tip.classList.add('on');
  }
  function hideTip() { tip.classList.remove('on'); }

  /* ---------- Floating active pill ---------- */
  function activeLink() {
    const a = nav.querySelector('a[aria-current="page"]');
    return a && a.offsetParent ? a : null;
  }
  function setPill(y, h) {
    pill.style.height = h + 'px';
    pill.style.transform = 'translateY(' + y + 'px)';
    pill.style.opacity = '1';
  }
  function placePill() {
    const a = activeLink();
    if (!a) { pill.style.opacity = '0'; return; }
    setPill(a.offsetTop, a.offsetHeight);
    try { sessionStorage.setItem(PILL_KEY, String(a.offsetTop)); } catch (e) { /* ignore */ }
  }
  function startPill() {
    const a = activeLink();
    if (a) {
      let prev = null;
      try { prev = sessionStorage.getItem(PILL_KEY); } catch (e) { /* ignore */ }
      // Start where the pill was on the previous page, then glide to the new item
      setPill(prev !== null && !reduceMotion.matches ? Number(prev) : a.offsetTop, a.offsetHeight);
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      body.classList.add('sb-ready');     // transitions only switch on after the first paint
      placePill();
    }));
  }

  /* ---------- Wire up ---------- */
  enhance();
  setCollapsed(collapsed, false);
  body.classList.add('has-sidebar');
  syncViewport();

  toggle.addEventListener('click', () => setCollapsed(!collapsed, true));
  burger.addEventListener('click', () => setOpen(true));
  backdrop.addEventListener('click', () => setOpen(false));
  nav.addEventListener('click', (e) => { if (e.target.closest('a') && mobile.matches) setOpen(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && body.classList.contains('sb-open')) { setOpen(false); burger.focus(); }
  });
  if (mobile.addEventListener) mobile.addEventListener('change', syncViewport);
  else mobile.addListener(syncViewport);

  bar.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const item = e.target.closest('.sb-item');
    if (item) showTip(item); else hideTip();
  });
  bar.addEventListener('pointerleave', hideTip);
  bar.addEventListener('focusin', (e) => { const item = e.target.closest('.sb-item'); if (item) showTip(item); else hideTip(); });
  bar.addEventListener('focusout', hideTip);
  bar.addEventListener('click', hideTip);
  nav.addEventListener('scroll', hideTip, { passive: true });

  // Start the pill once the nav has real size (the body may still be hidden until auth resolves)
  let started = false;
  new ResizeObserver(() => {
    if (!started) { if (!nav.offsetHeight) return; started = true; startPill(); } else placePill();
  }).observe(nav);

  // If auth.js re-renders badges/menus or sets aria-current later, re-apply our additions
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; enhance(); if (started) placePill(); });
  }).observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current'] });
}
