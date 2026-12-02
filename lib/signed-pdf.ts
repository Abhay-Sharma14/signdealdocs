import {certificateId,signatureTimestamp,signatureLegalText} from "@/lib/signature-metadata";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

const bucket = "deal-vault";
export type SignatureRecord = {
 id: string; owner_id: string; document_path: string; signature_path: string | null;
 signer_name: string; signer_email?: string | null; agency_name?: string | null; title: string; signed_at: string | null; original_name: string;
 signature_page?: number | null; signature_x?: number | null; signature_y?: number | null; signature_width?: number | null; signature_height?: number | null;
};
export function signedPdfPath(row: SignatureRecord) {
 return `signatures/${row.owner_id}/${row.id}-completed.pdf`;
}
const digest = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

export async function createSignedPdf(original: Uint8Array, signature: Uint8Array, row: SignatureRecord, signedAt: string) {
 const pdf = await PDFDocument.load(original, { updateMetadata: false });
 const image = await pdf.embedPng(signature);
 const positioned = Number.isInteger(row.signature_page) && (row.signature_page ?? 0)>0;
 
 if(positioned){
  const page=pdf.getPage((row.signature_page as number)-1);
  const x=row.signature_x??0,y=row.signature_y??0,w=row.signature_width??150,h=row.signature_height??50;
  if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||x<0||y<0||x+w>page.getWidth()||y+h>page.getHeight())throw Error("Invalid signature placement.");
  page.drawImage(image,{x,y,width:w,height:h});
  pdf.setSubject("Electronic signature embedded in PDF by SignDealDocs");
 }
 const page=pdf.addPage([595.28,841.89]);
 const font = await pdf.embedFont(StandardFonts.Helvetica);
 const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
 const ink = rgb(0.11, 0.16, 0.28);
 const safe=(value:string)=>value.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7e\u2022]/g,"?");
 const wrap=(value:string,size:number,width:number)=>{const lines:string[]=[];let line="";for(const ch of safe(value)){if(font.widthOfTextAtSize(line+ch,size)>width&&line){lines.push(line.trim());line="";}line+=ch;}if(line)lines.push(line.trim());return lines;};
 let y=765;
 const write=(value:string,size=11,heavy=false)=>{for(const line of wrap(value,size,490)){page.drawText(line,{x:52,y,size,font:heavy?bold:font,color:ink});y-=size+5;}};
 page.drawText("ELECTRONIC SIGNATURE RECORD",{x:52,y,size:20,font:bold,color:ink});y-=32;
 write("This page is appended to the document reviewed by the signer.",10);y-=12;
 write("Certificate ID: "+certificateId(row.id));write("Document: "+row.title);write("Issued by: "+(row.agency_name||"Your Agency"));write("Signer: "+row.signer_name+(row.signer_email?" ("+row.signer_email+")":""));write("Signed at: "+signatureTimestamp(signedAt));y-=12;
 const caption=wrap("Electronically signed by "+row.signer_name+" • Verified via SignDealDocs",9,464);
 const boxHeight=145+caption.length*12;const bottom=y-boxHeight;
 page.drawRectangle({x:52,y:bottom,width:490,height:boxHeight,borderColor:rgb(.75,.8,.87),borderWidth:1});
 page.drawText("SIGNATURE",{x:65,y:y-20,size:10,font:bold,color:ink});
 const fit=image.scale(Math.min(1,440/image.width,100/image.height));
 page.drawImage(image,{x:65,y:bottom+12+caption.length*12,width:fit.width,height:fit.height});
 caption.forEach((line,i)=>page.drawText(line,{x:65,y:bottom+8+(caption.length-1-i)*12,size:9,font,color:rgb(.35,.4,.48)}));
 y=bottom-24;
 write("Original PDF SHA-256: "+digest(original),9);write("Signature PNG SHA-256: "+digest(signature),9);y-=10;
 write("HOW TO VERIFY",10,true);write("Compare the original PDF hash with the original file and the signature image hash with the captured PNG.",9);y-=10;
 write(signatureLegalText,9);
 pdf.setTitle(row.title.slice(0,160));
 pdf.setSubject("Electronic signature record appended by SignDealDocs");
 return Buffer.from(await pdf.save());
}
/**
 * Produces an immutable completed PDF at a deterministic private-storage path.
 * Legacy signed records are generated lazily. Parallel requests may race to
 * upload, but never overwrite a completed document.
 */
export async function ensureSignedPdf(row: SignatureRecord) {
 if (!row.signed_at || !row.signature_path) throw Error("Signature is not complete.");
 const storage = getSupabaseAdmin().storage.from(bucket);
 const path = signedPdfPath(row);
 const existing = await storage.download(path);
 if (!existing.error && existing.data) return {path, bytes: Buffer.from(await existing.data.arrayBuffer())};
 const [document, signature] = await Promise.all([storage.download(row.document_path),storage.download(row.signature_path)]);
 if (document.error || !document.data || signature.error || !signature.data) throw Error("Signed document source is unavailable.");
 const {data:branding}=row.agency_name?{data:null}:await getSupabaseAdmin().from("agency_settings").select("agency_name").eq("owner_id",row.owner_id).maybeSingle();
 const bytes = await createSignedPdf(new Uint8Array(await document.data.arrayBuffer()),new Uint8Array(await signature.data.arrayBuffer()),{...row,agency_name:row.agency_name||branding?.agency_name||"Your Agency"},row.signed_at);
 const uploaded = await storage.upload(path,bytes,{contentType:"application/pdf",upsert:false});
 if (uploaded.error) {
  // A concurrent request may have successfully created the same object.
  const retry = await storage.download(path);
  if (retry.error || !retry.data) throw Error("Could not store completed PDF.");
  return {path, bytes:Buffer.from(await retry.data.arrayBuffer())};
 }
 return {path,bytes};
}
export function pdfResponse(bytes: Buffer, filename: string) {
 const safe = filename.replace(/\.pdf$/i,"").replace(/[^a-zA-Z0-9._ -]/g,"_").slice(0,120) || "document";
 return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${safe}-signed.pdf"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
}
