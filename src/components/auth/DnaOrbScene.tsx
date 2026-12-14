"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Activity, HeartPulse, Lock, Pill, ShieldCheck, Stethoscope } from "lucide-react";
import { useAuthScene } from "./AuthSceneContext";

export function DnaOrbScene({ compact = false }: { compact?: boolean }) {
  const reducedMotion = useReducedMotion();
  const { isCardEngaged, roleMode, pulseKey } = useAuthScene();

  const accentStroke = roleMode === "doctor" ? "#34d399" : "#22d3ee";
  const accentStrokeAlt = roleMode === "doctor" ? "#2dd4bf" : "#38bdf8";

  return (
    <div
      aria-hidden="true"
      className={`relative flex items-center justify-center select-none ${
        compact ? "h-44 w-44 mx-auto" : "h-[340px] w-[340px] xl:h-[380px] xl:w-[380px]"
      }`}
    >
      {/* Ambient radial glow */}
      <div
        className={`pointer-events-none absolute inset-4 rounded-full blur-3xl transition-all duration-500 ${
          roleMode === "doctor"
            ? isCardEngaged
              ? "bg-emerald-400/25 scale-110"
              : "bg-emerald-500/15"
            : isCardEngaged
            ? "bg-cyan-400/25 scale-110"
            : "bg-teal-500/15"
        }`}
      />

      {/* Pulse ring triggered on role switch */}
      {pulseKey > 0 && !reducedMotion && (
        <motion.div
          key={pulseKey}
          initial={{ scale: 0.75, opacity: 0.65 }}
          animate={{ scale: 1.35, opacity: 0 }}
          transition={{ duration: 0.7, ease: "easeOut" }}
          className={`pointer-events-none absolute inset-6 rounded-full border-2 ${
            roleMode === "doctor" ? "border-emerald-400/60" : "border-cyan-400/60"
          }`}
        />
      )}

      {/* Outer Orbit Ring 1 */}
      <motion.div
        animate={reducedMotion ? undefined : { rotate: 360 }}
        transition={{
          duration: isCardEngaged ? 14 : 26,
          repeat: Infinity,
          ease: "linear",
        }}
        className={`absolute inset-2 rounded-full border transition-colors duration-300 ${
          isCardEngaged
            ? roleMode === "doctor"
              ? "border-emerald-400/45 shadow-[0_0_24px_rgba(52,211,153,0.2)]"
              : "border-cyan-400/45 shadow-[0_0_24px_rgba(34,211,238,0.2)]"
            : "border-emerald-400/20"
        }`}
        style={{ transform: "rotateX(64deg) rotateZ(12deg)" }}
      >
        <span
          className={`absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full shadow-[0_0_10px_currentColor] ${
            roleMode === "doctor" ? "bg-emerald-300 text-emerald-300" : "bg-cyan-300 text-cyan-300"
          }`}
        />
      </motion.div>

      {/* Outer Orbit Ring 2 */}
      <motion.div
        animate={reducedMotion ? undefined : { rotate: -360 }}
        transition={{
          duration: isCardEngaged ? 18 : 34,
          repeat: Infinity,
          ease: "linear",
        }}
        className={`absolute inset-6 rounded-full border border-dashed transition-colors duration-300 ${
          isCardEngaged ? "border-teal-300/40" : "border-teal-400/20"
        }`}
      >
        <span className="absolute -bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-teal-300 shadow-[0_0_8px_#5eead4]" />
      </motion.div>

      {/* Center Glass Orb with DNA Helix SVG */}
      <motion.div
        animate={
          reducedMotion
            ? undefined
            : { y: [0, -6, 0], scale: isCardEngaged ? 1.03 : 1 }
        }
        transition={{
          y: { duration: 5, repeat: Infinity, ease: "easeInOut" },
          scale: { duration: 0.3 },
        }}
        className={`relative flex items-center justify-center rounded-full border border-white/20 bg-gradient-to-br from-white/15 via-emerald-500/10 to-teal-950/50 backdrop-blur-xl shadow-[inset_0_0_32px_rgba(52,211,153,0.22),0_20px_50px_rgba(0,0,0,0.45)] ${
          compact ? "h-28 w-28" : "h-44 w-44 xl:h-48 xl:w-48"
        }`}
      >
        {/* Specular highlight */}
        <div className="pointer-events-none absolute left-5 top-4 h-8 w-14 -rotate-25 rounded-full bg-white/20 blur-md" />

        {/* Animated SVG DNA Double Helix */}
        <motion.svg
          viewBox="0 0 120 140"
          className={compact ? "h-20 w-20" : "h-32 w-28"}
          fill="none"
          animate={reducedMotion ? undefined : { rotate: [-4, 4, -4] }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
        >
          {/* Base-pair rungs */}
          {[22, 38, 54, 70, 86, 102, 118].map((y, idx) => (
            <line
              key={y}
              x1={idx % 2 === 0 ? 34 : 42}
              y1={y}
              x2={idx % 2 === 0 ? 86 : 78}
              y2={y}
              stroke={accentStrokeAlt}
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeLinecap="round"
            />
          ))}

          {/* Strand A */}
          <motion.path
            d="M34 14 C86 34, 86 56, 34 76 C-18 96, 86 112, 86 128"
            stroke={accentStroke}
            strokeWidth="3.2"
            strokeLinecap="round"
            animate={
              reducedMotion
                ? undefined
                : { strokeDashoffset: [0, -24] }
            }
            strokeDasharray="10 4"
            transition={{ duration: isCardEngaged ? 2.5 : 5, repeat: Infinity, ease: "linear" }}
          />

          {/* Strand B */}
          <motion.path
            d="M86 14 C34 34, 34 56, 86 76 C138 96, 34 112, 34 128"
            stroke={accentStrokeAlt}
            strokeWidth="3.2"
            strokeLinecap="round"
            animate={
              reducedMotion
                ? undefined
                : { strokeDashoffset: [0, 24] }
            }
            strokeDasharray="10 4"
            transition={{ duration: isCardEngaged ? 2.5 : 5, repeat: Infinity, ease: "linear" }}
          />
        </motion.svg>
      </motion.div>

      {/* Floating Medical Icons (full mode only) */}
      {!compact && (
        <>
          {[
            { icon: Lock, pos: "top-6 right-8", delay: 0 },
            { icon: Stethoscope, pos: "top-16 left-2", delay: 0.8 },
            { icon: HeartPulse, pos: "bottom-14 left-4", delay: 1.5 },
            { icon: ShieldCheck, pos: "bottom-8 right-10", delay: 2.1 },
            { icon: Activity, pos: "top-1/2 -right-2", delay: 1.1 },
            { icon: Pill, pos: "bottom-2 left-1/3", delay: 1.8 },
          ].map(({ icon: Icon, pos, delay }, idx) => (
            <motion.div
              key={idx}
              animate={reducedMotion ? undefined : { y: [0, -7, 0] }}
              transition={{
                duration: 3.6 + (idx % 3) * 0.6,
                repeat: Infinity,
                ease: "easeInOut",
                delay,
              }}
              className={`absolute ${pos} flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#081915]/80 text-emerald-300 shadow-lg backdrop-blur-md`}
            >
              <Icon className="h-4 w-4" />
            </motion.div>
          ))}
        </>
      )}
    </div>
  );
}
