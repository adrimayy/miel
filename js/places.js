// Address suggestions as you type, limited to the South Fork (Google Places, "New" API).
// Picking a suggestion fills in street, town, apt and ZIP, already verified, so nothing has to be checked
// afterwards. Without a key (MAPS_KEY in config.js) this does nothing and the old address check is used.
import { MAPS_KEY } from "./config.js?v=2026-12-04p";

const AREA = { west: -72.75, south: 40.80, east: -71.85, north: 41.20 }; // Sag Harbor to Montauk
let lib = null;

function loadPlaces() {
  if (lib) return lib;
  lib = new Promise((ok, bad) => {
    if (window.google && google.maps && google.maps.importLibrary) return ok();
    window.__mielMapsReady = ok;
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&v=weekly&loading=async&callback=__mielMapsReady`;
    s.async = true; s.onerror = bad;
    document.head.appendChild(s);
  }).then(() => google.maps.importLibrary("places"));
  return lib;
}

const part = (comps, type, short) => {
  const c = (comps || []).find((x) => (x.types || []).includes(type));
  return c ? (short ? c.shortText : c.longText) || "" : "";
};

/** Adds suggestions under `input`. onPick({ street, town, unit, zip, formatted }) runs when one is chosen. */
export function attachPlaces(input, onPick) {
  if (!MAPS_KEY || !input) return false;
  const wrap = document.createElement("div"); wrap.className = "ac-wrap";
  input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
  const list = document.createElement("ul"); list.className = "ac-list"; list.id = input.id + "-ac"; list.setAttribute("role", "listbox"); list.hidden = true;
  wrap.appendChild(list);
  input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id); input.setAttribute("aria-expanded", "false");

  let token = null, items = [], active = -1, seq = 0, timer;
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const highlight = (i) => {
    active = i;
    [...list.children].forEach((li, j) => { li.classList.toggle("on", j === i); li.setAttribute("aria-selected", j === i); });
    if (i >= 0) input.setAttribute("aria-activedescendant", list.id + "-" + i); else input.removeAttribute("aria-activedescendant");
  };
  const render = () => {
    if (!items.length) { close(); return; }
    list.innerHTML = items.map((s, i) => {
      const p = s.placePrediction;
      const main = p.mainText ? p.mainText.text : p.text.text, sub = p.secondaryText ? p.secondaryText.text.replace(/, USA$/, "") : "";
      return `<li role="option" id="${list.id}-${i}" data-i="${i}"><b></b><span></span></li>`.replace("<b></b>", `<b>${esc(main)}</b>`).replace("<span></span>", `<span>${esc(sub)}</span>`);
    }).join("") + '<li class="ac-by" aria-hidden="true">powered by <span>Google</span></li>';
    list.hidden = false; input.setAttribute("aria-expanded", "true"); highlight(-1);
  };
  async function suggest() {
    const q = input.value.trim(), mine = ++seq;
    if (q.length < 3 || !/\d/.test(q)) { items = []; close(); return; } // wait for the house number
    try {
      const { AutocompleteSuggestion, AutocompleteSessionToken } = await loadPlaces();
      token = token || new AutocompleteSessionToken();
      const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: q, sessionToken: token, includedRegionCodes: ["us"], locationRestriction: AREA,
        includedPrimaryTypes: ["street_address", "premise", "subpremise"],
      });
      if (mine !== seq) return; // they kept typing
      items = (suggestions || []).filter((s) => s.placePrediction).slice(0, 5);
      render();
    } catch (e) { console.warn("Address suggestions unavailable", e); items = []; close(); }
  }
  async function pick(i) {
    const s = items[i]; if (!s) return;
    close();
    try {
      const place = s.placePrediction.toPlace();
      await place.fetchFields({ fields: ["addressComponents", "formattedAddress"] });
      token = null; // a pick ends the session
      const c = place.addressComponents;
      const number = part(c, "street_number"), route = part(c, "route", true);
      const town = part(c, "locality") || part(c, "sublocality") || part(c, "neighborhood") || part(c, "administrative_area_level_3");
      const zip = part(c, "postal_code"), unit = part(c, "subpremise");
      onPick({ street: [number, route].filter(Boolean).join(" ") + (town ? ", " + town : ""), town, unit, zip, number,
               formatted: `${number} ${route}${town ? ", " + town : ""}, NY ${zip}` });
    } catch (e) { console.warn("Couldn't read that address", e); }
  }
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(suggest, 150); });
  input.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); highlight(Math.min(items.length - 1, active + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); highlight(Math.max(-1, active - 1)); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); e.stopPropagation(); pick(active); }
    else if (e.key === "Escape") close();
  }, true);
  list.addEventListener("mousedown", (e) => { const li = e.target.closest("[data-i]"); if (li) { e.preventDefault(); pick(Number(li.dataset.i)); } });
  input.addEventListener("blur", () => setTimeout(close, 120));
  return true;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
