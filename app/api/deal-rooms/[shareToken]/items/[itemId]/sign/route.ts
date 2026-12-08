import {dealVerified} from "@/lib/deal-otp";
import {randomUUID,createHash} from "node:crypto";
import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {admin,BUCKET,publicDeal,jsonError,urlFor} from "@/lib/deal-room";
export const runtime="nodejs";
type C={params:Promise<{shareToken:string;itemId:string}>};
export async function POST(request:Request,{params}:C){
 const {shareToken,itemId}=await params;const deal=await publicDeal(shareToken);
 if(!deal)return jsonError("Link expired or revoked.",404);
 if(!await dealVerified(request,deal.id))return jsonError("Verify your email before continuing.",403);
 if(Number(request.headers.get("content-length")||0)>500_000)return jsonError("Signature too large.",413);
 let body:{signatureImage?:unknown;consent?:unknown};
 try{body=await request.json();}catch{return jsonError("Invalid request.",400);}
 if(body.consent!==true||typeof body.signatureImage!=="string"||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(body.signatureImage)||body.signatureImage.length>350_000)return jsonError("Valid PNG signature and consent required.",400);
 const png=Buffer.from(body.signatureImage.split(",")[1],"base64");
 if(png.length<40||png.length>250_000||png.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")return jsonError("Invalid PNG.",415);
 const {data:item}=await admin().from("deal_items").select("*").eq("id",itemId).eq("deal_id",deal.id).eq("type","contract").maybeSingle();
 if(!item||!item.pdf_url)return jsonError("Contract unavailable.",404);
 if(item.status==="signed"||item.signed_pdf_url)return jsonError("Contract already signed.",409);
 const {data:source,error:sourceError}=await admin().storage.from(BUCKET).download(item.pdf_url);
 if(sourceError||!source)return jsonError("Contract PDF unavailable.",503);
 const original=Buffer.from(await source.arrayBuffer());
 let signed:Uint8Array;
 try{
  const pdf=await PDFDocument.load(original);
  const image=await pdf.embedPng(png);
  // Preserve every original page, including its footer and page numbering.
  const page=pdf.addPage([595,842]);
  const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const blue=rgb(.145,.388,.922),ink=rgb(.12,.16,.25),muted=rgb(.35,.4,.48);
  const clean=(s:string)=>s.replace(/[—–]/g,"-").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7e]/g,"?");
  let y=680;
  function field(label:string,value:string){page.drawText(label,{x:44,y,font:bold,size:10,color:muted});y-=19;let line="";for(const word of clean(value).split(/\s+/)){for(const ch of (line?" ":"")+word){if(font.widthOfTextAtSize(line+ch,11)>507){page.drawText(line,{x:44,y,font,size:11,color:ink});y-=15;line="";}line+=ch;}}if(line){page.drawText(line,{x:44,y,font,size:11,color:ink});y-=15;}y-=18;}
  page.drawRectangle({x:0,y:832,width:595,height:10,color:blue});
  page.drawText("SignDealDocs",{x:44,y:785,font:bold,size:20,color:blue});
  page.drawText("Electronic Signature Record",{x:44,y:745,font:bold,size:24,color:ink});
  page.drawText("Supplement to the original agreement",{x:44,y:720,font,size:11,color:muted});
  field("Document",String(item.title||"Service Agreement").slice(0,250));
  field("Signed by",String(deal.client_name).slice(0,250));
  field("Email",String(deal.client_email).slice(0,250));
  field("Signed at (UTC)",new Date().toISOString());
  field("Verification","Email OTP verified; electronic signing consent recorded.");
  const boxY=Math.max(100,y-112);
  page.drawRectangle({x:44,y:boxY,width:507,height:105,color:rgb(.97,.98,.99),borderColor:rgb(.85,.88,.92),borderWidth:1});
  const scale=Math.min(220/image.width,70/image.height);
  page.drawImage(image,{x:60,y:boxY+22,width:image.width*scale,height:image.height*scale});
  page.drawText("Client electronic signature",{x:60,y:boxY+8,font,size:9,color:muted});
  page.drawLine({start:{x:44,y:52},end:{x:551,y:52},color:rgb(.85,.88,.92),thickness:.7});
  page.drawText("Signature record | Original document pages preserved",{x:44,y:34,font,size:9,color:muted});
  pdf.setSubject("Electronically signed via SignDealDocs Deal Room");
  signed=await pdf.save();
 }catch{return jsonError("Could not process contract or signature.",415);}
 const path=`rooms/${deal.user_id}/${deal.id}/signed-${item.id}-${randomUUID()}.pdf`;
 const {error:uploadError}=await admin().storage.from(BUCKET).upload(path,signed,{contentType:"application/pdf",upsert:false});
 if(uploadError)return jsonError("Could not save signed PDF.",503);
 const signaturePath=path.replace(/\.pdf$/,".png");
 const {error:signatureError}=await admin().storage.from(BUCKET).upload(signaturePath,png,{contentType:"image/png",upsert:false});
 if(signatureError){await admin().storage.from(BUCKET).remove([path]);return jsonError("Could not save signature evidence.",503);}
 const {data:updated,error}=await admin().from("deal_items").update({signed_pdf_url:path,signature_image_path:signaturePath,status:"signed",original_sha256:createHash("sha256").update(original).digest("hex"),signed_sha256:createHash("sha256").update(signed).digest("hex"),signature_sha256:createHash("sha256").update(png).digest("hex")}).eq("id",item.id).eq("deal_id",deal.id).eq("status","pending").is("signed_pdf_url",null).select("id").maybeSingle();
 if(error||!updated){await admin().storage.from(BUCKET).remove([path,signaturePath]);return jsonError("Contract state changed. Refresh.",409);}
 await admin().from("deals").update({status:"signed",signed_at:new Date().toISOString()}).eq("id",deal.id).eq("status","sent");
 const {data:audit}=await admin().from("audit_log").insert({deal_id:deal.id,action:"signed",actor_email:deal.client_email,evidence:{consent:true,email_verified:true,item_id:item.id,original_sha256:createHash("sha256").update(original).digest("hex"),signed_sha256:createHash("sha256").update(signed).digest("hex"),signature_sha256:createHash("sha256").update(png).digest("hex")}}).select("id").maybeSingle();
 return Response.json({ok:true,signedPdfUrl:await urlFor(path),auditId:audit?.id??null,originalSha256:createHash("sha256").update(original).digest("hex")});
}
