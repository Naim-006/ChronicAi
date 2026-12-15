"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

export function BacteriaWatcher() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });
  const [isBlinking, setIsBlinking] = useState(false);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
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
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, []);

  // Natural periodic blink
  useEffect(() => {
    const interval = setInterval(() => {
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 150);
    }, 3800);
    return () => clearInterval(interval);
  }, []);

  return (
    <div ref={containerRef} className="relative flex items-center justify-center select-none">
      {/* Soft glow behind microbe */}
      <div className="pointer-events-none absolute h-48 w-48 rounded-full bg-emerald-300/30 blur-2xl" />

      <motion.div
        animate={{ y: [0, -8, 0], rotate: [-1.5, 1.5, -1.5] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
        className="relative"
      >
        <svg
          width="190"
          height="190"
          viewBox="0 0 200 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="Animated friendly bacteria watching cursor"
        >
          {/* Wiggling Cilia / Pili around body */}
          <g stroke="#a7f3d0" strokeWidth="5" strokeLinecap="round" opacity="0.85">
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

          {/* Organic Capsule / Bacteria Body */}
          <path
            d="M100 34 C142 34, 168 62, 166 104 C164 146, 138 168, 100 166 C62 168, 36 146, 34 104 C32 62, 58 34, 100 34 Z"
            fill="url(#bacteriaGrad)"
            stroke="#d1fae5"
            strokeWidth="3"
          />

          {/* Subtle Spots / Organelles */}
          <circle cx="58" cy="132" r="7" fill="#059669" opacity="0.35" />
          <circle cx="144" cy="128" r="9" fill="#059669" opacity="0.3" />
          <circle cx="132" cy="58" r="5" fill="#6ee7b7" opacity="0.45" />

          {/* Left Eye Sclera */}
          <ellipse
            cx="77"
            cy="92"
            rx="16"
            ry={isBlinking ? 2 : 18}
            fill="white"
            className="transition-all duration-100"
          />
          {/* Right Eye Sclera */}
          <ellipse
            cx="123"
            cy="92"
            rx="16"
            ry={isBlinking ? 2 : 18}
            fill="white"
            className="transition-all duration-100"
          />

          {/* Cursor-Tracking Pupils */}
          {!isBlinking && (
            <>
              <circle
                cx={77 + pupilOffset.x}
                cy={92 + pupilOffset.y}
                r="8"
                fill="#064e3b"
              />
              <circle
                cx={74 + pupilOffset.x * 1.05}
                cy={89 + pupilOffset.y * 1.05}
                r="2.8"
                fill="white"
              />

              <circle
                cx={123 + pupilOffset.x}
                cy={92 + pupilOffset.y}
                r="8"
                fill="#064e3b"
              />
              <circle
                cx={120 + pupilOffset.x * 1.05}
                cy={89 + pupilOffset.y * 1.05}
                r="2.8"
                fill="white"
              />
            </>
          )}

          {/* Friendly Smile */}
          <path
            d="M84 122 Q100 134 116 122"
            stroke="#064e3b"
            strokeWidth="4.5"
            strokeLinecap="round"
            fill="none"
          />

          <defs>
            <linearGradient id="bacteriaGrad" x1="34" y1="34" x2="166" y2="168" gradientUnits="userSpaceOnUse">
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
