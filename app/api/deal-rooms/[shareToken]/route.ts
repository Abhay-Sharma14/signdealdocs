import {validatePaymentLink} from "@/lib/payment-link";
import {admin,publicDeal,urlFor,jsonError} from "@/lib/deal-room";
export const runtime="nodejs";
type C={params:Promise<{shareToken:string}>};
export async function GET(_request:Request,{params}:C){
 const {shareToken}=await params;const deal=await publicDeal(shareToken);
 if(!deal)return jsonError("Deal link unavailable or expired.",404);
 const [{data:items,error},{data:events,error:eventsError}]=await Promise.all([
  admin().from("deal_items").select("id,type,title,pdf_url,signed_pdf_url,status,sort_order,signed_sha256").eq("deal_id",deal.id).order("sort_order"),
  admin().from("audit_log").select("id,action,created_at,evidence,chain_seq").eq("deal_id",deal.id).order("created_at",{ascending:true}).order("id").limit(501)
 ]);
 if(eventsError)return jsonError("Could not load audit events.",503);
 if((events||[]).length>500)return jsonError("Audit history exceeds current display limit.",409);
 if(error)return jsonError("Could not load deal items. Apply migration.",500);
 const uploadItemIds=(items||[]).filter(item=>item.type==="file_request").map(item=>item.id);
 const {data:uploadedRows,error:uploadsError}=uploadItemIds.length?await admin().from("deal_uploads").select("id,deal_item_id,file_name").in("deal_item_id",uploadItemIds).order("created_at",{ascending:false}).limit(100):{data:[],error:null};
 if(uploadsError)return jsonError("Could not load uploaded files.",500);
 const uploadedFiles=(uploadedRows||[]).map(file=>({id:file.id,deal_item_id:file.deal_item_id,name:file.file_name,size:null}));
 const qrUrl=deal.payment_method==="manual_upi"?await urlFor(deal.upi_qr_path):null;
 const mapped=await Promise.all((items||[]).map(async item=>({...item,pdf_url:await urlFor(item.pdf_url),signed_pdf_url:await urlFor(item.signed_pdf_url)})));
 return Response.json({deal:{client_name:deal.client_name,project_title:deal.project_title,amount:deal.amount,currency:deal.currency,deposit_percent:deal.deposit_percent??50,payment_method:deal.payment_method||"auto",payment_link:deal.payment_method==="payment_link"?validatePaymentLink(deal.payment_link||""):null,upi_qr_url:qrUrl,paid_at:deal.paid_at??null,payment_notified_at:deal.payment_notified_at,payment_reference:deal.payment_reference||null,status:deal.status,brand_name:deal.brand_name||"Your Agency",brand_color:/^#[a-f0-9]{6}$/i.test(deal.brand_color||"")?deal.brand_color:"#4f46e5",logo_url:deal.logo_url,valid_until:deal.link_expires_at??null},items:mapped,events:(events||[]).map(e=>({id:e.id,action:e.action,created_at:e.created_at,chain_seq:e.chain_seq,evidence:e.action==="signed"?{consent:e.evidence?.consent===true,email_verified:e.evidence?.email_verified===true}:null})),uploads:uploadedFiles},{headers:{"Cache-Control":"no-store, private","Referrer-Policy":"no-referrer"}});
}
