import {Webhooks} from "@dodopayments/nextjs";
import {admin} from "@/lib/deal-room";
export const runtime="nodejs";
const supported=["subscription.active","subscription.cancelled","subscription.on_hold"];
const makeHandler=()=>Webhooks({
 webhookKey:process.env.DODO_PAYMENTS_WEBHOOK_KEY!,
 onPayload:async(payload)=>{
  const event=payload as unknown as {type?:string;data?:Record<string,unknown>};
  if(!event.type||!supported.includes(event.type)||!event.data)return;
  const data=event.data;
  const subscription=typeof data.subscription_id==="string"?data.subscription_id:typeof data.id==="string"?data.id:null;
  if(!subscription)throw Error("Missing subscription ID");
  const meta=data.metadata as Record<string,unknown>|undefined;
  let userId=typeof meta?.user_id==="string"?meta.user_id:null;
  const {data:existing,error:lookupError}=await admin().from("billing_profiles").select("user_id,dodo_subscription_id,cancel_at_period_end,current_period_end").eq("dodo_subscription_id",subscription).maybeSingle();
  if(lookupError)throw lookupError;
  if(existing?.user_id&&userId&&existing.user_id!==userId)throw Error("Subscription owner mismatch");
  userId=existing?.user_id||userId;
  if(!userId)throw Error("No linked billing user");
  const productId=typeof data.product_id==="string"?data.product_id:null;
  const products=[{id:process.env.DODO_PRO_PRODUCT_ID,plan:"pro",interval:"monthly"},{id:process.env.DODO_PRO_ANNUAL_PRODUCT_ID,plan:"pro",interval:"annual"},{id:process.env.DODO_AGENCY_PRODUCT_ID,plan:"agency",interval:"monthly"},{id:process.env.DODO_AGENCY_ANNUAL_PRODUCT_ID,plan:"agency",interval:"annual"}];
  const matched=products.filter(p=>p.id&&p.id===productId);
  if(event.type==="subscription.active"&&(matched.length!==1||(meta?.plan!=null&&meta.plan!==matched[0].plan)||(meta?.interval!=null&&meta.interval!==matched[0].interval)))throw Error("Unknown or inconsistent subscription product");
  const plan=event.type==="subscription.cancelled"?"starter":event.type==="subscription.on_hold"?"past_due":matched[0]?.plan;
  if(plan!=="starter"&&plan!=="past_due"&&plan!=="pro"&&plan!=="agency")throw Error("Unknown plan");
  const {error}=await admin().from("billing_profiles").upsert({user_id:userId,plan,dodo_subscription_id:subscription,dodo_customer_id:typeof data.customer_id==="string"?data.customer_id:null,subscription_status:event.type.split(".")[1],cancel_at_period_end:event.type==="subscription.cancelled"?false:typeof data.cancel_at_next_billing_date==="boolean"?data.cancel_at_next_billing_date:existing?.cancel_at_period_end===true,current_period_end:typeof data.next_billing_date==="string"?data.next_billing_date:existing?.current_period_end||null,billing_provider:"dodo",updated_at:new Date().toISOString()},{onConflict:"user_id"});
  if(error)throw error;
 }
});
export async function POST(request:Request){
 if(!process.env.DODO_PAYMENTS_WEBHOOK_KEY)return Response.json({error:"Webhook not configured"},{status:503});
 return makeHandler()(request as never);
}
