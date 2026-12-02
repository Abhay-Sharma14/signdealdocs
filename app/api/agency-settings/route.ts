import {admin,owner,jsonError} from "@/lib/deal-room";
import {validatePaymentLink} from "@/lib/payment-link";
export const runtime="nodejs";
export async function GET(request:Request){
 const user=await owner(request);if(!user)return jsonError("Sign in required.",401);
 if(new URL(request.url).searchParams.get("view")==="branding"){
  const db=admin();
  const [settings,billing]=await Promise.all([db.from("agency_settings").select("agency_name,brand_color").eq("owner_id",user.id).maybeSingle(),db.from("billing_profiles").select("plan").eq("user_id",user.id).maybeSingle()]);
  if(settings.error)return jsonError("Agency settings unavailable.",503);
  const paid=["pro","agency"].includes(billing.data?.plan||"");
  return Response.json({agency_name:settings.data?.agency_name||"",brand_color:paid?settings.data?.brand_color||"#4f46e5":"#4f46e5"},{headers:{"Cache-Control":"no-store, private"}});
 }
 const {data,error}=await admin().from("agency_settings").select("agency_name,brand_color,logo_url,default_upi_qr,default_beneficiary,default_payment_link,default_wire_instructions").eq("owner_id",user.id).maybeSingle();
 if(error)return jsonError("Agency settings unavailable. Apply the agency settings migration.",503);
 const {data:billing}=await admin().from("billing_profiles").select("plan").eq("user_id",user.id).maybeSingle();return Response.json({agency_name:data?.agency_name||"",brand_color:data?.brand_color||"#4f46e5",logo_url:data?.logo_url||null,default_upi_qr:data?.default_upi_qr||"",default_beneficiary:data?.default_beneficiary||"",default_payment_link:data?.default_payment_link||"",default_wire_instructions:data?.default_wire_instructions||"",email:user.email,plan:billing?.plan||"starter"},{headers:{"Cache-Control":"no-store"}});
}
export async function PUT(request:Request){
 const user=await owner(request);if(!user)return jsonError("Sign in required.",401);
 let body:unknown;try{body=await request.json();}catch{return jsonError("Invalid JSON.",400);}
 if(!body||typeof body!=="object")return jsonError("Invalid settings.",400);
 const input=body as Record<string,unknown>;
 const agency_name=typeof input.agency_name==="string"?input.agency_name.trim():"";
 const brand_color=typeof input.brand_color==="string"?input.brand_color:"#4f46e5";
 if(!agency_name||agency_name.length>100||!/^#[0-9a-fA-F]{6}$/.test(brand_color))return jsonError("Enter a valid agency name and hex color.",400);
 const {data:billing,error:billingError}=await admin().from("billing_profiles").select("plan").eq("user_id",user.id).maybeSingle();
 if(billingError)return jsonError("Billing settings unavailable. Apply the billing migration.",503);
 const paid=billing?.plan==="pro"||billing?.plan==="agency";
 if(!paid&&brand_color.toLowerCase()!=="#4f46e5")return jsonError("Custom brand colors require Pro or Agency.",403);
 const extras:Record<string,string|null>={};
 for(const [key,max] of [["logo_url",2000000],["default_upi_qr",1000000]] as const){if(!(key in input))continue;const value=input[key];if(value===""||value===null){extras[key]=null;continue;}if(typeof value!=="string"||!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return jsonError("Invalid image.",400);const bytes=Buffer.from(value.split(",")[1],"base64");const png=value.startsWith("data:image/png;");if(bytes.length>max||bytes.length<8||(png?!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes[0]!==255||bytes[1]!==216||bytes[2]!==255))return jsonError("Invalid image or image too large.",400);extras[key]=value;}
 for(const [key,max] of [["default_beneficiary",120],["default_wire_instructions",4000],["default_payment_link",2048]] as const){if(!(key in input))continue;const value=input[key];if(typeof value!=="string"||value.length>max)return jsonError("Invalid payment details.",400);if(key==="default_payment_link"&&value.trim()&&!validatePaymentLink(value.trim()))return jsonError("Enter a valid HTTPS payment link.",400);extras[key]=value.trim();}
 const {error}=await admin().from("agency_settings").upsert({owner_id:user.id,agency_name,brand_color,...extras,updated_at:new Date().toISOString()},{onConflict:"owner_id"});
 if(error)return jsonError("Could not save settings. Apply the agency settings migration.",503);
 return Response.json({ok:true});
}
