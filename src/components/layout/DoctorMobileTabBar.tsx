"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, FolderHeart, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

const doctorTabs: { name: string; href: string; icon: any; badge?: string }[] = [
  { name: "Scan & View", href: "/doctor/dashboard", icon: Home },
  { name: "History", href: "/doctor/patients", icon: FolderHeart },
  { name: "Profile", href: "/doctor/profile", icon: ShieldCheck },
];

export function DoctorMobileTabBar() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 flex h-16 w-full items-center justify-around border-t border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-[#0b1715]/90 px-2 backdrop-blur-2xl lg:hidden">
      {doctorTabs.map((tab) => {
        const isActive =
          pathname === tab.href ||
          (tab.href !== "/doctor/dashboard" && pathname.startsWith(tab.href));
        const Icon = tab.icon;

        return (
          <Link
            key={tab.name}
            href={tab.href}
            className={cn(
              "relative flex flex-col items-center justify-center py-1 px-2 rounded-xl transition-all",
              isActive
                ? "text-emerald-600 dark:text-emerald-400 font-bold"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            )}
          >
            <div className="relative">
              <Icon className="h-5 w-5" />
              {tab.badge && (
                <span className="absolute -top-1 -right-2 h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              )}
            </div>
            <span className="text-[10px] mt-0.5 tracking-tight">{tab.name}</span>
            {isActive && (
              <span className="absolute -bottom-1 h-0.5 w-6 rounded-full bg-emerald-500" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
