"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, Globe, Stethoscope } from "lucide-react";
import { cn } from "@/lib/utils";

const ADMIN_NAV_ITEMS = [
  { name: "Doctor Reviews", href: "/admin", icon: Stethoscope, exact: true },
  { name: "Doctor Directory", href: "/admin/directory", icon: Globe, exact: false },
  { name: "Legal Docs", href: "/admin/legal", icon: FileText, exact: false },
];

export function AdminNavLinks() {
  const pathname = usePathname();

  return (
    <nav className="mt-6 space-y-1.5">
      {ADMIN_NAV_ITEMS.map(({ name, href, icon: Icon, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold transition-colors",
              active
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{name}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminMobileBottomBar() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 flex h-16 w-full items-center justify-around border-t border-slate-200/80 bg-white/95 px-4 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b1420]/95 lg:hidden">
      {ADMIN_NAV_ITEMS.map(({ name, href, icon: Icon, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-xl px-4 py-1.5 transition-colors",
              active
                ? "font-bold text-emerald-600 dark:text-emerald-400"
                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <Icon className="h-5 w-5" />
            <span className="text-[11px] tracking-tight">{name}</span>
          </Link>
        );
      })}
    </nav>
  );
}
