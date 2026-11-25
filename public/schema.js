export const groups = [
  ["Directory", [["staff", "Staff", "people"], ["appointments", "Services", "calendar"]]],
  ["Preferences", [["clinic", "Clinic", "clinic"], ["billing", "Billing", "bill"], ["pharmacy", "Pharmacy", "pharmacy"],
    ["lab", "Lab", "lab"], ["departments", "Departments", "grid"], ["payers", "Payers", "payer"]]],
  ["Other", [["form-templates", "Form Templates", "bill"], ["eye-library", "Ophthalmic Library", "eye"],
    ["compare-branches", "Compare Branches", "chart"], ["merge-patients", "Merge Patients", "merge"]]],
];

export const directories = {
  staff: ["Staff", "staff member", "Manage the people who work at your clinic."],
  referrals: ["Referral Doctors", "referral doctor", "Maintain contacts for your referral network."],
  vendors: ["Vendors", "vendor", "Keep supplier and vendor contact details in one place."],
  appointments: ["Appointment Services", "appointment service", "Manage bookable services, fees and validity."],
  "other-services": ["Other Services", "other service", "Manage services outside appointment booking."],
};
export const staffTabs = ["staff", "referrals", "vendors"];
export const serviceTabs = ["appointments", "other-services"];
export const staff = [
  ["Dr Asha Verma", "Doctor"], ["Dr Kiran Rao", "Doctor"], ["Dr Rohan Mehta", "Doctor"],
  ["Nisha Patel", "Front desk"], ["Farhan Ali", "Front desk"], ["Anita Shah", "Front desk"],
].map(([name, role], i) => ({ id: "BH-" + (101 + i), name, role, email: "", phone: "" }));

const formerServices = [
  ["25", "Back dues · OT", 1, 0], ["", "Back dues · Medicine", 1, 0], ["01", "Eye test · Clinic", 200, 20],
  ["02", "Follow-up", 0, 0], ["3", "Eye camp", 50, 1], ["4", "Biometry · Right eye", 400, 1],
  ["5", "Biometry · Left eye", 400, 1], ["6", "Emergency visit", 500, 20], ["7", "Syringing · Both eyes", 300, 1],
  ["8", "Schirmer test", 100, 1], ["9", "OT date advance", 0, 0], ["10", "Vision test · Clinic", 100, 1],
  ["11", "Eye wash · One eye", 300, 1], ["12", "Eye wash · Both eyes", 500, 1],
  ["13", "Eye test · Specialist", 500, 20], ["14", "General test · Specialist", 500, 20],
  ["15", "Eye test · Consultation", 200, 20], ["16", "Vision test · Consultation", 100, 1],
  ["17", "Tonometry", 300, 1], ["18", "NCT · Both eyes", 300, 1], ["19", "Fundus examination", 1000, 1],
  ["20", "Subconjunctival injection", 400, 1], ["21", "Intravitreal injection · One eye", 10000, 1],
  ["22", "YAG laser capsulotomy · One eye", 1500, 1], ["23", "YAG laser capsulotomy · Both eyes", 3000, 0],
  ["25", "Intravitreal injection · Both eyes", 20000, 0], ["24", "YAG laser PI · One eye", 1500, 0],
];
export const formerAppointmentServices = formerServices.map(([code, name, price, valid], i) => ({
  id: "BH-S" + (101 + i), code, name, price, valid, gst: 0, color: "",
  priority: i < 2 ? "None" : i === 26 ? "2-Medium" : "1-High", owner: i === 22 || i === 25 ? "BH-103" : "BH-101",
}));

export const importedServiceOwners = [
  { id: "catalogue-niraj", name: "Dr Kumar Niraj", role: "Doctor" },
  { id: "catalogue-anuraj", name: "Dr Anuraj Kumar", role: "Doctor" },
];

const catalogue = [
  ["5031054771", "BACKDUES OT"],
  ["5031054772", "BACK DUED MEDICINE"],
  ["5029229188", "EYE TEST DR NIRAJ"],
  ["5029229426", "FOLLOW UP"],
  ["5029239390", "EYE CAMP"],
  ["5029255168", "BIOMETRY RIGHT EYE"],
  ["5029255169", "BIOMETRY LEFT EYE"],
  ["5029255619", "ENMERGENCY VISIT"],
  ["5029569120", "SLYING BOTH EYE"],
  ["5029569121", "SCLAMIR TEST"],
  ["5029649689", "OT DATE ADV"],
  ["5029745720", "VISION TEST DR NIRAJ"],
  ["5029797967", "EYE WASH ONE EYE"],
  ["5029797968", "EYE WASH BOTH EYE"],
  ["5030511113", "EYETEST DR ANURAG"],
  ["5030511114", "GENERAL TEST DR ANURAG"],
  ["5030530549", "EYE TEST DR PANKAJ"],
  ["5030530551", "VISION TEST DR PANKAJ"],
  ["5030646086", "TONOMETRY"],
  ["5030697222", "NCT BOTH EYES"],
  ["5030775352", "fundus examination"],
  ["5030955008", "SUB CONGITIVAL INJECTION"],
  ["5031016222", "INTRAVETRAL INJECTION ONE EYE", "catalogue-anuraj"],
  ["5031054749", "Yak laser capsulotomyone eye"],
  ["5031054750", "Yak laser capsulotomy both eye"],
  ["5031054752", "INTRAVETRAL INJECTION BOTH EYE", "catalogue-anuraj"],
  ["5031054751", "Yak laser pi one eye"],
];

export const appointmentServices = catalogue.map(([serviceId, name, owner = "catalogue-niraj"], index) => ({
  ...formerAppointmentServices[index], serviceId, name: index < 2 ? name : name + " (HSN CODE 9993)", owner,
}));

const otherServices = [["17", "Random blood sugar", 50, 0, "#000000"], ["18", "Foreign body removal", 300, 0, "#de1010"], ["19", "OPD fee update", 100, 0, "#cc0404"]];
export const defaults = {
  staff, referrals: [], vendors: [], departments: [{ id: "department-1", name: "Ophthalmology", head: "BH-101", type: "Ophthalmology", location: "Eye clinic" }], payers: [],
  appointments: appointmentServices,
  "other-services": otherServices.map(([code, name, price, valid, color], i) => ({
    id: "BH-S" + (201 + i), code, name, price, valid, gst: 0, color, priority: "1-High", owner: "BH-101"
  })),
};

const f = (name, label, type = "text", value = "", extra = {}) => ({ name, label, type, value, ...extra });
const choices = (name, label, options, value = options[0]) => f(name, label, "radio", value, { options });
const toggle = (name, label, enabled = true, options = ["Enable", "Disable"]) => choices(name, label, options, options[enabled ? 0 : 1]);
const yesNo = (name, label, yes = true) => toggle(name, label, yes, ["Yes", "No"]);
const sms = (name, label) => toggle(name, label, true, ["Send", "Don’t send"]);
const range = (name, label, value, min = 0, max = 400) => f(name, label, "range", value, { min, max });
const upload = (name, label) => f(name, label, "image");

export const settings = {
  clinic: { title: "Clinic information", fields: [
    f("name", "Clinic name on bills", "text", "Bhagat Netralaya", { required: true }),
    f("address", "Clinic address", "textarea", "Gandhi Chowk, Kriparampul, Munger, Bihar"),
    f("phone", "Primary phone", "tel"), f("pin", "PIN code", "text", "811201", { pattern: "[0-9]{6}" }),
    f("secondary", "Secondary phone", "tel"), f("cc", "CC email", "email"),
    f("email", "Clinic email", "email"), f("vaccine", "Vaccine reminder SMS (days)", "number", 0, { min: 0, max: 365 }),
    yesNo("chat", "Intra chat"), f("abdm", "ABDM facility ID (Health Facility Registry)"),
    yesNo("review", "Share Google review link"), f("reviewUrl", "Google review link", "url"),
    f("reviewDoctors", "Doctors with Google review sharing enabled", "doctors", ["BH-101", "BH-103"]),
  ] },
  registration: { title: "Appointment & registration", fields: [
    f("idPrefix", "Patient ID prefix", "text", "BN"), f("slot", "Appointment time slot (minutes)", "slots", 30, { min: 1, max: 480 }),
    f("datePrefix", "Date prefix before patient ID", "text", "2627"),
    f("start", "Appointment starts at (24-hour hour)", "number", 0, { min: 0, max: 23 }),
    f("phoneLength", "Phone number length", "number", 10, { min: 1, max: 20 }),
    f("end", "Appointment ends at (24-hour hour)", "number", 0, { min: 0, max: 24 }),
    toggle("editName", "Edit patient name"), toggle("calendar", "Calendar view for appointments"),
    sms("registrationSms", "SMS on patient registration"), f("nextId", "Next patient ID"),
    sms("referredSms", "SMS to referred doctor"), f("confirmation", "Appointment confirmation number", "number", 100, { min: 0 }),
    sms("futureSms", "SMS on future appointments"), range("caseFont", "Casesheet font size (px)", 18, 8, 32),
    sms("sameDaySms", "SMS on same-day appointments"), yesNo("dischargeEdit", "Edit IPD discharge status"),
    sms("nextVisitSms", "Next visit SMS"), sms("dayReminderSms", "Appointment-day reminder SMS"),
    sms("endVisitSms", "End-of-visit SMS"),
  ] },
  "discharge-print": { title: "Clinic print configuration", subtitle: "IPD discharge sheet", preview: "discharge", fields: [
    upload("header", "Upload clinic header"), range("headerHeight", "Clinic header height", 166),
    upload("footer", "Upload clinic footer"), range("footerHeight", "Clinic footer height", 18),
    range("pdfHeaderHeight", "IPD discharge sheet PDF header height", 167),
    range("pdfFooterHeight", "IPD discharge sheet PDF footer height", 90),
  ] },
  "lab-print": { title: "Lab report print configuration", preview: "lab", fields: [
    upload("header", "Upload lab header"), range("headerHeight", "Lab header height", 0),
    range("pdfHeaderHeight", "Lab header PDF height", 0), upload("footer", "Upload lab footer"),
    range("footerHeight", "Lab footer height", 0), range("pdfFooterHeight", "Lab footer PDF height", 0),
  ] },
  billing: { title: "Billing configuration", fields: [
    choices("consultation", "Consultation billing", ["Pay before", "Pay after"]),
    choices("payment", "Default payment mode", ["Card", "Cash", "Mobile"], "Cash"),
    toggle("discount", "Order discounts"), toggle("uniqueId", "Unique order ID for labs and appointments"),
    toggle("serviceOwner", "Service owner in lab and other services"),
  ] },
  "bill-print": { title: "Bill print configuration", subtitle: "Front desk & IPD billing", preview: "bill", fields: [
    choices("headerType", "Print bill header type", ["Image header", "Text header"]),
    upload("header", "Upload bill header"), f("headerText", "Bill text header", "textarea", "Bhagat Health"),
    range("headerHeight", "Bill header height", 157), range("pdfHeaderHeight", "Bill PDF header height", 104),
    yesNo("signature", "Print signature text on bill", false), range("font", "Bill font size", 12, 8, 26),
    yesNo("referrer", "Print referring doctor name"), choices("diet", "Diet chart print type", ["Compact", "Normal"], "Normal"),
    yesNo("gst", "GST applicable on bill"), yesNo("splitGst", "Split GST on bill", false),
    yesNo("doctor", "Print doctor name with service", false),
    choices("footerType", "Print bill footer type", ["Image footer", "Text footer"], "Text footer"),
    f("footerText", "Clinic text footer", "textarea", "Bhagat Health"), upload("footer", "Upload bill footer"),
    range("footerHeight", "Bill footer height", 50), range("pdfFooterHeight", "Bill PDF footer height", 41),
    yesNo("skipPreview", "Skip print preview", false),
  ] },
  pharmacy: { title: "Pharmacy information", fields: [
    f("email", "Pharmacy admin email", "email"), f("phone", "Pharmacy contact number", "tel"),
  ] },
  "pharmacy-print": { title: "Pharmacy bill template design", preview: "pharmacy", fields: [
    choices("headerType", "Print bill header type", ["Image header", "Text header"]),
    upload("header", "Upload pharmacy bill header"), f("headerText", "Pharmacy text header", "textarea", "Bhagat Health Pharmacy"),
    range("headerHeight", "Pharmacy header height", 0), upload("footer", "Upload pharmacy bill footer"),
    range("footerHeight", "Pharmacy footer height", 0), f("signatureText", "Pharmacy sign text"),
    f("prefix", "Pharmacy order prefix"), yesNo("signature", "Signature required on bill"),
    yesNo("splitGst", "Split GST on final bill", false), yesNo("gst", "GST applicable on bill", false),
  ] },
  lab: { title: "Lab information", fields: [f("name", "Lab name"), f("address", "Lab address", "textarea")] },
};

export function editorFields(key, doctors) {
  const doc = (name, label) => f(name, label, "select", "", { options: doctors.map(({ id, name }) => [id, name]) });
  const name = (label) => f("name", label, "text", "", { required: true });
  if (staffTabs.includes(key)) return [
    name("Full name"), key === "staff" ? f("role", "Role", "select", "Doctor", { required: true, options: ["Doctor", "Front desk", "Nurse", "Technician", "Administrator", "Other"] }) : f("role", key === "vendors" ? "Vendor type" : "Specialty"),
    f("email", "Email", "email"), f("phone", "Phone number", "tel"),
  ];
  if (serviceTabs.includes(key)) return [
    f("code", "Code"),
    ...(key === "appointments" ? [f("serviceId", "Service ID", "text", "", { pattern: "[0-9A-Za-z\\-]{1,40}", placeholder: "Automatic if blank" })] : []),
    name("Service name"), f("price", "Price (₹)", "number", 0, { required: true, min: 0, step: 0.01 }),
    f("gst", "GST (%)", "number", 0, { required: true, min: 0, max: 100, step: 0.01 }),
    f("priority", "Priority", "select", "None", { options: ["None", "1-High", "2-Medium", "3-Low"] }),
    doc("owner", "Service owner"), f("color", "Service colour (hex)", "text", "", { pattern: "#[0-9a-fA-F]{6}", placeholder: "#216040" }),
    ...(key === "appointments" ? [f("valid", "Valid till (days)", "number", 0, { min: 0 })] : []),
  ];
  if (key === "departments") return [
    f("name", "Department", "suggest", "", { required: true, options: ["Ophthalmology", "General medicine", "Pharmacy", "Laboratory", "Radiology", "Emergency"] }),
    doc("head", "Department head"), f("type", "Department type", "suggest", "", { options: ["Ophthalmology", "Clinical", "Diagnostic", "Support", "Administrative"] }),
    f("location", "Department location"),
  ];
  return [
    f("name", "Payer", "suggest", "", { required: true, options: ["Insurance provider", "Third-party administrator", "Government scheme", "Corporate", "Self-pay"] }),
    f("details", "Payer details", "text", "", { required: true }),
    f("mode", "Billing mode", "select", "", { required: true, options: ["Cashless", "Reimbursement", "Direct billing", "Self-pay"] }),
    f("default", "Set as the default payer for pricing", "checkbox", false),
  ];
}
