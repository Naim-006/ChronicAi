import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, ShieldAlert, Stethoscope } from "lucide-react";
import { getSessionUser, isAdminEmail } from "@/lib/admin-auth";
import { AdminSignOutButton } from "@/components/admin/AdminSignOutButton";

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

  if (!isAdminEmail(user.email)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-[#070d18]">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl dark:border-white/10 dark:bg-[#0b1420]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/70 dark:text-rose-400">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">
            Not authorized
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            The account <span className="font-semibold text-slate-700 dark:text-slate-200">{user.email}</span> does not
            have administrator access. Sign out and use an allowlisted admin email.
          </p>
          <div className="mt-6 flex items-center justify-center gap-2">
            <AdminSignOutButton />
            <Link
              href="/"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:border-emerald-300 hover:text-emerald-600 dark:border-white/10 dark:text-slate-300"
            >
              Back to site
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#070d18] dark:text-slate-100">
      <div className="mx-auto flex min-h-screen w-full max-w-7xl">
        {/* Sidebar */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white/80 p-5 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b1420]/80 lg:flex">
          <Link href="/admin" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-emerald-200 bg-white p-1 dark:border-white/10 dark:bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="ChronicAI" className="h-full w-full object-contain" />
            </span>
            <span className="font-display text-lg font-black tracking-tight">
              Chronic<span className="text-emerald-600 dark:text-emerald-400">AI</span>
            </span>
          </Link>

          <span className="mt-1 pl-11 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
            Admin console
          </span>

          <nav className="mt-6 space-y-1">
            <Link
              href="/admin"
              className="flex items-center gap-2.5 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <Stethoscope className="h-4 w-4" />
              Doctor reviews
            </Link>
          </nav>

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
                <img src="/logo.png" alt="ChronicAI" className="h-full w-full object-contain" />
              </span>
              <span className="font-display text-sm font-black tracking-tight">Admin</span>
            </Link>
            <AdminSignOutButton />
          </header>

          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
