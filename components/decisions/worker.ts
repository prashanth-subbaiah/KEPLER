import type { Analysis, AnalysisInput } from './types';
import workerAsset from './analysis.worker.ts?worker&url';

export function calculate(input: AnalysisInput, signal: AbortSignal): Promise<Analysis> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('Cancelled', 'AbortError')); return; }
    const worker = new Worker(new URL(workerAsset, window.location.href), { type: 'module' });
    const dispose = () => {
      signal.removeEventListener('abort', cancel);
      worker.terminate();
    };
    const cancel = () => { dispose(); reject(new DOMException('Cancelled', 'AbortError')); };
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }: MessageEvent<{ analysis?: Analysis; error?: string }>) => {
      dispose();
      if (data.analysis) resolve(data.analysis);
      else reject(new Error(data.error || 'Unable to calculate the offer.'));
    };
    worker.onerror = () => { dispose(); reject(new Error('The calculation could not finish. Try the offer again.')); };
    worker.postMessage(input);
  });
}
