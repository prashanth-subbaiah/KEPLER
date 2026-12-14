import { simulate, type Params } from '../../lib/engine';

self.onmessage = ({ data }: MessageEvent<{ params: Params; cost: number }>) => {
  const options: { month: number; covered: number }[] = [];
  simulate(data.params, (month, limits) => {
    options.push({ month, covered: limits.filter(limit => limit >= data.cost).length });
  });
  self.postMessage(options);
};
