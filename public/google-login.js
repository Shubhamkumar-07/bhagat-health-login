const redirectKey = "bhagat-health:google-redirect";
const firebaseCdn = "https://www.gstatic.com/firebasejs/12.7.0/";

async function firebaseAuth() {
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
    const response = await fetch("/api/google/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: await credential.user.getIdToken() }),
    });
    result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "Google sign-in is temporarily unavailable.");
  } finally {
    await auth.signOut(client).catch(() => {});
  }
  openWorkspace(result);
}
