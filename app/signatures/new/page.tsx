"use client";
import Link from "next/link";
import {useEffect,useRef,useState,type ChangeEvent,type DragEvent,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {Logo} from "@/components/logo";
import {SiteFooter} from "@/components/site-footer";
import {supabase} from "@/lib/supabase";
function smartTemplate(type:string,law:string,scope:string,name:string,agency:string,ownerName:string,ownerEmail:string){
 const clauses:Record<string,string[]> = {
 "Service Agreement":["Services and deliverables: Perform the services described in the scope below.","Fees and acceptance: Confirm payment milestones, acceptance criteria and revision limits in writing.","Changes and termination: Agree changes, notice periods and payment for completed work in writing."],
 "Project Proposal":["Objectives and deliverables: The proposed work is described below.","Schedule and investment: Confirm milestones, pricing and proposal validity before acceptance.","Acceptance: Identify the authorized representatives and agreed next steps."],
 "NDA (Non-Disclosure)":["Confidential information: Define the information disclosed for the purpose below.","Permitted use: Use confidential information only for the agreed purpose; restrict disclosure to authorized recipients.","Exclusions and duration: Confirm public-information exclusions, confidentiality duration and return or deletion obligations."],
 "Statement of Work (SOW)":["Scope and deliverables: The work and commercial terms are described below.","Milestones and acceptance: Confirm delivery dates, dependencies and acceptance criteria.","Change control: Record scope, schedule and fee changes in writing."],
 "Retainer Contract":["Recurring services: The retained services are described below.","Fees and capacity: Confirm billing frequency, included capacity and additional work rates.","Renewal and termination: Confirm renewal terms, notice and unused capacity treatment."]
 };
 return [type,"Parties: "+agency+" and "+name,"1. Purpose, scope and commercial terms",scope,...(clauses[type]||clauses["Service Agreement"]).map((v,i)=>(i+2)+". "+v),"5. Governing law and disputes","Selected jurisdiction: "+(law==="India (Indian Contract Act)"?"India; proposed forum: New Delhi, India":law)+". Confirm the specific governing law, competent forum and applicable mandatory requirements before signing.","6. Review and agreement","Complete any outstanding terms and confirm both parties agree to the final document before signing.",agency+" — Authorized Signatory: "+(ownerName||"Authorized Signatory")+" "+ownerEmail,"Signature: __________________","Client Acceptance: "+name,"Signature: __________________"].join("\n\n");
}
export default function NewSignaturePage(){
 const router=useRouter();
 const [ready,setReady]=useState(false);
 const [title,setTitle]=useState("");
 const [name,setName]=useState("");
 const [email,setEmail]=useState("");
 const [file,setFile]=useState<File|null>(null);
 const [dragging,setDragging]=useState(false);
 const [mode,setMode]=useState<"upload"|"ai">("upload");
 const [expiration,setExpiration]=useState(7);
 const [pageCount,setPageCount]=useState<number|null>(null);
 const [previewUrl,setPreviewUrl]=useState("");
 const [documentType,setDocumentType]=useState("Service Agreement");
 const [law,setLaw]=useState("India (Indian Contract Act)");
 const [scope,setScope]=useState("");
 const [draft,setDraft]=useState("");
 const [agencyName,setAgencyName]=useState("");
 const [brandColor,setBrandColor]=useState("#4f46e5");
 const [generating,setGenerating]=useState(false);
 const [pdfBusy,setPdfBusy]=useState(false);
 const [fallback,setFallback]=useState(false);
 const hasDocument=mode==="upload"?Boolean(file&&pageCount&&previewUrl):Boolean(draft.trim());
 const successRef=useRef<HTMLDivElement>(null);
 async function generate(refinement=""){
 if(busy||generating)return;
 clearSuccess();setGenerating(true);setError("");setFallback(false);
 try{
 const {data}=await supabase.auth.getSession();
 if(!data.session){setError("Sign in again.");return;}
 const settingsResponse=await fetch("/api/agency-settings",{headers:{Authorization:`Bearer ${data.session.access_token}`},cache:"no-store"});
 if(!settingsResponse.ok)throw Error("Agency settings unavailable");
 const settings=await settingsResponse.json();const currentAgency=settings.agency_name||"The Agency";setAgencyName(currentAgency);
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);
 try{
 const res=await fetch("/api/signatures/draft",{signal:controller.signal,method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify({type:documentType,law,scope,title,signer:name,refinement,previous:draft})});
 if(res.status===401||res.status===403){setError("Sign in again or check your access.");return;}
 const payload=await res.json();if(!res.ok||typeof payload.draft!=="string"||!payload.draft.trim())throw Error("Draft unavailable");
 setDraft(payload.draft);setAgencyName(payload.agencyName||currentAgency);
 }catch{if(refinement&&draft.trim()){setError("Refinement unavailable. Your existing draft is preserved; edit it inline.");}else{setDraft(smartTemplate(documentType,law,scope,name,currentAgency,String(data.session.user.user_metadata?.full_name||data.session.user.user_metadata?.name||""),data.session.user.email||""));setFallback(true);}}
 finally{clearTimeout(timer);}
 }catch{setError("Unable to verify your session. Please try again.");}finally{setGenerating(false);}
 }
 async function draftPdf(){const {PDFDocument,StandardFonts,rgb}=await import("pdf-lib");const pdf=await PDFDocument.create();const font=await pdf.embedFont(StandardFonts.Helvetica);const bold=await pdf.embedFont(StandardFonts.HelveticaBold);const margin=46;const width=595;const maxWidth=width-margin*2;let page=pdf.addPage([595,842]);let y=792;
 const addLine=(text:string,size=10,heavy=false)=>{const face=heavy?bold:font;const sanitized=text.replace(/\*{2,}/g,"").replace(/^#{1,6}\s+/,"").replace(/[^\x20-\x7E]/g," ").trim();if(!sanitized){y-=12;return;}const words=sanitized.split(/\s+/);let line="";const flush=()=>{if(!line)return;if(y<60){page=pdf.addPage([595,842]);y=792;}page.drawText(line,{x:margin,y,size,font:face,color:rgb(0.15,0.2,0.3)});y-=size+6;line="";};for(const word of words){const test=line?line+" "+word:word;if(face.widthOfTextAtSize(test,size)>maxWidth&&line)flush();line=line?line+" "+word:word;}flush();};
 addLine(agencyName,13,true);addLine(title,18,true);addLine("Prepared for: "+name);addLine("Effective date: "+new Date().toLocaleDateString("en-GB"));addLine("Governing law: "+law);y-=14;for(const paragraph of draft.split("\n"))addLine(paragraph,10,/^\d+[.)]\s/.test(paragraph));const bytes=await pdf.save();return new File([new Uint8Array(bytes)],(title||"agency-agreement").replace(/[^a-z0-9-_]/gi,"-")+".pdf",{type:"application/pdf"});}

 const fileInput=useRef<HTMLInputElement>(null);
 function chooseFile(next:File|null){
  if(busy||generating)return;clearSuccess();removeFile();
  if(next && (next.size===0 || next.size>15_000_000 || (!next.name.toLowerCase().endsWith(".pdf") && next.type!=="application/pdf"))){setError("Choose a PDF smaller than 15 MB.");return;}
  setPreviewUrl("");setPageCount(null);setFile(next);setError("");
 }
 function onFileChange(event:ChangeEvent<HTMLInputElement>){chooseFile(event.target.files?.[0]??null);}
 function onFileDrop(event:DragEvent<HTMLDivElement>){event.preventDefault();setDragging(false);chooseFile(event.dataTransfer.files?.[0]??null);}
 function resetFileInput(){if(fileInput.current)fileInput.current.value="";}
 function removeFile(){setPreviewUrl("");setPageCount(null);setFile(null);resetFileInput();}

 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 useEffect(()=>{if(!file)return;const url=URL.createObjectURL(file);let cancelled=false;void Promise.all([file.arrayBuffer(),import("pdf-lib")]).then(([bytes,{PDFDocument}])=>PDFDocument.load(bytes)).then(pdf=>{if(!cancelled){if(pdf.getPageCount()<1)throw Error("Empty PDF");setPreviewUrl(url);setPageCount(pdf.getPageCount());}}).catch(()=>{if(!cancelled){setPreviewUrl("");setPageCount(null);setFile(null);setError("This PDF is unreadable or encrypted. Choose a valid PDF.");resetFileInput();}});return()=>{cancelled=true;URL.revokeObjectURL(url);};},[file]);
 const [created,setCreated]=useState("");
 const [shareTitle,setShareTitle]=useState("");
 const [copied,setCopied]=useState(false);
 const copyResetTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(copyResetTimer.current)clearTimeout(copyResetTimer.current);},[]);
 const [copyError,setCopyError]=useState("");
 const [emailStatus,setEmailStatus]=useState(""); 
 const [emailSent,setEmailSent]=useState(false);
 useEffect(()=>{let cancelled=false;const controller=new AbortController();void (async()=>{try{const {data}=await supabase.auth.getSession();if(cancelled)return;if(!data.session){router.replace("/login?next=%2Fsignatures%2Fnew");return;}setReady(true);const response=await fetch("/api/agency-settings?view=branding",{headers:{Authorization:"Bearer "+data.session.access_token},cache:"no-store",signal:controller.signal});if(response.ok&&!cancelled){const settings=await response.json();if(!cancelled){setAgencyName(settings.agency_name||"Your Agency");setBrandColor(/^#[0-9a-f]{6}$/i.test(settings.brand_color)?settings.brand_color:"#4f46e5");}}}catch{if(!cancelled)setAgencyName("Your Agency");}})();return()=>{cancelled=true;controller.abort();};},[router]);
 const studioScrollRef=useRef<HTMLElement|null>(null);
 useEffect(()=>{
  const html=document.documentElement,body=document.body;
  const previousHtmlOverflow=html.style.overflow,previousBodyOverflow=body.style.overflow;
  html.style.overflow="hidden";body.style.overflow="hidden";
  window.scrollTo(0,0);
  return()=>{html.style.overflow=previousHtmlOverflow;body.style.overflow=previousBodyOverflow;};
 },[]);
 useEffect(()=>{
  const main=studioScrollRef.current,target=successRef.current;
  if(created&&main&&target)main.scrollTo({top:main.scrollTop+target.getBoundingClientRect().top-main.getBoundingClientRect().top-16,behavior:"smooth"});
 },[created]);
 function clearSuccess(){
  if(copyResetTimer.current)clearTimeout(copyResetTimer.current);
  setCreated("");setShareTitle("");setCopied(false);setCopyError("");setEmailStatus("");setEmailSent(false);setError("");
 }
 function invalidateDraft(){clearSuccess();setDraft("");setFallback(false);setError("");}
 function resetRequest(){clearSuccess();setFallback(false);
 setTitle("");setName("");setEmail("");removeFile();setMode("upload");setExpiration(7);setDocumentType("Service Agreement");setLaw("India (Indian Contract Act)");setScope("");setDraft("");setDragging(false);
 }
 async function copyLink(){
  setCopyError("");
  try { await navigator.clipboard.writeText(created); setCopied(true); if(copyResetTimer.current)clearTimeout(copyResetTimer.current);copyResetTimer.current=setTimeout(()=>setCopied(false),2000); }
  catch { setCopied(false); setCopyError("Could not copy the link. Please select and copy it manually."); }
 }
 async function submit(e:FormEvent){
 e.preventDefault();if(busy||generating||created)return;setError("");setCreated("");setCopied(false);setCopyError("");setEmailSent(false);setEmailStatus("");
 if(mode==="ai"&&/\[|TO BE CONFIRMED/i.test(draft)){setError("Please review and replace placeholder brackets before creating the signing link.");return;}
 if(!hasDocument){setError("Upload a valid PDF or generate a document draft first.");return;}
 setBusy(true);
 try{
 const {data}=await supabase.auth.getSession();
 if(!data.session)throw Error("Please sign in again.");
 const form=new FormData();form.set("title",title);form.set("signer_name",name);form.set("signer_email",email);form.set("expiration_days",String(expiration));setPdfBusy(mode==="ai");const selected=mode==="ai"?await draftPdf():file;if(!selected)throw Error("Select a PDF.");form.set("file",selected);if(mode==="ai")form.set("draft_text",draft);setPdfBusy(false);
 const res=await fetch("/api/signatures",{method:"POST",headers:{Authorization:`Bearer ${data.session.access_token}`},body:form});
 const payload=await res.json();if(!res.ok)throw Error(payload.error??"Could not create request.");
 const base=(process.env.NEXT_PUBLIC_APP_URL||window.location.origin).replace(/\/$/,"");const url=`${base}/sign/${payload.request.token}`;setCreated(url);setShareTitle(title);setEmailSent(payload.email_sent===true);setEmailStatus(payload.email_sent?"An email invitation has been sent to the signer. You can also share the link manually below.":"Signing link created. You can share the link manually below.");
 }catch(cause){setError(cause instanceof Error?cause.message:"Request failed.");}finally{setBusy(false);setPdfBusy(false);}
 }
 return <div className="fixed inset-0 flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-50"><header className="shrink-0 border-b border-slate-200 bg-white"><div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-5"><Link href="/dashboard" className="text-sm font-semibold text-slate-700 hover:text-indigo-700">← Back to Dashboard</Link><span className="hidden rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 md:inline-flex">✨ AI-Powered Legal &amp; Proposal Studio</span><div className="flex min-w-0 items-center gap-3">{agencyName&&<span title={agencyName} className="max-w-[140px] truncate rounded-full border px-3 py-1.5 text-xs font-semibold sm:max-w-[220px]" style={{color:brandColor,borderColor:brandColor+"33",backgroundColor:brandColor+"0d"}}>{agencyName}</span>}<Logo href="/dashboard"/></div></div></header>
 <main ref={studioScrollRef} className="mx-auto min-h-0 w-full max-w-7xl flex-1 space-y-7 overflow-y-auto overscroll-contain px-6 py-8"><div><p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Document &amp; E-Sign Studio</p><h1 className="mt-2 text-3xl font-extrabold text-slate-950">Send for E-Signature</h1><p className="mt-2 max-w-3xl text-sm text-slate-600">Upload an existing PDF or generate a tailored, legally structured agreement with AI—ready for instant e-signature.</p></div>
   {created&&<div ref={successRef} role="region" aria-label="Signing link confirmation" className="scroll-mt-4 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
 <div className="flex items-center gap-2"><span aria-hidden="true" className="text-xl">✅</span><h2 className="text-xl font-extrabold text-slate-900">Secure signing link created</h2></div>
 <label htmlFor="created-signing-link" className="mt-4 block text-xs font-semibold text-slate-500">Your secure signing link</label>
 <input id="created-signing-link" readOnly value={created} onFocus={e=>e.currentTarget.select()} className="mt-2 w-full rounded-lg border border-gray-200 bg-gray-100 px-3 py-3 font-mono text-xs text-gray-700 outline-none focus:ring-2 focus:ring-violet-300"/>
 <div role="status" className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-700">{emailSent&&<span className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">✓ Email Sent</span>}<span>{emailStatus}</span></div>
 <button type="button" onClick={copyLink} aria-live="polite" className="mt-4 w-full rounded-xl bg-violet-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-violet-700">{copied?"✓ Copied!":"Copy Link"}</button>
 {copyError&&<p role="alert" className="mt-2 text-xs text-rose-700">{copyError}</p>}
 <a href={`https://wa.me/?text=${encodeURIComponent(`Please review and sign ${shareTitle}: ${created}. This link expires after ${expiration} days.`)}`} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg border border-green-600 bg-white px-4 py-2 text-xs font-semibold text-green-700 transition hover:bg-green-50">
 <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-current text-green-600"><path d="M12.04 2a9.9 9.9 0 0 0-8.57 14.86L2 22l5.3-1.39A9.97 9.97 0 1 0 12.04 2Zm0 18.18a8.2 8.2 0 0 1-4.18-1.14l-.3-.18-3.14.82.84-3.06-.2-.32a8.2 8.2 0 1 1 6.98 3.88Zm4.5-6.15c-.25-.13-1.48-.73-1.7-.81-.23-.08-.39-.12-.55.13-.17.25-.64.81-.78.98-.14.16-.28.18-.53.06-.25-.13-1.04-.38-1.98-1.22-.73-.65-1.22-1.45-1.36-1.7-.14-.25-.02-.39.11-.51.11-.11.25-.29.37-.43.13-.14.17-.25.25-.41.08-.17.04-.31-.02-.44-.06-.12-.55-1.32-.75-1.8-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.42.06-.64.31-.22.25-.84.82-.84 2s.86 2.32.98 2.49c.12.16 1.69 2.58 4.09 3.62.57.25 1.02.4 1.37.51.58.18 1.11.15 1.53.09.47-.07 1.48-.6 1.69-1.18.21-.58.21-1.08.15-1.18-.06-.1-.22-.16-.47-.29Z"/></svg>
 Share via WhatsApp</a>
 <a href={created} target="_blank" rel="noopener noreferrer" className="ml-3 inline-flex rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700">Open Signing Link ↗</a>
 <button type="button" onClick={resetRequest} className="mt-4 w-full rounded-xl border border-indigo-200 px-4 py-3 text-sm font-bold text-indigo-700 hover:bg-indigo-50">Create Another Signature Request</button>

 </div>}
 {!ready?<p>Checking your session…</p>:<div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12"><form onSubmit={submit} className="flex h-full min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
 {<fieldset disabled={busy||generating} className="min-w-0 flex-1 space-y-5 border-0 p-0"><h2 className="text-lg font-bold">Document setup</h2>
 <label className="block text-sm font-semibold">Document Title<input required maxLength={160} value={title} onChange={e=>{invalidateDraft();setTitle(e.target.value);if(/\bNDA\b|\bnon[\s-]?disclosure\b/i.test(e.target.value))setDocumentType("NDA (Non-Disclosure)");}} placeholder="Master Service Agreement — Web Redesign" className="mt-2 w-full rounded-xl border border-slate-200 p-3"/></label>
 <label className="block text-sm font-semibold">Signer Full Name<input required value={name} onChange={e=>{invalidateDraft();setName(e.target.value);}} placeholder="Full legal name" className="mt-2 w-full rounded-xl border border-slate-200 p-3"/></label>
 <label className="block text-sm font-semibold">Signer Email<input required type="email" value={email} onChange={e=>{clearSuccess();setEmail(e.target.value);}} placeholder="client@example.com" className="mt-2 w-full rounded-xl border border-slate-200 p-3"/></label>
 <label className="block text-sm font-semibold">Signing Link Expiration<select value={expiration} onChange={e=>{clearSuccess();setExpiration(Number(e.target.value));}} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3">{[7,14,30].map(days=><option key={days} value={days}>{days} days</option>)}</select></label>
 <div role="tablist" aria-label="Document source" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">{([["upload","Upload PDF"],["ai","Draft with AI ✨"]] as const).map(([value,label])=><button type="button" role="tab" aria-selected={mode===value} key={value} onClick={()=>{if(mode!==value){invalidateDraft();removeFile();setMode(value);}}} className={`rounded-lg px-3 py-3 text-sm font-bold ${mode===value?"border border-slate-200 bg-white text-indigo-700 shadow-sm":"text-slate-600"}`}>{label}</button>)}</div>
 {mode==="upload"?<div><p className="mb-2 text-sm font-semibold">PDF document (max 15 MB)</p><div onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={e=>{e.preventDefault();setDragging(false);}} onDrop={onFileDrop} className={`rounded-xl border-2 border-dashed p-5 text-center ${dragging?"border-indigo-500 bg-indigo-50":"border-slate-200 bg-slate-50"}`}><input ref={fileInput} id="signature-pdf" type="file" accept="application/pdf,.pdf" onChange={onFileChange} className="sr-only"/>{file?<div><p className="break-all text-sm font-semibold">📄 {file.name}</p><p className="mt-1 text-xs text-slate-500">{(file.size/1024/1024).toFixed(2)} MB · {pageCount??"—"} pages</p><label htmlFor="signature-pdf" className="mt-3 inline-block cursor-pointer text-sm font-bold text-indigo-700">Replace file</label></div>:<label htmlFor="signature-pdf" className="block cursor-pointer py-6 text-sm font-semibold text-slate-700">↑ Click to upload or drag and drop<p className="mt-2 text-xs font-normal text-slate-500">PDF up to 15 MB</p></label>}</div></div>:<div className="space-y-4"><div><p className="mb-2 text-sm font-semibold">Document type</p><div className="flex flex-wrap gap-2">{["Service Agreement","Project Proposal","NDA (Non-Disclosure)","Statement of Work (SOW)","Retainer Contract"].map(type=><button type="button" key={type} aria-pressed={documentType===type} onClick={()=>{if(type!==documentType){invalidateDraft();setDocumentType(type);}}} className={`rounded-full border px-3 py-2 text-xs font-semibold ${documentType===type?"border-indigo-300 bg-indigo-50 text-indigo-700":"border-slate-200 text-slate-600"}`}>{type}</button>)}</div></div><label className="block text-sm font-semibold">Jurisdiction / Governing Law<select value={law} onChange={e=>{invalidateDraft();setLaw(e.target.value);}} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3">{["India (Indian Contract Act)","United States (Delaware / General)","United Kingdom / EU"].map(value=><option key={value}>{value}</option>)}</select></label><label className="block text-sm font-semibold">Key Scope &amp; Commercials<textarea rows={5} maxLength={6000} value={scope} onChange={e=>{invalidateDraft();setScope(e.target.value);}} placeholder="Build a 5-page Next.js website for ₹85,000, 50% advance, 4-week timeline, 2 revision rounds" className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-sm"/></label><button type="button" disabled={generating||!scope.trim()||!title.trim()||!name.trim()} onClick={()=>void generate()} className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{generating?"✨ Drafting your agreement…":"✨ Generate Document Draft"}</button>{generating&&<div role="status" className="animate-pulse space-y-2"><div className="h-3 w-3/4 rounded bg-slate-200"/><div className="h-3 w-full rounded bg-slate-200"/><div className="h-3 w-5/6 rounded bg-slate-200"/></div>}<p className="text-xs text-slate-500">AI drafts require human and legal review before sending. Governing law selection does not guarantee enforceability.</p></div>}
 {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
 <button disabled={busy||generating||Boolean(created)||!title.trim()||!name.trim()||!email.trim()||!hasDocument} className="w-full rounded-xl bg-indigo-600 px-4 py-3.5 font-bold text-white shadow-sm enabled:hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none">{busy?(pdfBusy?"Preparing PDF…":"Creating…"):"Create Secure Signing Link"}</button><p className="text-xs leading-5 text-slate-500">ESIGN &amp; UETA support · Signing evidence &amp; audit trail · Signed PDF output. Links expire in {expiration} days.</p></fieldset>}

 </form>{<aside className="flex h-full min-w-0 flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-7"><div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-2 pb-4"><div><h2 className="font-bold">Live Document Workspace</h2><p className="text-xs text-slate-500">{mode==="ai"?(fallback?"Editable smart template":"Editable AI draft"):"PDF document preview"}</p></div>{mode==="ai"&&draft&&<div className="flex flex-wrap gap-2">{([["stricter","Make Stricter"],["simplify","Simplify Language"],["payment","Add Payment Terms"],["regenerate","Regenerate"]] as const).map(([value,label])=><button type="button" disabled={generating||busy} key={value} onClick={()=>void generate(value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-indigo-700 disabled:opacity-50">{label}</button>)}</div>}</div>
 {fallback&&mode==="ai"&&<p role="status" className="rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm text-indigo-800">{draft.trim()?"Smart template loaded — customize any clause inline before sending.":""}</p>}
 {mode==="upload"&&previewUrl?<div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white"><iframe title="Selected PDF preview" src={previewUrl+"#toolbar=0&navpanes=0&view=FitH"} className="block min-h-[460px] w-full flex-1 bg-white"/><p className="border-t border-slate-200 p-3 text-xs text-slate-500">{file?.name} · {pageCount??"Unknown"} pages</p></div>:mode==="ai"&&draft?<div className="mx-auto flex min-h-[460px] w-full max-w-[690px] flex-1 flex-col rounded-xl border border-slate-200 bg-white px-7 py-10 shadow-sm sm:px-12"><p className="text-xs font-bold uppercase tracking-widest text-indigo-600">{agencyName}</p><h3 className="mt-4 text-2xl font-bold">{title}</h3><p className="mt-2 text-xs text-slate-500">Prepared for {name} · {new Date().toLocaleDateString()} · {law}</p><textarea aria-label="Edit generated agreement" value={draft} disabled={busy||generating} onChange={e=>{clearSuccess();setDraft(e.target.value);}} rows={34} className="mt-8 min-h-[460px] w-full flex-1 resize-y border-0 bg-white text-sm leading-7 text-slate-800 outline-none focus:ring-2 focus:ring-indigo-100"/><p className="mt-4 border-t pt-4 text-xs text-slate-500">Review and edit all clauses before creating the signing link.</p></div>:<div className="min-h-[460px] flex-1 rounded-2xl border border-dashed border-slate-200 bg-white p-7"><p className="text-sm font-semibold text-slate-700">Quick-start templates</p><div className="mt-4 grid gap-3 sm:grid-cols-3">{[["1-Click Agency MSA","Service Agreement"],["Standard Mutual NDA","NDA (Non-Disclosure)"],["Website Design SOW","Statement of Work (SOW)"]].map(([label,type])=><button type="button" key={label} disabled={busy||generating} onClick={()=>{invalidateDraft();removeFile();setMode("ai");setDocumentType(type);setTitle(label);}} className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-left text-sm font-bold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50">📄<span className="mt-3 block">{label}</span><span className="mt-2 block text-xs font-normal text-slate-500">Customize with AI →</span></button>)}</div><p className="mt-7 text-xs text-slate-500">Electronic signing · Document audit evidence · Signed PDF</p></div>}</aside>}</div>}</main><SiteFooter compact /></div>;
}
