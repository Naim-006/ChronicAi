"use client";

import React, { useState } from "react";
import { motion, useMotionValue, useTransform } from "framer-motion";
import { useTheme } from "@/context/ThemeContext";

export function ClinicalLamp() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isLightOn = resolvedTheme === "light";
  const [isPulling, setIsPulling] = useState(false);

  const pullY = useMotionValue(0);
  const cordHeight = useTransform(pullY, [0, 70], [44, 114]);

  return (
    <div className="relative flex flex-col items-center select-none">
      {/* Ambient Light Cone when Light Mode is ON */}
      <motion.div
        aria-hidden="true"
        animate={{
          opacity: isLightOn ? 0.85 : 0.15,
          scale: isLightOn ? 1 : 0.82,
        }}
        transition={{ duration: 0.45, ease: "easeOut" }}
        className="pointer-events-none absolute top-20 h-64 w-72 rounded-full bg-gradient-to-b from-emerald-300/35 via-teal-200/20 to-transparent blur-2xl dark:from-emerald-500/20 dark:via-teal-500/10"
      />

      {/* Lamp Fixture */}
      <div className="relative z-10 flex flex-col items-center">
        {/* Top Wire */}
        <div className="h-8 w-0.5 rounded-full bg-slate-300 dark:bg-slate-700" />

        {/* Lamp Shade */}
        <motion.div
          animate={{
            boxShadow: isLightOn
              ? "0 18px 45px -10px rgba(16, 185, 129, 0.35)"
              : "0 8px 24px -8px rgba(0, 0, 0, 0.45)",
          }}
          transition={{ duration: 0.35 }}
          className="relative flex h-16 w-32 items-end justify-center rounded-t-[2.25rem] rounded-b-xl border border-slate-200/80 bg-gradient-to-b from-white to-emerald-50 dark:border-white/15 dark:from-slate-800 dark:to-slate-900"
        >
          {/* Inner Glowing Bulb */}
          <motion.div
            animate={{
              opacity: isLightOn ? 1 : 0.25,
              scale: isLightOn ? 1 : 0.88,
            }}
            transition={{ duration: 0.3 }}
            className="mb-1.5 h-3 w-12 rounded-full bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.9)]"
          />
        </motion.div>

        {/* Elastic Pull Cord */}
        <div className="relative flex flex-col items-center">
          <motion.div
            style={{ height: cordHeight }}
            className="w-0.5 bg-gradient-to-b from-slate-400 to-emerald-500 dark:from-slate-600 dark:to-emerald-400"
          />

          <motion.button
            type="button"
            drag="y"
            dragConstraints={{ top: 0, bottom: 56 }}
            dragElastic={0.25}
            style={{ y: pullY }}
            onDragStart={() => setIsPulling(true)}
            onDragEnd={(_, info) => {
              setIsPulling(false);
              if (info.offset.y > 18) {
                toggleTheme();
              }
            }}
            onClick={() => {
              if (!isPulling) toggleTheme();
            }}
            whileHover={{ scale: 1.12 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: "spring", stiffness: 360, damping: 16 }}
            aria-label={isLightOn ? "Pull cord to switch to dark mode" : "Pull cord to switch to light mode"}
            title="Pull or click to toggle Light / Dark mode"
            className="flex h-6 w-6 cursor-grab items-center justify-center rounded-full border-2 border-emerald-500 bg-white shadow-md shadow-emerald-500/20 active:cursor-grabbing dark:border-emerald-400 dark:bg-slate-900"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
          </motion.button>
        </div>
      </div>

      <p className="mt-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        Pull the lamp cord to toggle {isLightOn ? "Dark" : "Light"} mode
      </p>
    </div>
  );
}
