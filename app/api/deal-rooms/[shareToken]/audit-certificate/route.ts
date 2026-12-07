import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {admin,publicDeal,owner,jsonError} from "@/lib/deal-room";
import {dealVerified} from "@/lib/deal-otp";
export const runtime="nodejs";
export async function POST(request:Request,{params}:{params:Promise<{shareToken:string}>}){
 try{
 const deal=await publicDeal((await params).shareToken);
 if(!deal)return jsonError("Deal unavailable.",404);
 const user=await owner(request);
 if(user?.id!==deal.user_id&&!await dealVerified(request,deal.id))return jsonError("Verify your email before downloading.",403);
 const [{data:events,error},{data:items,error:itemError}]=await Promise.all([admin().from("audit_log").select("*").eq("deal_id",deal.id).order("created_at").order("id").limit(501),admin().from("deal_items").select("*").eq("deal_id",deal.id)]);
 if(error||itemError){const failure=error||itemError;console.error("Audit certificate query failed",{code:failure?.code,message:failure?.message});return jsonError(failure?.code==="42703"||failure?.code==="PGRST204"?"Audit certificate database migration required: apply 202612070003 and 202612070004.":"Audit evidence unavailable.",503);}
 if((events||[]).length>500)return jsonError("Audit report exceeds current export limit.",409);
 const snapshot=await request.json().catch(()=>null);
 if(!Array.isArray(snapshot?.eventIds)||snapshot.eventIds.length!==(events||[]).length||snapshot.eventIds.some((id:unknown,index:number)=>id!==(events||[])[index]?.id))return jsonError("Audit history has changed. Refresh the workspace and download again.",409);
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold),mono=await pdf.embedFont(StandardFonts.Courier);
 const blue=rgb(.145,.388,.922),ink=rgb(.10,.16,.25),muted=rgb(.32,.39,.48),border=rgb(.86,.89,.93),light=rgb(.96,.97,.99),green=rgb(.04,.42,.27);
 const W=595,H=842,M=32,C=531;
 let page=pdf.addPage([W,H]),y=H-M;
 const safe=(s:unknown)=>String(s??"Not recorded").replace(/[—–]/g,"-").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7e]/g,"?").replace(/\s+/g," ").trim();
 function wrap(s:unknown,width:number,size:number,f=font){let rest=safe(s),out:string[]=[];while(rest){let n=rest.length;while(n>1&&f.widthOfTextAtSize(rest.slice(0,n),size)>width)n--;if(n<rest.length){const space=rest.lastIndexOf(" ",n);if(space>0)n=space;}out.push(rest.slice(0,n));rest=rest.slice(n).trimStart();}return out.length?out:[""];}
 function text(s:string,x:number,top:number,size=9,f=font,color=ink){page.drawText(safe(s),{x,y:top-size,size,font:f,color});}
 function rect(x:number,top:number,w:number,h:number,fill=light){page.drawRectangle({x,y:top-h,width:w,height:h,color:fill,borderColor:border,borderWidth:.6});}
 function stamps(value:string){return ["Asia/Kolkata","UTC"].map((timeZone,i)=>new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone}).format(new Date(value))+(i?" UTC":" IST"));}
 const disclaimer="This certificate records stored platform evidence. It does not independently verify bank payment settlement, statutory legal identity, or external audit chain certification. Historical events prior to hash-chaining are marked accordingly.";
 function footer(){page.drawLine({start:{x:M,y:60},end:{x:W-M,y:60},color:border,thickness:.7});wrap(disclaimer,C,7.5).forEach((s,i)=>text(s,M,54-i*10,7.5,font,muted));text("SignDealDocs | Platform evidence",M,20,7,font,muted);text("Page "+pdf.getPageCount(),W-M-42,20,7,font,muted);}
 function next(){footer();page=pdf.addPage([W,H]);y=H-M;text("SignDealDocs | Audit Certificate (continued)",M,y,12,bold,blue);y-=24;}
 function ensure(h:number){if(y-h<70)next();}
 function section(s:string){ensure(26);text(s,M,y,11,bold,ink);y-=19;}
 type Cell={lines:string[];size?:number;kind?:"bold"|"mono";color?:typeof ink};
 function row(cells:Cell[],widths:number[],head=false){const h=Math.max(25,...cells.map(c=>c.lines.length*((c.size??8)+3)+10));ensure(h);let x=M;cells.forEach((c,i)=>{rect(x,y,widths[i],h,head?light:rgb(1,1,1));c.lines.forEach((s,j)=>text(s,x+6,y-5-j*((c.size??8)+3),c.size??8,c.kind==="mono"?mono:c.kind==="bold"||head?bold:font,c.color??ink));x+=widths[i];});y-=h;}
 const cell=(s:unknown,w:number,size=8,kind?:Cell["kind"],color?:typeof ink):Cell=>({lines:wrap(s,w-12,size,kind==="mono"?mono:kind==="bold"?bold:font),size,kind,color});
 const all=events||[],docs=(items||[]).filter(i=>i.type==="proposal"||i.type==="contract");
 const hashValid=(h:unknown)=>typeof h==="string"&&/^[a-f0-9]{64}$/i.test(h);
 const short=(h:string)=>h.slice(0,12)+"..."+h.slice(-6);
 page.drawRectangle({x:M,y:y-4,width:C,height:4,color:blue});y-=13;
 text("SignDealDocs",M,y,22,bold,blue);text("RECORDED EVIDENCE",W-M-112,y-3,9,bold,green);y-=29;
 text("AUDIT CERTIFICATE | PLATFORM AUDIT RECORD",M,y,10,bold,muted);y-=17;
 text("Deal ID: "+deal.id,M,y,8,mono);y-=12;text("Certificate Reference: SDD-CERT-"+String(deal.id).slice(0,8),M,y,9,bold);y-=13;
 text("Generated: "+stamps(new Date().toISOString()).join(" | "),M,y,8,font,muted);y-=20;
 const deposit=(Number(deal.amount)*Number(deal.deposit_percent??50)/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
 const summaries=[["Project",deal.project_title],["Prepared By (Agency)",deal.brand_name||"Your Agency"],["Recipient (Client)",deal.client_name],["Financial & Settlement Summary","Expected Deposit: "+deal.currency+" "+deposit+" ("+(deal.deposit_percent??50)+"%) | Payment Reference (UTR): "+(deal.payment_reference||"Not recorded")]];
 for(let j=0;j<4;j+=2){const w=C/2,lines=summaries.slice(j,j+2).map(s=>wrap(s[1],w-16,9));const h=Math.max(48,...lines.map(l=>l.length*12+23));ensure(h);for(let k=0;k<2;k++){const x=M+k*w;rect(x,y,w,h);text(String(summaries[j+k][0]),x+8,y-6,8,bold,muted);lines[k].forEach((s,i)=>text(s,x+8,y-20-i*12,9));}y-=h;}
 y-=14;section("Document Integrity & Verification Status");
 const dw=[142,115,274];row(["Document / Milestone","Status","Cryptographic Fingerprint (SHA-256)"].map((s,i)=>cell(s,dw[i],8,"bold")),dw,true);
 for(const i of docs){const signed=i.status==="signed"&&!!i.signed_pdf_url;const status=signed?"Executed":i.status==="viewed"?"Reviewed":"Available";const hashes=[["Signed",i.signed_sha256],["Original",i.original_sha256],["Signature",i.signature_sha256]].filter(h=>hashValid(h[1]));row([cell(i.title,dw[0],9,"bold"),cell(status,dw[1],8,"bold",signed?green:muted),{lines:hashes.length?hashes.flatMap(h=>wrap(h[0]+": "+h[1],dw[2]-12,6.4,mono)):["No fingerprint captured"],size:6.4,kind:"mono"}],dw);}
 const paid=!!deal.paid_at||deal.status==="paid";const agencyPaid=paid&&["manual_upi","payment_link"].includes(deal.payment_method);
 row([cell("Initial Deposit Settlement",dw[0],9,"bold"),cell(agencyPaid?"Agency Confirmed":paid?"Payment recorded":deal.payment_notified_at?"Under review":"Pending",dw[1],8,"bold",paid?green:muted),cell(agencyPaid?"Not applicable (agency-confirmed)":"Not applicable (payment milestone)",dw[2])],dw);
 y-=14;section("Chronological Event Ledger ("+all.length+" events)");
 const ew=[139,136,132,124];const headings=()=>row(["Event & Event ID","Actor / Verification Details","Timestamp (IST & UTC)","Chain Integrity"].map((s,i)=>cell(s,ew[i],8,"bold")),ew,true);headings();
 const names:Record<string,string>={created:"Deal Room Created",viewed:"Document Viewed",signed:"Service Agreement Signed",payment_notified:"Deposit Payment Notified",paid:"Deposit Confirmed",email_verified:"Client Email Verified",uploaded:"Brand Assets Uploaded",payment_settings_updated:"Payment Settings Updated"};
 for(const e of all){const actor=e.action==="created"||e.action==="payment_settings_updated"?deal.brand_name:e.action==="paid"?(agencyPaid?deal.brand_name:"Payment confirmation recorded"):["signed","email_verified","payment_notified","uploaded","viewed"].includes(e.action)?deal.client_name:"Actor not recorded";const details=e.action==="signed"?[e.evidence?.consent===true?"Consent recorded":"Signature recorded",e.evidence?.email_verified===true?"Email verified":""].filter(Boolean).join(" | "):e.action==="email_verified"?"Email OTP verified":e.action==="paid"?(agencyPaid?"Agency confirmation":"Payment recorded"):e.action==="payment_notified"?"Payment report recorded":"Event recorded";
 const chain=e.chain_seq!=null&&hashValid(e.event_hash)?["Sequence: "+e.chain_seq,"Event: "+short(e.event_hash),"Prev: "+(hashValid(e.previous_hash)?short(e.previous_hash):e.chain_seq===1?"Genesis":"Unavailable")]:["Historical record"];
 const cells:Cell[]=[{lines:[...wrap(names[e.action]||String(e.action).replace(/_/g," "),ew[0]-12,8,bold),...wrap(e.id,ew[0]-12,8)],size:8},{lines:wrap(String(actor||"Not recorded")+" | "+details,ew[1]-12,8),size:8},{lines:stamps(e.created_at).flatMap(s=>wrap(s,ew[2]-12,7.5)),size:7.5},{lines:chain.flatMap(s=>wrap(s,ew[3]-12,7,mono)),size:7,kind:"mono"}];
 const h=Math.max(25,...cells.map(c=>c.lines.length*((c.size??8)+3)+10));if(y-h<70){next();section("Chronological Event Ledger (continued)");headings();}row(cells,ew);}
 footer();
 const bytes=await pdf.save();return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=SignDealDocs-Audit-Certificate.pdf","Cache-Control":"no-store, private"}});
 }catch(error){console.error("Audit certificate generation failed",error instanceof Error?error.message:"Unknown error");return jsonError("Audit certificate generation failed. Check server logs.",500);}
}
