import { bindEmailSignIn, bindGoogleSignIn } from "./google-login.js";

const form = document.querySelector("#login-form");
const email = document.querySelector("#email");
const password = document.querySelector("#password");
const rememberEmail = document.querySelector("#remember-email");
const toggle = document.querySelector(".password-toggle");
const status = document.querySelector("#login-status");
const passwordHelp = document.querySelector("#password-help");
const submit = form.querySelector("[type=submit]");
const google = document.querySelector("#google-sign-in");
const emailButton = document.querySelector("#open-email-sign-in");
const emailDialog = document.querySelector("#email-sign-in");
const storageKey = "bhagat-health:remembered-email";

function setBusy(busy, message = "") {
  submit.disabled = busy;
  google.disabled = busy;
  emailButton.disabled = busy;
  status.textContent = message;
}

function openWorkspace(result) {
  location.replace(result.role === "frontdesk" ? "/workspace#frontdesk" : "/workspace");
}

const query = new URLSearchParams(location.search);
if (query.get("password") === "changed") {
  status.textContent = "Password changed. Sign in with your new password.";
  history.replaceState(null, "", location.pathname);
}
if (query.get("email") === "verified" || query.get("email") === "reset") {
  emailDialog.showModal();
  emailDialog.querySelector('[role="status"]').textContent = "Enter your email and password to continue.";
  history.replaceState(null, "", location.pathname);
}

try {
  const rememberedEmail = localStorage.getItem(storageKey);
  if (rememberedEmail) {
    email.value = rememberedEmail;
    rememberEmail.checked = true;
  }
} catch {
  // Browser storage may be disabled.
}

rememberEmail.addEventListener("change", () => {
  if (rememberEmail.checked) return;

  try {
    localStorage.removeItem(storageKey);
  } catch {
    // The rest of the form works without browser storage.
  }
});

toggle.addEventListener("click", () => {
  const showPassword = password.type === "password";
  password.type = showPassword ? "text" : "password";
  toggle.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
  toggle.setAttribute("aria-pressed", String(showPassword));
});

document.querySelector("#forgot-password").addEventListener("click", () => {
  passwordHelp.showModal();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (submit.disabled) return;
  setBusy(true, "Signing in…");
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.value, password: password.value }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "Sign-in is temporarily unavailable.");
    if (!result.role) throw new Error("Sign-in is temporarily unavailable.");
    if (rememberEmail.checked) {
      try { localStorage.setItem(storageKey, email.value); } catch { /* Optional preference. */ }
    }
    openWorkspace(result);
  } catch (error) {
    setBusy(false, error instanceof TypeError ? "Sign-in could not connect. Try again." : error.message);
  }
});

submit.disabled = false;
google.disabled = false;
emailButton.disabled = false;
bindGoogleSignIn(google, setBusy, openWorkspace);
bindEmailSignIn(emailDialog, openWorkspace);
emailButton.addEventListener("click", () => emailDialog.showModal());
