// Loads instantly: no Firebase, no backend call. The backend publishes menu.json (breads, prices, ZIPs,
// open delivery times) whenever any of it changes, and GitHub Pages serves it like any other file.
export const $ = (id) => document.getElementById(id);
export const qs = (name) => new URLSearchParams(location.search).get(name);
export const money = (cents) => "$" + (Number(cents) / 100).toFixed(2);
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

import "./copy-email.js?v=2026-12-04t";
import { getLang, esDates, addTerms } from "./i18n.js?v=2026-12-04t";

export async function loadMenu() {
  return tidy(await fetchMenu());
}

// Older menus (before the photo and detail columns) still work.
const SAMPLE = { "country-loaf": ["img/country-1.jpg", "img/country-2.jpg", "img/country-video.mp4", "img/country-video-2.mp4"], "whole-wheat": ["img/wheat-slices.jpg"], "seeded-rye": ["img/wheat-slices.jpg"],
  "pepper-jack": ["img/pepperjack.jpg", "img/pepperjack-2.jpg"], "cranberry-walnut": ["img/cranberry.jpg", "img/cranberry-loaf.jpg"],
  "raisin": ["img/cranberry.jpg", "img/cranberry-loaf.jpg"] };
// Spanish names until the Sheet has its own (name_es / description_es columns).
const ES_NAMES = {
  "country-loaf": ["Pan de campo", "Masa madre blanca clásica."],
  "whole-wheat": ["Integral", "Masa madre de trigo integral."],
  "pepper-jack": ["Pepper Jack", "Masa madre con queso pepper jack horneado adentro."],
  "cranberry-walnut": ["Arándano y nuez", "Masa madre con arándanos secos y nueces."],
};
function tidy(m) {
  const es = getLang() === "es";
  m.products = (m.products || []).map((p) => {
    const q = { ingredients: "", size: "", storage: "", ...p,
      photos: Array.isArray(p.photos) && p.photos.length ? p.photos : (SAMPLE[p.id] || []) };
    if (es) {
      q.name_en = q.name;
      q.name = q.name_es || (ES_NAMES[q.id] || [])[0] || q.name;
      q.description = q.description_es || (ES_NAMES[q.id] || [])[1] || q.description;
      q.ingredients = q.ingredients_es || q.ingredients; q.size = q.size_es || q.size; q.storage = q.storage_es || q.storage;
      if (q.name !== q.name_en) addTerms({ [q.name_en]: q.name });
    }
    return q;
  });
  m.slots = (m.slots || []).map((s) => (es ? { ...s, date_label: esDates(s.date_label), time_label: esDates(s.time_label),
    label: esDates(s.label), order_by: esDates(s.order_by) } : s));
  return m;
}

async function fetchMenu() {
  try {
    const res = await fetch("menu.json", { cache: "no-cache" }); // quick check that it's the latest copy
    if (res.ok) return await res.json();
  } catch (_) { /* fall through */ }
  // Before the first publish, ask the backend instead (slower).
  const { api } = await import("./app.js?v=2026-12-04t");
  const [cat, slots] = await Promise.all([api("getCatalog"), api("getSlots")]);
  return { ...cat, slots };
}

/** "Questions? Text or call Lucia at (631) 555-0100 or email …" from the menu's contact details (blank if none set). */
export function contactLine(c) {
  if (!c || (!c.phone && !c.email)) return "";
  const who = c.name ? esc(c.name) : "us";
  const parts = [];
  if (c.phone) parts.push(`text or call ${who} at <a href="sms:${esc(c.phone)}">${esc(c.phone_pretty)}</a>`);
  if (c.email) parts.push(`email <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`);
  const text = parts.join(" or ");
  return "Questions? " + text[0].toUpperCase() + text.slice(1) + ".";
}
