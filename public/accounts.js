import { roleLabels, roleWorkspaces } from "./access.js";
import { escapeHtml as e } from "./forms.js";

export async function loadAccounts({ main, modal, heading, api, makeTable, notify }, isCurrent) {
  let { accounts } = await api("/api/accounts");
  if (!isCurrent()) return;
  main.innerHTML = heading("Staff accounts", "Assign a workspace role to each staff sign-in.",
    '<button id="create-staff-account" class="primary" type="button">New staff account</button>') +
    '<section id="staff-accounts" class="panel" aria-label="Staff accounts"></section>';
  const list = main.querySelector("#staff-accounts");

  function draw() {
    list.innerHTML = makeTable(["Name", "Email", "Role", "Status", "Actions"], accounts.length ? accounts.map((person, index) =>
      `<tr><th scope="row">${e(person.name)}</th><td>${e(person.email)}</td><td>${e(roleLabels[person.role])}</td>
        <td><span class="tag">${person.active ? "Active" : "Disabled"}</span></td>
        <td><button type="button" class="secondary" data-account="${index}" aria-label="${person.active ? "Disable" : "Enable"} ${e(person.name)}">${person.active ? "Disable" : "Enable"}</button></td></tr>`).join("") :
      '<tr><td colspan="5">No staff accounts yet.</td></tr>');
  }

  list.onclick = async (event) => {
    const button = event.target.closest("[data-account]");
    if (!button || button.disabled) return;
    const person = accounts[Number(button.dataset.account)];
    const active = !person.active;
    button.disabled = true;
    try {
      await api("/api/accounts", "PATCH", { email: person.email, active });
      person.active = active;
      if (isCurrent()) {
        draw();
        list.querySelector(`[data-account="${button.dataset.account}"]`)?.focus();
      }
      notify(active ? "Staff account enabled." : "Staff account disabled.");
    } catch (error) {
      notify(error.message, true);
    } finally {
      button.disabled = false;
    }
  };

  main.querySelector("#create-staff-account").onclick = () => {
    modal.innerHTML = `<form><div class="dialog-heading"><h2 id="editor-title">New staff account</h2>
      <button type="button" class="icon-button dialog-close" aria-label="Close">×</button></div>
      <div class="field-grid">
        <div class="field"><label for="staff-signin-name">Name</label><input id="staff-signin-name" name="name" maxlength="120" required autofocus></div>
        <div class="field"><label for="staff-signin-email">Email</label><input id="staff-signin-email" name="email" type="email" maxlength="254" required></div>
        <div class="field"><label for="staff-signin-role">Role</label><select id="staff-signin-role" name="role" required>
          ${Object.keys(roleWorkspaces).map((role) => `<option value="${role}">${roleLabels[role]}</option>`).join("")}</select></div>
        <div class="field"><label for="staff-signin-password">Temporary password</label><input id="staff-signin-password" name="password" type="password" autocomplete="new-password" minlength="15" maxlength="256" required>
          <span class="field-hint">Use at least 15 characters. Staff choose their own password at first sign-in.</span></div>
      </div><div class="form-actions"><p class="save-message" role="status"></p>
      <button type="submit" class="primary">Create account</button></div></form>`;
    const form = modal.querySelector("form");
    const submit = form.querySelector('[type="submit"]');
    const close = form.querySelector(".dialog-close");
    close.onclick = () => modal.close();
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      close.disabled = true;
      const values = Object.fromEntries(new FormData(form));
      try {
        await api("/api/accounts", "POST", values);
        form.reset();
        if (modal.contains(form)) modal.close();
        if (isCurrent()) {
          accounts.push({ email: values.email.trim().toLowerCase(), name: values.name.trim(), role: values.role, active: true });
          accounts.sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
          draw();
        }
        notify("Staff account created.");
      } catch (error) {
        form.querySelector(".save-message").textContent = error.message;
      } finally {
        submit.disabled = false;
        close.disabled = false;
      }
    };
    modal.showModal();
  };
  draw();
}
