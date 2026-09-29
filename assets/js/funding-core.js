// Shared ES module: deterministic rules used in the browser, build and tests.
export const STATUSES = { upcoming: "Startet bald", open: "Offen", exhausted: "Ausgeschöpft", closed: "Geschlossen", announced: "Angekündigt", unknown: "Derzeit unklar" };
export const REGIONS = { noe: "Niederösterreich", wien: "Wien", burgenland: "Burgenland", at: "Österreichweit" };
export const TOPICS = { automation: "Prozesse automatisieren", data: "Daten und Reporting", software: "Software und Schnittstellen", ai: "KI", energy: "Energie und Nachhaltigkeit" };
export const BUDGETS = { under5000: [0, 4999, 3000], from5000: [5000, 9999, 7500], from10000: [10000, 29999, 20000], from30000: [30000, 100000, 40000], over100000: [100001, Infinity, 150000] };
export const SIZES = ["epu", "micro", "small", "medium", "large"];
export const euro = value => new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value);
export const dateText = value => value ? new Intl.DateTimeFormat("de-AT", { dateStyle: "medium", timeZone: "Europe/Vienna" }).format(new Date(value)) : "Nicht angegeben";
export const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
export const boundary = (value, end = false) => {
  if (value?.length !== 10) return Date.parse(value);
  const utc = Date.parse(`${value}T${end ? '23:59:59' : '00:00:00'}Z`);
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Vienna', timeZoneName: 'shortOffset' }).formatToParts(new Date(utc)).find(p => p.type === 'timeZoneName').value;
  const offset = Number(zone.replace('GMT', ''));
  return utc - offset * 3600000;
};
// Expired data never stays open. An upcoming programme is only opened after a fresh source check.
export function effectiveStatus(program, now = new Date()) {
  if (["open", "upcoming"].includes(program.status) && program.valid_until && +now > boundary(program.valid_until, true)) return "closed";
  if (program.status === 'open' && program.valid_from && +now < boundary(program.valid_from)) return 'upcoming';
  if (program.status === "upcoming" && program.valid_from && +now >= boundary(program.valid_from)) return "unknown";
  return program.status;
}
export function estimate(program, costs) {
  if (!program.calculation_allowed || program.funding_rate === null || !Number.isFinite(costs) || costs < 0) return null;
  if (program.min_project_volume !== null && costs < program.min_project_volume) return null;
  if (program.max_project_volume !== null && costs > program.max_project_volume) return null;
  return Math.floor(Math.min(costs * program.funding_rate / 100, program.max_funding ?? Infinity) * 100) / 100;
}
export function rank(program, now = new Date()) {
  return ({ open: 100, upcoming: 80, announced: 20, unknown: 10, exhausted: 0, closed: -10 }[effectiveStatus(program, now)])
    + (program.relevance === "direct" ? 25 : 0) + program.eligible_topics.length * 2
    + (program.regions.includes("noe") ? 10 : 0) + Math.min((program.funding_rate || 0) / 10, 8);
}
export function selectRadar(programs, now = new Date()) {
  return programs.filter(p => ["open", "upcoming"].includes(effectiveStatus(p, now)) && p.confidence !== "low")
    .sort((a, b) => rank(b, now) - rank(a, now) || a.id.localeCompare(b.id)).slice(0, 3);
}
export function matchPrograms(programs, input, now = new Date(), checks = {}) {
  if (!["noe", "wien", "burgenland", "other"].includes(input.region) || !(input.budget in BUDGETS)
      || ![...Object.keys(TOPICS), "other"].includes(input.topic) || !SIZES.includes(input.size) || !["planned", "started"].includes(input.stage)) throw new Error("Bitte beantworten Sie alle fünf Fragen.");
  const [low, high, sample] = BUDGETS[input.budget];
  return programs.flatMap(p => {
    const status = effectiveStatus(p, now);
    if (!["open", "upcoming"].includes(status) || p.confidence === "low") return [];
    if (!p.regions.includes("at") && !p.regions.includes(input.region)) return [];
    if (!p.company_sizes.includes(input.size) || !p.eligible_topics.includes(input.topic)) return [];
    if (p.min_project_volume !== null && high < p.min_project_volume) return [];
    if (p.max_project_volume !== null && low > p.max_project_volume) return [];
    if (input.stage === "started" && p.application_before_project_start !== false) return [];
    const checked = checks[p.id]?.last_checked || p.verified_at;
    if (+now - Date.parse(checked) > 14 * 86400000) return [];
    const costs = Math.max(p.min_project_volume || 0, Math.min(sample, p.max_project_volume ?? Infinity));
    return [{ program: p, status, costs, amount: estimate(p, costs), budgetConditional: costs < low || costs > high || (p.min_project_volume !== null && low < p.min_project_volume) || (p.max_project_volume !== null && high > p.max_project_volume) }];
  }).sort((a, b) => rank(b.program, now) - rank(a.program, now));
}
