"use client";
import type {ReactNode} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {LayoutDashboard,FolderOpen,Settings,FileSignature} from "lucide-react";
import {Logo} from "@/components/logo";
import {WorkspaceSidebarProfile} from "@/components/workspace-profile-header";
export function DashboardLayout({children,agencyName=""}:{children:ReactNode;agencyName?:string}){
 const pathname=usePathname();
 const navClass=(href:string)=>"flex items-center gap-3 rounded-lg px-3 py-3 text-sm "+(pathname===href?"bg-indigo-50 font-semibold text-indigo-700":"font-medium text-slate-600 hover:bg-slate-50");
 return <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-50 text-slate-900 lg:flex-row">
 <aside className="flex min-h-0 shrink-0 flex-col border-r border-slate-200 bg-white text-slate-900 lg:h-full lg:w-56"><div className="border-b border-slate-100 px-5 py-6"><Logo/></div><nav aria-label="Main navigation" className="flex flex-1 flex-wrap gap-1 px-3 py-5 lg:flex-col"><p className="hidden px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 lg:block">Workspace</p><Link href="/dashboard/overview" className={navClass("/dashboard/overview")} aria-current={pathname==="/dashboard/overview"?"page":undefined}><LayoutDashboard className="h-4 w-4"/>Overview</Link><Link href="/dashboard"  className={navClass("/dashboard")} aria-current={pathname==="/dashboard"?"page":undefined}><FolderOpen className="h-4 w-4"/>Deal Rooms</Link><Link href="/signatures/new" className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50"><FileSignature className="h-4 w-4"/>E-Sign Studio</Link><Link href="/settings" className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50"><Settings className="h-4 w-4"/>Settings</Link></nav><div className="mt-auto shrink-0 border-t border-slate-100 p-3"><div className="rounded-xl bg-slate-50 border border-slate-200 text-slate-900"><WorkspaceSidebarProfile agencyName={agencyName}/></div></div></aside>
 <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-8 sm:px-8 lg:px-10">{children}</main></div>;
}
