import { cpus, platform, arch } from 'node:os';
import { performance } from 'node:perf_hooks';
import { defaults } from '../lib/engine.js';
import { analyzeHiring } from '../lib/decision.js';

const repeats = 25;
const warmups = 3;
const offer = { monthlyCost: 20000, reserve: 100000, coverage: 90 };
console.log(JSON.stringify({ cpu: cpus()[0]?.model.trim(), platform: platform(), arch: arch(),
  node: process.version, repeats, warmups, horizon: 24, seed: 42, cases: 4 }));
for (const trials of [1000, 5000, 20000]) {
  const params = { ...defaults, cash: 1500000, cost: 55000, revenue: 25000, trials };
  const times = [];
  for (let i = -warmups; i < repeats; i++) {
    const start = performance.now();
    analyzeHiring(params, offer);
    if (i >= 0) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const percentile = p => +times[Math.ceil(p * times.length) - 1].toFixed(2);
  console.log(JSON.stringify({ trials, medianMs: percentile(.5), p95Ms: percentile(.95) }));
}
