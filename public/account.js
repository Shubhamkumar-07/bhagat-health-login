import { escapeHtml as e } from "./forms.js";
import { roleLabels } from "./access.js";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC", day: "numeric", month: "long", year: "numeric",
});
const displayDate = (day) => dateFormat.format(new Date(day + "T00:00:00Z"));

function expiryText(status) {
  const date = displayDate(status.expiresOn);
  const count = status.daysRemaining;
  const days = count === 1 ? "1 day" : count + " days";
  if (count === 0) return "Your password expires today (" + date + ").";
  if (count < 0) return "Your password expired on " + date + ".";
  return "Your password expires on " + date + " (" + days + " from today).";
}

export function configureAccount({ main, api, signOut }) {
  const header = document.querySelector("#open-account");
  const launcher = document.querySelector("#open-launcher");
  const sidebarNavigation = document.querySelector("#navigation");
  const dialog = document.querySelector("#account-dialog");
  const clinicPassword = (status) => status.role !== "personal" && status.authMethod !== "google";

  function openChangeForm(required = false, firstSignIn = false) {
    dialog.classList.remove("account-menu");
    dialog.innerHTML = `<form id="change-password" method="post">
      <div class="dialog-heading"><h2 id="account-title">Change password</h2>
        ${required ? "" : '<button type="button" class="icon-button dialog-close" aria-label="Close password form">×</button>'}</div>
      <p class="field-hint">${firstSignIn ? "Replace your temporary password to continue." : required ? "Your password has reached its six-month expiry. Choose a new password to continue." : "Your next expiry date will be six months after the change."}</p>
      <div class="password-fields">
        <div class="field"><label for="current-password">Current password</label><input id="current-password" type="password" autocomplete="current-password" maxlength="256" required autofocus></div>
        <div class="field"><label for="new-password">New password</label><input id="new-password" type="password" autocomplete="new-password" minlength="15" maxlength="256" required><span class="field-hint">Use at least 15 characters.</span></div>
        <div class="field"><label for="confirm-password">Confirm new password</label><input id="confirm-password" type="password" autocomplete="new-password" minlength="15" maxlength="256" required></div>
      </div>
      <div class="form-actions"><span class="save-message" role="status"></span>
        ${required ? '<button type="button" class="secondary account-signout">Sign out</button>' : '<button type="button" class="secondary account-cancel">Cancel</button>'}
        <button type="submit" class="primary">Change password</button></div>
    </form>`;

    const form = dialog.querySelector("form");
    const confirm = form.querySelector("#confirm-password");
    const next = form.querySelector("#new-password");
    const current = form.querySelector("#current-password");
    const submit = form.querySelector('[type="submit"]');
    const notice = form.querySelector(".save-message");
    const cancel = dialog.querySelector(".account-cancel");
    dialog.querySelectorAll(".account-cancel, .dialog-close").forEach((item) => item.onclick = () => dialog.close());
    dialog.querySelector(".account-signout")?.addEventListener("click", signOut);
    dialog.oncancel = (event) => { if (required || submit.disabled) event.preventDefault(); };
    confirm.oninput = next.oninput = () => confirm.setCustomValidity("");
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      confirm.setCustomValidity(confirm.value === next.value ? "" : "The new passwords do not match.");
      if (!form.reportValidity()) return;
      submit.disabled = true;
      if (cancel) cancel.disabled = true;
      const close = form.querySelector(".dialog-close");
      if (close) close.disabled = true;
      notice.textContent = "";
      try {
        await api("/api/change-password", "POST", { currentPassword: current.value, newPassword: next.value });
        form.reset();
        location.replace("/?password=changed");
      } catch (error) {
        notice.textContent = error.message;
        submit.disabled = false;
        if (cancel) cancel.disabled = false;
        if (close) close.disabled = false;
      }
    };
    if (!dialog.open) dialog.showModal();
    else current.focus();
  }

  function update(status) {
    header.classList.toggle("expiry-soon", clinicPassword(status) && status.daysRemaining <= 45);
    if (!status.mustChangePassword) return true;

    launcher.hidden = true;
    sidebarNavigation.hidden = true;
    header.hidden = true;
    main.innerHTML = '<div class="page-title"><h1>Change your password</h1></div>';
    main.removeAttribute("aria-busy");
    openChangeForm(true, status.firstSignIn);
    return false;
  }

  header.onclick = async () => {
    header.disabled = true;
    try {
      const status = await api("/api/session");
      if (!update(status)) return;

      dialog.oncancel = null;
      dialog.classList.add("account-menu");
      dialog.innerHTML = `<div class="account-menu-heading">
        <span class="account-initials" aria-hidden="true">BH</span><div><h2 id="account-title">Account settings</h2><strong>${e(status.name)}</strong><p>${e(roleLabels[status.role])} · ${e(status.email)}</p></div>
        <button type="button" class="icon-button dialog-close" aria-label="Close account settings" autofocus>×</button></div>
        <div class="account-menu-body">
          ${!clinicPassword(status) ? `<p class="password-expiry">Signed in with ${status.authMethod === "google" ? "Google" : "email"}</p>` :
            `<p class="password-expiry ${status.daysRemaining <= 45 ? "expiry-warning" : ""}">${e(expiryText(status))}</p>
            <p class="field-hint">Last changed ${e(displayDate(status.changedOn))} · Six-month expiry</p>`}
          <div class="account-menu-actions">${clinicPassword(status) ? '<button class="primary account-change" type="button">Change password</button>' : ""}
            <button class="secondary account-signout" type="button">Sign out</button></div>
        </div>`;
      dialog.querySelector(".dialog-close").onclick = () => dialog.close();
      dialog.querySelector(".account-change")?.addEventListener("click", () => openChangeForm());
      dialog.querySelector(".account-signout").onclick = signOut;
      dialog.showModal();
    } catch (error) {
      dialog.classList.remove("account-menu");
      dialog.innerHTML = `<div class="dialog-heading"><h2 id="account-title">Account settings</h2>
        <button type="button" class="icon-button dialog-close" aria-label="Close account settings">×</button></div><p>${e(error.message)}</p>`;
      dialog.querySelector(".dialog-close").onclick = () => dialog.close();
      if (!dialog.open) dialog.showModal();
    } finally {
      header.disabled = false;
    }
  };

  return update;
}
