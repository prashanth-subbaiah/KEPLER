import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function buildDemo(out) {
await mkdir(path.join(out, 'lib'), {recursive:true});
await cp(path.join(root, 'portfolio-demo'), out, {recursive:true});
for (const name of ['engine.js','contracts.mjs','decision.js','hiring-demo.js','cash-projection.js']) {
  await cp(path.join(root, 'lib', name), path.join(out, 'lib', name));
}
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildDemo(path.join(root, 'outputs', 'recruiter-demo'));
}
