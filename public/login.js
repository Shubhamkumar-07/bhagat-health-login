const form = document.querySelector("#login-form");
const email = document.querySelector("#email");
const password = document.querySelector("#password");
const rememberEmail = document.querySelector("#remember-email");
const toggle = document.querySelector(".password-toggle");
const status = document.querySelector("#login-status");
const passwordHelp = document.querySelector("#password-help");
const storageKey = "bhagat-health:remembered-email";

if (new URLSearchParams(location.search).get("password") === "changed") {
  status.textContent = "Password changed. Sign in with your new password.";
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
  toggle.setAttribute("aria-pressed", String(showPassword));
});

document.querySelector("#forgot-password").addEventListener("click", () => {
  passwordHelp.showModal();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const submit = form.querySelector("[type=submit]");
  if (submit.disabled) return;
  submit.disabled = true;
  status.textContent = "";
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.value, password: password.value }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (rememberEmail.checked) {
      try { localStorage.setItem(storageKey, email.value); } catch { /* Optional preference. */ }
    }
    location.assign(result.role === "frontdesk" ? "/workspace#frontdesk" : "/workspace");
  } catch (error) {
    status.textContent = error instanceof SyntaxError ? "Sign-in is temporarily unavailable." : error.message;
    submit.disabled = false;
  }
});

form.querySelector("[type=submit]").disabled = false;
