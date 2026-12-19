# Google sign-in deployment

Vercel serves the frontend from `public`. Its rewrites send workspace requests and Firebase’s sign-in helper requests to the existing Bhagat Health backend. Clinic sessions and data stay in the backend’s existing database.

1. In Firebase Authentication, enable Google and Email/Password. Add the Vercel production hostname to **Authorized domains**.
2. In the Google OAuth web client used by Firebase, keep the existing redirect URIs and add `https://<production-host>/__/auth/handler`. Use the exact hostname visitors see. Check that the OAuth consent screen allows the intended testers if the project is in Testing mode.
3. Set `FIREBASE_PROJECT_ID` and `FIREBASE_API_KEY` on the Bhagat Health backend using the Firebase web app configuration. Set `BHAGAT_WEB_ORIGINS` to the exact Vercel production origin, including `https://` and without a trailing slash. Additional approved production origins can be listed with commas.
4. Set `FIREBASE_GOOGLE_ADMIN_EMAIL` only if the existing administrator should be able to sign in with a specific Google account. For an administrator address outside `gmail.com`, also set `FIREBASE_GOOGLE_ADMIN_UID` to the account’s Firebase user UID. Active staff can sign in with the verified Gmail address stored in their staff account and receive their existing role. Other staff addresses can use clinic password sign-in.
5. Deploy the backend with the migrations through `0004_personal_workspaces`, then deploy this repository to Vercel. Check that a Google account assigned to the clinic enters the clinic workspace. Other verified Google accounts and verified email/password accounts receive their own personal workspace with sample data. Sign in with two unrelated accounts and verify that edits saved in one do not appear in the other. Scan previews remain in the current page. The clinic’s six-month expiry applies to clinic passwords.

[Firebase redirect setup](https://firebase.google.com/docs/auth/web/redirect-best-practices) · [Vercel rewrites](https://vercel.com/docs/routing/rewrites)
