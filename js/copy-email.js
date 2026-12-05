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
// of seconds later (no app, or a browser set to block other apps), a note says so and offers the website.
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
// Apps that didn't open on this phone. After one miss we stop trying the app and use the website,
// so a tap never silently does nothing twice.
const NOAPP = "miel-mail-noapp";
const noApp = () => { try { return JSON.parse(localStorage.getItem(NOAPP) || "[]"); } catch (_) { return []; } };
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
  if (a) setTimeout(() => { if (!left && !document.hidden && document.hasFocus()) blocked(a, kind, to); }, 2200);
  return true;
}
// The app didn't open: say so, and offer the website or another choice.
function blocked(a, kind, to) {
  try { localStorage.setItem(NOAPP, JSON.stringify([...new Set([...noApp(), kind])])); } catch (_) {}
  const es = ES(), n = place(a); n.classList.add("long");
  n.innerHTML = (es ? `No se abrió la app de ${NAME[kind]}. Puede que no esté instalada, o que tu navegador no deje abrir otras apps. ` +
      `<a href="${WHERE[kind](to)}" data-web>Abrir ${NAME[kind]} en la web</a> · <a href="#" data-other>Elegir otra opción</a> · El correo ya está copiado. La próxima vez, ${NAME[kind]} se abrirá en la web.`
    : `${NAME[kind]} didn't open. The app may not be installed, or your browser may be set to block other apps. ` +
      `<a href="${WHERE[kind](to)}" data-web>Open ${NAME[kind]} on the web</a> · <a href="#" data-other>Choose another way</a> · The address is copied. Next time, ${NAME[kind]} will open on the web.`);
  n.addEventListener("click", (e) => {
    if (e.target.closest("[data-other]")) { e.preventDefault(); try { localStorage.removeItem(PREF); } catch (_) {} note(a, to); }
    else if (e.target.closest("[data-web]")) { e.preventDefault(); location.href = WHERE[kind](to); }
  });
  clearTimeout(note.t); note.t = setTimeout(() => n.remove(), 15000);
}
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
const pref = () => { try { return localStorage.getItem(PREF) || ""; } catch (_) { return ""; } };
function open(kind, to, a) {
  try { localStorage.setItem(PREF, kind); } catch (_) {}
  if (kind === "app") location.href = WHERE.app(to);
  else if (!openApp(kind, to, a)) window.open(WHERE[kind](to), "_blank", "noopener");
}
function note(a, email) {
  const n = place(a), es = ES();
  const gm = `<a href="${WHERE.gmail(email)}" data-mail="gmail">Gmail</a>`, ol = `<a href="${WHERE.outlook(email)}" data-mail="outlook">Outlook</a>`,
    ma = `<a href="${WHERE.app(email)}" data-mail="app">${es ? "app de correo" : "Mail app"}</a>`;
  // Phones: the phone's own mail app first. Computers: the websites first, since a mail program often isn't set up.
  n.innerHTML = `${es ? "Copiado ✓" : "Copied ✓"} · ${es ? "Abrir en" : "Open in"} ` + (IOS || ANDROID ? [ma, gm, ol] : [gm, ol, ma]).join(" · ");
  n.addEventListener("click", (e) => { const o = e.target.closest("[data-mail]"); if (!o) return; e.preventDefault(); n.remove(); open(o.dataset.mail, email, a); });
  clearTimeout(note.t); note.t = setTimeout(() => n.remove(), 9000);
}
// When a remembered choice is used, say where it went and offer a way to pick something else,
// so nobody is stuck with a choice they made by mistake.
function remembered(a, kind, email) {
  const es = ES(), n = place(a);
  const where = kind === "app" ? (es ? "tu app de correo" : "your mail app") : NAME[kind];
  n.innerHTML = `${es ? "Abriendo" : "Opening"} ${where} · <a href="#" data-change>${es ? "Cambiar" : "Change"}</a>`;
  n.addEventListener("click", (e) => {
    if (!e.target.closest("[data-change]")) return;
    e.preventDefault(); try { localStorage.removeItem(PREF); } catch (_) {} note(a, email);
  });
  clearTimeout(note.t); note.t = setTimeout(() => n.remove(), 30000);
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
  document.addEventListener("click", async (e) => {
    const a = e.target.closest('a[href^="mailto:"]');
    if (!a || a.closest(".copy-note") || a.classList.contains("bk-chip") || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const email = decodeURIComponent(a.getAttribute("href").slice(7).split("?")[0]);
    e.preventDefault(); // must happen right away: once the click finishes, the browser has already opened the mail app
    const p = pref();
    if (p && WHERE[p]) { copy(email); remembered(a, p, email); open(p, email, a); return; } // chosen before: go straight there
    if (await copy(email)) note(a, email);
    else location.href = WHERE.app(email); // couldn't copy: open the mail app after all
  });
}
