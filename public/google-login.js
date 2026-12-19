const redirectKey = "bhagat-health:google-redirect";
const firebaseCdn = "https://www.gstatic.com/firebasejs/12.7.0/";
let clientPromise;

function firebaseAuth() {
  clientPromise ??= loadFirebaseAuth().catch((error) => {
    clientPromise = undefined;
    throw error;
  });
  return clientPromise;
}

async function loadFirebaseAuth() {
  const response = await fetch("/api/google/config?" + new URLSearchParams({ origin: location.origin }));
  const config = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(config.error ?? "Google sign-in is temporarily unavailable.");
  const [app, auth] = await Promise.all([
    import(firebaseCdn + "firebase-app.js"),
    import(firebaseCdn + "firebase-auth.js"),
  ]);
  return { auth, client: auth.initializeAuth(app.initializeApp(config), {
    persistence: auth.browserSessionPersistence,
    popupRedirectResolver: auth.browserPopupRedirectResolver,
  }) };
}

function message(error) {
  switch (error.code) {
    case "auth/unauthorized-domain":
    case "auth/auth-domain-config-required":
    case "auth/invalid-api-key":
    case "auth/operation-not-allowed":
      return "Google sign-in is awaiting Firebase setup for this domain.";
    case "auth/web-storage-unsupported":
      return "This browser session blocks Google sign-in. Allow website storage or use your clinic password.";
    case "auth/network-request-failed":
      return "Google sign-in could not connect. Try again.";
    default:
      return error.code || error instanceof TypeError
        ? "Google sign-in could not finish. Try again or use your clinic password."
        : error.message;
  }
}

export function bindGoogleSignIn(button, setBusy, openWorkspace) {
  button.addEventListener("click", async () => {
    setBusy(true, "Connecting to Google…");
    try {
      const { auth, client } = await firebaseAuth();
      const provider = new auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      sessionStorage.setItem(redirectKey, "1");
      await auth.signInWithRedirect(client, provider);
    } catch (error) {
      try { sessionStorage.removeItem(redirectKey); } catch { /* Storage may be blocked. */ }
      setBusy(false, message(error));
    }
  });

  let returned = false;
  try {
    returned = sessionStorage.getItem(redirectKey) === "1";
    if (returned) sessionStorage.removeItem(redirectKey);
  } catch { /* Password sign-in works without browser storage. */ }
  if (!returned) return;

  setBusy(true, "Finishing Google sign-in…");
  finishGoogleSignIn(openWorkspace).catch((error) => setBusy(false, message(error)));
}

async function finishGoogleSignIn(openWorkspace) {
  const { auth, client } = await firebaseAuth();
  let result;
  try {
    const credential = await auth.getRedirectResult(client);
    if (!credential) throw new Error("Google sign-in did not finish. Try again.");
    result = await exchangeLogin("/api/google/login", credential.user);
  } finally {
    await auth.signOut(client).catch(() => {});
  }
  openWorkspace(result);
}

async function exchangeLogin(path, user) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: await user.getIdToken() }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.role) throw new Error(result.error ?? "Sign-in is temporarily unavailable.");
  return result;
}

export function bindEmailSignIn(dialog, openWorkspace) {
  const form = dialog.querySelector("form");
  const email = form.querySelector('input[type="email"]');
  const password = form.querySelector('input[type="password"]');
  const feedback = form.querySelector('[role="status"]');
  const buttons = form.querySelectorAll("button");

  dialog.addEventListener("close", () => {
    password.value = "";
    feedback.textContent = "";
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (event.submitter?.value === "close") {
      dialog.close();
      return;
    }
    if (buttons[0].disabled || !email.reportValidity()) return;
    const intent = event.submitter?.value || "sign-in";
    if (intent !== "reset" && !password.reportValidity()) return;
    if (intent === "create" && password.value.length < 8) {
      feedback.textContent = "Use at least 8 characters for a new password.";
      return;
    }

    buttons.forEach((button) => { button.disabled = true; });
    feedback.textContent = "Connecting…";
    try {
      const { auth, client } = await firebaseAuth();
      const address = email.value.trim();
      if (intent === "reset") {
        await auth.sendPasswordResetEmail(client, address, { url: location.origin + "/?email=reset" });
        feedback.textContent = "If an account exists for this email, a reset link will arrive in your inbox.";
        return;
      }
      let session;
      try {
        session = intent === "create"
          ? await auth.createUserWithEmailAndPassword(client, address, password.value)
          : await auth.signInWithEmailAndPassword(client, address, password.value);
        if (!session.user.emailVerified) {
          await auth.sendEmailVerification(session.user, { url: location.origin + "/?email=verified" });
          feedback.textContent = "Check your inbox for a verification link, then sign in here.";
          return;
        }
        openWorkspace(await exchangeLogin("/api/email/login", session.user));
      } finally {
        if (session) await auth.signOut(client).catch(() => {});
      }
    } catch (error) {
      const guidance = {
        "auth/invalid-credential": "That email or password is incorrect. Create an account if this is your first visit.",
        "auth/user-not-found": "That email or password is incorrect. Create an account if this is your first visit.",
        "auth/email-already-in-use": "This email already has an account. Sign in or reset your password.",
        "auth/weak-password": "Choose a stronger password.",
        "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
      };
      feedback.textContent = guidance[error.code] ?? (error.code || error instanceof TypeError
        ? "Email sign-in could not finish. Try again." : error.message);
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  });
}
