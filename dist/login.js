const form = document.querySelector("#login-form");
const email = document.querySelector("#email");
const password = document.querySelector("#password");
const rememberEmail = document.querySelector("#remember-email");
const toggle = document.querySelector(".password-toggle");
const status = document.querySelector("#login-status");
const passwordHelp = document.querySelector("#password-help");
const storageKey = "bhagat-health:remembered-email";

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

form.addEventListener("submit", (event) => {
  event.preventDefault();

  if (rememberEmail.checked) {
    try {
      localStorage.setItem(storageKey, email.value);
    } catch {
      // Remembering the email is optional.
    }
  }

  status.textContent = "Account sign-in is unavailable in this preview.";
});

form.querySelector("[type=submit]").disabled = false;
