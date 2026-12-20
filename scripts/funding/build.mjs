import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash } from './sources.mjs';
import { validateDataset } from './validate.mjs';
import { renderRadar, renderListing, renderCheck } from './render.mjs';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const serialize = data => JSON.stringify(data, null, 2) + '\n';
export const contentHash = data => hash(JSON.stringify(data));
export function replaceBlock(html, name, value) {
  const start = `<!-- funding:${name}:start -->`, end = `<!-- funding:${name}:end -->`;
  if (html.split(start).length !== 2 || html.split(end).length !== 2) throw new Error(`Missing or duplicate generated block ${name}`);
  return html.slice(0, html.indexOf(start) + start.length) + '\n' + value + '\n    ' + html.slice(html.indexOf(end));
}
export function updateLastmod(xml, paths, date) {
  for (const path of paths) {
    const loc = `<loc>https://www.netzldatasolutions.at${path}</loc>`;
    if (xml.split(loc).length !== 2) throw new Error(`Missing or duplicate sitemap entry ${path}`);
    const pattern = new RegExp(`(${loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*<lastmod>)[^<]*(</lastmod>)`);
    xml = pattern.test(xml) ? xml.replace(pattern, `$1${date}$2`) : xml.replace(loc, `${loc}\n    <lastmod>${date}</lastmod>`);
  }
  return xml;
}
export async function build({ data, output, now = new Date(), repo = root }) {
  const config = JSON.parse(await readFile(join(repo, 'data/funding-sources.json'), 'utf8'));
  validateDataset(data, config.official_domains);
  const digest = contentHash(data);
  const bundle = `/assets/data/funding/${digest}.json`;
  // Private evidence stays in the source data; the browser only needs display/matching fields.
  const publicData = { schema_version: 1, content_hash: digest, programs: data.programs.map(({ evidence, uncertainty, ...p }) => p) };
  const head = `<meta name="funding-data" content="${bundle}">`;
  let index = await readFile(join(repo, 'index.html'), 'utf8');
  index = replaceBlock(index, 'meta', head);
  index = replaceBlock(index, 'radar', renderRadar(data.programs, now));
  let detail = await readFile(join(repo, 'templates/foerderungen.html'), 'utf8');
  detail = detail.replace('{{FUNDING_META}}', head).replace('{{PROJECT_CHECK}}', renderCheck()).replace('{{PROGRAMS}}', renderListing(data.programs, now));
  const clean = html => html.replace(/[\t ]+$/gm, '');
  const files = new Map([['index.html', clean(index)], ['foerderungen.html', clean(detail)], [bundle.slice(1), serialize(publicData)]]);
  // Crawlers use lastmod to revisit pages whose radar content changed.
  let sitemap = null;
  try { sitemap = await readFile(join(repo, 'sitemap.xml'), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (sitemap !== null) files.set('sitemap.xml', updateLastmod(sitemap, ['/', '/foerderungen'], now.toISOString().slice(0, 10)));
  for (const [path, text] of files) {
    if (/\{\{(?:FUNDING|PROGRAMS|HISTORY|PROJECT)/.test(text)) throw new Error(`Unresolved template ${path}`);
    await mkdir(dirname(join(output, path)), { recursive: true });
    await writeFile(join(output, path), text);
  }
  return { files: [...files.keys()], digest };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(await readFile(join(root, 'data/promotions.json'), 'utf8'));
  const outArg = process.argv.indexOf('--out');
  if (outArg < 0) throw new Error('Use --out DIRECTORY; build does not publish implicitly');
  console.log(JSON.stringify(await build({ data, output: resolve(process.argv[outArg + 1]) })));
}
