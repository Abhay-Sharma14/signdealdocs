import {dealVerified} from "@/lib/deal-otp";
import {agencySender,emailUrl,emailCard} from "@/lib/transactional-email";
import {admin,publicDeal,jsonError} from "@/lib/deal-room";
export const runtime="nodejs";
type C={params:Promise<{shareToken:string}>};
export async function POST(request:Request,{params}:C){
 const {shareToken}=await params;
 const deal=await publicDeal(shareToken);
 if(!deal)return jsonError("Deal unavailable.",404);
 if(!await dealVerified(request,deal.id))return jsonError("Verify your email before continuing.",403);
 if(!["manual_upi","payment_link"].includes(deal.payment_method))return jsonError("This deal does not support payment reporting.",400);
 if(deal.paid_at||deal.status==="paid")return jsonError("Payment already confirmed.",409);
 const {data:contract}=await admin().from("deal_items").select("status").eq("deal_id",deal.id).eq("type","contract").maybeSingle();
 if(contract?.status!=="signed")return jsonError("Sign the contract before notifying payment.",409);
 if(deal.payment_notified_at)return Response.json({ok:true,already_notified:true});
 let body:unknown;try{body=await request.json();}catch{return jsonError("Invalid payment report.",400);}
 const reference=typeof (body as {reference?:unknown})?.reference==="string"?(body as {reference:string}).reference.trim():"";
 if(!/^[a-zA-Z0-9 ._/#-]{10,120}$/.test(reference))return jsonError("Enter a valid payment transaction reference (10–120 characters).",400);
 const now=new Date().toISOString();
 const {data:updated,error}=await admin().from("deals").update({payment_notified_at:now,payment_reference:reference||null,payment_reported_method:deal.payment_method}).eq("id",deal.id).is("payment_notified_at",null).select("id").maybeSingle();
 if(error)return jsonError("Could not record notification.",500);
 if(!updated)return Response.json({ok:true,already_notified:true});
 const {error:auditError}=await admin().from("audit_log").insert({deal_id:deal.id,action:"payment_notified",actor_email:deal.client_email});
 if(auditError)console.error("UPI notification audit failed",auditError);
 const {data:agency,error:agencyError}=await admin().auth.admin.getUserById(deal.user_id);
 const to=agency?.user?.email;
 const key=process.env.RESEND_API_KEY;
 let emailSent=false;
 const amount=new Intl.NumberFormat("en-IN",{style:"currency",currency:deal.currency||"USD",maximumFractionDigits:2}).format(Number(deal.amount||0)*Number(deal.deposit_percent??50)/100);
 if(!agencyError&&to&&key){
  try{
   const {data:branding}=await admin().from("agency_settings").select("agency_name").eq("owner_id",deal.user_id).maybeSingle();
   const agencyName=branding?.agency_name||deal.brand_name||"Your Agency";
   const card=emailCard({agencyName,badge:"Payment Reported",pending:true,headline:"A client has reported a payment.",intro:"Verify the funds in your account before marking this payment as paid.",metadata:[["Project",deal.project_title],["Client",deal.client_name],["Deposit Amount",amount],["Reference",reference]],cta:"Open Dashboard",url:emailUrl("/dashboard"),footer:"Open your dashboard to review this update."});
   const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({from:agencySender(agencyName),to:[to],subject:"Payment reported: "+deal.project_title,...card,...(deal.client_email?{reply_to:deal.client_email}:{})}),signal:AbortSignal.timeout(15000)});

   if(!response.ok)console.error("Agency payment notification email failed",response.status,(await response.text()).slice(0,250));else emailSent=true;
  }catch(e){console.error("UPI agency notification email error",e);}
 }else console.error("UPI agency notification email not configured or agency email unavailable");
 return Response.json({ok:true,recorded:true,emailSent});
}
