import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, cp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { validateDataset, validateProgram, validateEvidence, meaningfulChange, validateEditorialCopy } from '../scripts/funding/validate.mjs';
import { carouselStep, carouselLayout } from '../assets/js/funding-carousel.js';
import { officialUrl, extract, normalize, run } from '../scripts/funding/sources.mjs';
import { evaluateProgram, mergeProgram, historyEntry, newGuidelines } from '../scripts/check-funding.mjs';
import { estimate, matchPrograms, effectiveStatus, selectRadar, boundary } from '../assets/js/funding-core.js';
import { build, root, serialize, updateLastmod } from '../scripts/funding/build.mjs';
import { deploy } from '../scripts/funding/publish.mjs';
import { submitIndexNow, INDEXNOW_KEY } from '../scripts/indexnow.mjs';

test('carousel navigation returns to the preceding stop despite fractional or elastic scroll offsets', () => {
  const stops = [0, 359, 718];
  assert.equal(carouselStep(stops, 717.6, -1), 359);
  assert.equal(carouselStep(stops, 359.3, -1), 0);
  assert.equal(carouselStep(stops, -45, -1), 0);
  assert.equal(carouselStep(stops, 770, 1), 718);
  assert.equal(carouselStep(stops, 359.3, 1), 718);
  assert.equal(carouselStep([0], 0, 1), 0);
});

test('carousel height follows visible cards without reserving height for a taller off-screen card', () => {
  const cards = [{left:0,width:320,height:680.4},{left:336,width:320,height:1140},{left:672,width:320,height:590}];
  assert.equal(carouselLayout(cards,0,320,992).height,683);
  assert.equal(carouselLayout(cards,336,320,992).height,1142);
  assert.equal(carouselLayout(cards,672,320,992).height,592);
  const expanded = cards.map((card,index) => index === 1 ? {...card,height:2300} : card);
  assert.equal(carouselLayout(expanded,0,320,992).height,683);
  assert.equal(carouselLayout(expanded,336,320,992).height,2302);
  assert.equal(carouselLayout(expanded,672,320,992).height,592);
  assert.equal(carouselLayout(cards,0,656,992).height,1142);
  assert.ok(carouselLayout(cards,168,320,992).height > 0);
});

test('separate carousel indicator stays inside its rail including elastic overscroll', () => {
  const cards = [{left:0,width:320,height:680},{left:336,width:320,height:1140},{left:672,width:320,height:590}];
  const start = carouselLayout(cards,-60,320,992);
  const middle = carouselLayout(cards,336,320,992);
  const end = carouselLayout(cards,760,320,992);
  assert.equal(start.thumbLeft,0);
  assert.ok(middle.thumbLeft > 0 && middle.thumbLeft < end.thumbLeft);
  assert.ok(Math.abs(end.thumbLeft + end.thumbWidth - 100) < 0.00001);
  assert.equal(carouselLayout(cards,0,992,992).scrollable,false);
  assert.equal(carouselLayout([],0,0,0).scrollable,false);
});

test('automatic funding copy describes services without self-promotion or semicolons', () => {
  const program = { summary: 'Software entwickeln.', relevance_reason: 'Datenintegration und Reporting.', cost_basis: 'Anerkannte Kosten.', conditions: ['Antrag vor Projektbeginn.'], evidence: [{ quote: 'Originalquelle; bleibt unverändert.' }] };
  assert.doesNotThrow(() => validateEditorialCopy(program));
  for (const reason of ['NDS kann helfen.', 'NDS-Datenanbindung', 'Software; Schnittstellen', 'Netzl Data Solutions unterstützt Sie.']) {
    assert.throws(() => validateEditorialCopy({ ...program, relevance_reason: reason }), /public funding copy/);
  }
});

// Fixed historical fixtures: future autonomous changes must not invalidate expected examples.
const data = JSON.parse(await readFile(new URL('./fixtures/funding-programs.json',import.meta.url)));
const config = JSON.parse(await readFile(new URL('../data/funding-sources.json',import.meta.url)));
const original = data.programs[0];
const now = new Date('2026-09-29T10:00:00Z');
const input = {region:'noe',topic:'data',budget:'from10000',size:'micro',stage:'planned'};
const copy = () => structuredClone(original);
const evidenceSources = p => [...new Set(p.sources)].map(url => ({url,text:p.evidence.filter(e=>e.source===url).map(e=>e.quote).join('\n'),links:[],hash:url}));

test('published programs satisfy strict schema and stable uniqueness', async () => {
  const live = JSON.parse(await readFile(new URL('../data/promotions.json',import.meta.url)));
  assert.ok(validateDataset(live,config.official_domains).programs.length>0);
});
test('reject invalid rates, amounts, dates, statuses, IDs and empty datasets', () => {
  for(const [key,value] of [['funding_rate',101],['max_funding',-1],['status','maybe'],['valid_until','2026-01-01'],['valid_until','2026-02-30'],['id','../oops'],['regions',['Mars']],['company_sizes',['all']]]) {
    const p=copy();p[key]=value;assert.throws(()=>validateProgram(p,config.official_domains),key);
  }
  assert.throws(()=>validateDataset({schema_version:1,programs:[]},config.official_domains));
  assert.throws(()=>validateDataset({...data,programs:[...data.programs,original]},config.official_domains),/Duplicate/);
});
test('reject deletions and low confidence publication', () => {
  assert.throws(()=>validateDataset({...data,programs:data.programs.slice(1)},config.official_domains,data),/Deletion/);
  const p=copy();p.confidence='low';assert.throws(()=>validateDataset({schema_version:1,programs:[p]},config.official_domains),/low confidence/);
});
test('invented hard numbers fail even when syntactically valid',()=>{
  const p=copy();p.max_funding=12345;assert.throws(()=>validateProgram(p,config.official_domains),/evidence/);
  const d=copy();d.valid_until='2027-12-31';assert.throws(()=>validateProgram(d,config.official_domains),/date does not occur/);
});
test('model evidence must actually occur in the fetched official source',()=>{
  const snapshots=new Map(evidenceSources(original).map(s=>[s.url,s]));
  assert.doesNotThrow(()=>validateEvidence(original,snapshots));
  snapshots.get(original.sources[0]).text='An unrelated website';
  assert.throws(()=>validateEvidence(original,snapshots),/evidence not found/);
});
test('PDF line wraps and typographic quotation marks do not invent a different fact',()=>{
  const program={id:'pdf-example',evidence:[{fields:['conditions'],source:'https://www.noe.gv.at/test.pdf',quote:'„Unternehmen“ vor Antragstellung'}]};
  const snapshots=new Map([['https://www.noe.gv.at/test.pdf',{text:'"Unter-\nnehmen" vor Antragstellung'}]]);
  assert.doesNotThrow(()=>validateEvidence(program,snapshots));
  snapshots.values().next().value.text='"Unternehmen" nach Antragstellung';
  assert.throws(()=>validateEvidence(program,snapshots));
});
test('primary source allowlist rejects lookalikes, credentials and local URLs',()=>{
  for(const u of ['http://www.noe.gv.at/a','https://noe.gv.at.evil.test','https://127.0.0.1','https://user:secret@www.noe.gv.at','https://www.noe.gv.at:8787']) assert.equal(officialUrl(u,config.official_domains),false,u);
  assert.equal(officialUrl('https://fdoc.ffg.at/a',config.official_domains),true);
});
test('HTML extraction ignores scripts, navigation, footer and cookie changes',async()=>{
  const page=tail=>Buffer.from(`<html><nav>${tail}</nav><main><h1>Förderung</h1><p>20 % für Software</p><a href="/richtlinie.pdf">Richtlinie</a></main><div class="cookie-banner">${tail}</div><script>${tail}</script><footer>${tail}</footer></html>`);
  const a=await extract(page('A')),b=await extract(page('B'));
  assert.equal(normalize(a.text),normalize(b.text));assert.ok(a.links.some(l=>l.url==='/richtlinie.pdf'));assert.ok(!a.text.includes('A'));
});
test('HTML-looking chatbot templates inside scripts cannot replace source content',async()=>{
  const extracted=await extract(Buffer.from('<html><head><script>const template="<html><style>body{}</style><body><main>Chatbot</main></body></html>";</script></head><body><h1>Förderung</h1><p>20 % der Kosten</p></body></html>'));
  assert.ok(extracted.text.includes('20 %'));assert.ok(!extracted.text.includes('Chatbot'));
});
test('ASP.NET form wrappers retain public guideline download links',async()=>{
  const extracted=await extract(Buffer.from('<body><form id="form1"><input type="hidden" value="viewstate"><h1>Förderdownloads</h1><a href="/guideline.pdf">Richtlinie</a></form></body>'));
  assert.ok(extracted.text.includes('Förderdownloads'));assert.equal(extracted.links[0].url,'/guideline.pdf');assert.ok(!extracted.text.includes('viewstate'));
});
test('examples respect percentage, cap and project cost boundaries',()=>{
  assert.equal(estimate(original,15000),3000);assert.equal(estimate(original,40000),8000);assert.equal(estimate(original,500000),25000);assert.equal(estimate(original,4999),null);
  assert.equal(estimate({...original,max_project_volume:30000},40000),null);
  assert.equal(estimate({...original,calculation_allowed:false},15000),null);
});
test('matching excludes wrong region, company size, started, expired and stale programs',()=>{
  assert.equal(matchPrograms([original],input,now).length,1);
  for(const patch of [{region:'wien'},{stage:'started'},{topic:'other'},{budget:'under5000'}]) assert.equal(matchPrograms([original],{...input,...patch},now).length,0);
  assert.equal(matchPrograms([{...original,company_sizes:['large']}],input,now).length,0);
  assert.equal(matchPrograms([original],input,new Date('2027-01-01')).length,0);
  assert.equal(matchPrograms([{...original,status:'open',verified_at:'2026-01-01T00:00:00Z'}],input,now).length,0);
  assert.throws(()=>matchPrograms(data.programs,{...input,budget:'invalid'},now));
});
test('partly overlapping budget ranges are explicitly conditional',()=>{
  const p={...original,max_project_volume:15000};const [match]=matchPrograms([p],input,now);
  assert.equal(match.budgetConditional,true);assert.equal(match.costs,15000);
});
test('future starts never silently imply current availability; exact deadlines and winter time work',()=>{
  assert.equal(effectiveStatus(original,new Date('2026-10-01T07:00:01Z')),'unknown');
  assert.equal(effectiveStatus({...original,status:'open'},new Date('2026-12-31T22:59:59Z')),'open');
  assert.equal(effectiveStatus({...original,status:'open'},new Date('2026-12-31T23:00:00Z')),'closed');
  assert.equal(boundary('2026-12-31',true),Date.parse('2026-12-31T22:59:59Z'));
  assert.equal(effectiveStatus({...original,status:'open',valid_until:'2026-10-05T12:00:00+02:00'},new Date('2026-10-05T10:00:01Z')),'closed');
});
test('homepage selection prioritizes open direct programs and excludes closed entries',()=>{
  const chosen=selectRadar(data.programs,now);assert.ok(chosen.length<=3);assert.ok(chosen.every(p=>['open','upcoming'].includes(effectiveStatus(p,now))));assert.ok(chosen.some(p=>p.id==='wien-digitalisierung'));
});
test('check metadata and refreshed quotations alone do not create content commits',()=>{
  const p=copy();p.verified_at='2026-09-30T06:30:00+02:00';p.last_changed=p.verified_at;p.evidence=[];
  assert.equal(meaningfulChange(original,p),false);
  p.funding_rate=21;assert.equal(meaningfulChange(original,p),true);
  assert.equal(meaningfulChange(original,Object.fromEntries(Object.entries(original).reverse())),false);
});
test('new relevant program integrates without manual approval; stable IDs cannot be replaced',()=>{
  const p=copy();p.id='new-program';p.sources=['https://www.noe.gv.at/new'];
  assert.equal(mergeProgram(data,p,null).programs.length,data.programs.length+1);
  assert.throws(()=>mergeProgram(data,p,original),/ID/);
  assert.throws(()=>mergeProgram(data,copy(),null),/duplicates/);
});
test('guideline discovery follows the programme document area without crawling unrelated archives',()=>{
  const program={sources:['https://www.ffg.at/program']};
  const sources=[{url:program.sources[0],links:[{url:'https://www.ffg.at/downloads/program',text:'Downloads'}]},
    {url:'https://www.ffg.at/downloads/program',links:[{url:'https://www.ffg.at/new.pdf',text:'Richtlinie'}]},
    {url:'https://www.ffg.at/general-archive',links:[{url:'https://www.ffg.at/unrelated.pdf',text:'Richtlinie'}]}];
  assert.deepEqual(newGuidelines(program,sources).map(l=>l.url),['https://www.ffg.at/new.pdf']);
});
test('semantic evaluator obtains more official evidence and retries invalid extraction',async()=>{
  let calls=0;const sources=evidenceSources(original);const p=copy();p.funding_rate=99;
  const reviewer=async()=>{calls++;if(calls===1)return {decision:'needs_sources',additional_sources:[sources[1].url],reason:'Guideline required'};
    return {decision:'update',additional_sources:[],program_json:JSON.stringify(calls===2?p:original),reason:'Validated'};};
  const result=await evaluateProgram({current:original,sources:[sources[0]],example:original,domains:config.official_domains,reviewer,fetcher:async url=>sources.find(s=>s.url===url)});
  assert.equal(result.program.id,original.id);assert.equal(calls,3);
});
test('failed fetch or interpretation retains previous record',async()=>{
  const before=JSON.stringify(data);
  await assert.rejects(evaluateProgram({current:original,sources:[],example:original,domains:config.official_domains,reviewer:async()=>({decision:'needs_sources',additional_sources:[original.sources[0]],reason:'retry'}),fetcher:async()=>{throw new Error('HTTP 503');}}),/503/);
  assert.equal(JSON.stringify(data),before);
});
test('unchanged cannot confirm hard facts whose evidence disappeared',async()=>{
  await assert.rejects(evaluateProgram({current:original,sources:[{url:original.sources[0],text:'Different content',links:[]}],example:original,domains:config.official_domains,reviewer:async()=>({decision:'unchanged',reason:'No change',additional_sources:[]})}),/Belege/);
});
test('history records field-level before/after values',()=>{
  const p=copy();p.status='open';const h=historyEntry(original,p,now.toISOString());assert.deepEqual(h.changes.status,{from:'upcoming',to:'open'});
});
test('build is deterministic for a given dataset and date',async t=>{
  const out=await mkdtemp(join(tmpdir(),'nds-build-test-'));t.after(()=>rm(out,{recursive:true,force:true}));
  const a=await build({data,output:out,now});const first=await readFile(join(out,'foerderungen.html'),'utf8');
  const b=await build({data,output:out,now});assert.equal(a.digest,b.digest);assert.equal(first,await readFile(join(out,'foerderungen.html'),'utf8'));
  assert.ok(first.includes('Projekt unverbindlich') || first.includes('Projektcheck'));assert.ok(!first.includes('{{'));
});
test('failed HTTP deployment rolls back all files, including generated data',async t=>{
  const repo=await mkdtemp(join(tmpdir(),'nds-deploy-test-'));t.after(()=>rm(repo,{recursive:true,force:true}));
  for(const file of ['index.html','data/promotions.json','data/funding-sources.json','templates/foerderungen.html']) {await mkdir(join(repo,file,'..'),{recursive:true});await cp(join(root,file),join(repo,file));}
  await writeFile(join(repo,'data/promotions.json'),serialize(data));
  const before=await readFile(join(repo,'index.html'),'utf8');
  const next=structuredClone(data);next.programs[0].summary+=' Geprüft.';
  await assert.rejects(deploy({data:next,previous:data,history:[],commit:false,verify:false,repo,now,probeUrl:'http://127.0.0.1:1/foerderungen'}));
  assert.equal(await readFile(join(repo,'index.html'),'utf8'),before);assert.equal(await readFile(join(repo,'data/promotions.json'),'utf8'),serialize(data));
  await assert.rejects(readFile(join(repo,'foerderungen.html')),/ENOENT/);
});
test('autonomous content commit excludes unrelated staged work and handles new bundles',async t=>{
  const repo=await mkdtemp(join(tmpdir(),'nds-git-test-'));t.after(()=>rm(repo,{recursive:true,force:true}));
  for(const file of ['index.html','data/funding-sources.json','templates/foerderungen.html']) {await mkdir(join(repo,file,'..'),{recursive:true});await cp(join(root,file),join(repo,file));}
  await writeFile(join(repo,'data/promotions.json'),serialize(data));await writeFile(join(repo,'data/promotions-history.json'),'[]\n');
  const git=args=>run('git',args,{cwd:repo});
  await git(['init','--quiet']);await git(['config','user.name','Test']);await git(['config','user.email','test@example.test']);await git(['add','.']);await git(['commit','--quiet','-m','Initial']);
  await writeFile(join(repo,'unrelated.txt'),'User work');await git(['add','unrelated.txt']);
  const next=structuredClone(data);next.programs[0].summary+=' Geprüft.';
  await deploy({data:next,previous:data,history:[],commit:true,verify:false,repo,now,probeUrl:''});
  assert.equal((await git(['diff','--cached','--name-only'])).trim(),'unrelated.txt');
  const files=await git(['show','--pretty=format:','--name-only','HEAD']);assert.ok(!files.includes('unrelated.txt'));assert.ok(files.includes('assets/data/funding/'));
  await writeFile(join(repo,'index.html'),(await readFile(join(repo,'index.html'),'utf8'))+'\n<!-- deliberate edit -->');
  await assert.rejects(deploy({data:next,previous:next,history:[],commit:true,verify:false,repo,now,probeUrl:''}),/local changes/);
});

test('homepage radar is a compact teaser that links to the detail page', async () => {
  const { renderRadar } = await import('../scripts/funding/render.mjs');
  const data = JSON.parse(await readFile(new URL('../data/promotions.json', import.meta.url), 'utf8'));
  const now = new Date('2026-12-06T12:00:00Z');
  const html = renderRadar(data.programs, now);
  const selected = selectRadar(data.programs, now);
  assert.match(html, /class="funding-teaser"/);
  assert.doesNotMatch(html, /<details|funding-card|Kostenbasis/);
  for (const p of selected) {
    assert.ok(html.includes(`href="/foerderungen#${p.id}"`));
    assert.ok(html.includes(`data-funding-status="${p.id}"`));
  }
});

test('sitemap lastmod is updated for radar pages and added when missing', () => {
  const xml = '<urlset>\n  <url>\n    <loc>https://www.netzldatasolutions.at/</loc>\n    <lastmod>2026-01-01</lastmod>\n  </url>\n  <url>\n    <loc>https://www.netzldatasolutions.at/foerderungen</loc>\n  </url>\n  <url>\n    <loc>https://www.netzldatasolutions.at/beispiele</loc>\n    <lastmod>2026-01-01</lastmod>\n  </url>\n</urlset>';
  const out = updateLastmod(xml, ['/', '/foerderungen'], '2026-12-20');
  assert.ok(out.includes('/</loc>\n    <lastmod>2026-12-20</lastmod>'));
  assert.ok(out.includes('/foerderungen</loc>\n    <lastmod>2026-12-20</lastmod>'));
  assert.ok(out.includes('/beispiele</loc>\n    <lastmod>2026-01-01</lastmod>'));
  assert.throws(() => updateLastmod(xml, ['/fehlt'], '2026-12-20'));
});

test('IndexNow submits only own URLs with the public key location', async () => {
  let sent;
  const fetchImpl = async (url, options) => { sent = { url, body: JSON.parse(options.body) }; return { status: 202 }; };
  const result = await submitIndexNow(['https://www.netzldatasolutions.at/', 'https://www.netzldatasolutions.at/', 'https://example.com/'], { fetchImpl });
  assert.equal(result.submitted, 1);
  assert.deepEqual(sent.body.urlList, ['https://www.netzldatasolutions.at/']);
  assert.equal(sent.body.keyLocation, `https://www.netzldatasolutions.at/${INDEXNOW_KEY}.txt`);
  await assert.rejects(submitIndexNow(['https://www.netzldatasolutions.at/'], { fetchImpl: async () => ({ status: 403 }) }), /HTTP 403/);
});
