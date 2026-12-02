"use client";
import {useEffect,useState,type ReactNode} from "react";
import {supabase} from "@/lib/supabase";
import {dealStatusBadge} from "@/lib/deal-status";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {LayoutDashboard,FolderOpen,FileSignature} from "lucide-react";
import {Logo} from "@/components/logo";
import {WorkspaceSidebarProfile} from "@/components/workspace-profile-header";
export function DashboardLayout({children,agencyName,logo,accent,plan,paymentReviewPending}:{children:ReactNode;agencyName?:string;logo?:string;accent?:string;plan?:string;paymentReviewPending?:boolean}){
 const pathname=usePathname();
 const [profile,setProfile]=useState<{agency_name?:string;logo_url?:string;brand_color?:string;plan?:string}>({});
 const [hasReview,setHasReview]=useState(false);
 useEffect(()=>{let active=true;void (async()=>{try{const {data}=await supabase.auth.getSession();if(!data.session)return;if(pathname!=="/settings"){const response=await fetch("/api/agency-settings",{headers:{Authorization:"Bearer "+data.session.access_token},cache:"no-store"});if(response.ok&&active)setProfile(await response.json());}if(paymentReviewPending===undefined){const {data:rows,error}=await supabase.from("deals").select("amount,currency,status,payment_notified_at,archived_at").eq("user_id",data.session.user.id);if(active&&!error)setHasReview((rows||[]).some(row=>!row.archived_at&&dealStatusBadge(row.status,Boolean(row.payment_notified_at)).label==="Payment Under Review"));}}catch{/* Keep navigation available if settings cannot load. */}})();return()=>{active=false;};},[pathname,paymentReviewPending]);
 const navClass=(href:string)=>"flex items-center gap-3 rounded-lg px-3 py-3 text-sm "+(pathname===href?"bg-indigo-50 font-semibold text-indigo-700":"font-medium text-slate-600 hover:bg-slate-50");
 return <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-50 text-slate-900 lg:flex-row">
 <aside className="flex min-h-0 shrink-0 flex-col border-r border-slate-200 bg-white text-slate-900 lg:h-full lg:w-64 lg:justify-between"><div className="border-b border-slate-100 px-5 py-6"><Logo href="/dashboard/overview"/></div><nav aria-label="Main navigation" className="flex flex-1 flex-wrap gap-1 px-3 py-5 lg:flex-col"><p className="hidden px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 lg:block">Workspace</p><Link prefetch={true} href="/dashboard/overview" className={navClass("/dashboard/overview")} aria-current={pathname==="/dashboard/overview"?"page":undefined}><LayoutDashboard className="h-4 w-4"/>Overview</Link><Link prefetch={true} href="/dashboard"  className={navClass("/dashboard")} aria-current={pathname==="/dashboard"?"page":undefined}><FolderOpen className="h-4 w-4"/>Deal Rooms{(paymentReviewPending??hasReview)&&<span role="img" aria-label="Payment under review" title="Payment under review" className="ml-auto h-2 w-2 shrink-0 rounded-full bg-amber-500"/>}</Link><Link prefetch={true} href="/signatures/new" className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50"><FileSignature className="h-4 w-4"/>E-Sign Studio</Link></nav><div className="mx-3 mb-4 mt-auto shrink-0"><WorkspaceSidebarProfile settingsActive={pathname==="/settings"} agencyName={agencyName??profile.agency_name} logo={logo??profile.logo_url} accent={accent??(profile.plan==="starter"?"#4f46e5":profile.brand_color)} plan={plan??profile.plan}/></div></aside>
 <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-8 sm:px-8 lg:px-10">{children}</main></div>;
}
