// Tapping Miel's email address copies it, and a small note offers where to write from:
// Gmail · Outlook · Mail app (on phones, Gmail and Outlook open in their apps). The pick is remembered, so next time a tap opens it straight away.
const ES = () => document.documentElement.lang === "es";
const PREF = "miel-mail-pref";
const enc = encodeURIComponent;
const WHERE = {
  gmail: (to) => `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(to)}`,
  outlook: (to) => `https://outlook.live.com/mail/0/deeplink/compose?to=${enc(to)}`,
  app: (to) => `mailto:${to}`,
};
// On phones, Gmail and Outlook open in their apps instead of the website. On Android, a phone without
// the app falls back to the website. On iPhone there's no automatic jump to the website (Safari can ask
// "Open in Gmail?" first, and a jump would cut that off). Instead, if the page is still in front a couple
// of seconds later (no app, or a browser set to block other apps), the window comes back and says so.
const UA = navigator.userAgent || "";
const IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const ANDROID = /Android/.test(UA);
const APP = {
  gmail: (to) => IOS ? `googlegmail:///co?to=${enc(to)}`
    : ANDROID ? `intent:mailto:${to}#Intent;package=com.google.android.gm;S.browser_fallback_url=${enc(WHERE.gmail(to))};end` : "",
  outlook: (to) => IOS ? `ms-outlook://compose?to=${enc(to)}`
    : ANDROID ? `intent:mailto:${to}#Intent;package=com.microsoft.office.outlook;S.browser_fallback_url=${enc(WHERE.outlook(to))};end` : "",
};
const NAME = { gmail: "Gmail", outlook: "Outlook" };
const PHONE = IOS || ANDROID;
// Apps that didn't open on this phone. After one miss we stop trying the app and use the website,
// so a tap never silently does nothing twice.
const NOAPP = "miel-mail-noapp";
const noApp = () => { try { return JSON.parse(localStorage.getItem(NOAPP) || "[]"); } catch (_) { return []; } };
const pref = () => { try { return localStorage.getItem(PREF) || ""; } catch (_) { return ""; } };
const setPref = (k) => { try { k ? localStorage.setItem(PREF, k) : localStorage.removeItem(PREF); } catch (_) {} };
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function openApp(kind, to, a) {
  if (noApp().includes(kind)) return false;
  const url = APP[kind] && APP[kind](to);
  if (!url) return false;
  let left = false;
  const gone = () => { left = true; };
  document.addEventListener("visibilitychange", gone, { once: true });
  window.addEventListener("pagehide", gone, { once: true });
  window.addEventListener("blur", gone, { once: true });
  location.href = url;
  setTimeout(() => {
    if (left || document.hidden || !document.hasFocus()) return;
    try { localStorage.setItem(NOAPP, JSON.stringify([...new Set([...noApp(), kind])])); } catch (_) {}
    if (pref() === kind) setPref("");
    showSheet(to, a, kind); // say so, and offer the website (now the default for this service) or another choice
  }, 2200);
  return true;
}
function go(kind, to, a) {
  if (kind === "app") location.href = WHERE.app(to);
  else if (!openApp(kind, to, a)) window.open(WHERE[kind](to), "_blank", "noopener");
}

// ---- The window ----
const X = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ENVELOPE = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m4 7.5 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const OUT = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3H3.5A1.5 1.5 0 0 0 2 4.5v8A1.5 1.5 0 0 0 3.5 14h8a1.5 1.5 0 0 0 1.5-1.5V10M9 2h5v5M14 2 7.5 8.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function T() {
  const es = ES();
  return es ? { title: "Escríbenos", copy: "Copiar", copied: "Copiado ✓", how: "Abrir en", app: "App de correo",
      appSub: PHONE ? "La app de correo de tu teléfono" : "El programa de correo de tu computadora",
      appSubs: (k) => noApp().includes(k) || !PHONE ? "Se abre en la web" : `Abre la app de ${NAME[k]}`,
      remember: "Recordar mi elección", close: "Cerrar",
      failed: (k) => `No se abrió la app de ${NAME[k]}. Puede que no esté instalada, o que tu navegador no deje abrir otras apps. Ahora ${NAME[k]} se abrirá en la web.` }
    : { title: "Email us", copy: "Copy", copied: "Copied ✓", how: "Open in", app: "Mail app",
      appSub: PHONE ? "Your phone's email app" : "Your computer's email program",
      appSubs: (k) => noApp().includes(k) || !PHONE ? "Opens on the web" : `Opens the ${NAME[k]} app`,
      remember: "Remember my choice", close: "Close",
      failed: (k) => `${NAME[k]} didn't open. The app may not be installed, or your browser may block other apps. ${NAME[k]} will open on the web from now on.` };
}
function showSheet(email, a, failed) {
  document.querySelectorAll(".copy-note").forEach((n) => n.remove());
  let d = document.getElementById("mailSheet");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "mailSheet"; d.setAttribute("aria-labelledby", "mailTitle");
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // tap outside closes
    document.body.appendChild(d);
  }
  d.className = "sheet mail-sheet" + (PHONE ? "" : " center");
  const t = T(), opt = (k, label, sub, icon) =>
    `<button type="button" class="mail-opt" data-mail="${k}"><span class="mail-ico">${icon}</span><span class="mail-txt"><b>${label}</b><span class="small muted">${sub}</span></span></button>`;
  const opts = { app: opt("app", t.app, t.appSub, ENVELOPE), gmail: opt("gmail", "Gmail", t.appSubs("gmail"), OUT), outlook: opt("outlook", "Outlook", t.appSubs("outlook"), OUT) };
  d.innerHTML = `<form method="dialog"><div class="sheet-head"><h2 class="serif" id="mailTitle">${t.title}</h2><button class="sheet-x" value="close" aria-label="${t.close}">${X}</button></div>
    ${failed ? `<p class="mail-failed small" role="alert">${esc(t.failed(failed))}</p>` : ""}
    <div class="mail-addr"><span translate="no">${esc(email)}</span><button type="button" class="mail-copy">${t.copy}</button></div>
    <p class="cap mail-how">${t.how}</p>
    <div class="mail-opts">${(PHONE ? ["app", "gmail", "outlook"] : ["gmail", "outlook", "app"]).map((k) => opts[k]).join("")}</div>
    <label class="check-row small mail-remember"><input type="checkbox" id="mailRemember" checked> ${t.remember}</label></form>`;
  d.querySelector(".mail-copy").onclick = async (e) => { if (await copy(email)) { e.target.textContent = t.copied; } };
  d.querySelectorAll("[data-mail]").forEach((b) => { b.onclick = () => {
    const k = b.dataset.mail;
    setPref(d.querySelector("#mailRemember").checked ? k : "");
    d.close(); go(k, email, a);
  }; });
  if (d.open) d.close();
  if (d.showModal) d.showModal(); else d.setAttribute("open", "");
  d.querySelector(".mail-opt").focus();
}

// When a remembered choice is used, say where it went and offer a way to pick something else,
// so nobody is stuck with a choice they made by mistake.
function place(a) {
  document.querySelectorAll(".copy-note").forEach((n) => n.remove());
  const n = document.createElement("span");
  n.className = "copy-note"; n.setAttribute("role", "status");
  const line = a.closest("p"), item = a.closest("li");
  if (line) { n.classList.add("own-line"); line.after(n); }       // under the sentence, not inside it
  else if (item) { n.classList.add("own-line"); item.append(n); } // at the end of a list item
  else a.after(n);
  return n;
}
function remembered(a, kind, email) {
  const es = ES(), n = place(a);
  const where = kind === "app" ? (es ? "tu app de correo" : "your mail app") : NAME[kind];
  n.innerHTML = `${es ? "Abriendo" : "Opening"} ${where} · <a href="#" data-change>${es ? "Cambiar" : "Change"}</a>`;
  n.addEventListener("click", (e) => {
    if (!e.target.closest("[data-change]")) return;
    e.preventDefault(); setPref(""); showSheet(email, a);
  });
  clearTimeout(remembered.t); remembered.t = setTimeout(() => n.remove(), 30000);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
  try { // older browsers
    const t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", "");
    t.style.cssText = "position:fixed;opacity:0;top:0"; document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); return ok;
  } catch (_) { return false; }
}
if (!window.__mielCopyEmail) {
  window.__mielCopyEmail = true;
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="mailto:"]');
    if (!a || a.closest(".copy-note, .mail-sheet") || a.classList.contains("bk-chip") || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const email = decodeURIComponent(a.getAttribute("href").slice(7).split("?")[0]);
    e.preventDefault(); // must happen right away: once the click finishes, the browser has already opened the mail app
    const p = pref();
    if (p && WHERE[p]) { remembered(a, p, email); go(p, email, a); return; } // chosen before: go straight there
    showSheet(email, a);
  });
}
