// Loads instantly: no Firebase, no backend call. The backend publishes menu.json (breads, prices, ZIPs,
// open delivery times) whenever any of it changes, and GitHub Pages serves it like any other file.
export const $ = (id) => document.getElementById(id);
export const qs = (name) => new URLSearchParams(location.search).get(name);
export const money = (cents) => "$" + (Number(cents) / 100).toFixed(2);
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

import "./copy-email.js?v=2026-12-06c";
import { getLang, esDates, addTerms } from "./i18n.js?v=2026-12-06c";

export async function loadMenu() {
  return tidy(await fetchMenu());
}

// Older menus (before the photo and detail columns) still work.
const SAMPLE = { "country-loaf": ["img/country-1.jpg", "img/country-2.jpg", "img/country-video.mp4", "img/country-video-2.mp4"], "whole-wheat": ["img/wheat-slices.jpg"], "seeded-rye": ["img/wheat-slices.jpg"],
  "pepper-jack": ["img/pepperjack.jpg", "img/pepperjack-2.jpg"], "cranberry-walnut": ["img/cranberry.jpg", "img/cranberry-loaf.jpg"],
  "raisin": ["img/cranberry.jpg", "img/cranberry-loaf.jpg"] };
// Spanish names until the Sheet has its own (name_es / description_es columns).
const ES_NAMES = {
  "country-loaf": ["Pan de Campo", "Masa madre blanca clásica."],
  "whole-wheat": ["Integral", "Masa madre de trigo integral."],
  "pepper-jack": ["Pepper Jack", "Masa madre con queso pepper jack."],
  "cranberry-walnut": ["Arándano y Nuez", "Masa madre con arándanos secos y nueces."],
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
  const { api } = await import("./app.js?v=2026-12-06c");
  const [cat, slots] = await Promise.all([api("getCatalog"), api("getSlots")]);
  return { ...cat, slots };
}

/** "Questions? Text or call Lucy at (631) 555-0100 or email …" from the menu's contact details (blank if none set). */
export function contactLine(c) {
  if (!c || (!c.phone && !c.email)) return "";
  const who = c.name ? esc(c.name) : "us";
  const parts = [];
  if (c.phone) parts.push(`text or call ${who} at <a href="sms:${esc(c.phone)}">${esc(c.phone_pretty)}</a>`);
  if (c.email) parts.push(`email <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`);
  const text = parts.join(" or ");
  return "Questions? " + text[0].toUpperCase() + text.slice(1) + ".";
}

/** The delivery sentences on the home page and at checkout, written from the schedule in Settings
 *  (menu.delivery), in the page's language. Returns null for an older menu without the schedule. */
export function deliveryText(m) {
  const d = m && m.delivery;
  if (!d || !Array.isArray(d.days) || !d.days.length) return null;
  const es = getLang() === "es";
  const EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const SP = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const day = (i) => (es ? SP : EN)[i];
  const parts = (t) => { const [h, mi] = String(t).split(":").map(Number); return { n: (h % 12 || 12) + (mi ? ":" + String(mi).padStart(2, "0") : ""), pm: h >= 12 }; };
  const mer = (pm) => (es ? (pm ? " p. m." : " a. m.") : (pm ? "pm" : "am"));
  const range = (t) => {
    const a = parts(t.start), b = parts(t.end);
    if (es) return a.pm === b.pm ? `de ${a.n} a ${b.n}${mer(b.pm)}` : `de ${a.n}${mer(a.pm)} a ${b.n}${mer(b.pm)}`;
    return a.pm === b.pm ? `${a.n}–${b.n}${mer(b.pm)}` : `${a.n}${mer(a.pm)}–${b.n}${mer(b.pm)}`;
  };
  const days = d.days.map((g) => `${es ? "el " : ""}${day(g.weekday)}, ${g.times.map(range).join(es ? " o " : " or ")}`).join(es ? ", o " : ", or ");
  const c = parts(d.cutoff_time || "23:59"), late = Number(String(d.cutoff_time || "23:59").split(":")[0]) >= 18;
  const cutoff = es ? `el ${day(d.cutoff_weekday)} ${late ? "en la noche" : "a las " + c.n + mer(c.pm)}` : `${day(d.cutoff_weekday)} ${late ? "night" : "at " + c.n + mer(c.pm)}`;
  // The bread is made on the days between the cutoff and the delivery (only said when there's one delivery day).
  let bake = "";
  if (d.days.length === 1) {
    const between = [];
    for (let k = (d.cutoff_weekday + 1) % 7; k !== d.days[0].weekday && between.length < 7; k = (k + 1) % 7) between.push(k);
    const a = day(between[0]), z = day(between[between.length - 1]);
    if (between.length === 1) bake = es ? `el ${a}` : `on ${a}`;
    else if (between.length === 2) bake = es ? `entre ${a} y ${z}` : `over ${a} and ${z}`;
    else if (between.length > 2) bake = es ? `de ${a} a ${z}` : `from ${a} to ${z}`;
  }
  const dot = (x) => (x.endsWith(".") ? x : x + ".");
  const one = d.days.length === 1 ? day(d.days[0].weekday) : "";
  return es ? {
    checkout: `${dot("Entregamos " + days)} ${dot(`Los pedidos cierran ${cutoff}${bake ? `, porque el pan se hace ${bake}` : ""}`)}`, // "p. m." already ends in a period
    hero: bake ? `Panes de fermentación natural, hechos ${bake}, y llevados a tu puerta el ${one}.` : "Panes de fermentación natural, hechos con calma y llevados a tu puerta.",
  } : {
    checkout: `We deliver on ${days}. Orders close ${cutoff}${bake ? `, since the bread is made ${bake}` : ""}.`,
    hero: bake ? `Naturally leavened loaves, made ${bake}, and brought to your door on ${one}.` : "Naturally leavened loaves, made slowly and brought to your door.",
  };
}
/** Puts one of those sentences on the page (already in the right language, so the translator leaves it alone). */
export function setDeliveryText(el, text) { if (el && text) { el.setAttribute("translate", "no"); el.textContent = text; } }
