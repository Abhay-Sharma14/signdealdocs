import { createHash, createHmac, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { ensureSignedPdf } from "@/lib/signed-pdf";
import { PDFDocument } from "pdf-lib";
export const runtime="nodejs";
const bucket="deal-vault";
type Context={params:Promise<{token:string}>};
async function find(token:string){
 if(!/^(?:[A-Za-z0-9]{16}|[a-f0-9]{64})$/.test(token))return null;
 const {data}=await getSupabaseAdmin().from("signature_requests").select("*").eq("token",token).maybeSingle();
 if(!data||data.revoked_at||new Date(data.expires_at).getTime()<=Date.now())return null;
 return data;
}
export async function GET(_request:Request,{params}:Context){
 const {token}=await params;
 const row=await find(token);
 if(!row)return NextResponse.json({error:"This signature link is unavailable or expired."},{status:404});
 const storage=getSupabaseAdmin().storage.from(bucket);
 const {data:pdf}=await storage.createSignedUrl(row.document_path,300);
 let pages:{width:number;height:number}[]=[];
 if(!row.signed_at){const source=await storage.download(row.document_path);if(!source.error&&source.data){try{const doc=await PDFDocument.load(await source.data.arrayBuffer());pages=doc.getPages().map(p=>({width:p.getWidth(),height:p.getHeight()}));}catch{}}}
 const {data:signature}=row.signature_path?await storage.createSignedUrl(row.signature_path,300):{data:null};
 const {data:branding}=await getSupabaseAdmin().from("agency_settings").select("agency_name,logo_url,brand_color").eq("owner_id",row.owner_id).maybeSingle();
 const {data:evidence}=row.signed_at?await getSupabaseAdmin().from("signature_events").select("document_sha256").eq("signature_request_id",row.id).eq("event_type","signed").limit(1).maybeSingle():{data:null};
 return NextResponse.json({signer_email:row.signed_at?row.signer_email:null,certificate_id:row.signed_at?"SDD-"+row.id:null,document_sha256:evidence?.document_sha256||null,agency_name:branding?.agency_name||"Your Agency",agency_logo:branding?.logo_url||null,brand_color:branding?.brand_color||"#4f46e5",title:row.title,signer_name:row.signer_name,original_name:row.original_name,pdf_url:pdf?.signedUrl??null,signature_url:signature?.signedUrl??null,signed_at:row.signed_at,pages},{headers:{"Cache-Control":"no-store, private","Referrer-Policy":"no-referrer"}});
}
export async function POST(request:Request,{params}:Context){
 const {token}=await params;
 const row=await find(token);
 if(!row)return NextResponse.json({error:"Link unavailable."},{status:404});
 if(row.signed_at)return NextResponse.json({error:"Already signed."},{status:409});
 const length=Number(request.headers.get("content-length")??"0");
 if(length>600_000)return NextResponse.json({error:"Signature too large."},{status:413});
 let form:FormData;
 try{form=await request.formData();}catch{return NextResponse.json({error:"Invalid signature."},{status:400});}
 const name=String(form.get("name")??"").trim();
 const consent=form.get("consent")==="yes";
 const file=form.get("signature");
 if(name.toLocaleLowerCase()!==String(row.signer_name).trim().toLocaleLowerCase()||!consent||!(file instanceof File)||file.size<40||file.size>250_000||file.type!=="image/png")
 return NextResponse.json({error:"Confirm signer name, consent and drawn signature."},{status:400});
 const bytes=Buffer.from(await file.arrayBuffer());
 if(!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return NextResponse.json({error:"Invalid PNG signature."},{status:415});
 try{const probe=await PDFDocument.create();await probe.embedPng(bytes);}catch{return NextResponse.json({error:"Signature PNG could not be decoded."},{status:415});}
 const path=`signatures/${row.owner_id}/${randomUUID()}-signed.png`;
 const storage=getSupabaseAdmin().storage.from(bucket);
 const {error:uploadError}=await storage.upload(path,bytes,{contentType:"image/png",upsert:false});
 if(uploadError)return NextResponse.json({error:"Could not store signature."},{status:500});
 const signedAt=new Date().toISOString();
 const {data,error}=await getSupabaseAdmin().from("signature_requests").update({signature_path:path,signed_at:signedAt,consent_text:"I reviewed the document and agree to sign electronically."}).eq("id",row.id).is("signed_at",null).is("revoked_at",null).gt("expires_at",signedAt).select("id").maybeSingle();
 if(error||!data){
  await storage.remove([path]);
  if(error){
   console.error("Signature finalization database update failed",{code:error.code,message:error.message,details:error.details,hint:error.hint,requestId:row.id});
   return NextResponse.json({error:"Unable to save the signature due to a server configuration error. Please contact support.",code:"SIGNATURE_SAVE_FAILED"},{status:500});
  }
  console.warn("Signature finalization rejected by conditional update",{requestId:row.id});
  return NextResponse.json({error:"This signing request was already completed, revoked, or expired. Refresh to see its latest status.",code:"SIGNATURE_REQUEST_CHANGED"},{status:409});
 }
 const {data:original,error:downloadError}=await storage.download(row.document_path);
 const documentHash=!downloadError&&original?createHash("sha256").update(Buffer.from(await original.arrayBuffer())).digest("hex"):"";
 const signatureHash=createHash("sha256").update(bytes).digest("hex");
 const agent=request.headers.get("user-agent")?.slice(0,500)??null;
 const ip=request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()??"";
 const auditSecret=process.env.AUDIT_HASH_SECRET;
 const ipHash=ip&&auditSecret?createHmac("sha256",auditSecret).update(ip).digest("hex"):null;
 let evidenceSaved=false;
 if(documentHash){
  const {error:auditError}=await getSupabaseAdmin().from("signature_events").insert({
   signature_request_id:row.id,event_type:"signed",signer_name:name,
   consent_text:"I reviewed the document and agree to sign electronically.",
   document_sha256:documentHash,signature_sha256:signatureHash,user_agent:agent,ip_sha256:ipHash
  });
  evidenceSaved=!auditError;
 }
 let pdfReady=false;
 let completedPdf:Buffer|null=null;
 try {const result=await ensureSignedPdf({...row,signature_page:null,signature_x:null,signature_y:null,signature_width:null,signature_height:null,signature_path:path,signed_at:signedAt});completedPdf=result.bytes;pdfReady=true;const {error:recordError}=await getSupabaseAdmin().from("signature_requests").update({completed_pdf_path:result.path}).eq("id",row.id);if(recordError)console.error("Could not record completed PDF path",recordError);}catch(error){console.error("Completed PDF generation failed",error);}
 let clientEmailSent=false,agencyEmailSent=false;
 const apiKey=process.env.RESEND_API_KEY?.trim();
 if(apiKey&&completedPdf){
  const configuredUrl=process.env.NEXT_PUBLIC_APP_URL?.trim();
  let downloadUrl="";
  try{const base=new URL(configuredUrl||"");if(base.protocol==="https:"&&!["localhost","127.0.0.1","[::1]"].includes(base.hostname)&&!base.username&&!base.password)downloadUrl=new URL("/api/signatures/"+encodeURIComponent(token)+"/download",base).href;}catch{}
  if(!downloadUrl)console.warn("Signed PDF email: configure a public HTTPS NEXT_PUBLIC_APP_URL; attachment will remain available.");
  const db=getSupabaseAdmin();
  const [branding,owner]=await Promise.all([
   db.from("agency_settings").select("agency_name").eq("owner_id",row.owner_id).maybeSingle().then(result=>result.data,()=>null),
   db.auth.admin.getUserById(row.owner_id).then(result=>result.data.user,()=>null)
  ]);
  const agencyName=String(branding?.agency_name||"Your Agency").trim()||"Your Agency";
  const ownerEmail=owner?.email;
  const senderName=agencyName.replace(/[<>\r\n"]/g," ").slice(0,100);
  const from=senderName+" via SignDealDocs <noreply@signdealdocs.com>";
  const escape=(value:string)=>value.replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch));
  const signedLabel=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit",timeZone:"Asia/Kolkata"}).format(new Date(signedAt))+" IST";
  const verificationId="SDD-"+row.id;
  const filename=(String(row.title).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,100).replace(/-+$/g,"")||"document")+"-signed.pdf";
  const metadata=[["Document Title",String(row.title)],["Signed By",String(row.signer_name)+" — "+String(row.signer_email)],["Signed At",signedLabel],["Verification ID",verificationId]];
  const attachment=completedPdf.toString("base64");
  const send=async(to:string,subject:string,message:string)=>{
   const details=metadata.map(([label,value])=>'<tr><td style="padding:10px 0;border-bottom:1px solid #e2e8f0"><div style="font-size:12px;color:#64748b;font-weight:bold">'+escape(label)+'</div><div style="margin-top:4px;font-size:14px;color:#0f172a;overflow-wrap:anywhere;word-break:break-word">'+escape(value)+'</div></td></tr>').join("");
   const button=downloadUrl?'<table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0"><tr><td bgcolor="#4f46e5" style="border-radius:8px"><a href="'+escape(downloadUrl)+'" style="display:inline-block;padding:14px 24px;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;border-radius:8px">Download Signed PDF</a></td></tr></table>':"";
   const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f1f5f9"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:560px;border:1px solid #e2e8f0;border-radius:16px"><tr><td style="padding:28px 24px"><div style="font-size:20px;font-weight:bold;color:#0f172a">'+escape(agencyName)+'</div><div style="margin:16px 0"><span style="display:inline-block;background:#ecfdf5;color:#047857;padding:7px 12px;border-radius:20px;font-size:12px;font-weight:bold">✓ Document Signed</span></div><h1 style="font-size:24px;line-height:1.3;margin:0 0 12px">Your signed document is ready</h1><p style="font-size:14px;line-height:1.6;color:#475569;margin:0 0 16px">'+escape(message)+'</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f8fafc" style="border-radius:10px"><tr><td style="padding:8px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">'+details+'</table></td></tr></table>'+button+'<p style="font-size:13px;line-height:1.6;color:#475569">A signed PDF is attached to this email. Download and retain a copy for your records. The secure signing link expires automatically.</p><div style="border-top:1px solid #e2e8f0;padding-top:16px;margin-top:24px;font-size:12px;color:#64748b">Powered securely by SignDealDocs</div></td></tr></table></td></tr></table></body></html>';
   const text=[agencyName,"Document Signed",message,...metadata.map(([label,value])=>label+": "+value),"A signed PDF is attached. Retain a copy for your records.","Powered securely by SignDealDocs"].join("\n\n");
   try{
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({from,to:[to],subject,text,html,...(ownerEmail?{reply_to:ownerEmail}:{}),attachments:[{filename,content:attachment}]}),signal:AbortSignal.timeout(15000)});
    if(!response.ok)console.error("Signed PDF notification failed",{status:response.status});
    return response.ok;
   }catch(err){console.error("Signed PDF notification error",err);return false;}
  };
  const notifications=await Promise.all([
   row.signer_email?send(row.signer_email,"Your signed document: "+row.title,"Your electronic signature has been recorded successfully. Your completed document is ready."):Promise.resolve(false),
   ownerEmail?send(ownerEmail,"Document signed: "+row.title,row.signer_name+" has signed your document. The completed PDF is ready for your records."):Promise.resolve(false)
  ]);
  [clientEmailSent,agencyEmailSent]=notifications;
 }
 return NextResponse.json({signer_email:row.signer_email,certificate_id:"SDD-"+row.id,document_sha256:evidenceSaved?documentHash:null,signed_at:signedAt,evidence_saved:evidenceSaved,pdf_ready:pdfReady,client_email_sent:clientEmailSent,agency_email_sent:agencyEmailSent},{headers:{"Cache-Control":"no-store"}});
}
