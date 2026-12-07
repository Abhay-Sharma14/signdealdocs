"use client";
import {signatureTimestamp,signatureLegalText} from "@/lib/signature-metadata";
import {useEffect,useState} from "react";
import {useParams} from "next/navigation";
import Image from "next/image";
import {SignatureCapture} from "@/components/signature-capture";
type RequestData={email_verified_at?:string|null;signer_email?:string|null;certificate_id?:string|null;document_sha256?:string|null;agency_name?:string;agency_logo?:string|null;brand_color?:string;title:string;signer_name:string;original_name:string;pdf_url:string|null;signature_url:string|null;signed_at:string|null;pages:{width:number;height:number}[]};
export default function SignPage(){
 const params=useParams<{token:string}>();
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


 const [data,setData]=useState<RequestData|null>(null);
 const [name,setName]=useState("");
 const [otp,setOtp]=useState("");
 const [otpBusy,setOtpBusy]=useState(false);
 const [proof,setProof]=useState("");
 const [cooldown,setCooldown]=useState(0);
 useEffect(()=>{if(cooldown<=0)return;const timer=setTimeout(()=>setCooldown(c=>Math.max(0,c-1)),1000);return()=>clearTimeout(timer);},[cooldown]);
 async function verifyOtp(){
  setOtpBusy(true);setOtpMessage("");
  try{const r=await fetch(`/api/signatures/${encodeURIComponent(params.token)}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"verify_otp",otp})});const p=await r.json();if(!r.ok||!p.proof)throw Error(p.error||"Verification failed.");setProof(p.proof);setOtp("");setOtpMessage("");}catch(e){setOtpMessage(e instanceof Error?e.message:"Verification failed.");}finally{setOtpBusy(false);}
 }
 const [otpMessage,setOtpMessage]=useState("");
 async function sendOtp(){
  setOtpBusy(true);setOtpMessage("");setOtp("");setProof("");
  try{const r=await fetch(`/api/signatures/${encodeURIComponent(params.token)}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"send_otp"})});const p=await r.json();if(r.ok||r.status===429)setCooldown(60);setOtpMessage(r.ok?"Verification code sent to the designated signer email.":p.error||"Unable to send code.");}catch{setOtpMessage("Unable to send code. Try again.");}finally{setOtpBusy(false);}
 }
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [emailResult,setEmailResult]=useState<{client:boolean;agency:boolean}|null>(null);
 useEffect(()=>{let cancelled=false;fetch(`/api/signatures/${encodeURIComponent(params.token)}`,{cache:"no-store"}).then(async r=>{const payload=await r.json();if(!r.ok)throw Error(payload.error);if(!cancelled)setData(payload);}).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:"Link unavailable.");}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[params.token]);
 async function sign(pngDataUrl:string){
  if(!data)throw Error("Document unavailable.");
  const response=await fetch(pngDataUrl);
  const blob=await response.blob();
  if(blob.size>250_000)throw Error("Signature PNG exceeds 250 KB after conversion. Please use a smaller image.");
  const form=new FormData();form.set("verification_proof",proof);form.set("name",name);form.set("consent","yes");form.set("signature",new File([blob],"signature.png",{type:"image/png"}));
  const result=await fetch(`/api/signatures/${encodeURIComponent(params.token)}`,{method:"POST",body:form});
  const payload=await result.json();
  if(!result.ok){if(result.status===403||result.status>=500){setProof("");setOtpMessage("Request and verify a new code before retrying.");}throw Error(payload.error??"Signing failed.");}
  setEmailResult({client:payload.client_email_sent===true,agency:payload.agency_email_sent===true});
  setData(old=>old?{...old,signed_at:payload.signed_at,email_verified_at:payload.email_verified_at,agency_name:payload.agency_name||old.agency_name,signer_email:payload.signer_email,certificate_id:payload.certificate_id,document_sha256:payload.document_sha256}:old);
 }
 const recordedOn=data?.signed_at?signatureTimestamp(data.signed_at):"";
 const agency=data?.agency_name||(loading?"":"Your Agency");const color=/^#[0-9a-f]{6}$/i.test(data?.brand_color||"")?data!.brand_color:"#4f46e5";
 return <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-50"><header className="shrink-0 border-b bg-white"><div className="mx-auto flex h-16 max-w-4xl items-center px-5"><div className="flex min-w-0 items-center gap-3">{data?.agency_logo?<Image unoptimized src={data.agency_logo} width={40} height={40} alt={`${agency} logo`} className="h-10 w-10 rounded-lg border object-contain"/>:<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg font-bold text-white" style={{backgroundColor:color}}>{agency.charAt(0).toUpperCase()}</span>}<span className="truncate font-bold text-slate-900">{agency}</span></div></div></header><main className="mx-auto min-h-0 w-full max-w-4xl flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-10">
 {loading?<div role="status" aria-label="Loading secure document" className="animate-pulse space-y-5"><div className="h-8 w-2/3 rounded bg-slate-200"/><div className="h-4 w-1/3 rounded bg-slate-200"/><div className="rounded-2xl border bg-white p-5"><div className="h-5 w-40 rounded bg-slate-200"/><div className="mt-4 h-[580px] rounded-lg bg-slate-100"/></div><span className="sr-only">Loading secure document…</span></div>:!data?<div className="rounded-2xl bg-white p-8"><h1 className="text-xl font-bold">Signing link unavailable</h1><p className="mt-2 text-sm text-slate-600">{error}</p></div>:<>
 <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Secure E-Signature</p><h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{data.title}</h1><p className="mt-2 text-sm font-normal text-gray-500">Prepared by {agency} • For {data.signer_name}</p></div><span className={`rounded-full px-3 py-1.5 text-xs font-bold ${data.signed_at?"bg-emerald-100 text-emerald-700":"bg-amber-100 text-amber-700"}`}>{data.signed_at?"✓ Signature recorded":"Awaiting signature"}</span></div>
 <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-3 flex flex-wrap justify-between gap-2"><div><h2 className="font-bold text-slate-950">Document preview</h2><p className="mt-1 text-xs text-slate-500">Review the full document before signing.</p></div>{data.pdf_url&&<a href={data.pdf_url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="text-sm font-bold text-indigo-700">Open PDF in new tab</a>}</div>{data.pdf_url?<div className="rounded-2xl bg-slate-100 p-3 sm:p-6"><div className="mx-auto w-full overflow-hidden rounded-sm bg-white shadow-md ring-1 ring-slate-200"><iframe title="Document to sign" src={`${data.pdf_url}#toolbar=0&navpanes=0&view=FitH`} referrerPolicy="no-referrer" className="block h-[580px] w-full border-0 bg-white sm:h-[720px]"/></div></div>:<p className="text-sm text-rose-700">Document preview unavailable. Do not sign until you can review it.</p>}</section>
 {data.signed_at?<section role="status" className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm"><div className="flex items-start gap-4"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-2xl font-bold text-emerald-700" aria-hidden="true">✓</span><div className="min-w-0 flex-1"><h2 className="text-xl font-extrabold text-slate-950">Your signature has been recorded</h2><p className="mt-2 text-sm leading-6 text-slate-600">Thank you. Your electronic signature was submitted successfully. No further action is required on this page.</p><dl className="mt-4 space-y-2 text-sm"><div><dt className="inline font-semibold text-slate-800">Document: </dt><dd className="inline text-slate-600">{data.title}</dd></div><div><dt className="inline font-semibold text-slate-800">Signed by: </dt><dd className="inline break-words text-slate-600">{data.signer_name}{data.signer_email&&<> ({data.signer_email})</>}</dd></div>{data.email_verified_at&&<div><dt className="inline font-semibold text-slate-800">Email verified: </dt><dd className="inline text-slate-600">{signatureTimestamp(data.email_verified_at)}</dd></div>}<div><dt className="inline font-semibold text-slate-800">Issued by: </dt><dd className="inline break-words text-slate-600">{agency}</dd></div><div><dt className="inline font-semibold text-slate-800">Recorded on: </dt><dd className="inline text-slate-600"><time dateTime={data.signed_at}>{recordedOn}</time></dd></div></dl></div></div><div className="mt-5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-600"><p className="break-all">Certificate ID: {data.certificate_id||"Unavailable"}</p><p title={data.document_sha256||undefined}>Original document SHA-256: {data.document_sha256?`${data.document_sha256.slice(0,12)}...${data.document_sha256.slice(-8)}`:"Recorded hash unavailable"}</p></div><div className="mt-5 space-y-3"><a href={`/api/signatures/${encodeURIComponent(params.token)}/download`} className="inline-flex w-full justify-center rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-indigo-700 sm:w-auto">Download Signed PDF</a>{emailResult?.client&&emailResult?.agency&&<p className="text-xs font-medium text-emerald-700">A copy of this signed PDF has been emailed to {data.signer_email||"your email address"} and {agency}.</p>}
 {emailResult&&(!emailResult.client||!emailResult.agency)&&<p className="text-xs text-slate-500">Your signed PDF is ready to download. Email delivery to all recipients could not be confirmed.</p>}
 <p className="text-xs leading-6 text-slate-600">Your signed PDF includes an Electronic Signature Record and cryptographic document hash. {signatureLegalText}</p><p className="text-xs leading-6 text-slate-600">Download and retain a copy for your records. This signing link will expire automatically for security.</p></div></section>:<section className="space-y-4 rounded-2xl border bg-white p-6"><h2 className="text-xl font-bold">Sign this document</h2><p className="text-sm text-slate-600">Read the full PDF before signing. Your signature will be added automatically to a signature record page at the end of the document.</p><label className="block text-sm font-semibold">Your full name<input value={name} onChange={e=>setName(e.target.value)} placeholder={data.signer_name} className="mt-2 w-full rounded-xl border p-3"/></label><div className="space-y-3 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold">Verify your email</h3><p className="text-sm text-slate-600">Request a six-digit code at the email address specified by the sender. Verify the code before signing. It expires after five minutes.</p>{proof?<p role="status" className="rounded-lg bg-emerald-50 p-3 font-semibold text-emerald-700">✓ Email successfully verified. You can now sign.</p>:<><button type="button" disabled={otpBusy||cooldown>0} onClick={sendOtp} className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 disabled:opacity-50">{cooldown>0?`Resend in ${cooldown}s`:otpBusy?"Please wait…":"Send verification code"}</button><p role="status" className="text-sm text-slate-600">{otpMessage}</p><label className="block text-sm font-semibold">Verification code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/[^0-9]/g,""))} className="mt-2 w-full rounded-xl border p-3"/></label><button type="button" disabled={otpBusy||otp.length!==6} onClick={verifyOtp} className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-50">Verify OTP</button></>}</div>{proof?<SignatureCapture onSign={sign} disabled={!name.trim()||!data.pdf_url||otpBusy}/>:<p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Verify your email to unlock signing.</p>}</section>}
 </>}</main><footer className="shrink-0 border-t border-slate-200 bg-white p-3 text-center text-xs text-slate-500">Powered securely by <a href="https://www.signdealdocs.com" target="_blank" rel="noopener noreferrer" className="font-semibold">SignDealDocs</a></footer></div>;
}
