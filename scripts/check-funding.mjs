import { readFile, mkdir, rm, open } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { fetchSource, relevantLink, guidelineLink } from './funding/sources.mjs';
import { assess } from './funding/semantic.mjs';
import { validateDataset, validateProgram, validateEvidence, meaningfulChange, publicContent } from './funding/validate.mjs';
import { root, serialize, build } from './funding/build.mjs';
import { atomicWrite, deploy, writeHealth, verifyBuild } from './funding/publish.mjs';
import { boundary } from '../assets/js/funding-core.js';

const stateDirectory = process.env.FUNDING_STATE_DIR || join(homedir(), '.local/state/nds-funding');
const json = async (path, fallback) => { try { return JSON.parse(await readFile(path, 'utf8')); } catch (e) { if (e.code === 'ENOENT' && fallback !== undefined) return fallback; throw e; } };
const log = (event, details = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), event, ...details }));
export function historyEntry(before, after, at) {
  const a = before ? publicContent(before) : {}, b = publicContent(after);
  const changes = Object.fromEntries(Object.keys(b).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(k => [k, { from: a[k] ?? null, to: b[k] }]));
  const names = { status: 'Status', funding_rate: 'Förderquote', max_funding: 'Höchstbetrag', min_project_volume: 'Mindestprojektkosten', max_project_volume: 'Projektkostengrenze', valid_from: 'Einreichbeginn', valid_until: 'Einreichfrist', conditions: 'Bedingungen', company_sizes: 'Zielgruppe', regions: 'Region', eligible_topics: 'Fördergegenstände', sources: 'Quellen' };
  const summary = !before ? 'Erstmals anhand offizieller Quellen erfasst.' : `Aktualisiert: ${[...new Set(Object.keys(changes).map(k => names[k] || 'Programminformationen'))].join(', ')}.`;
  return { at, id: after.id, summary, changes, sources: after.sources };
}
export function mergeProgram(data, program, current) {
  if (current && current.id !== program.id) throw new Error('Existing program ID may not change');
  if (!current && data.programs.some(p => p.id === program.id || p.sources.some(s => program.sources.includes(s)))) throw new Error('Candidate duplicates an existing program; update that program instead');
  return { schema_version: 1, programs: current ? data.programs.map(p => p.id === current.id ? program : p) : [...data.programs, program] };
}
export function newGuidelines(program, sources) {
  // Follow the programme's own document area, not an unbounded graph of general rules/archives.
  const primary=sources.find(s=>s.url===program.sources[0]);
  if (!primary) return [];
  const direct=primary.links.filter(guidelineLink);
  const documentPages=sources.filter(s=>direct.some(l=>l.url===s.url));
  return [...new Map([...direct,...documentPages.flatMap(s=>s.links.filter(guidelineLink))].map(l=>[l.url,l])).values()]
    .filter(l=>!sources.some(s=>s.url===l.url));
}
export async function evaluateProgram({ current, sources, example, domains, fetcher = fetchSource, reviewer = assess, consume = () => {}, audit = () => {}, attempts = 5 }) {
  const snapshots = new Map(sources.map(s => [s.url, s]));
  let feedback = '';
  for (let attempt = 0; attempt < attempts; attempt++) {
    consume();
    let result;
    try {
      result = await reviewer({ current, sources: [...snapshots.values()], example, domains, feedback, attempt });
      await audit({attempt,decision:result.decision,reason:result.reason,additional_sources:result.additional_sources,program_json:result.program_json});
      if (result.decision === 'needs_sources') {
        if (!result.additional_sources.length) throw new Error('No additional source specified');
        let loaded=0; const failures=[];
        for (const url of [...new Set(result.additional_sources)].slice(0,4)) if (!snapshots.has(url)) {
          try { snapshots.set(url, await fetcher(url, domains));loaded++; } catch(e) { failures.push(`${url}: ${e.message}`); }
        }
        feedback = loaded ? 'Zusätzliche Quellen wurden geladen. Jetzt nach Möglichkeit abschließend bewerten.' : 'Alle angeforderten Quellen sind bereits vollständig enthalten. Fordern Sie nicht erneut dieselben URLs an. Bewerten Sie die vorhandenen Belege oder nennen Sie die konkret fehlende Information.';
        if (failures.length) feedback=`Weitere Quellen nicht abrufbar: ${failures.join('; ')}. Verwenden Sie andere offizielle öffentliche Quellen. ${loaded} zusätzliche Quellen erfolgreich geladen.`;
        continue;
      }
      if (result.decision === 'unresolved') throw new Error(`Interpretation unresolved: ${result.reason}`);
      if (['unchanged','not_relevant'].includes(result.decision)) {
        if (current && result.decision === 'not_relevant') throw new Error('Existing program must be retained or explicitly closed');
        if (!current && result.decision === 'unchanged') throw new Error('New candidate cannot be unchanged');
        if (current) {
          try { validateEvidence(current,snapshots); }
          catch { throw new Error('Bisherige Belege sind nicht mehr im Quellentext vorhanden. Bei inhaltlich unveränderten Fakten bitte update mit denselben Daten, aber erneuerten wörtlichen Belegen liefern.'); }
        }
        return { program: null, sources: [...snapshots.values()], reason: result.reason };
      }
      const program = JSON.parse(result.program_json);
      program.verified_at = current?.verified_at || new Date().toISOString();
      program.last_changed = current?.last_changed || program.verified_at;
      validateProgram(program, domains);
      if (program.confidence === 'low') throw new Error('Low confidence: seek more official evidence first');
      if (current && program.id !== current.id) throw new Error('Stable ID changed');
      // Any model-added URL is independently fetched; source text must contain its evidence.
      for (const url of program.sources) if (!snapshots.has(url)) snapshots.set(url, await fetcher(url, domains));
      validateEvidence(program, snapshots);
      return { program, sources: [...snapshots.values()], reason: result.reason };
    } catch (e) {
      feedback = e.message;
      if (/budget/i.test(feedback)) throw e;
    }
  }
  throw new Error(feedback || 'Additional sources did not resolve central information');
}
async function acquireLock() {
  const path = join(stateDirectory, 'run.lock');
  try {
    const lock = await open(path, 'wx', 0o600); await lock.writeFile(String(process.pid)); await lock.close();
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const pid = Number(await readFile(path,'utf8'));
    if (!Number.isInteger(pid) || pid < 1) throw new Error('Funding lock is incomplete; another run may be starting');
    try { process.kill(pid,0); throw new Error('Funding check already running'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
    await rm(path); return acquireLock();
  }
  return () => rm(path, { force: true });
}
export async function main(args = process.argv.slice(2)) {
  const dryRun = args.includes('--dry-run'), seed = args.includes('--seed-baseline');
  const noModel = args.includes('--no-model');
  await mkdir(stateDirectory, { recursive: true, mode: 0o700 });
  const unlock = await acquireLock();
  try {
    const config = await json(join(root,'data/funding-sources.json'));
    const previous = await json(join(root,'data/promotions.json'));
    validateDataset(previous, config.official_domains);
    const oldHistory = await json(join(root,'data/promotions-history.json'));
    let data = structuredClone(previous), history = [...oldHistory];
    const state = await json(join(stateDirectory,'state.json'), { programs: {}, discoveries: {}, queue: {}, issues: {} });
    const now = new Date().toISOString();
    let modelCalls = 0, checked = 0, changed = 0;
    const maxCalls = Number(process.env.FUNDING_MAX_MODEL_CALLS || 18);
    const discoveryLimit = Number(process.env.FUNDING_DISCOVERY_PER_RUN || 4);
    if (!Number.isSafeInteger(maxCalls) || maxCalls<0 || maxCalls>100 || !Number.isSafeInteger(discoveryLimit) || discoveryLimit<0 || discoveryLimit>100) throw new Error('Invalid semantic/discovery work limits');
    const consume = () => { if (noModel || modelCalls >= maxCalls) throw new Error('Semantic budget exhausted; queued for next run'); modelCalls++; };
    const issues = new Set();
    const issue = (id,message) => {
      const old = state.issues[id];
      state.issues[id] = { message: message.slice(0,1200), first_seen: old?.first_seen || now, last_seen: now, count: (old?.count || 0) + 1 };
      issues.add(id); log('check_deferred', { id, message: message.slice(0,300) });
    };
    const cache = new Map();
    const getSource = async url => {
      if (!cache.has(url)) cache.set(url, fetchSource(url,config.official_domains).then(async source => {
        // Retain content-addressed evidence snapshots for the audit trail, outside the web root.
        if (!dryRun) await atomicWrite(join(stateDirectory,'snapshots',`${source.hash}.json`), serialize(source), 0o600);
        return source;
      }));
      return cache.get(url);
    };
    const audit = id => async decision => {
      log('semantic_assessment',{id,attempt:decision.attempt,decision:decision.decision,reason:decision.reason?.slice(0,240)});
      await atomicWrite(join(stateDirectory,dryRun?'preview-decisions':'decisions',`${now.replace(/[:.]/g,'-')}-${Buffer.from(id).toString('base64url').slice(0,100)}-${decision.attempt}.json`),serialize(decision),0o600);
    };
    // Fetch known sources concurrently, bounded to four requests. Errors remain local to each programme.
    const knownUrls = [...new Set(previous.programs.flatMap(p => [...p.sources, ...(state.programs[p.id]?.extra_sources || [])]))];
    for (let i=0;i<knownUrls.length;i+=4) await Promise.allSettled(knownUrls.slice(i,i+4).map(getSource));
    const programOrder = [...previous.programs].sort((a,b)=>(state.programs[a.id]?.last_attempt || '').localeCompare(state.programs[b.id]?.last_attempt || ''));
    for (const p of programOrder) {
      const prior = state.programs[p.id] || {};
      let attemptedReview=false;
      try {
        const sources = await Promise.all([...new Set([...p.sources, ...(prior.extra_sources || [])])].map(getSource));
        const hashes = Object.fromEntries(sources.map(s => [s.url,s.hash]));
        const sourceChanged = JSON.stringify(Object.entries(hashes).sort()) !== JSON.stringify(Object.entries(prior.accepted_hashes || {}).sort());
        const timeReview = (p.status === 'upcoming' && p.valid_from && Date.now() >= boundary(p.valid_from)) || (p.status === 'open' && p.valid_until && Date.now() > boundary(p.valid_until,true));
        const linkedGuidelines = newGuidelines(p,sources);
        let result = { program: null, sources, reason: 'Unveränderte Quellen' };
        if (seed) {
          validateEvidence(p, new Map(sources.map(s => [s.url,s])));
        } else if (sourceChanged || linkedGuidelines.length || timeReview) {
          if (noModel || modelCalls>=maxCalls) throw new Error('Semantic budget exhausted; queued for next run');
          attemptedReview=true;
          const extra = [];
          for (const l of linkedGuidelines.slice(0,3)) extra.push(await getSource(l.url));
          result = await evaluateProgram({ current:p, sources:[...sources,...extra], example:previous.programs[0], domains:config.official_domains, fetcher:getSource, consume, audit:audit(p.id) });
        }
        if (result.program && meaningfulChange(p,result.program)) {
          result.program.last_changed = now;
          result.program.verified_at = now;
          data = mergeProgram(data,result.program,p);
          history.push(historyEntry(p,result.program,now)); changed++;
        }
        state.programs[p.id] = { last_checked:now, last_attempt:attemptedReview?now:(prior.last_attempt || null), accepted_hashes:Object.fromEntries(result.sources.map(s => [s.url,s.hash])), extra_sources:result.sources.map(s => s.url).filter(u => !p.sources.includes(u)), known_links:[...new Set(result.sources.flatMap(s => s.links.filter(guidelineLink).map(l => l.url)))], error:false };
        delete state.issues[p.id]; checked++;
        log('program_checked',{id:p.id,change:Boolean(result.program && meaningfulChange(p,result.program))});
      } catch (e) {
        state.programs[p.id] = {...prior,last_attempt:attemptedReview?now:(prior.last_attempt || null),error:true};
        if (/budget/.test(e.message)) log('semantic_deferred',{id:p.id}); else issue(p.id,e.message);
      }
    }
    if (!seed) {
      const known = new Set(data.programs.flatMap(p=>p.sources));
      const enqueue = (source, catalog, depth=0) => {
        if (depth>2) return;
        for (const link of source.links.filter(relevantLink)) {
          const reviewed=state.discoveries[link.url];
          if (link.url===source.url || known.has(link.url) || config.catalogs.includes(link.url) || (reviewed && Date.now()-Date.parse(reviewed.checked_at)<30*86400000)) continue;
          state.queue[link.url] ||= {...link,discovered_at:now,catalog,depth};
        }
      };
      for (const catalog of config.catalogs) {
        try {
          const source = await getSource(catalog);
          enqueue(source,catalog);
          delete state.issues[catalog];
        } catch (e) { issue(catalog,e.message); }
      }
      const queue = Object.values(state.queue).filter(c=>!c.next_attempt || Date.parse(c.next_attempt)<=Date.now()).sort((a,b) => (a.last_attempt || '').localeCompare(b.last_attempt || '') || Number(/digital|daten|automat|energiemanagement/i.test(b.text+b.url))-Number(/digital|daten|automat|energiemanagement/i.test(a.text+a.url)) || a.discovered_at.localeCompare(b.discovered_at));
      let attempted = 0;
      for (const candidate of queue) {
        if (noModel || modelCalls >= maxCalls || attempted >= discoveryLimit) break;
        if (known.has(candidate.url)) { delete state.queue[candidate.url]; continue; }
        attempted++;
        state.queue[candidate.url].last_attempt = now;
        try {
          const source = await getSource(candidate.url);
          enqueue(source,candidate.catalog,(candidate.depth || 0)+1);
          const reviewed = state.discoveries[candidate.url];
          if (reviewed?.hash === source.hash) {
            state.discoveries[candidate.url].checked_at = now; delete state.queue[candidate.url]; continue;
          }
          const result = await evaluateProgram({current:null,sources:[source],example:previous.programs[0],domains:config.official_domains,fetcher:getSource,consume,audit:audit(candidate.url)});
          if (result.program && data.programs.some(p=>p.id===result.program.id || p.sources.some(u=>result.program.sources.includes(u)))) {
            // Catalogue mirrors/FAQs of a known programme are not new records or review incidents.
            result.program=null; result.reason='Bereits erfasstes Programm; reguläre Programmprüfung zuständig.';
          }
          if (result.program) {
            result.program.last_changed = now; result.program.verified_at = now;
            data = mergeProgram(data,result.program,null);
            history.push(historyEntry(null,result.program,now)); changed++;
            state.programs[result.program.id] = {last_checked:now,accepted_hashes:Object.fromEntries(result.sources.map(s=>[s.url,s.hash])),extra_sources:result.sources.map(s=>s.url).filter(u=>!result.program.sources.includes(u)),known_links:result.sources.flatMap(s=>s.links.filter(guidelineLink).map(l=>l.url)),error:false};
            result.program.sources.forEach(u=>known.add(u));
          }
          state.discoveries[candidate.url] = {checked_at:now,hash:source.hash,reason:result.reason};
          delete state.queue[candidate.url]; delete state.issues[candidate.url];
          log('candidate_reviewed',{url:candidate.url,accepted:Boolean(result.program)});
        } catch(e) {
          if (!/budget/.test(e.message)) {
            issue(candidate.url,e.message);
            state.queue[candidate.url].next_attempt = new Date(Date.now()+Math.min(state.issues[candidate.url].count,7)*86400000).toISOString();
          }
        }
      }
    }
    validateDataset(data,config.official_domains,previous);
    if (changed) {
      if (dryRun) {
        const output = join(stateDirectory,'preview');
        await build({data,history,output}); await verifyBuild(output);
        await atomicWrite(join(output,'candidate.json'),serialize(data),0o600);
      } else {
        try { await deploy({data,previous,history}); }
        catch(e) {
          issue('deployment',e.message);
          await atomicWrite(join(stateDirectory,'pending-candidate.json'),serialize({data,history}),0o600);
          // Do not accept candidate hashes on a failed deployment; the next run must retry.
          const oldState = await json(join(stateDirectory,'state.json'), {programs:{},discoveries:{},queue:{},issues:{}});
          state.programs = oldState.programs; state.discoveries = oldState.discoveries;
          data = previous;
        }
      }
    }
    if (!issues.has('deployment')) delete state.issues.deployment;
    const report = {at:now,checked,programs:previous.programs.length,changed,model_calls:modelCalls,queued:Object.keys(state.queue).length,dry_run:dryRun,issues:state.issues};
    const review = Object.entries(state.issues).filter(([id,e]) => id==='deployment' || e.count>=3).map(([id,e])=>({id,...e}));
    if (!dryRun) {
      await atomicWrite(join(stateDirectory,'state.json'),serialize(state),0o600);
      await atomicWrite(join(stateDirectory,'last-run.json'),serialize(report),0o600);
      await atomicWrite(join(stateDirectory,'review.json'),serialize(review),0o600);
      await atomicWrite(join(stateDirectory,'review.txt'),review.length ? review.map(e=>`${e.id}: ${e.message} (seit ${e.first_seen}, ${e.count} Versuche)`).join('\n')+'\n' : 'Kein manueller Eingriff erforderlich.\n',0o600);
      await writeHealth(data,state);
    }
    log('run_complete',{...report,issues:Object.keys(state.issues),review:review.length});
    if (review.length) process.exitCode=1;
    return report;
  } finally { await unlock(); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(async error => {
  log('run_failed',{message:error.message});
  if (!/already running|lock is incomplete/.test(error.message)) {
    const entry={id:'job',message:error.message,at:new Date().toISOString()};
    try {
      await atomicWrite(join(stateDirectory,'last-error.json'),serialize(entry),0o600);
      await atomicWrite(join(stateDirectory,'review.txt'),`Täglicher Fördercheck fehlgeschlagen: ${error.message}\nDetails im systemd-Journal.\n`,0o600);
    } catch { /* Journal remains available when the disk is full. */ }
  }
  process.exitCode=1;
});
