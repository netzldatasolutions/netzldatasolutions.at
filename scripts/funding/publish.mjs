import { readFile, writeFile, mkdir, rename, rm, mkdtemp, chmod } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { run, hash } from './sources.mjs';
import { build, root, serialize } from './build.mjs';
import { submitIndexNow, SITE } from '../indexnow.mjs';

export async function atomicWrite(path, text, mode = 0o644) {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, text, { mode });
  // The interactive account has umask 0077; static files still need to be readable by Nginx.
  await chmod(temp, mode);
  await rename(temp, path);
}
async function publicDataDirectories(repo) {
  await mkdir(join(repo,'assets/data/funding'),{recursive:true});
  await chmod(join(repo,'assets/data'),0o755);
  await chmod(join(repo,'assets/data/funding'),0o755);
}
export async function verifyBuild(output, repo = root) {
  await run(process.execPath, ['--test', 'tests/funding.test.mjs', 'tests/contact-server.test.mjs'], { cwd: repo, timeout: 90000 });
  await run(process.env.FUNDING_PYTHON || 'python3', ['scripts/funding/check-site.py', output, repo], { cwd: repo });
  for (const file of ['assets/js/staging.js', 'assets/js/funding.js', 'assets/js/funding-core.js', 'assets/js/funding-carousel.js']) await run(process.execPath, ['--check', file], { cwd: repo });
  await run('git', ['diff', '--check'], { cwd: repo });
}
export async function deploy({ data, previous, history, commit = true, verify = true, repo = root, now = new Date(), probeUrl = process.env.FUNDING_PROBE_URL || 'https://www.netzldatasolutions.at/foerderungen' }) {
  const temp = await mkdtemp(join(tmpdir(), 'nds-funding-build-'));
  const backup = new Map();
  try {
    const originalIndex = await readFile(join(repo, 'index.html'), 'utf8');
    const result = await build({ data, history, output: temp, now, repo });
    const files = [...result.files, 'data/promotions.json', 'data/promotions-history.json'];
    await mkdir(join(temp, 'data'), { recursive: true });
    await writeFile(join(temp, 'data/promotions.json'), serialize(data));
    await writeFile(join(temp, 'data/promotions-history.json'), serialize(history));
    if (verify) await verifyBuild(temp, repo);
    if (commit) {
      const dirty = await run('git', ['status', '--porcelain', '--', ...files], { cwd: repo });
      if (dirty.trim()) throw new Error('Publication deferred: funding files have local changes');
    }
    if (await readFile(join(repo, 'index.html'), 'utf8') !== originalIndex || await readFile(join(repo, 'data/promotions.json'), 'utf8') !== serialize(previous)) throw new Error('Concurrent changes detected; publication deferred');
    for (const file of files) {
      try { backup.set(file, await readFile(join(repo, file))); } catch (e) { if (e.code !== 'ENOENT') throw e; backup.set(file, null); }
    }
    // Immutable data first; each HTML page points to its own consistent release.
    const order = [...files].sort((a,b) => Number(a.endsWith('.html')) - Number(b.endsWith('.html')));
    await publicDataDirectories(repo);
    for (const file of order) await atomicWrite(join(repo, file), await readFile(join(temp, file)));
    if (probeUrl) {
      for (const [url, marker] of [[probeUrl, result.digest], [new URL('/', probeUrl).href, result.digest], [new URL(`/assets/data/funding/${result.digest}.json`, probeUrl).href, result.digest]]) {
        const response = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'Cache-Control': 'no-cache' } });
        if (!response.ok || !(await response.text()).includes(marker)) throw new Error(`Deployment verification failed: ${url}`);
      }
    }
    if (commit) {
      await run('git', ['add', '--', ...files], { cwd: repo });
      try { await run('git', ['commit', '--only', '-m', `Förderradar: geprüfte Förderinformationen ${now.toISOString().slice(0,10)}`, '--', ...files], { cwd: repo }); }
      catch (error) {
        // These paths were clean before the run; leave unrelated staged user changes intact.
        await run('git', ['restore', '--staged', '--', ...files], { cwd: repo });
        throw error;
      }
    }
    // Best effort only: the release is already live and committed, so a failed ping must not roll it back.
    if (probeUrl) {
      try { await submitIndexNow([`${SITE}/`, `${SITE}/foerderungen`]); }
      catch (error) { console.warn(`IndexNow notification failed: ${error.message}`); }
    }
    return result;
  } catch (error) {
    for (const [file, original] of backup) {
      if (original === null) await rm(join(repo, file), { force: true });
      else await atomicWrite(join(repo, file), original);
    }
    throw error;
  } finally { await rm(temp, { recursive: true, force: true }); }
}
export async function writeHealth(data, state, path = join(root, 'assets/data/funding-checks.json')) {
  await publicDataDirectories(root);
  const digest = hash(JSON.stringify(data));
  const programs = Object.fromEntries(data.programs.map(p => [p.id, {
    last_checked: state.programs[p.id]?.last_checked || p.verified_at,
    content_hash: digest,
    error: Boolean(state.programs[p.id]?.error)
  }]));
  await atomicWrite(path, serialize({ programs }));
}
