// A small tap you can feel when the order changes.
// Android: the vibration API. iPhone (iOS 18+): Safari has no vibration API, but toggling a hidden
// switch control plays the system's own light tap, so we flip one. Must run inside the tap itself.
const UA = navigator.userAgent || "";
const IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
let sw = null;
function iosSwitch() {
  if (sw) return sw;
  sw = document.createElement("label");
  sw.setAttribute("aria-hidden", "true");
  sw.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
  const i = document.createElement("input"); i.type = "checkbox"; i.setAttribute("switch", ""); i.tabIndex = -1;
  sw.appendChild(i); document.body.appendChild(sw);
  return sw;
}
/** kind: "add" (a firmer tap), "remove" or "light". */
export function haptic(kind = "light") {
  try {
    if (navigator.vibrate) { navigator.vibrate(kind === "add" ? 18 : 10); return; }
    if (IOS) { iosSwitch().click(); if (kind === "add") setTimeout(() => iosSwitch().click(), 90); }
  } catch (_) {}
}
