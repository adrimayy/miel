// Delivery-time picker: a bottom sheet listing open times grouped by day.
// Shared by the home bar and checkout so both look and behave the same.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const X = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

function sheet() {
  let d = document.getElementById("whenSheet");
  if (d) return d;
  d = document.createElement("dialog");
  d.className = "sheet"; d.id = "whenSheet"; d.setAttribute("aria-labelledby", "whenTitle");
  d.innerHTML = `<form method="dialog"><div class="sheet-head"><h2 class="serif" id="whenTitle">Delivery time</h2><button class="sheet-x" value="close" aria-label="Close">${X}</button></div>
    <p class="small muted" style="margin:0 0 6px" id="whenNote">Free delivery to your door.</p><div id="whenList"></div>
    <button type="button" class="when-none" id="whenNone" hidden>None of these work? <b>Ask for another day or time</b></button></form>`;
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // tap outside closes
  document.body.appendChild(d);
  return d;
}

export function openWhenSheet(slots, currentId, onPick, note, onNone) {
  const d = sheet(), list = d.querySelector("#whenList"), days = [];
  const none = d.querySelector("#whenNone"); none.hidden = !onNone; none.onclick = () => { d.close(); onNone && onNone(); };
  d.querySelector("#whenNote").textContent = note || "Free delivery to your door.";
  slots.forEach((x) => { let g = days.find((y) => y.date === x.date); if (!g) days.push(g = { date: x.date, label: x.date_label, by: x.order_by, items: [] }); g.items.push(x); });
  list.innerHTML = days.map((g) => `<div class="when-day"><div class="when-date"><span>${esc(g.label)}</span>${g.by ? `<span class="small muted">Order by ${esc(g.by.replace(/ (night|en la noche)/, ""))}</span>` : ""}</div>` +
    g.items.map((x) => `<button type="button" class="when-opt${x.id === currentId ? " on" : ""}" data-slot="${esc(x.id)}" aria-pressed="${x.id === currentId}"><span>${esc(x.time_label)}</span><span class="tick" aria-hidden="true"></span></button>`).join("") + `</div>`).join("");
  list.querySelectorAll("[data-slot]").forEach((b) => { b.onclick = () => { onPick(b.dataset.slot); d.close(); }; });
  if (d.showModal) d.showModal(); else d.setAttribute("open", "");
  (list.querySelector(".on") || list.querySelector("button"))?.focus();
}
