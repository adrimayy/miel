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
// the app falls back to the website. (No timed fallback on iPhone: Safari can ask "Open in Gmail?"
// first, and a timer would jump to the website while that question is still on screen.)
const UA = navigator.userAgent || "";
const IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const ANDROID = /Android/.test(UA);
// Firefox on iPhone can be set to never open other apps, and then an app link silently does nothing.
// We can't see that setting, so in Firefox the website is the safe choice.
const NO_APPS = IOS && /FxiOS/.test(UA);
const APP = {
  gmail: (to) => IOS ? `googlegmail:///co?to=${enc(to)}`
    : ANDROID ? `intent:mailto:${to}#Intent;package=com.google.android.gm;S.browser_fallback_url=${enc(WHERE.gmail(to))};end` : "",
  outlook: (to) => IOS ? `ms-outlook://compose?to=${enc(to)}`
    : ANDROID ? `intent:mailto:${to}#Intent;package=com.microsoft.office.outlook;S.browser_fallback_url=${enc(WHERE.outlook(to))};end` : "",
};
function openApp(kind, to) {
  const url = !NO_APPS && APP[kind] && APP[kind](to);
  if (!url) return false;
  location.href = url;
  return true;
}
const pref = () => { try { return localStorage.getItem(PREF) || ""; } catch (_) { return ""; } };
function open(kind, to) {
  try { localStorage.setItem(PREF, kind); } catch (_) {}
  if (kind === "app") location.href = WHERE.app(to);
  else if (!openApp(kind, to)) {
    if (NO_APPS) location.href = WHERE[kind](to); // same tab: Firefox on iPhone may block a new one
    else window.open(WHERE[kind](to), "_blank", "noopener");
  }
}
function note(a, email) {
  document.querySelectorAll(".copy-note").forEach((n) => n.remove());
  const n = document.createElement("span");
  n.className = "copy-note"; n.setAttribute("role", "status");
  const es = ES();
  n.innerHTML = `${es ? "Copiado ✓" : "Copied ✓"} · ${es ? "Abrir en" : "Open in"} ` +
    `<a href="${WHERE.gmail(email)}" data-mail="gmail">Gmail</a> · <a href="${WHERE.outlook(email)}" data-mail="outlook">Outlook</a> · ` +
    `<a href="${WHERE.app(email)}" data-mail="app">${es ? "app de correo" : "Mail app"}</a>`;
  n.addEventListener("click", (e) => { const o = e.target.closest("[data-mail]"); if (!o) return; e.preventDefault(); open(o.dataset.mail, email); n.remove(); });
  const line = a.closest("p");
  if (line) { n.classList.add("own-line"); line.after(n); } else a.after(n); // under the sentence, not inside it
  clearTimeout(note.t); note.t = setTimeout(() => n.remove(), 9000);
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
    if (p && WHERE[p]) { copy(email); open(p, email); return; } // they've chosen before: go straight there
    if (await copy(email)) note(a, email);
    else location.href = WHERE.app(email); // couldn't copy: open the mail app after all
  });
}
