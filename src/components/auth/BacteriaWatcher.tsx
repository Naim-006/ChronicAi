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
          width={compact ? "112" : "172"}
          height={compact ? "112" : "172"}
          viewBox="0 0 200 210"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Pili / Antennae with bulb tips & rounded lobes */}
          <g strokeLinecap="round" strokeLinejoin="round">
            {/* Top-left & top-right bulb antennae */}
            <path d="M72 44 L58 24" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="56" cy="21" r="5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />

            <path d="M98 40 L108 20" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="109" cy="17" r="4.5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />

            <path d="M126 52 L144 38" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="147" cy="36" r="4.5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />

            {/* Left & right cyan/teal rounded lobes */}
            <path d="M84 40 L82 26" stroke="#38bdf8" strokeWidth="6" />
            <path d="M58 60 L46 52" stroke="#38bdf8" strokeWidth="5.5" />
            <path d="M56 106 L38 112" stroke="#38bdf8" strokeWidth="6" />
            <path d="M68 134 L54 142" stroke="#38bdf8" strokeWidth="5.5" />
            <path d="M138 98 L158 92" stroke="#14b8a6" strokeWidth="6" />
            <path d="M148 128 L166 126" stroke="#14b8a6" strokeWidth="5.5" />

            {/* Mid & bottom bulb antennae */}
            <path d="M56 80 L36 78" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="33" cy="78" r="5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />

            <path d="M132 76 L152 70" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="155" cy="69" r="4.5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />

            <path d="M146 112 L166 108" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="169" cy="107" r="4.5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />

            <path d="M142 152 L160 164" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="163" cy="166" r="5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />

            <path d="M124 166 L132 184" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="133" cy="187" r="5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />

            <path d="M104 168 L104 186" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="104" cy="189" r="4.5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />

            <path d="M84 156 L74 172" stroke="#15803d" strokeWidth="3.5" />
            <circle cx="72" cy="175" r="4.5" fill="#84cc16" stroke="#14532d" strokeWidth="2" />
          </g>

          {/* Organic Bean-Shaped Bacteria Body */}
          <path
            d="M88 38 C118 35, 138 56, 134 84 C131 100, 148 116, 152 134 C156 156, 136 174, 110 170 C84 166, 68 144, 62 122 C56 102, 50 86, 54 66 C58 48, 70 40, 88 38 Z"
            fill={`url(#${gradId})`}
            stroke={emotion === "scared" ? "#fb7185" : emotion === "nervous" ? "#f59e0b" : "#14532d"}
            strokeWidth="3.2"
          />

          {/* Inner Cell Membrane */}
          <path
            d="M89 45 C114 43, 130 60, 127 84 C124 101, 140 116, 144 133 C147 150, 131 165, 109 162 C88 159, 74 140, 69 120 C64 102, 58 87, 61 68 C64 53, 75 46, 89 45 Z"
            stroke="#bef264"
            strokeWidth="1.6"
            strokeOpacity="0.55"
            fill="none"
          />

          {/* Warm Amber/Orange Organelles */}
          <circle cx="102" cy="128" r="8" fill="#f59e0b" stroke="#78350f" strokeWidth="1.6" />
          <circle cx="116" cy="116" r="4.5" fill="#fbbf24" stroke="#78350f" strokeWidth="1.4" />
          <circle cx="128" cy="134" r="5" fill="#f59e0b" stroke="#78350f" strokeWidth="1.4" />
          <circle cx="106" cy="148" r="4.5" fill="#fbbf24" stroke="#78350f" strokeWidth="1.4" />
          <circle cx="126" cy="152" r="4" fill="#f59e0b" stroke="#78350f" strokeWidth="1.4" />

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
