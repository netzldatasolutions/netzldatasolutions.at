import { STATUSES, REGIONS, TOPICS, SIZES } from '../../assets/js/funding-core.js';
import { normalize, officialUrl } from './sources.mjs';

export const hardFields = ['name', 'provider', 'regions', 'status', 'funding_rate', 'max_funding', 'min_project_volume', 'max_project_volume', 'valid_from', 'valid_until', 'application_before_project_start', 'company_sizes', 'eligible_topics', 'conditions', 'cost_basis'];
export const programFields = ['id', ...hardFields, 'summary', 'calculation_allowed', 'relevance', 'relevance_reason', 'confidence', 'uncertainty', 'sources', 'evidence', 'verified_at', 'last_changed'];
const moneyFields = ['funding_rate', 'max_funding', 'min_project_volume', 'max_project_volume'];
const assert = (test, message) => { if (!test) throw new Error(message); };
const text = (value, max = 1200) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[<>\u0000-\u0008•·]/.test(value);
const list = (value, allowed) => Array.isArray(value) && value.length > 0 && value.length < 80 && new Set(value).size === value.length && value.every(v => allowed ? allowed.includes(v) : text(v));
export function validateEditorialCopy(program) {
  const prose = [program.summary, program.relevance_reason, program.cost_basis, ...program.conditions];
  assert(prose.every(value => typeof value === 'string' && !/[;•·]|\bNDS\b|Netzl Data Solutions/i.test(value)),
    'Describe eligible services directly. No NDS self-reference, semicolons or bullet symbols in public funding copy. Preserve literal source evidence.');
}
export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) return false;
  const day = value.slice(0, 10);
  return Number.isFinite(Date.parse(value)) && new Date(day).toISOString().slice(0, 10) === day;
}
export function quotedDates(quote) {
  let normalized = normalize(quote).toLowerCase();
  const months = ['jänner|januar|january','februar|february','märz|maerz|march','april','mai|may','juni|june','juli|july','august','september','oktober|october','november','dezember|december'];
  months.forEach((names, i) => { normalized = normalized.replace(new RegExp(`(\\d{1,2})\\.?\\s+(?:${names})\\s+(\\d{4})`, 'g'), (_, d, y) => `${d}.${i+1}.${y}`); });
  const dates = [...normalized.matchAll(/\b(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4})\b/g)].map(([,d,m,y]) => `${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`);
  return [...dates,...(normalized.match(/\b\d{4}-\d{2}-\d{2}\b/g)||[])];
}
export function validateProgram(p, domains) {
  assert(p && typeof p === 'object' && !Array.isArray(p), 'Program must be an object');
  const fail = message => `${p.id || 'program'}: ${message}`;
  assert(Object.keys(p).every(k => programFields.includes(k)) && programFields.every(k => k in p), fail('unexpected or missing fields'));
  assert(typeof p.id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id) && p.id.length <= 100, fail('invalid stable ID'));
  for (const key of ['name', 'provider', 'summary', 'relevance_reason', 'cost_basis']) assert(text(p[key]), fail(`invalid ${key}`));
  assert(list(p.regions, Object.keys(REGIONS)), fail('regions'));
  assert(Object.hasOwn(STATUSES, p.status), fail('status'));
  assert(list(p.company_sizes, SIZES) && list(p.eligible_topics, Object.keys(TOPICS)), fail('size/topics'));
  assert(list(p.conditions), fail('conditions'));
  for (const key of moneyFields) assert(p[key] === null || (Number.isFinite(p[key]) && p[key] >= 0 && p[key] <= (key === 'funding_rate' ? 100 : 1e10)), fail(key));
  for (const key of ['valid_from', 'valid_until']) assert(p[key] === null || validDate(p[key]), fail(key));
  assert(!p.valid_from || !p.valid_until || Date.parse(p.valid_until) >= Date.parse(p.valid_from), fail('reversed dates'));
  assert(p.min_project_volume === null || p.max_project_volume === null || p.min_project_volume <= p.max_project_volume, fail('reversed costs'));
  assert([true, false, null].includes(p.application_before_project_start), fail('project start rule'));
  assert(typeof p.calculation_allowed === 'boolean' && (!p.calculation_allowed || p.funding_rate !== null), fail('calculation flag'));
  assert(['direct', 'conditional'].includes(p.relevance), fail('relevance'));
  assert(['high', 'medium', 'low'].includes(p.confidence), fail('confidence'));
  assert(Array.isArray(p.uncertainty) && p.uncertainty.every(v => text(v)), fail('uncertainty'));
  assert(p.confidence !== 'medium' || p.uncertainty.length > 0, fail('medium needs interpretation note'));
  assert(list(p.sources) && p.sources.every(url => officialUrl(url, domains)), fail('official sources required'));
  assert(validDate(p.verified_at) && p.verified_at.includes('T') && validDate(p.last_changed) && p.last_changed.includes('T'), fail('timestamps'));
  assert(Date.parse(p.verified_at)<=Date.now()+300000 && Date.parse(p.last_changed)<=Date.now()+300000, fail('future check timestamp'));
  assert(Array.isArray(p.evidence) && p.evidence.length > 0, fail('evidence missing'));
  for (const e of p.evidence) {
    assert(e && Object.keys(e).sort().join(',') === 'fields,quote,source' && list(e.fields, hardFields) && p.sources.includes(e.source)
      && typeof e.quote === 'string' && e.quote.trim().length >= 3 && e.quote.length <= 3000, fail('invalid evidence'));
  }
  for (const key of hardFields) {
    if (p[key] === null || key === 'provider') continue; // Provider is also established by the official domain.
    assert(p.evidence.some(e => e.fields.includes(key)), fail(`no evidence for ${key}`));
  }
  for (const key of moneyFields) {
    if (p[key] === null) continue;
    const quotes = p.evidence.filter(e => e.fields.includes(key)).map(e => e.quote).join(' ');
    const tokens = quotes.match(/\d+(?:[.\s]\d{3})*(?:,\d+)?/g) || [];
    assert(tokens.some(token => Number(token.replace(/[.\s]/g, '').replace(',', '.')) === p[key]), fail(`${key} does not occur in its evidence`));
    if (key === 'funding_rate') assert(new RegExp(`${String(p[key]).replace('.', ',')}\\s*(?:%|Prozent)`, 'i').test(quotes), fail('rate unit missing'));
  }
  for (const key of ['valid_from','valid_until']) {
    if (p[key] === null) continue;
    const quotes = p.evidence.filter(e=>e.fields.includes(key)).map(e=>e.quote).join(' ');
    assert(quotedDates(quotes).includes(p[key].slice(0,10)), fail(`${key} date does not occur in its evidence`));
    if (p[key].includes('T')) assert(quotes.includes(p[key].slice(11,16)), fail(`${key} time does not occur in its evidence`));
  }
  return p;
}
export function validateDataset(data, domains, previous = null) {
  assert(data?.schema_version === 1 && Array.isArray(data.programs) && data.programs.length > 0, 'Empty or invalid dataset');
  const ids = new Set();
  for (const p of data.programs) {
    validateProgram(p, domains);
    assert(!ids.has(p.id), `Duplicate ID ${p.id}`); ids.add(p.id);
    assert(p.confidence !== 'low', `${p.id}: low confidence cannot be published`);
  }
  if (previous) for (const p of previous.programs) assert(ids.has(p.id), `Deletion prohibited: ${p.id}; update status instead`);
  return data;
}
export function validateEvidence(program, snapshots) {
  // PDF extraction and model transcription can differ in wrapping and quotation typography.
  // Numbers, words and their order still have to match exactly.
  const comparable = value => normalize(String(value).replace(/(\p{L})\s*-\s*\n\s*(?=\p{L})/gu,'$1'))
    .replace(/[„“”]/g,'"').replace(/[‘’]/g,"'");
  for (const evidence of program.evidence) {
    const source = snapshots.get(evidence.source);
    assert(source && comparable(source.text).includes(comparable(evidence.quote)), `${program.id}: evidence not found for ${evidence.fields.join(', ')} in ${evidence.source}: ${evidence.quote.slice(0,240)}`);
  }
}
export function publicContent(program) {
  const { evidence, verified_at, last_changed, ...content } = program;
  return content;
}
export function meaningfulChange(a, b) {
  const canonical = value => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])) : value;
  return JSON.stringify(canonical(publicContent(a))) !== JSON.stringify(canonical(publicContent(b)));
}
