"use client";
import {useSyncExternalStore} from "react";
import {usePathname} from "next/navigation";
import {isIndiaVisitor} from "@/lib/visitor-region";

type Plan="starter"|"pro"|"agency";
type Currency="USD"|"INR"|"EUR"|"JPY"|"GBP"|"AUD"|"CAD";
const usdPrices:Record<Plan,number>={starter:0,pro:29,agency:49};
// Indicative display-only rates. Checkout remains USD; these are not live FX quotes.
const rates:Record<Currency,number>={USD:1,INR:1,EUR:0.92,JPY:150,GBP:0.79,AUD:1.52,CAD:1.36};
const indiaPrices:Record<Plan,number>={starter:0,pro:2499,agency:4199};

function visitorCurrency():Currency{
 if(isIndiaVisitor())return "INR";
 let zone="";try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone;}catch{}
 if(zone==="Europe/London")return "GBP";
 if(zone==="Asia/Tokyo")return "JPY";
 if(zone.startsWith("Europe/")&&zone!=="Europe/London")return "EUR";
 if(zone.startsWith("Australia/"))return "AUD";
 if(zone.startsWith("America/Toronto")||zone.startsWith("America/Vancouver")||zone.startsWith("America/Edmonton")||zone.startsWith("America/Winnipeg")||zone.startsWith("America/Halifax")||zone.startsWith("America/St_Johns"))return "CAD";
 const language=navigator.language.toUpperCase();
 if(language.endsWith("-GB"))return "GBP";
 if(language.endsWith("-AU"))return "AUD";
 if(language.endsWith("-CA"))return "CAD";
 return "USD";
}
function subscribeVisitor(){return ()=>{};}
function serverCurrency():Currency|null{return null;}
export function IndiaPricing({plan,monthlyLabel="/mo",interval="monthly"}:{plan:Plan;monthlyLabel?:string;interval?:"monthly"|"annual"}){
 const pathname=usePathname();
 const visitor=useSyncExternalStore(subscribeVisitor,visitorCurrency,serverCurrency);
 const currency=/^\/(fr|de)(?:\/|$)/.test(pathname||"")?"EUR":/^\/ja(?:\/|$)/.test(pathname||"")?"JPY":visitor;
 if(currency===null)return <div aria-busy="true" aria-label="Loading local price"><div className="mt-4 h-10 w-36 animate-pulse rounded-md bg-slate-200"/>{plan!=="starter"&&<div className="mt-2 h-10 w-full animate-pulse rounded bg-slate-100"/>}</div>;
 const usd=usdPrices[plan]*(interval==="annual"?.9:1);
 const amount=currency==="INR"?indiaPrices[plan]*(interval==="annual"?.9:1):usd*rates[currency];
 const display=new Intl.NumberFormat(currency==="INR"?"en-IN":currency==="JPY"?"ja-JP":currency==="EUR"?"de-DE":"en-US",{style:"currency",currency,maximumFractionDigits:currency==="USD"?2:0}).format(amount);
 return <div><p className="mt-4 break-words text-4xl font-extrabold">{display}<span className="ml-1 text-sm font-medium text-slate-500">{monthlyLabel}{interval==="annual"&&plan!=="starter"?" equivalent":""}</span></p>{interval==="annual"&&plan!=="starter"&&<p className="mt-2 text-xs text-slate-600">${(usdPrices[plan]*12*.9).toFixed(2)} USD billed annually</p>}{currency!=="USD"&&plan!=="starter"&&<p className="mt-2 text-xs leading-5 text-slate-500">Estimated local price. Billed in USD via Dodo Payments (${(interval==="annual"?usdPrices[plan]*12*.9:usd).toFixed(2)} USD). Actual conversion may vary.</p>}{plan!=="starter"&&<p className="mt-2 text-xs leading-5 text-slate-500">Prices exclude applicable taxes. Final amount shown at checkout.</p>}</div>;
}
