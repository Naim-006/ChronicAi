"use client";

import React, { useEffect, useRef, useState } from "react";

export function AuthCustomCursor({ roleMode }: { roleMode: "doctor" | "patient" }) {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const isTouch =
      window.matchMedia("(pointer: coarse)").matches ||
      "ontouchstart" in window ||
      navigator.maxTouchPoints > 0;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isTouch || reducedMotion) return;

    setEnabled(true);

    let targetX = -100;
    let targetY = -100;
    let ringX = -100;
    let ringY = -100;
    let scale = 1;
    let pulseScale = 1;
    let hidden = true;
    let rafId = 0;

    const isTextTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
    };

    const isInteractiveTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      return Boolean(
        el.closest("button, a, [role='tab'], label[for='judge-toggle'], input[type='checkbox']")
      );
    };

    const onMouseMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      hidden = isTextTarget(e.target);
      scale = isInteractiveTarget(e.target) ? 1.65 : 1;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (isTextTarget(e.target)) return;
      pulseScale = 1.45;
      setTimeout(() => {
        pulseScale = 0.85;
      }, 90);
      setTimeout(() => {
        pulseScale = 1;
      }, 190);
    };

    const onMouseLeave = () => {
      hidden = true;
    };

    const tick = () => {
      ringX += (targetX - ringX) * 0.18;
      ringY += (targetY - ringY) * 0.18;

      if (dotRef.current) {
        dotRef.current.style.opacity = hidden ? "0" : "1";
        dotRef.current.style.transform = `translate3d(${targetX - 3}px, ${targetY - 3}px, 0)`;
      }
      if (ringRef.current) {
        ringRef.current.style.opacity = hidden ? "0" : "0.9";
        ringRef.current.style.transform = `translate3d(${ringX - 16}px, ${ringY - 16}px, 0) scale(${
          scale * pulseScale
        })`;
      }

      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mousedown", onMouseDown, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("mouseleave", onMouseLeave);
    };
  }, []);

  if (!enabled) return null;

  const dotColor = roleMode === "doctor" ? "bg-emerald-400" : "bg-teal-400";
  const ringBorder =
    roleMode === "doctor"
      ? "border-emerald-400/60 shadow-[0_0_16px_rgba(52,211,153,0.35)]"
      : "border-cyan-400/60 shadow-[0_0_16px_rgba(34,211,238,0.35)]";

  return (
    <>
      <div
        ref={dotRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 z-[9999] h-1.5 w-1.5 rounded-full transition-opacity duration-150 ${dotColor}`}
        style={{ opacity: 0 }}
      />
      <div
        ref={ringRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 z-[9998] h-8 w-8 rounded-full border transition-[opacity,border-color] duration-150 ${ringBorder}`}
        style={{ opacity: 0 }}
      />
    </>
  );
}
