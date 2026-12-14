import { analyzeHiring } from '../../lib/decision.js';
import type { AnalysisInput } from './types';
self.onmessage = ({ data }: MessageEvent<AnalysisInput>) => {
  try { self.postMessage({ analysis: analyzeHiring(data.params, data.offer) }); }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : 'Could not compare start dates.' }); }
};
