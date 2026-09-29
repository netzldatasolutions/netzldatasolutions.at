import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export const hash = value => createHash('sha256').update(value).digest('hex');
export const normalize = value => String(value).normalize('NFKC').replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
export function officialUrl(value, domains) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && (!u.port || u.port === '443')
      && !isIP(u.hostname) && domains.some(d => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch { return false; }
}
export async function publicHost(host) {
  const addresses = await lookup(host, { all: true });
  if (!addresses.length || addresses.some(({ address }) => /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|::ffff:|f[cd]|fe[89ab])/i.test(address))) throw new Error('Non-public source address');
}
export function run(command, args, { input, cwd, env, timeout = 60000, maxBytes = 4 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
    let stdout = '', stderr = '', size = 0, stopped = false;
    const stop = message => {
      if (stopped) return;
      stopped = true;
      try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
      reject(new Error(message));
    };
    const timer = setTimeout(() => stop(`${command}: timeout`), timeout);
    child.stdout.on('data', chunk => { size += chunk.length; if (size > maxBytes) stop(`${command}: output limit`); else stdout += chunk; });
    child.stderr.on('data', chunk => { if (stderr.length < 8000) stderr += chunk; });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); if (!stopped) code === 0 ? resolve(stdout) : reject(new Error(`${command}: exit ${code}: ${stderr.slice(-1500)}`)); });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
export async function extract(buffer, type = 'html') {
  const python = process.env.FUNDING_PYTHON || '/home/deploy/.local/share/nds-funding/venv/bin/python';
  return JSON.parse(await run(python, [fileURLToPath(new URL('./extract.py', import.meta.url)), type], { input: buffer, timeout: 30000 }));
}
export async function fetchSource(url, domains, options = {}) {
  const original = url;
  for (let redirect = 0; redirect < 5; redirect++) {
    if (!officialUrl(url, domains)) throw new Error('Source outside official domain allowlist');
    await publicHost(new URL(url).hostname);
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(options.timeout || 25000), headers: { 'User-Agent': 'NDS-Foerderradar/1.0 (+https://www.netzldatasolutions.at/foerderungen)' } });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      url = new URL(response.headers.get('location'), url).href;
      continue;
    }
    if (!response.ok) { await response.body?.cancel(); throw new Error(`HTTP ${response.status}`); }
    const type = response.headers.get('content-type') || '';
    if (!/text\/html|application\/pdf|application\/xhtml/.test(type)) { await response.body?.cancel(); throw new Error(`Unsupported content type ${type}`); }
    const chunks = []; let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 10 * 1024 * 1024) throw new Error('Source exceeds 10 MB');
      chunks.push(chunk);
    }
    const parsed = await extract(Buffer.concat(chunks), type.includes('pdf') ? 'pdf' : 'html');
    // Programme pages append changing event/recommendation feeds below their actual conditions.
    if (!type.includes('pdf')) for (const marker of ['\nWeitere Angebote\n','\nEvents & Workshops für Sie\n','\nWebinar zur Programmausschreibung\n']) {
      const end=parsed.text.lastIndexOf(marker);
      if (end>500) parsed.text=parsed.text.slice(0,end);
    }
    if (parsed.text.length < 150 || parsed.text.length > 500000 || /^(access denied|just a moment|service unavailable)/i.test(parsed.text)) throw new Error('Empty, blocked or oversized source');
    const links = [...new Map(parsed.links.flatMap(link => {
      try {
        const u = new URL(link.url, url); u.hash = '';
        for (const key of [...u.searchParams.keys()]) if (/^utm_|^(?:fbclid|gclid|print)$/.test(key)) u.searchParams.delete(key);
        return officialUrl(u.href, domains) ? [[u.href, { url: u.href, text: normalize(link.text) }]] : [];
      } catch { return []; }
    })).values()];
    return { url: original, final_url: url, text: parsed.text, links, hash: hash(normalize(parsed.text) + '\n' + links.filter(guidelineLink).map(l=>l.url).sort().join('\n')), fetched_at: new Date().toISOString() };
  }
  throw new Error('Too many redirects');
}
export const relevantLink = link => /digital|automat|software|daten|reporting|\bbi\b|dashboard|intelligenz|\bki\b|\bai\b|innovation|prozess|energie.?management|öko.?scheck|oeko.?scheck|ressourcen|umwelt.?daten/i.test(`${link.text} ${decodeURI(link.url)}`)
  && !/\/events?\/|\/presse\/|linkedin|facebook|impressum|datenschutz|\.jpe?g|\.png|\.svg|\.xlsx|\.docx/i.test(link.url);
export const guidelineLink = link => /richtlinie|leitfaden|programm.?dokument|konditionen|faq|download/i.test(`${link.text} ${link.url}`)
  && !/\.docx|\.xlsx|\.png|\.jpg/.test(link.url);
