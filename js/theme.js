// Light or dark theme, remembered on this device. Imported by auth.js so every page applies it.
const KEY = "pahibalo_theme";
export const getTheme = () => { try { return localStorage.getItem(KEY) || "light"; } catch { return "light"; } };
export function setTheme(t) {
  try { localStorage.setItem(KEY, t); } catch {}
  document.documentElement.dataset.theme = t;
}
document.documentElement.dataset.theme = getTheme();