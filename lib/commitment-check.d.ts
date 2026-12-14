import type {CashCalendar} from './cash-calendar';
import type {CommittedHire} from './cash-projection.js';
import type {Params} from './engine.js';
import type {HiringOffer} from './decision.js';
export function checkCommitment(plan:CashCalendar,revision:{params:Params;offer:HiringOffer},committed:CommittedHire[]):
  {error:string}|{covered:number;trials:number};
