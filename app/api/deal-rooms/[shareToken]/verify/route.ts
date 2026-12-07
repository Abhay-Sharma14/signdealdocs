import {publicDeal,jsonError} from "@/lib/deal-room";
import {sendDealOtp,verifyDealOtp} from "@/lib/deal-otp";
export const runtime="nodejs";
export async function POST(request:Request,{params}:{params:Promise<{shareToken:string}>}){
 const deal=await publicDeal((await params).shareToken);
 if(!deal||!deal.client_email)return jsonError("Deal unavailable.",404);
 try{
 const body=await request.json();
 if(body.action==="send")return await sendDealOtp(deal.id,deal.client_email)?Response.json({ok:true},{headers:{"Cache-Control":"no-store"}}):jsonError("Wait before requesting another code.",429);
 if(body.action==="verify"){
 const proof=await verifyDealOtp(deal.id,String(body.code??""));
 return proof?Response.json({proof},{headers:{"Cache-Control":"no-store"}}):jsonError("Invalid or expired verification code.",403);
 }
 return jsonError("Invalid action.",400);
 }catch(error){console.error("Deal OTP failed",{message:error instanceof Error?error.message:"Unknown error"});return jsonError("Verification unavailable. Try again later.",503);}
}
