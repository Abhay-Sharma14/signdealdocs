import {createHash} from "node:crypto";
import {admin,BUCKET,publicDeal,jsonError,owner} from "@/lib/deal-room";
import {dealVerified} from "@/lib/deal-otp";
export const runtime="nodejs";
export async function POST(request:Request,{params}:{params:Promise<{shareToken:string}>}){
 const deal=await publicDeal((await params).shareToken);
 if(!deal)return jsonError("Deal unavailable.",404);
 const user=await owner(request);
 if(user?.id!==deal.user_id&&!await dealVerified(request,deal.id))return jsonError("Verify your email before checking integrity.",403);
 const body=await request.json().catch(()=>null);
 if(typeof body?.itemId!=="string")return jsonError("Document required.",400);
 const {data:item,error}=await admin().from("deal_items").select("pdf_url,signed_pdf_url,original_sha256,signed_sha256,signature_sha256,signature_image_path").eq("deal_id",deal.id).eq("id",body.itemId).eq("type","contract").eq("status","signed").maybeSingle();
 if(error||!item)return jsonError("Signed document unavailable.",404);
 async function check(path:string|null,hash:string|null){
  if(!hash||! /^[a-f0-9]{64}$/i.test(hash))return "not_recorded";
  if(!path)return "unavailable";
  const {data,error}=await admin().storage.from(BUCKET).download(path);
  if(error||!data)return "unavailable";
  return createHash("sha256").update(Buffer.from(await data.arrayBuffer())).digest("hex")===hash.toLowerCase()?"match":"mismatch";
 }
 const [original,signed,signature,chainResult]=await Promise.all([check(item.pdf_url,item.original_sha256),check(item.signed_pdf_url,item.signed_sha256),check(item.signature_image_path,item.signature_sha256),admin().rpc("verify_deal_audit_chain",{p_deal:deal.id})]);
 const chain=chainResult.error?"unavailable":chainResult.data;
 return Response.json({match:signed==="match",checks:{original,signed,signature,chain},checkedAt:new Date().toISOString()},{headers:{"Cache-Control":"no-store, private"}});
}
