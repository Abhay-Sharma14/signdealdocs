"use client";
import {useEffect,useRef,useState} from "react";
import Image from "next/image";
import {Portal as LegacyPortal} from "./legacy-portal";
import {DealAuditLedger} from "@/components/deal-audit-ledger";
import {SignContractModal} from "@/components/sign-contract-modal";

type Item={id:string;type:"proposal"|"contract"|"invoice"|"file_request";title:string;pdf_url:string|null;signed_pdf_url:string|null;signed_sha256?:string|null;status:string};
type Deal={client_name:string;project_title:string;amount:number;currency:string;deposit_percent?:number;status:string;brand_name:string;brand_color:string;logo_url:string|null;valid_until:string|null;payment_method?:string;payment_link?:string|null;upi_qr_url?:string|null;paid_at?:string|null;payment_notified_at?:string|null;payment_reference?:string|null};
type Event={id:string;action:string;created_at:string;chain_seq?:number|null;evidence?:{consent?:boolean;email_verified?:boolean}|null};
type UploadedAsset={id:string;deal_item_id:string;name:string;size:number|null};

function formatWorkspaceTimestamp(value:string){return new Date(value).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"});}

export function AgencyDealRoom({token}:{token:string}){
 const [proof,setProof]=useState("");
 const [verifyAction,setVerifyAction]=useState(false);
 const [code,setCode]=useState("");
 const [otpBusy,setOtpBusy]=useState(false);
 const [otpMessage,setOtpMessage]=useState("");
 const [otpSent,setOtpSent]=useState(false);
 async function otpAction(action:"send"|"verify"){
  setOtpBusy(true);setOtpMessage("");
  try{
   const r=await fetch(`/api/deal-rooms/${encodeURIComponent(token)}/verify`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,code})});
   const p=await r.json();if(!r.ok)throw Error(p.error||"Verification failed.");
   if(action==="send"){setOtpSent(true);setCode("");setOtpMessage("Code sent to your registered email.");}
   else{setProof(p.proof);setCode("");setVerifyAction(false);}
  }catch(e){setOtpMessage(e instanceof Error?e.message:"Verification failed.");}
  finally{setOtpBusy(false);}
 }
 const [deal,setDeal]=useState<Deal|null>(null);
 const [items,setItems]=useState<Item[]>([]);
 const [events,setEvents]=useState<Event[]>([]);
 const [uploadedAssets,setUploadedAssets]=useState<UploadedAsset[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [active,setActive]=useState<Item|null>(null);
 const [busy,setBusy]=useState("");
 const [notifying,setNotifying]=useState(false);
 const [paymentReference,setPaymentReference]=useState("");
 const [uploadSuccess,setUploadSuccess]=useState<{id:string;message:string}|null>(null);
 const [showQr,setShowQr]=useState(false);
 const [toast,setToast]=useState("");
 useEffect(()=>{
  // This page has its own content scroller; prevent the document behind it from scrolling.
  const html=document.documentElement;
  const body=document.body;
  const previousHtmlOverflow=html.style.overflow;
  const previousBodyOverflow=body.style.overflow;
  html.style.overflow="hidden";
  body.style.overflow="hidden";
  window.scrollTo(0,0);
  return ()=>{
   html.style.overflow=previousHtmlOverflow;
   body.style.overflow=previousBodyOverflow;
  };
 },[]);
 const scrollRef=useRef<HTMLElement|null>(null);
 const loadId=useRef(0);
 async function load(){
  const requestId=++loadId.current;
  const scrollPosition=scrollRef.current?.scrollTop;
  const r=await fetch(`/api/deal-rooms/${encodeURIComponent(token)}`,{cache:"no-store"});
  const p=await r.json();
  if(!r.ok)throw Error(p.error||"Deal unavailable.");
  if(requestId!==loadId.current)return;
  setDeal(p.deal);setItems(p.items);setEvents(p.events);setUploadedAssets(p.uploads||[]);
  // Preserve the independent deal-room scroller when signing/uploading refreshes data.
  if(scrollPosition!==undefined&&scrollRef.current)scrollRef.current.scrollTop=scrollPosition;
 }
 useEffect(()=>{
  let cancelled=false;
  const controller=new AbortController();
  const init=async()=>{
   try{
    const r=await fetch(`/api/deal-rooms/${encodeURIComponent(token)}`,{cache:"no-store",signal:controller.signal});
    const p=await r.json();
    if(!r.ok)throw Error(p.error||"Deal unavailable.");
    if(cancelled)return;
    setDeal(p.deal);setItems(p.items);setEvents(p.events);setUploadedAssets(p.uploads||[]);
   }catch(e){if(!cancelled)setError(e instanceof Error?e.message:"Deal unavailable.");}
   finally{if(!cancelled)setLoading(false);}
  };
  void init();
  return()=>{cancelled=true;controller.abort();};
 },[token]);
 useEffect(()=>{
  if(!deal?.payment_notified_at||deal.status==="paid")return;
  let stopped=false;
  let pending=false;
  const refresh=async()=>{
   if(stopped||pending||document.visibilityState!=="visible")return;
   pending=true;
   try{
    const r=await fetch(`/api/deal-rooms/${encodeURIComponent(token)}`,{cache:"no-store"});
    if(!r.ok)return;
    const p=await r.json();
    if(!stopped&&p.deal){setDeal(p.deal);setItems(p.items||[]);setEvents(p.events||[]);}
   }catch{/* Keep last known status on transient network failure. */}
   finally{pending=false;}
  };
  const timer=window.setInterval(()=>void refresh(),15000);
  const onFocus=()=>void refresh();
  window.addEventListener("focus",onFocus);
  return()=>{stopped=true;window.clearInterval(timer);window.removeEventListener("focus",onFocus);};
 },[token,deal?.payment_notified_at,deal?.status]);
 async function sign(png:string){
  if(!active)return;
  const r=await fetch(`/api/deal-rooms/${encodeURIComponent(token)}/items/${active.id}/sign`,{method:"POST",headers:{"Content-Type":"application/json","x-deal-proof":proof},body:JSON.stringify({signatureImage:png,consent:true})});
  const p=await r.json();if(r.status===403)setProof("");if(!r.ok)throw Error(p.error||"Signing failed.");
  setActive(null);await load();setError("Contract Signed! Your deposit step is now available for review.");
 }
 async function notifyAgency(){
  if(notifying||deal?.payment_notified_at)return;
  if(!proof){setVerifyAction(true);return;}
  setNotifying(true);setError("");
  try{
   const r=await fetch(`/api/deal-rooms/${encodeURIComponent(token)}/payment-notification`,{method:"POST",headers:{"Content-Type":"application/json","x-deal-proof":proof},body:JSON.stringify({reference:paymentReference})});
   const p=await r.json();if(r.status===403){setProof("");setVerifyAction(true);}if(!r.ok)throw Error(p.error||"Could not notify agency.");
   // Update local state only: do not reload the deal room or reset its scroll position.
   setDeal(current=>current?{...current,payment_notified_at:new Date().toISOString(),payment_reference:paymentReference}:current);
   setToast("Notification sent to agency.");
   setShowQr(false);
   try{await load();}catch{/* Keep the successful local payment report if refresh fails. */}
   if(p.emailSent===false&&!p.already_notified)setError("Your payment report was recorded, but the agency email could not be delivered. The agency can still see it in the dashboard.");
  }catch(e){setError(e instanceof Error?e.message:"Notification failed.");}
  finally{setNotifying(false);}
 }
 async function upload(item:Item,file?:File){
  if(!file)return;if(!proof){setVerifyAction(true);return;}setBusy(item.id);setError("");setUploadSuccess(null);
  try{
   const f=new FormData();f.set("file",file);
   const r=await fetch(`/api/deal-rooms/${encodeURIComponent(token)}/items/${item.id}/upload`,{method:"POST",headers:{"x-deal-proof":proof},body:f});
   const p=await r.json();if(r.status===403){setProof("");setVerifyAction(true);}if(!r.ok)throw Error(p.error||"Upload failed.");await load();setUploadSuccess({id:item.id,message:p.emailSent===false?"File uploaded successfully. The agency can view it in their dashboard, but the notification email could not be sent.":"File uploaded successfully. The agency has been notified."});
  }catch(e){setError(e instanceof Error?e.message:"Upload failed.");}finally{setBusy("");}
 }
 if(loading)return <main className="flex min-h-screen items-center justify-center bg-[#f7f8fc] p-6 text-sm text-slate-500">Opening your secure client portal…</main>;
 if(!deal)return <main className="mx-auto max-w-xl p-12 text-center"><h1 className="text-2xl font-bold">Deal room unavailable</h1><p className="mt-3 text-slate-600">{error||"Ask the agency for a new link."}</p></main>;
 if(items.length===0)return <LegacyPortal slug={token}/>;

 const brand=deal.brand_name&&deal.brand_name!=="Your Agency"?deal.brand_name:"Your Agency";
 const color=/^#[0-9a-fA-F]{6}$/.test(deal.brand_color)?deal.brand_color:"#4f46e5";
 const proposal=items.find(i=>i.type==="proposal");
 const contract=items.find(i=>i.type==="contract");
 
 const uploads=items.filter(i=>i.type==="file_request");
 const signed=contract?.status==="signed";
 const signatureStep=proposal?2:1;
 const clientParts=deal.client_name.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
 const clientName=clientParts?.[1].trim()||deal.client_name;
 const company=clientParts?.[2].trim();
 const underReview=Boolean(deal.payment_notified_at&&deal.status!=="paid");
 const previewUrl=signed?(contract?.signed_pdf_url||contract?.pdf_url):contract?.pdf_url;
 const signingTitle=contract?.title==="Project Proposal"?"Project Proposal":"Service Agreement";
 const filesUploaded=uploads.every(item=>item.status==="uploaded");
 const projectConfirmed=Boolean(signed&&deal.status==="paid"&&filesUploaded);
 const deposit=Number(deal.amount||0)*Number(deal.deposit_percent??50)/100;
 const money=(value:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:deal.currency||"USD",maximumFractionDigits:2}).format(value);
 const expiry=deal.valid_until&&!Number.isNaN(Date.parse(deal.valid_until))?new Date(deal.valid_until).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):null;
 const onboardingUnlocked=Boolean(signed&&(deal.payment_notified_at||deal.status==="paid"));
 return <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[#f7f8fc] text-slate-900">
  <header className="z-30 shrink-0 border-b border-slate-200/90 bg-white/95 shadow-sm backdrop-blur">
   <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-6 py-4">
    <div className="flex min-w-0 items-center gap-3">
     {deal.logo_url?<Image unoptimized width={44} height={44} src={deal.logo_url} alt={`${brand} logo`} className="h-11 w-11 rounded-xl border border-slate-100 object-contain p-1"/>:<div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-extrabold text-white shadow-sm" style={{backgroundColor:color}}>{brand.slice(0,1).toUpperCase()}</div>}
     <div className="min-w-0"><p className="truncate text-base font-extrabold tracking-tight sm:text-lg">{brand}</p><p className="hidden text-xs text-slate-500 sm:block">Agency client experience</p></div>
    </div>
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[10px] font-semibold text-emerald-800 sm:px-4 sm:text-xs"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><rect x="9" y="11" width="6" height="5" rx="1"/><path d="M10 11V9a2 2 0 0 1 4 0v2"/></svg>Secure Client Portal</span>
   </div>
  </header>
  <main ref={scrollRef} className="mx-auto min-h-0 w-full max-w-5xl flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 pb-8 pt-8 sm:pt-10">
   {projectConfirmed&&<div role="status" className="mx-auto w-full rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-green-50 px-5 py-3.5 text-center shadow-sm"><p className="text-2xl font-extrabold text-emerald-800">🎉 Project Confirmed! You&apos;re All Set.</p><p className="mt-2 text-sm text-emerald-700">Your contract is signed, payment is confirmed, and all requested files have been uploaded.</p></div>}
   <div className="pb-2 text-center"><p className="mb-3 text-xs font-bold uppercase tracking-[.18em]" style={{color}}>Your project workspace</p><h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{proposal?"Project Proposal":signingTitle} for <span className="font-bold" style={{color}}>{clientName}</span></h1><p className="mt-4 text-sm text-slate-500 sm:text-base">{company&&<>{company} <span className="px-1">•</span> </>}Prepared by {brand}{expiry&&<> <span className="px-1">·</span> Valid until {expiry}</>}</p></div>
   {error&&<p role="status" className="rounded-xl border border-blue-200 bg-white px-5 py-4 text-sm text-slate-700 shadow-sm">{error}</p>}
   <div className="mx-auto grid w-full items-start gap-6 lg:grid-cols-2 lg:items-stretch"><div className="flex min-w-0 w-full flex-col gap-6">   {proposal&&<section aria-labelledby="proposal-title" className="w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
    <div className="mb-6 flex items-start justify-between gap-3"><div><p className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-400">Step 01 · Review</p><h2 id="proposal-title" className="text-xl font-extrabold">1. The Proposal</h2></div><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">Document</span></div>
    {proposal?.pdf_url?<div className="overflow-hidden rounded-lg border border-slate-200 bg-white"><div className="relative h-44 overflow-hidden bg-white"><iframe title="Proposal PDF preview" scrolling="no" src={proposal.pdf_url+"#page=1&view=FitH&toolbar=0&navpanes=0&scrollbar=0&statusbar=0"} className="absolute inset-y-0 left-0 block h-full w-[calc(100%+56px)] max-w-none border-0 bg-white" loading="lazy"/></div><div className="border-t border-slate-200 bg-white p-4 text-sm text-slate-600"><p className="font-semibold text-slate-900">{proposal.title}</p><p>Prepared by {brand} · Deal value {money(Number(deal.amount||0))}</p></div></div>:<p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-600">Proposal preview unavailable.</p>}
    {proposal?.pdf_url?<a href={proposal.pdf_url} target="_blank" rel="noopener noreferrer" className="mt-5 flex w-full items-center justify-center rounded-xl border-2 border-slate-200 bg-gray-100 px-5 py-3.5 text-sm font-bold text-gray-900 transition hover:border-slate-300 hover:bg-gray-200">Open Full Proposal ↗</a>:<p className="mt-4 text-sm text-rose-700">The proposal PDF is not available yet.</p>}
   </section>}
   <section aria-labelledby="contract-title" className={`w-full min-w-0 rounded-2xl bg-white p-5 sm:p-8 ${signed?"border border-slate-200 shadow-sm":"border-2 shadow-[0_12px_40px_rgba(79,70,229,0.07)]"}`} style={signed?undefined:{borderColor:color}}>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><p className="mb-1 text-xs font-bold uppercase tracking-wider" style={{color}}>Step {String(signatureStep).padStart(2,"0")} · Signature</p><h2 id="contract-title" className="text-xl font-extrabold">{signatureStep}. {signingTitle}</h2></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${signed?"bg-emerald-100 text-emerald-700":"bg-amber-100 text-amber-700"}`}>{signed?"✓ Signed":"Signature required"}</span></div>
    <p className="mb-6 text-sm leading-7 text-slate-600">{signed?"Agreement signed and legally locked. Download your executed copy below.":"Please review and sign the agreement to start the project."}</p>
    {!proposal&&previewUrl&&<div className="mb-5 overflow-hidden rounded-xl border border-slate-200 bg-slate-50"><iframe title={`${signingTitle} PDF preview`} src={previewUrl+"#page=1&view=FitH&toolbar=0&navpanes=0"} className="block h-52 w-full" loading="lazy"/></div>}
    {signed?(contract?.signed_pdf_url?<a href={contract.signed_pdf_url} target="_blank" rel="noopener noreferrer" className="flex w-full items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm font-bold text-emerald-700">✓ Download Signed PDF ↗</a>:<p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">Contract signed. Your signed PDF is being prepared.</p>):<><button type="button" disabled={!contract?.pdf_url} onClick={()=>contract&&setActive(contract)} className="w-full rounded-xl px-5 py-4 text-sm font-extrabold text-white shadow-md transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50" style={{backgroundColor:color}}>Review & Sign {signingTitle==="Project Proposal"?"Proposal":"Agreement"} →</button>{contract?.pdf_url&&<a href={contract.pdf_url} target="_blank" rel="noopener noreferrer" className="mt-4 block text-center text-xs font-semibold text-slate-500 underline underline-offset-4">Preview agreement before signing</a>}</>}
   </section>

</div><div className="flex min-w-0 w-full flex-col gap-6 lg:h-full">   <section aria-labelledby="payment-title" className="w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8" style={signed&&!underReview&&deal.status!=="paid"?{borderColor:color}:undefined}>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><p className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-400">Step {String(signatureStep+1).padStart(2,"0")} · Payment</p><h2 id="payment-title" className="text-xl font-extrabold">{signatureStep+1}. Initial Deposit</h2></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${deal.status==="paid"?"bg-emerald-100 text-emerald-700":signed?"bg-amber-100 text-amber-700":"bg-slate-100 text-slate-500"}`}>{deal.status==="paid"?"✓ Paid":signed?(deal.payment_notified_at?"Awaiting Verification":"Pending Payment"):"🔒 Locked"}</span></div>
    <p className="mb-5 text-sm leading-7 text-slate-600">{deal.status==="paid"?<>Your initial deposit of <strong>{money(deposit)}</strong> ({deal.deposit_percent??50}%) has been confirmed.</>:deal.payment_notified_at?<>Your deposit details have been submitted and are awaiting confirmation.</>:<>An initial deposit of <strong>{money(deposit)}</strong> ({deal.deposit_percent??50}%) is required to start your project.</>}</p>
    {deal.status==="paid"?<div className="rounded-xl bg-emerald-50 p-4 text-center"><p className="font-bold text-emerald-700">✓ Payment Confirmed</p>{deal.payment_reference&&<p title={`Ref: ${deal.payment_reference}`} className="mt-2 truncate font-mono text-xs text-emerald-800">Transaction reference: {deal.payment_reference}</p>}<p className="mt-1 break-normal text-xs text-emerald-800">Verified by {brand}</p><dl className="mt-4 space-y-2 border-t border-emerald-200 pt-3 text-left text-sm"><div className="flex justify-between gap-2"><dt>Deposit received</dt><dd className="font-bold">{money(deposit)}</dd></div><div className="flex justify-between gap-2"><dt>Total project value</dt><dd>{money(Number(deal.amount||0))}</dd></div><div className="flex justify-between gap-2"><dt>Remaining balance</dt><dd>{money(Math.max(0,Number(deal.amount||0)-deposit))}</dd></div>{deal.paid_at&&<div className="flex justify-between gap-2"><dt>Payment confirmed on</dt><dd>{formatWorkspaceTimestamp(deal.paid_at)}</dd></div>}</dl><p className="text-xs text-emerald-800/80 text-center mt-2">Agency-confirmed deposit; not independent bank verification.</p></div>:!signed?<p className="rounded-xl bg-slate-100 p-4 text-center text-sm text-slate-500">🔒 Payment unlocks after signing</p>:underReview?<div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4"><h3 className="text-sm font-bold text-slate-900">Submitted Payment Summary</h3><dl className="space-y-2 text-sm"><div><dt className="text-xs text-slate-500">Deposit Amount</dt><dd className="font-bold">{money(deposit)}</dd></div><div><dt className="text-xs text-slate-500">{deal.payment_method==="manual_upi"?"Submitted UTR Reference":"Submitted Payment Reference"}</dt><dd className="break-all font-medium">{deal.payment_reference||"Not available"}</dd></div></dl><p role="status" className="text-sm font-semibold text-amber-800">Awaiting Agency Verification</p><p className="text-xs text-slate-600">Do not pay again unless your agency asks you to. This status refreshes automatically while this page is open.</p>{deal.payment_method==="manual_upi"&&deal.upi_qr_url&&<><button type="button" aria-expanded={showQr} onClick={()=>setShowQr(v=>!v)} className="text-xs font-semibold text-blue-700 underline">{showQr?"Hide QR details":"Show QR details"}</button>{showQr&&<Image unoptimized width={192} height={192} src={deal.upi_qr_url} alt={`UPI payment QR code for ${brand}`} className="mx-auto h-48 w-48 max-w-full rounded-lg border bg-white object-contain p-2"/>}</>}</div>:deal.payment_method==="payment_link"?<div className="text-center">{deal.payment_link?<><a href={deal.payment_link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="flex w-full items-center justify-center rounded-xl bg-blue-600 px-5 py-4 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700">Pay {money(deposit)} via Agency&apos;s Gateway ↗</a><p className="mt-3 text-xs text-slate-500">Payment is processed securely by the agency.</p><p className="mt-2 text-xs text-slate-500">After paying, report your transaction below. Your agency will verify the funds before confirming payment.</p></>:<p className="text-sm text-rose-700">Payment link unavailable. Please contact the agency.</p>}</div>:deal.payment_method==="manual_upi"?<div className="text-center">{deal.upi_qr_url?<><Image unoptimized width={256} height={256} src={deal.upi_qr_url} alt={`UPI payment QR code for ${brand}`} className="mx-auto h-64 w-64 rounded-xl border border-slate-200 bg-white object-contain p-3 shadow-sm"/><p className="mx-auto mt-4 max-w-md text-sm font-semibold text-slate-800">Scan with any UPI app (GPay, PhonePe, Paytm).</p><p className="mt-2 text-xs text-slate-600">Agency: {brand}. Confirm the actual recipient name in your payment app before paying.</p><p className="mt-2 text-sm font-semibold text-slate-700">Deposit: {money(deposit)}</p><p className="mt-2 text-xs text-slate-500">Verify the recipient name and amount in your UPI app before paying.</p></>:<p className="text-sm text-rose-700">UPI QR code unavailable. Please contact the agency.</p>}</div>:<p className="rounded-xl bg-slate-100 p-4 text-center text-sm text-slate-600">Payment instructions pending from agency. Please contact the agency before making a payment.</p>}
    {signed&&!underReview&&deal.status!=="paid"&&["manual_upi","payment_link"].includes(deal.payment_method||"")&&<div className="mt-5 border-t border-slate-100 pt-5">
     {deal.payment_notified_at?<p role="status" className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">Payment reported — awaiting agency verification{deal.payment_reference?" (Reference: "+deal.payment_reference+")":""}. Do not pay again unless your agency asks you to.</p>:<div className="space-y-3"><label className="block text-sm font-semibold text-slate-700">{deal.payment_method==="manual_upi"?"UPI Transaction ID / UTR (required)":"Payment transaction reference (required)"}<input maxLength={120} value={paymentReference} onChange={event=>setPaymentReference(event.target.value)} placeholder="UPI transaction ID or payment reference" className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-normal"/></label><button type="button" disabled={notifying||!(/^[a-zA-Z0-9 ._/#-]{10,120}$/.test(paymentReference.trim()))} onClick={()=>void notifyAgency()} className="w-full rounded-xl border border-blue-300 px-4 py-3 text-sm font-bold text-blue-700 enabled:hover:bg-blue-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:opacity-50">{notifying?"Reporting…":"I've completed payment — Notify Agency"}</button><p className="text-xs text-slate-500">Your payment details will be reviewed by the agency. Confirmation is sent only after the agency verifies receipt.</p></div>}
    </div>}
   </section>

   {uploads.map(item=>{const files=uploadedAssets.filter(file=>file.deal_item_id===item.id);const uploaded=item.status==="uploaded";return <section key={item.id} className="w-full min-w-0 rounded-2xl lg:flex-1 border border-slate-200 bg-white p-5 shadow-sm sm:p-8" style={onboardingUnlocked&&!uploaded?{borderColor:color}:undefined}><div className="flex items-start justify-between gap-3"><div><p className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-400">Step {String(signatureStep+2).padStart(2,"0")} · Onboarding</p><h2 className="text-lg font-bold">{signatureStep+2}. {item.title}</h2></div>{uploaded&&<span className="shrink-0 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">✓ Uploaded</span>}</div>{!onboardingUnlocked?<p className="mt-4 rounded-lg bg-slate-100 p-4 text-sm text-slate-600">🔒 Unlocks once the agreement is signed and deposit details are submitted.</p>:<><p className="mt-3 text-sm text-slate-500">PDF, PNG, JPG, or WebP (up to 8 MB per file).</p>{files.length>0&&<ul className="mt-4 space-y-2">{files.map(file=><li key={file.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"><span aria-hidden="true">📄</span><span className="min-w-0 flex-1 break-all">{file.name}</span>{file.size!==null&&<span className="shrink-0 text-xs text-slate-500">{(file.size/1024/1024).toFixed(2)} MB</span>}</li>)}</ul>}{uploadSuccess?.id===item.id&&<p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">✓ {uploadSuccess.message}</p>}{uploaded&&files.length===0&&<p className="mt-3 text-sm text-emerald-700">Your uploaded files have been received.</p>}<label className={uploaded?"mt-4 inline-flex cursor-pointer text-sm font-semibold text-blue-700 hover:underline":"mt-5 block cursor-pointer rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 px-5 py-8 text-center text-sm font-bold text-slate-600 hover:bg-slate-100"}>{busy===item.id?"Uploading…":uploaded?"+ Upload additional files":"Choose a file to upload"}<input type="file" className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.webp" disabled={Boolean(busy)} onChange={e=>{void upload(item,e.target.files?.[0]);e.target.value="";}}/></label></>}</section>;})}
</div></div>
   {proof&&<p role="status" className="mb-2 flex items-center justify-end gap-1.5 text-xs font-medium text-emerald-700"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg>Email verified</p>}
   <DealAuditLedger token={token} proof={proof} onVerifyEmail={()=>{setProof("");setVerifyAction(true);}} events={events} onEvents={setEvents} agency={brand} client={deal.client_name} reference={deal.payment_reference} deposit={money(deposit)} document={items.find(item=>item.type==="contract"&&item.status==="signed")}/>
  </main>
  <footer className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 text-center text-xs text-slate-500"><span className="inline-flex items-center justify-center gap-1.5"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>Powered securely by <a href="https://www.signdealdocs.com" target="_blank" rel="noopener noreferrer" className="font-bold text-[#2563EB] underline-offset-2 hover:underline">SignDealDocs</a></span></footer>
  {toast&&<div role="status" aria-live="polite" className="pointer-events-none fixed bottom-16 right-4 z-50 max-w-sm rounded-xl border border-emerald-200 bg-white px-5 py-3 text-sm font-semibold text-emerald-800 shadow-lg">✓ {toast}<button type="button" aria-label="Dismiss notification" onClick={()=>setToast("")} className="pointer-events-auto ml-4 text-slate-500 hover:text-slate-900">✕</button></div>}
  {verifyAction&&!proof&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><section role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-5"><div className="mb-2 flex justify-end"><button type="button" aria-label="Close email verification" onClick={()=>setVerifyAction(false)} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div><section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"><h1 className="text-2xl font-bold">Verify your email</h1><p className="text-sm text-slate-600">Verify the email registered by your agency before continuing.</p><button disabled={otpBusy} onClick={()=>void otpAction("send")} className="w-full rounded-xl border border-blue-300 p-3 font-semibold text-blue-700 disabled:opacity-50">{otpSent?"Resend code":"Send verification code"}</button>{otpSent&&<><label className="block text-sm font-semibold">Verification code<input className="mt-2 w-full rounded-xl border p-3" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,""))}/></label><button disabled={otpBusy||code.length!==6} onClick={()=>void otpAction("verify")} className="w-full rounded-xl bg-blue-600 p-3 font-bold text-white disabled:opacity-50">Verify OTP</button></>}{otpMessage&&<p role="status" className="text-sm text-slate-600">{otpMessage}</p>}</section><p className="mt-3 text-xs text-slate-500">After verification, retry your requested action.</p></section></div>}
  {active&&<SignContractModal pdfUrl={active.pdf_url} brandColor={color} onClose={()=>setActive(null)} onSign={sign} verification={proof?<p className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">✓ Email verified</p>:<section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"><h1 className="text-2xl font-bold">Verify your email</h1><p className="text-sm text-slate-600">Verify the email registered by your agency before continuing.</p><button disabled={otpBusy} onClick={()=>void otpAction("send")} className="w-full rounded-xl border border-blue-300 p-3 font-semibold text-blue-700 disabled:opacity-50">{otpSent?"Resend code":"Send verification code"}</button>{otpSent&&<><label className="block text-sm font-semibold">Verification code<input className="mt-2 w-full rounded-xl border p-3" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,""))}/></label><button disabled={otpBusy||code.length!==6} onClick={()=>void otpAction("verify")} className="w-full rounded-xl bg-blue-600 p-3 font-bold text-white disabled:opacity-50">Verify OTP</button></>}{otpMessage&&<p role="status" className="text-sm text-slate-600">{otpMessage}</p>}</section>} verified={!!proof}/>}
 </div>;
}
