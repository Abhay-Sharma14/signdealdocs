import {totalsByCurrency,validCurrency} from "@/lib/deal-currency";
export type DashboardDeal={amount:number;currency?:string|null;status:string;payment_notified_at?:string|null;archived_at?:string|null};
export function dashboardKpis<T extends DashboardDeal>(deals:readonly T[]){
 const activeDeals=deals.filter(d=>!d.archived_at);
 const status=(d:T)=>d.status.trim().toLowerCase();
 const pipeline=totalsByCurrency(activeDeals).map(row=>{
 const collected=activeDeals.filter(d=>status(d)==="paid"&&(validCurrency(d.currency)?d.currency:"USD")===row.currency).reduce((sum,d)=>sum+Number(d.amount||0),0);
 return {...row,collected,awaiting:row.amount-collected};
 });
 return {activeDeals,pipeline,signed:activeDeals.filter(d=>["signed","completed","paid"].includes(status(d))).length,pending:activeDeals.filter(d=>status(d)!=="paid"&&(Boolean(d.payment_notified_at)||["sent","signed","completed","pending","viewed","pending_payment","pending payment"].includes(status(d)))).length};
}
