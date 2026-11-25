export const genders = ["Male", "Female", "Others"];
export const ages = ["0–18", "18–45", "45–60", "60+"];
export const repeats = ["1", "2", "3", "4+"];
export const channels = ["In person", "Tele-consult"];
export const companyNames = [
  "Pharmatak Ophthal.", "Novartis Intl.", "Laser Pharma", "Grevis Pharma", "Intas Pharma", "Other companies",
];

export const months = ["2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05",
  "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];

const monthlyActivity = [
  [95, 102, 0], [86, 107, 0], [86, 138, 0], [111, 106, 2], [86, 123, 0], [87, 99, 1],
  [102, 111, 0], [106, 125, 1], [93, 116, 1], [86, 103, 0], [70, 81, 1], [62, 66, 0],
];

const monthFormat = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
export const monthName = (month) => monthFormat.format(new Date(month + "-01T00:00:00Z"));
const repeatValues = (counts) => counts.flatMap((count, index) => Array(count).fill(index));
const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);
export const percent = (count, total) => total ? 100 * count / total : 0;

function referenceData() {
  let state = 250211;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  function shuffle(values) {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  const genderList = repeatValues([890, 1023, 6]);
  const ageList = shuffle(repeatValues([215, 789, 462, 453]));
  const repeatList = shuffle(repeatValues([1343, 338, 111, 127]));
  const flags = shuffle(genderList.map((_, index) => index));
  const outcomes = shuffle(flags.slice(0, 1000));
  const followUp = new Set(outcomes);
  const followUpDone = new Set(outcomes.slice(0, 101));
  const chronic = new Set(shuffle(flags).slice(0, 729));
  const returned = new Set(shuffle(flags).slice(0, 510));
  const profiles = genderList.map((gender, id) => ({
    id, gender, age: ageList[id], repeat: repeatList[id], chronic: chronic.has(id),
    returned: returned.has(id), followUp: followUp.has(id), followUpDone: followUpDone.has(id),
  }));
  const pools = genders.map((name, index) => shuffle(profiles.filter((profile) => profile.gender === index)));
  const positions = [0, 0, 0];
  const activity = monthlyActivity.map((counts, month) => shuffle(counts.flatMap((count, gender) => {
    const pool = pools[gender];
    return Array.from({ length: count }, () => pool[(positions[gender]++) % pool.length]);
  })).map((profile, index) => ({ profile, referred: month !== 10 && index < month % 5 })));

  const companyList = shuffle(repeatValues([182, 160, 151, 107, 76, 569]));
  // Distribute event totals across the full period in proportion to monthly activity.
  function distribute(total) {
    const weight = sum(monthlyActivity.map(sum));
    let cumulative = 0;
    let previous = 0;
    return monthlyActivity.map((counts) => {
      cumulative += sum(counts);
      const end = Math.round(cumulative / weight * total);
      const count = end - previous;
      previous = end;
      return count;
    });
  }
  const appointmentTotals = distribute(2347);
  const rxTotals = distribute(companyList.length);
  let companyPosition = 0;
  return activity.map((entries, index) => {
    const sample = (position) => entries[position % entries.length].profile;
    return {
      entries, appointments: Array.from({ length: appointmentTotals[index] }, (_, i) => sample(i + index)),
      prescriptions: Array.from({ length: rxTotals[index] }, (_, i) => ({
        profile: sample(i * 7 + index), company: companyList[companyPosition++],
      })),
    };
  });
}

const reference = referenceData();
const empty = (choices) => choices.map(() => 0);
export const fullRange = { start: months[0], end: months.at(-1), gender: "", age: "", repeat: "", channel: "" };

export function calculateInsights(filters = fullRange) {
  const selected = new Map();
  const match = (profile) => ["gender", "age", "repeat"].every((key) => !filters[key] || profile[key] === Number(filters[key]));
  const includeInPerson = filters.channel !== "1";
  const series = [];
  const appointments = empty(channels);
  const companies = empty(companyNames);

  for (const [index, month] of months.entries()) {
    if (month < filters.start || month > filters.end) continue;
    const source = reference[index];
    const byGender = empty(genders);
    const byAge = empty(ages);
    const byRepeat = empty(repeats);
    let referred = 0;
    const visits = empty(channels);
    const rx = empty(companyNames);
    if (includeInPerson) {
      for (const { profile, referred: isReferred } of source.entries) {
        if (!match(profile)) continue;
        selected.set(profile.id, profile);
        byGender[profile.gender]++;
        byAge[profile.age]++;
        byRepeat[profile.repeat]++;
        if (isReferred) referred++;
      }
      visits[0] = source.appointments.filter(match).length;
      for (const event of source.prescriptions) {
        if (match(event.profile)) rx[event.company]++;
      }
    }
    appointments[0] += visits[0];
    rx.forEach((count, i) => { companies[i] += count; });
    series.push({ month, label: monthName(month), gender: byGender, age: byAge, repeat: byRepeat, appointments: visits, companies: rx, total: sum(byGender), referred });
  }

  const patientRatio = empty(genders);
  const ageGroup = empty(ages);
  const repeatVisit = empty(repeats);
  let chronic = 0;
  let returned = 0;
  let expected = 0;
  let completed = 0;
  for (const profile of selected.values()) {
    patientRatio[profile.gender]++;
    ageGroup[profile.age]++;
    repeatVisit[profile.repeat]++;
    if (profile.chronic) chronic++;
    if (profile.returned) returned++;
    if (profile.followUp) expected++;
    if (profile.followUpDone) completed++;
  }

  // The reference period includes a partial November. The footfall card uses the latest complete month.
  const complete = series.filter((point) => point.month !== "2026-11");
  const latest = complete.at(-1);
  const previous = complete.at(-2);
  return {
    patients: selected.size, patientRatio, ageGroup, repeatVisit, appointments, companies, series,
    returned: selected.size ? percent(returned, selected.size) : null,
    chronic: selected.size ? percent(chronic, selected.size) : null,
    followUp: expected ? percent(completed, expected) : null,
    footfall: previous?.total ? percent(latest.total - previous.total, previous.total) : null,
    footfallPeriod: previous ? latest.label + " vs " + previous.label : "",
    referred: latest && selected.size ? latest.referred : null,
    referredPeriod: latest?.label ?? "",
  };
}

export function groupPeriods(series, seriesKey, frequency) {
  const groups = new Map();
  for (const row of series) {
    const [year, month] = row.month.split("-").map(Number);
    const label = frequency === "quarter" ? `Q${Math.ceil(month / 3)} ${year}` : row.label;
    const group = groups.get(label) ?? { label, values: row[seriesKey].map(() => 0) };
    row[seriesKey].forEach((count, index) => { group.values[index] += count; });
    groups.set(label, group);
  }
  return [...groups.values()];
}
