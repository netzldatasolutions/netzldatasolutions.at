import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root } from './funding/build.mjs';

// The key is public by design: search engines verify ownership by fetching /<key>.txt.
export const INDEXNOW_KEY = 'bd78a556763166d295e9d485cb3b7125';
export const SITE = 'https://www.netzldatasolutions.at';

export async function submitIndexNow(urls, { endpoint = 'https://api.indexnow.org/indexnow', fetchImpl = fetch } = {}) {
  const urlList = [...new Set(urls)].filter(url => url.startsWith(SITE + '/'));
  if (!urlList.length) return { submitted: 0 };
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(SITE).host, key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList }),
    signal: AbortSignal.timeout(15000)
  });
  // 200 and 202 both mean accepted; 202 while the key is still being verified.
  if (response.status !== 200 && response.status !== 202) throw new Error(`IndexNow rejected the submission: HTTP ${response.status}`);
  return { submitted: urlList.length, status: response.status };
}

export async function sitemapUrls(repo = root) {
  const xml = await readFile(join(repo, 'sitemap.xml'), 'utf8');
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const urls = process.argv.length > 2 ? process.argv.slice(2) : await sitemapUrls();
  console.log(JSON.stringify(await submitIndexNow(urls)));
}
