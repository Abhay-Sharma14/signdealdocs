import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {admin,publicDeal,owner,jsonError} from "@/lib/deal-room";
import {dealVerified} from "@/lib/deal-otp";
export const runtime="nodejs";
export async function GET(request:Request,{params}:{params:Promise<{shareToken:string}>}){
 try{
 const deal=await publicDeal((await params).shareToken);
 if(!deal)return jsonError("Deal unavailable.",404);
 const user=await owner(request);
 if(user?.id!==deal.user_id&&!await dealVerified(request,deal.id))return jsonError("Verify your email before downloading.",403);
 const [{data:events,error},{data:items,error:itemError}]=await Promise.all([admin().from("audit_log").select("*").eq("deal_id",deal.id).order("created_at").order("id").limit(501),admin().from("deal_items").select("*").eq("deal_id",deal.id)]);
 if(error||itemError){const failure=error||itemError;console.error("Audit certificate query failed",{code:failure?.code,message:failure?.message});return jsonError(failure?.code==="42703"||failure?.code==="PGRST204"?"Audit certificate database migration required: apply 202612070003 and 202612070004.":"Audit evidence unavailable.",503);}
 if((events||[]).length>500)return jsonError("Audit report exceeds current export limit.",409);
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 let page=pdf.addPage([595,842]),y=790;
 const safe=(s:unknown)=>String(s??"Not recorded").replace(/[—–]/g,"-").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7e]/g,"?");
 function line(s:unknown,strong=false){const f=strong?bold:font;let rest=safe(s).trim();while(rest.length){let n=rest.length;while(n>1&&f.widthOfTextAtSize(rest.slice(0,n),10)>505)n--;if(n<rest.length){const boundary=rest.lastIndexOf(" ",n);if(boundary>0)n=boundary;}if(y<55){page=pdf.addPage([595,842]);y=790;}page.drawText(rest.slice(0,n),{x:45,y,size:10,font:f,color:rgb(.12,.18,.28)});rest=rest.slice(n).trimStart();y-=15;}y-=4;}
 function timestamp(value:string){const format=(timeZone:string)=>new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone}).format(new Date(value));return format("Asia/Kolkata")+" IST | "+format("UTC")+" UTC";}

 line("SignDealDocs | Audit Certificate",true);line("Deal ID: "+deal.id);line("Project: "+deal.project_title);line("Agency: "+deal.brand_name);line("Client: "+deal.client_name);line("Generated: "+timestamp(new Date().toISOString()));line("Current expected deposit: "+deal.currency+" "+(Number(deal.amount)*Number(deal.deposit_percent??50)/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}));line("Current payment reference: "+(deal.payment_reference||"Not recorded"));line("Document fingerprints",true);
 for(const i of (items||[]).filter(i=>i.type==="proposal"||i.type==="contract")){line(i.title,true);line("Original SHA-256: "+(i.original_sha256||"Not recorded"));line("Signed SHA-256: "+(i.signed_sha256||"Not recorded"));line("Signature SHA-256: "+(i.signature_sha256||"Not recorded"));}
 line("Recorded event history ("+(events||[]).length+" events)",true);
 for(const e of events||[]){line(e.action+" | "+e.id,true);line(timestamp(e.created_at));if(e.action==="signed"){line("Consent: "+(e.evidence?.consent===true?"Recorded":"Not recorded"));line("Email verification: "+(e.evidence?.email_verified===true?"Recorded":"Not recorded"));}line("Chain sequence: "+(e.chain_seq??"Historical / unchained"));if(e.event_hash){line("Event SHA-256: "+e.event_hash);line("Previous SHA-256: "+(e.previous_hash||"Genesis"));}}
 line("This report records stored evidence. It does not independently verify bank payment, legal identity, document integrity or audit chain integrity. Historical events may be unchained.",true);
 const bytes=await pdf.save();return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=SignDealDocs-Audit-Certificate.pdf","Cache-Control":"no-store, private"}});
 }catch(error){console.error("Audit certificate generation failed",error instanceof Error?error.message:"Unknown error");return jsonError("Audit certificate generation failed. Check server logs.",500);}
}
