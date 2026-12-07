import {createHash} from "node:crypto";
import {admin,BUCKET,publicDeal,jsonError} from "@/lib/deal-room";
export const runtime="nodejs";
export async function POST(request:Request,{params}:{params:Promise<{shareToken:string}>}){
 const deal=await publicDeal((await params).shareToken);
 if(!deal)return jsonError("Deal unavailable.",404);
 const body=await request.json().catch(()=>null);
 if(typeof body?.itemId!=="string")return jsonError("Document required.",400);
 const {data:item,error}=await admin().from("deal_items").select("signed_pdf_url,signed_sha256").eq("deal_id",deal.id).eq("id",body.itemId).maybeSingle();
 if(error||!item?.signed_pdf_url||!item.signed_sha256)return jsonError("No recorded signed document fingerprint.",404);
 const {data:pdf,error:downloadError}=await admin().storage.from(BUCKET).download(item.signed_pdf_url);
 if(downloadError||!pdf)return jsonError("Document unavailable.",503);
 const actual=createHash("sha256").update(Buffer.from(await pdf.arrayBuffer())).digest("hex");
 return Response.json({match:actual===item.signed_sha256,checkedAt:new Date().toISOString()},{headers:{"Cache-Control":"no-store"}});
}
