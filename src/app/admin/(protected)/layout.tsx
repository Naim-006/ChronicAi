import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getSessionUser, isAuthorizedAdminSession } from "@/lib/admin-auth";
import { AdminSignOutButton } from "@/components/admin/AdminSignOutButton";
import { AdminNavLinks, AdminMobileBottomBar } from "@/components/admin/AdminNavLinks";
import { AdminThemeToggle } from "@/components/admin/AdminThemeToggle";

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
    <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-br from-slate-100 via-sky-50/70 to-emerald-50/60 text-slate-900 transition-colors duration-300 dark:from-[#030b09] dark:via-[#061613] dark:to-[#04100d] dark:text-white">
      {/* Ambient radial meshes matching landing/auth */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-emerald-500/12 blur-[120px] dark:bg-emerald-500/18" />
        <div className="absolute right-0 top-1/4 h-96 w-96 rounded-full bg-teal-400/10 blur-[130px] dark:bg-teal-400/14" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl">
        {/* Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200/80 bg-white/80 p-5 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/85 lg:flex">
          <Link href="/admin" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-emerald-200 bg-white p-1 shadow-xs dark:border-white/10 dark:bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-logo.png" alt="ChronicAI" className="h-full w-full object-contain" />
            </span>
            <span className="font-display text-lg font-black tracking-tight">
              Chronic<span className="text-emerald-600 dark:text-emerald-400">AI</span>
            </span>
          </Link>

          <span className="mt-1 pl-11 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-white/50">
            Admin console
          </span>

          <AdminNavLinks />

          <div className="mt-auto space-y-2.5 border-t border-slate-200/80 pt-4 dark:border-white/10">
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-white/60">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">{user.email}</span>
            </div>
            <AdminThemeToggle showLabel className="w-full" />
            <AdminSignOutButton className="w-full justify-center" />
          </div>
        </aside>

        {/* Main */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile top bar */}
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 py-3 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90 lg:hidden">
            <Link href="/admin" className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-emerald-200 bg-white p-0.5 dark:border-white/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand-logo.png" alt="ChronicAI" className="h-full w-full object-contain" />
              </span>
              <span className="font-display text-sm font-black tracking-tight">
                Admin <span className="text-emerald-600 dark:text-emerald-400">Console</span>
              </span>
            </Link>
            <div className="flex items-center gap-2">
              <AdminThemeToggle />
              <AdminSignOutButton />
            </div>
          </header>

          <main className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">{children}</main>

          <AdminMobileBottomBar />
        </div>
      </div>
    </div>
  );
}
