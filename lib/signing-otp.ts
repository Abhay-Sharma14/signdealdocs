import {createHmac,randomInt,randomBytes,timingSafeEqual} from "node:crypto";
import {getSupabaseAdmin} from "@/lib/supabase-admin";
export function otpDigest(id:string,code:string){
 const secret=process.env.SIGNING_OTP_SECRET;
 if(!secret||secret.length<32)throw Error("OTP configuration missing");
 return createHmac("sha256",secret).update(id+":"+code).digest("hex");
}
export async function sendSigningOtp(id:string,email:string){
 const db=getSupabaseAdmin(), table=db.from("signature_email_otp");
 const now=new Date(), sent=now.toISOString();
 const code=String(randomInt(0,1000000)).padStart(6,"0");
 const digest=otpDigest(id,code);
 const key=process.env.RESEND_API_KEY,from=process.env.RESEND_FROM_EMAIL;
 if(!key||!from)throw Error("Email configuration missing");
 const {data:old,error:readError}=await table.select("*").eq("request_id",id).maybeSingle();
 if(readError)throw Error("OTP storage unavailable");
 if(old&&now.getTime()-Date.parse(old.sent_at)<60000)return false;
 const state={digest,sent_at:sent,expires_at:new Date(now.getTime()+300000).toISOString(),attempts:0,verified_at:null};
 const result=old?await table.update(state).eq("request_id",id).eq("sent_at",old.sent_at).select("request_id").maybeSingle():await table.insert({request_id:id,...state}).select("request_id").maybeSingle();
 if(result.error||!result.data)return false;
 const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({from,to:[email],subject:"Your SignDealDocs verification code",text:"Your signing verification code is "+code+". It expires in 5 minutes. Do not share this code."}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error("Verification email could not be sent");
 return true;
}
export async function verifySigningOtp(id:string,code:string){
 if(!/^\d{6}$/.test(code))return null;
 const table=getSupabaseAdmin().from("signature_email_otp");
 const {data:row,error}=await table.select("*").eq("request_id",id).maybeSingle();
 if(error||!row||row.verified_at||row.attempts>=5||Date.parse(row.expires_at)<=Date.now())return null;
 const expected=Buffer.from(otpDigest(id,code),"hex"),actual=Buffer.from(row.digest,"hex");
 const valid=actual.length===expected.length&&timingSafeEqual(actual,expected);
 const now=new Date().toISOString();
 const proof=randomBytes(32).toString("hex");
 const {data,error:updateError}=await table.update({attempts:row.attempts+1,...(valid?{verified_at:now,digest:otpDigest(id,proof),expires_at:new Date(Date.now()+900000).toISOString()}:{})}).eq("request_id",id).eq("digest",row.digest).eq("sent_at",row.sent_at).eq("attempts",row.attempts).is("verified_at",null).gt("expires_at",now).select("request_id").maybeSingle();
 return valid&&!updateError&&data?proof:null;
}

export async function consumeSigningOtp(id:string,proof:string){
 if(!/^[a-f0-9]{64}$/.test(proof))return null;
 const table=getSupabaseAdmin().from("signature_email_otp");
 const digest=otpDigest(id,proof);
 const {data:row,error}=await table.select("verified_at").eq("request_id",id).eq("digest",digest).gt("expires_at",new Date().toISOString()).not("verified_at","is",null).maybeSingle();
 if(error||!row)return null;
 const {data}=await table.delete().eq("request_id",id).eq("digest",digest).gt("expires_at",new Date().toISOString()).select("request_id").maybeSingle();
 return data?row.verified_at:null;
}
