"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring } from "framer-motion";

type EmotionState = "happy" | "nervous" | "scared" | "giggle";

const LINES_BY_EMOTION: Record<EmotionState, string[]> = {
  happy: [
    "I live in street foods! 🍜",
    "Fuchka is my cozy home! 😄",
    "Chotpoti & jhalmuri = heaven 🦠",
  ],
  nervous: [
    "Wait... why are you near the form? 👀",
    "Please don't log in... 🥺",
    "Hey, step away from that button!",
  ],
  scared: [
    "Don't kill me! 🥺",
    "No antibiotics please!! 😭",
    "I'll leave the gut, I promise! 💧",
  ],
  giggle: [
    "Hehe! I live in fuchka! 🥟",
    "That tickles! Street food forever~ 😄",
    "Catch me in the pani puri! 🦠",
  ],
};

export function BacteriaWatcher() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isBlinking, setIsBlinking] = useState(false);
  const [emotion, setEmotion] = useState<EmotionState>("happy");
  const [lineIndex, setLineIndex] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Buttery-smooth spring-physics pupil tracking
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const pupilX = useSpring(rawX, { stiffness: 220, damping: 20, mass: 0.5 });
  const pupilY = useSpring(rawY, { stiffness: 220, damping: 20, mass: 0.5 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const angle = Math.atan2(dy, dx);
        const dist = Math.min(Math.hypot(dx, dy) / 30, 6.5);
        rawX.set(Math.cos(angle) * dist);
        rawY.set(Math.sin(angle) * dist);
      }

      const active = document.activeElement;
      if (active && active.closest("form")) {
        setEmotion("scared");
        return;
      }

      const formEl = document.querySelector("form");
      if (formEl) {
        const fRect = formEl.getBoundingClientRect();
        const clampedX = Math.max(fRect.left, Math.min(e.clientX, fRect.right));
        const clampedY = Math.max(fRect.top, Math.min(e.clientY, fRect.bottom));
        const distToForm = Math.hypot(e.clientX - clampedX, e.clientY - clampedY);

        if (distToForm === 0) {
          setEmotion((prev) => (prev === "giggle" ? "giggle" : "scared"));
        } else if (distToForm < 95) {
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
  }, [rawX, rawY]);

  useEffect(() => {
    const interval = setInterval(() => {
      setLineIndex((i) => i + 1);
    }, 3600);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      if (emotion === "scared" || emotion === "giggle") return;
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 130);
    }, 3800);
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

  const mouthPath =
    emotion === "happy"
      ? "M 86 122 Q 100 135 114 122"
      : emotion === "giggle"
      ? "M 83 119 Q 100 139 117 119"
      : emotion === "nervous"
      ? "M 88 125 Q 100 122 112 125"
      : "M 92 126 Q 100 118 108 126 Q 100 136 92 126";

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
          className={`relative mb-3 rounded-2xl border px-3.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition-colors duration-300 ${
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

      {/* Soft Aura */}
      <motion.div
        animate={{
          scale: emotion === "giggle" ? 1.12 : emotion === "scared" ? 0.95 : 1,
          opacity: emotion === "scared" ? 0.45 : 0.3,
        }}
        transition={{ duration: 0.4 }}
        className={`pointer-events-none absolute top-14 h-40 w-40 rounded-full blur-2xl transition-colors duration-500 ${
          emotion === "scared"
            ? "bg-rose-300"
            : emotion === "nervous"
            ? "bg-amber-300"
            : "bg-emerald-300"
        }`}
      />

      {/* Cute Kawaii Microbe */}
      <motion.button
        type="button"
        onClick={handleMascotClick}
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.94 }}
        animate={
          emotion === "scared"
            ? { x: [-1.8, 1.8, -1.8, 1.8, 0], y: [0, 1.5, 0] }
            : emotion === "giggle"
            ? { y: [0, -10, 0, -5, 0], rotate: [-3, 3, -2, 0] }
            : emotion === "nervous"
            ? { y: [0, -3, 0], rotate: [-1, 0, -1] }
            : { y: [0, -7, 0], rotate: [-1.2, 1.2, -1.2] }
        }
        transition={
          emotion === "scared"
            ? { duration: 0.45, repeat: Infinity, ease: "easeInOut" }
            : emotion === "giggle"
            ? { duration: 0.6, ease: "easeOut" }
            : { duration: 4.4, repeat: Infinity, ease: "easeInOut" }
        }
        aria-label="Click friendly bacteria mascot"
        className="relative cursor-pointer focus:outline-none"
      >
        <svg
          width="172"
          height="172"
          viewBox="0 0 200 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Cute Rounded Antennae / Nubbins */}
          <circle cx="62" cy="40" r="10" fill="#34d399" stroke="#d1fae5" strokeWidth="2.5" />
          <circle cx="138" cy="40" r="10" fill="#34d399" stroke="#d1fae5" strokeWidth="2.5" />
          <circle cx="32" cy="106" r="9" fill="#10b981" stroke="#d1fae5" strokeWidth="2.5" />
          <circle cx="168" cy="106" r="9" fill="#10b981" stroke="#d1fae5" strokeWidth="2.5" />

          {/* Smooth Plump Body */}
          <rect
            x="38"
            y="38"
            width="124"
            height="128"
            rx="58"
            fill="url(#kawaiiBodyGrad)"
            stroke="#d1fae5"
            strokeWidth="3.5"
          />

          {/* Soft Top Glossy Highlight */}
          <ellipse
            cx="78"
            cy="58"
            rx="24"
            ry="10"
            transform="rotate(-18 78 58)"
            fill="white"
            opacity="0.28"
          />

          {/* Cute Rosy Cheeks */}
          <ellipse
            cx="59"
            cy="113"
            rx="10"
            ry="6"
            fill={emotion === "scared" ? "#fda4af" : "#fb7185"}
            opacity={emotion === "giggle" ? 0.65 : 0.45}
          />
          <ellipse
            cx="141"
            cy="113"
            rx="10"
            ry="6"
            fill={emotion === "scared" ? "#fda4af" : "#fb7185"}
            opacity={emotion === "giggle" ? 0.65 : 0.45}
          />

          {/* Sweat Drop when Nervous */}
          {emotion === "nervous" && (
            <motion.path
              d="M148 56 C144 64, 144 70, 148 72 C152 70, 152 64, 148 56 Z"
              fill="#7dd3fc"
              animate={{ y: [0, 5, 0], opacity: [0.95, 0.45, 0.95] }}
              transition={{ duration: 1.2, repeat: Infinity }}
            />
          )}

          {/* Eyes: Happy Giggle (^ ^) vs Smooth Spring-Tracked Eyes */}
          {emotion === "giggle" ? (
            <g stroke="#064e3b" strokeWidth="4.5" strokeLinecap="round" fill="none">
              <path d="M64 95 Q76 80 88 95" />
              <path d="M112 95 Q124 80 136 95" />
            </g>
          ) : (
            <>
              <ellipse
                cx="76"
                cy="93"
                rx="15"
                ry={isBlinking ? 2 : emotion === "scared" ? 17 : 16}
                fill="white"
                className="transition-all duration-100"
              />
              <ellipse
                cx="124"
                cy="93"
                rx="15"
                ry={isBlinking ? 2 : emotion === "scared" ? 17 : 16}
                fill="white"
                className="transition-all duration-100"
              />

              {!isBlinking && (
                <>
                  <motion.circle
                    cx={76}
                    cy={93}
                    style={{ x: pupilX, y: pupilY }}
                    r={emotion === "scared" ? 5.8 : emotion === "nervous" ? 6.8 : 7.8}
                    fill="#064e3b"
                  />
                  <motion.circle
                    cx={73}
                    cy={90}
                    style={{ x: pupilX, y: pupilY }}
                    r="2.6"
                    fill="white"
                  />

                  <motion.circle
                    cx={124}
                    cy={93}
                    style={{ x: pupilX, y: pupilY }}
                    r={emotion === "scared" ? 5.8 : emotion === "nervous" ? 6.8 : 7.8}
                    fill="#064e3b"
                  />
                  <motion.circle
                    cx={121}
                    cy={90}
                    style={{ x: pupilX, y: pupilY }}
                    r="2.6"
                    fill="white"
                  />
                </>
              )}
            </>
          )}

          {/* Soft Teardrops when Scared */}
          {emotion === "scared" && (
            <g>
              <motion.path
                d="M67 110 C63 117, 63 123, 67 125 C71 123, 71 117, 67 110 Z"
                fill="#7dd3fc"
                animate={{ y: [0, 10, 0], opacity: [0.95, 0.3, 0.95] }}
                transition={{ duration: 0.9, repeat: Infinity }}
              />
              <motion.path
                d="M133 110 C129 117, 129 123, 133 125 C137 123, 137 117, 133 110 Z"
                fill="#7dd3fc"
                animate={{ y: [0, 10, 0], opacity: [0.95, 0.3, 0.95] }}
                transition={{ duration: 0.9, delay: 0.35, repeat: Infinity }}
              />
            </g>
          )}

          {/* Smooth Morphing Mouth */}
          <motion.path
            animate={{ d: mouthPath }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            stroke="#064e3b"
            strokeWidth="4.2"
            strokeLinecap="round"
            fill={emotion === "scared" ? "#064e3b" : "none"}
          />

          <defs>
            <linearGradient
              id="kawaiiBodyGrad"
              x1="45"
              y1="38"
              x2="155"
              y2="166"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#6ee7b7" />
              <stop offset="0.5" stopColor="#10b981" />
              <stop offset="1" stopColor="#0d9488" />
            </linearGradient>
          </defs>
        </svg>
      </motion.button>
    </div>
  );
}
