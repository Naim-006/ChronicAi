"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

const HAPPY_LINES = [
  "I live in street foods! 🍜",
  "Fuchka is my cozy home! 😄",
  "Wash hands? Maybe later~ 🦠",
];

const SCARED_LINES = [
  "Don't kill me! 😱",
  "No antibiotics please!! 😭",
  "I'll leave the gut, I promise! 💧",
];

export function BacteriaWatcher() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });
  const [isBlinking, setIsBlinking] = useState(false);
  const [isScared, setIsScared] = useState(false);
  const [lineIndex, setLineIndex] = useState(0);
  const scareTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Track cursor for eyes + detect if cursor/focus is interacting with the form
  useEffect(() => {
    const triggerScared = (durationMs = 2400) => {
      setIsScared(true);
      if (scareTimeoutRef.current) clearTimeout(scareTimeoutRef.current);
      scareTimeoutRef.current = setTimeout(() => {
        // Stay scared if an input inside a form is still focused
        const active = document.activeElement;
        if (active && active.closest("form")) return;
        setIsScared(false);
      }, durationMs);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const dx = e.clientX - centerX;
        const dy = e.clientY - centerY;
        const angle = Math.atan2(dy, dx);
        const distance = Math.min(Math.hypot(dx, dy) / 28, 7.5);
        setPupilOffset({
          x: Math.cos(angle) * distance,
          y: Math.sin(angle) * distance,
        });
      }

      const target = e.target as HTMLElement | null;
      const active = document.activeElement;
      if (target && !target.closest("form") && !(active && active.closest("form"))) {
        setIsScared(false);
      }
    };

    const handleFormActivity = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("form")) {
        triggerScared(3000);
      }
    };

    const handleFocusOut = () => {
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || !active.closest("form")) {
          setIsScared(false);
        }
      }, 120);
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    document.addEventListener("focusin", handleFormActivity);
    document.addEventListener("input", handleFormActivity);
    document.addEventListener("pointerdown", handleFormActivity);
    document.addEventListener("focusout", handleFocusOut);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("focusin", handleFormActivity);
      document.removeEventListener("input", handleFormActivity);
      document.removeEventListener("pointerdown", handleFormActivity);
      document.removeEventListener("focusout", handleFocusOut);
      if (scareTimeoutRef.current) clearTimeout(scareTimeoutRef.current);
    };
  }, []);

  // Rotate speech bubble line every 4 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setLineIndex((i) => i + 1);
    }, 3600);
    return () => clearInterval(interval);
  }, []);

  // Natural blink when happy
  useEffect(() => {
    const interval = setInterval(() => {
      if (isScared) return;
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 140);
    }, 3800);
    return () => clearInterval(interval);
  }, [isScared]);

  const activeText = isScared
    ? SCARED_LINES[lineIndex % SCARED_LINES.length]
    : HAPPY_LINES[lineIndex % HAPPY_LINES.length];

  return (
    <div ref={containerRef} className="relative flex flex-col items-center justify-center select-none">
      {/* Speech Bubble */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${isScared ? "scared" : "happy"}-${activeText}`}
          initial={{ opacity: 0, y: 6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.94 }}
          transition={{ duration: 0.2 }}
          className={`relative mb-2 rounded-2xl border px-3.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md ${
            isScared
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-white/35 bg-white/95 text-emerald-900"
          }`}
        >
          {activeText}
          <span
            className={`absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r ${
              isScared ? "border-rose-200 bg-rose-50" : "border-white/35 bg-white/95"
            }`}
          />
        </motion.div>
      </AnimatePresence>

      {/* Soft glow behind microbe */}
      <div
        className={`pointer-events-none absolute top-14 h-44 w-44 rounded-full blur-2xl transition-colors duration-300 ${
          isScared ? "bg-rose-300/35" : "bg-emerald-300/30"
        }`}
      />

      <motion.div
        animate={
          isScared
            ? { x: [-2, 2, -2, 2, 0], y: [0, 2, 0], rotate: [-2, 2, -2, 0] }
            : { y: [0, -8, 0], rotate: [-1.5, 1.5, -1.5] }
        }
        transition={
          isScared
            ? { duration: 0.35, repeat: Infinity, ease: "easeInOut" }
            : { duration: 4.5, repeat: Infinity, ease: "easeInOut" }
        }
        className="relative"
      >
        <svg
          width="176"
          height="176"
          viewBox="0 0 200 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="Animated bacteria reacting to form interaction"
        >
          {/* Wiggling Cilia / Pili */}
          <g
            stroke={isScared ? "#fecdd3" : "#a7f3d0"}
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.88"
          >
            <line x1="100" y1="22" x2="100" y2="36" />
            <line x1="142" y1="34" x2="134" y2="46" />
            <line x1="168" y1="68" x2="155" y2="75" />
            <line x1="176" y1="108" x2="162" y2="108" />
            <line x1="162" y1="148" x2="150" y2="140" />
            <line x1="126" y1="174" x2="120" y2="160" />
            <line x1="74" y1="174" x2="80" y2="160" />
            <line x1="38" y1="148" x2="50" y2="140" />
            <line x1="24" y1="108" x2="38" y2="108" />
            <line x1="32" y1="68" x2="45" y2="75" />
            <line x1="58" y1="34" x2="66" y2="46" />
          </g>

          {/* Organic Capsule Body */}
          <path
            d="M100 34 C142 34, 168 62, 166 104 C164 146, 138 168, 100 166 C62 168, 36 146, 34 104 C32 62, 58 34, 100 34 Z"
            fill="url(#bacteriaGrad)"
            stroke={isScared ? "#fecdd3" : "#d1fae5"}
            strokeWidth="3"
          />

          {/* Organelles */}
          <circle cx="58" cy="132" r="7" fill="#059669" opacity="0.35" />
          <circle cx="144" cy="128" r="9" fill="#059669" opacity="0.3" />
          <circle cx="132" cy="58" r="5" fill="#6ee7b7" opacity="0.45" />

          {/* Worried Eyebrows when Scared */}
          {isScared && (
            <g stroke="#064e3b" strokeWidth="3.5" strokeLinecap="round">
              <path d="M62 72 L86 66" />
              <path d="M138 72 L114 66" />
            </g>
          )}

          {/* Left Eye Sclera */}
          <ellipse
            cx="77"
            cy="92"
            rx={isScared ? 17 : 16}
            ry={isBlinking ? 2 : isScared ? 19 : 18}
            fill="white"
            className="transition-all duration-100"
          />
          {/* Right Eye Sclera */}
          <ellipse
            cx="123"
            cy="92"
            rx={isScared ? 17 : 16}
            ry={isBlinking ? 2 : isScared ? 19 : 18}
            fill="white"
            className="transition-all duration-100"
          />

          {/* Cursor-Tracking Pupils */}
          {!isBlinking && (
            <>
              <circle
                cx={77 + pupilOffset.x}
                cy={92 + pupilOffset.y}
                r={isScared ? 6.5 : 8}
                fill="#064e3b"
              />
              <circle
                cx={74 + pupilOffset.x * 1.05}
                cy={89 + pupilOffset.y * 1.05}
                r="2.5"
                fill="white"
              />

              <circle
                cx={123 + pupilOffset.x}
                cy={92 + pupilOffset.y}
                r={isScared ? 6.5 : 8}
                fill="#064e3b"
              />
              <circle
                cx={120 + pupilOffset.x * 1.05}
                cy={89 + pupilOffset.y * 1.05}
                r="2.5"
                fill="white"
              />
            </>
          )}

          {/* Crying Teardrops when Scared */}
          {isScared && (
            <g>
              <motion.path
                d="M68 110 C64 118, 64 124, 68 126 C72 124, 72 118, 68 110 Z"
                fill="#38bdf8"
                animate={{ y: [0, 12, 0], opacity: [0.95, 0.3, 0.95] }}
                transition={{ duration: 0.9, repeat: Infinity }}
              />
              <motion.path
                d="M132 110 C128 118, 128 124, 132 126 C136 124, 136 118, 132 110 Z"
                fill="#38bdf8"
                animate={{ y: [0, 12, 0], opacity: [0.95, 0.3, 0.95] }}
                transition={{ duration: 0.9, delay: 0.35, repeat: Infinity }}
              />
            </g>
          )}

          {/* Mouth: Happy Smile vs Scared Trembling "O" */}
          {isScared ? (
            <ellipse
              cx="100"
              cy="128"
              rx="10"
              ry="12"
              fill="#064e3b"
              stroke="#a7f3d0"
              strokeWidth="2"
            />
          ) : (
            <path
              d="M84 122 Q100 134 116 122"
              stroke="#064e3b"
              strokeWidth="4.5"
              strokeLinecap="round"
              fill="none"
            />
          )}

          <defs>
            <linearGradient
              id="bacteriaGrad"
              x1="34"
              y1="34"
              x2="166"
              y2="168"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#34d399" />
              <stop offset="0.55" stopColor="#10b981" />
              <stop offset="1" stopColor="#0d9488" />
            </linearGradient>
          </defs>
        </svg>
      </motion.div>
    </div>
  );
}
