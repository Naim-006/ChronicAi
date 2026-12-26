"use client";

import { useEffect } from "react";
import { initNativeAndroidShell } from "@/lib/native/capacitorBridge";

export function CapacitorNativeInit() {
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    const isDark = document.documentElement.classList.contains("dark");
    initNativeAndroidShell(isDark).then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, []);

  return null;
}
