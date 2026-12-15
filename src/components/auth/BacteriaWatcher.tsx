"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

type EmotionState = "happy" | "nervous" | "scared" | "giggle";

const LINES_BY_EMOTION: Record<EmotionState, string[]> = {
  happy: [
    "I live in street foods! 🍜",
    "Fuchka is my cozy home! 😄",
    "Chotpoti & jhalmuri = heaven 🦠",
  ],
  nervous: [
    "Wait... why are you near the form? 👀",
    "Please don't log in... 😰",
    "Hey, step away from that button!",
  ],
  scared: [
    "Don't kill me! 😱",
    "No antibiotics please!! 😭",
    "I'll leave the gut, I promise! 💧",
  ],
  giggle: [
    "Hehe! I live in fuchka! 🥟",
    "That tickles! Street food forever~ 😄",
    "Catch me in the pani puri! 🦠",
  ],
};

export function BacteriaWatcher({ compact = false }: { compact?: boolean }) {
  const gradId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });
  const [isBlinking, setIsBlinking] = useState(false);
  const [emotion, setEmotion] = useState<EmotionState>("happy");
  const [lineIndex, setLineIndex] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const angle = Math.atan2(dy, dx);
        const dist = Math.min(Math.hypot(dx, dy) / 28, 7.5);
        setPupilOffset({
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
        });
      }

      // Progressive proximity emotion based on distance to the <form> (no click needed)
      const formEl = document.querySelector("form");
      const active = document.activeElement;
      if (active && active.closest("form")) {
        setEmotion((prev) => (prev === "giggle" ? "giggle" : "scared"));
        return;
      }

      if (formEl) {
        const fRect = formEl.getBoundingClientRect();
        const clampedX = Math.max(fRect.left, Math.min(e.clientX, fRect.right));
        const clampedY = Math.max(fRect.top, Math.min(e.clientY, fRect.bottom));
        const distToForm = Math.hypot(e.clientX - clampedX, e.clientY - clampedY);

        if (distToForm <= 10) {
          setEmotion((prev) => (prev === "giggle" ? "giggle" : "scared"));
        } else if (distToForm < 140) {
          setEmotion((prev) => (prev === "giggle" ? "giggle" : "nervous"));
        } else {
          setEmotion((prev) => (prev === "giggle" ? "giggle" : "happy"));
        }
      }
    };

    const handleFormActivity = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("form")) {
        setEmotion("scared");
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          const active = document.activeElement;
          if (!active || !active.closest("form")) {
            setEmotion("nervous");
          }
        }, 2500);
      }
    };

    const handleFocusOut = () => {
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || !active.closest("form")) {
          setEmotion("happy");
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
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Cycle lines slower and smoothly one after another
  useEffect(() => {
    const interval = setInterval(() => {
      setLineIndex((i) => i + 1);
    }, 5500);
    return () => clearInterval(interval);
  }, []);

  // Natural blinking
  useEffect(() => {
    const interval = setInterval(() => {
      if (emotion === "scared") return;
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 130);
    }, 3600);
    return () => clearInterval(interval);
  }, [emotion]);

  const handleMascotClick = () => {
    setEmotion("giggle");
    setLineIndex((i) => i + 1);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setEmotion("happy"), 2400);
  };

  const lines = LINES_BY_EMOTION[emotion];
  const activeText = lines[lineIndex % lines.length];

  // Smoothly morphed mouth path per emotional state
  const mouthPath =
    emotion === "happy"
      ? "M 82 120 Q 100 136 118 120"
      : emotion === "giggle"
      ? "M 80 118 Q 100 140 120 118"
      : emotion === "nervous"
      ? "M 84 125 Q 100 121 116 125"
      : "M 90 126 Q 100 116 110 126 Q 100 138 90 126";

  return (
    <div ref={containerRef} className="relative flex flex-col items-center justify-center select-none">
      {/* Speech Bubble */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${emotion}-${activeText}`}
          initial={{ opacity: 0, y: 6, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.94 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className={`relative mb-2 rounded-2xl border px-3.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition-colors duration-300 ${
            emotion === "scared"
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : emotion === "nervous"
              ? "border-amber-200 bg-amber-50 text-amber-800"
              : "border-white/40 bg-white/95 text-emerald-900"
          }`}
        >
          {activeText}
          <span
            className={`absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r transition-colors duration-300 ${
              emotion === "scared"
                ? "border-rose-200 bg-rose-50"
                : emotion === "nervous"
                ? "border-amber-200 bg-amber-50"
                : "border-white/40 bg-white/95"
            }`}
          />
        </motion.div>
      </AnimatePresence>

      {/* Dynamic Ambient Glow */}
      <motion.div
        animate={{
          scale: emotion === "scared" ? 0.92 : emotion === "giggle" ? 1.12 : 1,
          opacity: emotion === "scared" ? 0.45 : 0.3,
        }}
        transition={{ duration: 0.4 }}
        className={`pointer-events-none absolute top-12 h-40 w-40 rounded-full blur-2xl transition-colors duration-500 ${
          emotion === "scared"
            ? "bg-rose-300"
            : emotion === "nervous"
            ? "bg-amber-300"
            : "bg-emerald-300"
        }`}
      />

      {/* Interactive Clickable Bacteria (no harsh vibration when scared) */}
      <motion.button
        type="button"
        onClick={handleMascotClick}
        whileTap={{ scale: 0.94 }}
        animate={
          emotion === "scared"
            ? { y: [0, 5, 0], scale: 0.97 }
            : emotion === "giggle"
            ? { y: [0, -10, 0, -5, 0], rotate: [-3, 3, -2, 0], scale: [1, 1.05, 1] }
            : emotion === "nervous"
            ? { y: [0, -3, 0] }
            : { y: [0, -7, 0], rotate: [-1.2, 1.2, -1.2] }
        }
        transition={
          emotion === "scared"
            ? { duration: 2.2, repeat: Infinity, ease: "easeInOut" }
            : emotion === "giggle"
            ? { duration: 0.6, ease: "easeOut" }
            : { duration: 4.5, repeat: Infinity, ease: "easeInOut" }
        }
        aria-label="Click friendly bacteria mascot"
        className="relative cursor-pointer focus:outline-none"
      >
        <svg
          width={compact ? "108" : "168"}
          height={compact ? "108" : "168"}
          viewBox="0 0 200 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Cilia / Pili */}
          <g
            stroke={emotion === "scared" ? "#fecdd3" : emotion === "nervous" ? "#fde68a" : "#a7f3d0"}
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

          {/* Capsule Body */}
          <path
            d="M100 34 C142 34, 168 62, 166 104 C164 146, 138 168, 100 166 C62 168, 36 146, 34 104 C32 62, 58 34, 100 34 Z"
            fill={`url(#${gradId})`}
            stroke={emotion === "scared" ? "#fecdd3" : emotion === "nervous" ? "#fde68a" : "#d1fae5"}
            strokeWidth="3"
          />

          {/* Organelles */}
          <circle cx="58" cy="132" r="7" fill="#059669" opacity="0.35" />
          <circle cx="144" cy="128" r="9" fill="#059669" opacity="0.3" />
          <circle cx="132" cy="58" r="5" fill="#6ee7b7" opacity="0.45" />

          {/* Sweat Drop when Nervous */}
          {emotion === "nervous" && (
            <motion.path
              d="M150 56 C146 64, 146 70, 150 72 C154 70, 154 64, 150 56 Z"
              fill="#38bdf8"
              animate={{ y: [0, 6, 0], opacity: [0.9, 0.4, 0.9] }}
              transition={{ duration: 1.2, repeat: Infinity }}
            />
          )}

          {/* Smooth Morphing Eyebrows */}
          <motion.path
            animate={{
              d:
                emotion === "scared"
                  ? "M 62 72 L 86 64"
                  : emotion === "nervous"
                  ? "M 62 70 L 86 68"
                  : "M 64 68 L 86 68",
            }}
            transition={{ duration: 0.25 }}
            stroke="#064e3b"
            strokeWidth="3.5"
            strokeLinecap="round"
            opacity={emotion === "happy" ? 0.35 : 0.9}
          />
          <motion.path
            animate={{
              d:
                emotion === "scared"
                  ? "M 138 72 L 114 64"
                  : emotion === "nervous"
                  ? "M 138 70 L 114 68"
                  : "M 136 68 L 114 68",
            }}
            transition={{ duration: 0.25 }}
            stroke="#064e3b"
            strokeWidth="3.5"
            strokeLinecap="round"
            opacity={emotion === "happy" ? 0.35 : 0.9}
          />

          {/* Left & Right Eye Sclera */}
          <ellipse
            cx="77"
            cy="92"
            rx={emotion === "scared" ? 17 : 16}
            ry={isBlinking ? 2 : emotion === "scared" ? 19 : 18}
            fill="white"
            className="transition-all duration-100"
          />
          <ellipse
            cx="123"
            cy="92"
            rx={emotion === "scared" ? 17 : 16}
            ry={isBlinking ? 2 : emotion === "scared" ? 19 : 18}
            fill="white"
            className="transition-all duration-100"
          />

          {/* Pupils */}
          {!isBlinking && (
            <>
              <circle
                cx={77 + pupilOffset.x}
                cy={92 + pupilOffset.y}
                r={emotion === "scared" ? 5.8 : emotion === "nervous" ? 7 : 8}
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
                r={emotion === "scared" ? 5.8 : emotion === "nervous" ? 7 : 8}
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

          {/* Teardrops when Scared */}
          {emotion === "scared" && (
            <g>
              <motion.path
                d="M68 110 C64 118, 64 124, 68 126 C72 124, 72 118, 68 110 Z"
                fill="#38bdf8"
                animate={{ y: [0, 12, 0], opacity: [0.95, 0.3, 0.95] }}
                transition={{ duration: 0.85, repeat: Infinity }}
              />
              <motion.path
                d="M132 110 C128 118, 128 124, 132 126 C136 124, 136 118, 132 110 Z"
                fill="#38bdf8"
                animate={{ y: [0, 12, 0], opacity: [0.95, 0.3, 0.95] }}
                transition={{ duration: 0.85, delay: 0.35, repeat: Infinity }}
              />
            </g>
          )}

          {/* Smooth Morphing Mouth */}
          <motion.path
            animate={{ d: mouthPath }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            stroke="#064e3b"
            strokeWidth="4.5"
            strokeLinecap="round"
            fill={emotion === "scared" ? "#064e3b" : "none"}
          />

          <defs>
            <linearGradient
              id={gradId}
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
      </motion.button>
    </div>
  );
}
