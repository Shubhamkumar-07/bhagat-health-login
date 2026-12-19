export const roleWorkspaces = {
  frontdesk: ["frontdesk"], doctor: ["doctor", "clinical"], lab: ["lab-workspace"], ipd: ["ipd"],
  pharmacy: ["pharmacy-workspace"], reports: ["reports"],
};

export const roleLabels = {
  admin: "Administrator", frontdesk: "Frontdesk", doctor: "Doctor", lab: "Lab", ipd: "IPD",
  pharmacy: "Pharmacy", reports: "Reports", personal: "Personal workspace",
};

export function canOpen(role, route) {
  return role === "admin" || (roleWorkspaces[role]?.includes(route) ?? false);
}
