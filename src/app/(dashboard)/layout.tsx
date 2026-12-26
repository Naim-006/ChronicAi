"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DesktopNavRail } from "@/components/layout/DesktopNavRail";
import { MobileTabBar } from "@/components/layout/MobileTabBar";
import { MobileTopBar } from "@/components/layout/MobileTopBar";
import { ToastProvider } from "@/components/shared/Toast";
import { VoiceCommandButton } from "@/components/shared/VoiceCommandButton";
import { MobileNavProvider } from "@/components/layout/MobileNavContext";
import { useAuth } from "@/context/AuthContext";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { accountType, isLoading } = useAuth();
  const isAssistant = pathname === "/assistant";

  // Doctor and Admin accounts have their own portals. Keep them out of the patient dashboard.
  useEffect(() => {
    if (isLoading) return;
    if (accountType === "doctor") {
      router.replace("/doctor/dashboard");
    } else if (accountType === "admin") {
      router.replace("/admin");
    }
  }, [accountType, isLoading, router]);

  if (!isLoading && (accountType === "doctor" || accountType === "admin")) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-sky-50/70 to-emerald-50/60 dark:from-[#030b09] dark:via-[#061613] dark:to-[#04100d]">
        <p className="text-sm font-medium text-slate-500 dark:text-white/60">
          Redirecting…
        </p>
      </div>
    );
  }

  return (
    <ToastProvider>
      <MobileNavProvider>
        <div className="relative flex min-h-screen w-full max-w-full overflow-x-clip bg-gradient-to-br from-slate-100 via-sky-50/70 to-emerald-50/60 text-slate-900 transition-colors duration-300 antialiased dark:from-[#030b09] dark:via-[#061613] dark:to-[#04100d] dark:text-white">
          {/* Ambient aurora glowing meshes matching landing/auth/doctor/admin */}
          <div className="pointer-events-none fixed inset-0 overflow-hidden z-0 print:hidden">
            <div className="absolute -left-32 top-0 h-[28rem] w-[28rem] rounded-full bg-emerald-500/12 dark:bg-emerald-500/16 blur-[120px]" />
            <div className="absolute -right-24 top-20 h-[30rem] w-[30rem] rounded-full bg-teal-500/10 dark:bg-teal-500/12 blur-[140px]" />
            <div className="absolute left-1/3 bottom-0 h-96 w-96 rounded-full bg-cyan-500/10 dark:bg-cyan-500/10 blur-[120px]" />
          </div>

          <div className="relative z-10 flex w-full">
            <DesktopNavRail />

            <div className="flex min-w-0 flex-1 max-w-full overflow-x-hidden flex-col print:p-0 print:m-0">
              <div className="print:hidden">
                <MobileTopBar />
              </div>

              <main
                className={`mx-auto w-full max-w-6xl flex-1 page-transition print:p-0 print:m-0 print:max-w-none ${
                  isAssistant
                    ? "px-2 sm:px-6 lg:px-8 py-1.5 sm:py-3 pb-[74px] sm:pb-24 lg:pb-6"
                    : "px-3 sm:px-6 lg:px-8 py-3 sm:py-6 pb-36 sm:pb-32 lg:pb-12"
                }`}
              >
                {children}
              </main>

              <div className="print:hidden">
                <MobileTabBar />
              </div>
            </div>
          </div>

          <VoiceCommandButton />
        </div>
      </MobileNavProvider>
    </ToastProvider>
  );
}
