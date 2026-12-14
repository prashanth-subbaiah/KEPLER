import type {CashEvent,CashCalendar} from './cash-calendar';
export function addDays(day:string,offset:number):string;
export function convertedCents(event:CashEvent):number;
type Point={balance:number;date:string;label:string};
export type CommittedHire={decisionId:string;name:string;first:string;monthlyCents:number;version:number};
export function projectCash(plan:CashCalendar,firstPay:string|null,committed?:CommittedHire[]):{
  weeks:{start:string;last:string;receipts:number;payments:number;low:number;closing:number}[];
  end:string;lowest:Point;shortfall:Point|null;breach:Point|null;payments:number;
};

