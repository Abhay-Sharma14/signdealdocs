"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg className={className+" rounded-xl bg-indigo-600 shadow-sm"} viewBox="0 0 36 36" fill="none" role="img" aria-label="SignDealDocs">
      <path d="M9 6h12l6 6v16H9a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z" stroke="white" strokeWidth="1.8" strokeLinejoin="round"/>
      <path d="M21 6v6h6M12 16h10M12 20h7" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="26" cy="26" r="7" fill="white" stroke="#4f46e5" strokeWidth="1.5"/>
      <path d="m23 26 2 2 4-4" stroke="#4f46e5" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

export function Logo({ href }: { href?: string }) {
  const [destination, setDestination] = useState(href ?? "/");
  useEffect(() => {
    if (href) return;
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) setDestination(data.session ? "/dashboard" : "/");
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setDestination(session ? "/dashboard" : "/");
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, [href]);
  return (
    <Link href={href ?? destination} className="flex shrink-0 items-center gap-2.5" aria-label="SignDealDocs home">
      <BrandMark className="h-9 w-9 shrink-0" />
      <span className="font-display text-lg font-extrabold tracking-tight text-[#111C33] sm:text-xl">Sign<span className="text-indigo-600">Deal</span>Docs</span>
    </Link>
  );
}
