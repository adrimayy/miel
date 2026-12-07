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
// The services' own logos (Gmail 2026, Outlook 2025), inlined so they show on every page without another request
const LOGO_GMAIL = '<img src="data:image/png;base64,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" width="24" height="24" alt="">';
const LOGO_OUTLOOK = '<img src="data:image/png;base64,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" width="24" height="24" alt="">';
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
  const opts = { app: opt("app", t.app, t.appSub, ENVELOPE), gmail: opt("gmail", "Gmail", t.appSubs("gmail"), LOGO_GMAIL), outlook: opt("outlook", "Outlook", t.appSubs("outlook"), LOGO_OUTLOOK) };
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
