// Local integration target. Each launch gets an empty D1 under the ignored runtime folder.
import { mkdtempSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { unstable_getMiniflareWorkerOptions } from 'wrangler';
import './sites-env.mjs';
import {testMailTransport} from '../test/support/account.mjs';

const root = '.sites-runtime/browser-tests';
mkdirSync(root, { recursive: true });
const state = mkdtempSync(join(root, 'state-'));
const config = ['--config', 'dist/server/wrangler.json', '--local', '--persist-to', state];
const cli = './node_modules/wrangler/bin/wrangler.js';
for (const migration of readdirSync('drizzle').filter(name => name.endsWith('.sql')).sort()) {
  const apply = spawnSync(process.execPath, [cli, 'd1', 'execute', 'DB', ...config,
    '--file', join('drizzle', migration)], { stdio: 'inherit' });
  if (apply.status !== 0) process.exit(apply.status ?? 1);
}
// Serve the immutable production bundle directly. Wrangler's hot-reload proxy
// can interrupt overlapping writes during tests even when no sources change.
const { main, workerOptions, externalWorkers } = unstable_getMiniflareWorkerOptions(resolve('dist/server/wrangler.json'));
const modulesRoot = dirname(main);
const modules = [main, ...readdirSync(modulesRoot,{recursive:true})
  .filter(file=>/\.m?js$/.test(file))
  .map(file=>join(modulesRoot,file)).filter(file=>file!==main)]
  .map(path=>({type:'ESModule',path}));
const port=Number(process.env.KEPLER_TEST_PORT || 8791);
const server = new Miniflare(convertV4MiniflareOptions({
  host:'127.0.0.1', port,
  resourcePersistencePath:resolve(state,'v3'),
  workers:[{...workerOptions,modulesRoot,modules,
    bindings:{...workerOptions.bindings,RESEND_API_KEY:'fixture-key',KEPLER_MAIL_FROM:'kepler@example.test'},
    outboundService:testMailTransport(port)},...externalWorkers],
}));
console.log('Local test Worker ready at '+await server.ready);
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{
  await server.dispose();
  process.exit(0);
});
