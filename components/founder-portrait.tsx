"use client";
import {useState} from "react";
import Image from "next/image";
export function FounderPortrait(){const [attempt,setAttempt]=useState(0);return <div className="relative flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-indigo-50 min-[601px]:h-40 min-[601px]:w-40">{attempt<2?<Image unoptimized src={attempt===0?"/images/founder.jpg":"/founder.webp"} alt="Abhay Sharma, Founder of SignDealDocs" fill sizes="(max-width: 600px) 112px, 160px" className="object-cover" onError={()=>setAttempt(n=>n+1)}/>:<span aria-label="Abhay Sharma, Founder of SignDealDocs" role="img" className="text-3xl font-semibold text-indigo-700">AS</span>}</div>;}
