// Shared by every page: Firebase Auth + calls to the Apps Script backend.
import "./copy-email.js?v=2026-12-06m";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut,
  sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink, sendEmailVerification,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { FIREBASE_CONFIG, API_URL } from "./config.js?v=2026-12-06m";

export const auth = getAuth(initializeApp(FIREBASE_CONFIG));

/** Calls the backend. Sends the Firebase ID token when someone is signed in. */
export async function api(action, data = {}) {
  const user = auth.currentUser;
  const idToken = user ? await user.getIdToken() : null;
  // Plain-text body = no CORS preflight, which Apps Script can't answer.
  const res = await fetch(API_URL, { method: "POST", body: JSON.stringify({ ...data, action, idToken }) });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || "Something went wrong.");
  return json.data;
}

/** Resolves once Firebase knows whether someone is signed in. */
export function whenAuthReady() {
  return new Promise((resolve) => {
    const stop = onAuthStateChanged(auth, (u) => { stop(); resolve(u); });
  });
}

export { onAuthStateChanged };
export const signInGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());
// Emails that Firebase sends (confirm your email, reset password, sign-in link) go out in the language the
// customer is using the site in.
const mailLang = () => { try { auth.languageCode = localStorage.getItem("miel-lang") === "es" ? "es" : "en"; } catch (_) {} };
export const signUpEmail = (email, pw) => createUserWithEmailAndPassword(auth, email, pw);
export const signInEmail = (email, pw) => signInWithEmailAndPassword(auth, email, pw);
export const resetPassword = (email) => { mailLang(); return sendPasswordResetEmail(auth, email); };
export const logOut = () => signOut(auth);
// Password accounts: an email with a link that proves the address is theirs (Google and email-link sign-ins already prove it).
export const sendVerify = (user, url) => { mailLang(); return sendEmailVerification(user, { url }); };
// Passwordless: email a one-tap sign-in link that comes back to this same page.
export const sendLink = (email, url) => { mailLang(); return sendSignInLinkToEmail(auth, email, { url, handleCodeInApp: true }); };
export const isLinkSignIn = (href) => isSignInWithEmailLink(auth, href);
export const finishLinkSignIn = (email, href) => signInWithEmailLink(auth, email, href);

export { $, qs, money, esc } from "./menu.js?v=2026-12-06m";

/** Turns Firebase error codes into plain sentences. */
export function authMessage(err) {
  const code = (err && err.code) || "";
  const map = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/invalid-email": "That email address looks wrong.",
    "auth/email-already-in-use": "There's already an account with that email. Try signing in.",
    "auth/weak-password": "Use a password with at least 6 characters.",
    "auth/missing-password": "Enter a password.",
    "auth/popup-closed-by-user": "Sign-in window was closed.",
    "auth/too-many-requests": "Too many tries. Wait a minute and try again.",
    "auth/invalid-action-code": "That sign-in link expired or was already used. Send a new one.",
    "auth/operation-not-allowed": "This sign-in method isn't turned on yet.",
  };
  return map[code] || (err && err.message) || "Something went wrong.";
}
