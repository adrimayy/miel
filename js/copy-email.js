// Tapping Miel's email address copies it, and a small note offers where to write from:
// Gmail · Outlook · Mail app (on computers). The pick is remembered, so next time a click opens it straight away.
const ES = () => document.documentElement.lang === "es";
const PREF = "miel-mail-pref";
const enc = encodeURIComponent;
const WHERE = {
  gmail: (to) => `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(to)}`,
  outlook: (to) => `https://outlook.live.com/mail/0/deeplink/compose?to=${enc(to)}`,
  app: (to) => `mailto:${to}`,
};
// On phones, tapping the address just opens the phone's own default email app (Gmail, Outlook or Mail,
// whichever the person has chosen in their phone settings), like any email link. The copy-and-choose note
// is for computers, where an email link often opens a mail program nobody has set up.
const UA = navigator.userAgent || "";
const PHONE = /iPhone|iPad|iPod|Android/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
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
function open(kind, to) {
  try { localStorage.setItem(PREF, kind); } catch (_) {}
  if (kind === "app") location.href = WHERE.app(to);
  else window.open(WHERE[kind](to), "_blank", "noopener");
}
function note(a, email) {
  const n = place(a), es = ES();
  n.innerHTML = `${es ? "Copiado ✓" : "Copied ✓"} · ${es ? "Abrir en" : "Open in"} ` +
    `<a href="${WHERE.gmail(email)}" data-mail="gmail">Gmail</a> · <a href="${WHERE.outlook(email)}" data-mail="outlook">Outlook</a> · ` +
    `<a href="${WHERE.app(email)}" data-mail="app">${es ? "app de correo" : "Mail app"}</a>`;
  n.addEventListener("click", (e) => { const o = e.target.closest("[data-mail]"); if (!o) return; e.preventDefault(); n.remove(); open(o.dataset.mail, email); });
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
    if (PHONE) return; // phones: let the link open the default email app
    const email = decodeURIComponent(a.getAttribute("href").slice(7).split("?")[0]);
    e.preventDefault(); // must happen right away: once the click finishes, the browser has already opened the mail app
    const p = pref();
    if (p && WHERE[p]) { copy(email); open(p, email); return; } // they've chosen before: go straight there
    if (await copy(email)) note(a, email);
    else location.href = WHERE.app(email); // couldn't copy: open the mail app after all
  });
}
