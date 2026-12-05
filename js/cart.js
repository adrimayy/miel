// The order being built, kept in this browser until checkout (no account needed).
// Prices are never stored here: the page and the backend always use the current menu.
const KEY = "miel-order-v1";

function read() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { items: c.items && typeof c.items === "object" ? c.items : {}, slot: typeof c.slot === "string" ? c.slot : "" };
  } catch (_) { return { items: {}, slot: "" }; }
}
let stored = true;
function write(c) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); stored = true; } catch (_) { stored = false; /* private mode: lives for this page only */ }
  memory = c;
  showCount();
  window.dispatchEvent(new Event("cartchange"));
}
let memory = read();
const state = () => (stored ? read() : { items: { ...memory.items }, slot: memory.slot });

/** { breadId: quantity } */
export function cartItems() { return { ...state().items }; }
export function cartCount() { return Object.values(state().items).reduce((t, n) => t + n, 0); }
export function setQty(id, qty) {
  const c = state(); qty = Math.max(0, Math.floor(Number(qty) || 0));
  if (qty) c.items[id] = qty; else delete c.items[id];
  write(c);
}
export function addToCart(id, qty) { setQty(id, (state().items[id] || 0) + qty); }
export function clearCart() { write({ items: {}, slot: state().slot }); }
export function chosenSlot() { return state().slot; }
export function chooseSlot(id) { const c = state(); c.slot = id || ""; write(c); }

/** Lines for the breads still on the menu: [{ p, qty }] */
export function cartLines(products) {
  const items = state().items;
  return products.filter((p) => items[p.id]).map((p) => ({ p, qty: items[p.id] }));
}

/** Updates every bag icon's count on the page. */
let shown = null;
export function showCount() {
  const n = cartCount(), up = shown !== null && n > shown; shown = n;
  document.querySelectorAll("[data-cart-count]").forEach((el) => {
    el.innerHTML = `<span class="num">${n}</span>`; el.hidden = !n;
    if (up) { el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); } // a little bounce when a loaf is added
  });
  document.querySelectorAll("[data-cart-link]").forEach((el) => el.setAttribute("aria-label", n ? `Your order, ${n} ${n === 1 ? "loaf" : "loaves"}` : "Your order"));
}
window.addEventListener("storage", (e) => { if (e.key === KEY) { memory = read(); showCount(); window.dispatchEvent(new Event("cartchange")); } });
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", showCount); else showCount();
