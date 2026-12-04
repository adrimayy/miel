// Tapping Miel's email address copies it (many people don't use the Mail app on their computer),
// and a small note offers "Open mail app" for those who do. Long-press / right-click still works as a link.
const ES = () => document.documentElement.lang === "es";
function note(a, email) {
  document.querySelectorAll(".copy-note").forEach((n) => n.remove());
  const n = document.createElement("span");
  n.className = "copy-note"; n.setAttribute("role", "status");
  n.innerHTML = `${ES() ? "Copiado ✓" : "Copied ✓"} · <a href="mailto:${email}">${ES() ? "Abrir correo" : "Open mail app"}</a>`;
  const line = a.closest("p");
  if (line) { n.classList.add("own-line"); line.after(n); } else a.after(n); // under the sentence, not inside it
  clearTimeout(note.t); note.t = setTimeout(() => n.remove(), 6000);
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
    if (await copy(email)) note(a, email);
    else location.href = a.href; // couldn't copy: open the mail app after all
  });
}
