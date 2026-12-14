import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdir, readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const staging = await mkdtemp(path.join(tmpdir(), 'kepler-demo-'));
const { buildDemo } = await import('./build-recruiter-demo.mjs');
await buildDemo(staging);
const source = staging;
const files = {};
for (const entry of await readdir(source, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const name = path.relative(source, path.join(entry.parentPath, entry.name));
  const bytes = await readFile(path.join(source, name));
  files[name.split(path.sep).join('/')] = createHash('sha256').update(bytes).digest('hex');
}
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const digest = createHash('sha256').update(JSON.stringify(files, Object.keys(files).sort())).digest('hex');
await writeFile(path.join(staging, 'release.json'), JSON.stringify({ baseRevision: revision, contentDigest: digest, files }, null, 2));
const artifact = path.join(root, 'outputs', 'kepler-demo-' + digest.slice(0, 16) + '.tar.gz');
execFileSync('tar', ['-czf', artifact, '-C', staging, '.']);
console.log(artifact);
