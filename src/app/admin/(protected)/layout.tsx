import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getSessionUser, isAuthorizedAdminSession } from "@/lib/admin-auth";
import { AdminSignOutButton } from "@/components/admin/AdminSignOutButton";
import { AdminNavLinks, AdminMobileBottomBar } from "@/components/admin/AdminNavLinks";

export const dynamic = "force-dynamic";

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();

  if (!user) {
    redirect("/admin/login");
  }

  const allowed = await isAuthorizedAdminSession(user);
  if (!allowed) {
    redirect("/admin/login");
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#070d18] dark:text-slate-100">
      <div className="mx-auto flex min-h-screen w-full max-w-7xl">
        {/* Sidebar */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white/80 p-5 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b1420]/80 lg:flex">
          <Link href="/admin" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-emerald-200 bg-white p-1 dark:border-white/10 dark:bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-logo.png" alt="ChronicAI" className="h-full w-full object-contain" />
            </span>
            <span className="font-display text-lg font-black tracking-tight">
              Chronic<span className="text-emerald-600 dark:text-emerald-400">AI</span>
            </span>
          </Link>

          <span className="mt-1 pl-11 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
            Admin console
          </span>

          <AdminNavLinks />

          <div className="mt-auto space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span className="truncate">{user.email}</span>
            </div>
            <AdminSignOutButton className="w-full justify-center" />
          </div>
        </aside>

        {/* Main */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile top bar */}
          <header className="flex items-center justify-between border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b1420]/80 lg:hidden">
            <Link href="/admin" className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-emerald-200 bg-white p-0.5 dark:border-white/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand-logo.png" alt="ChronicAI" className="h-full w-full object-contain" />
              </span>
              <span className="font-display text-sm font-black tracking-tight">Admin</span>
            </Link>
            <AdminSignOutButton />
          </header>

          <main className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">{children}</main>

          <AdminMobileBottomBar />
        </div>
      </div>
    </div>
  );
}
