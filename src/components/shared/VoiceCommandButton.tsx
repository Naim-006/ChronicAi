"use client";

import React, { useState, useRef, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Mic,
  MicOff,
  X,
  Loader2,
  CheckCircle2,
  Sparkles,
  Send,
  Volume2,
  VolumeX,
  ArrowRight,
  Stethoscope,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useTheme } from "@/context/ThemeContext";
import { useLanguage } from "@/context/LanguageContext";
import { cn } from "@/lib/utils";

interface ExecutedAction {
  type: string;
  label: string;
  status: "done" | "skipped";
}

interface DoctorResult {
  name: string;
  specialty?: string | null;
  hospital?: string | null;
  source: string;
}

interface VoiceCommandResult {
  success: boolean;
  transcript?: string;
  detected_language?: "bn" | "en";
  spoken_reply?: string;
  navigation?: { path: string; label?: string } | null;
  executed_actions?: ExecutedAction[];
  doctors_found?: DoctorResult[];
  ui_action?: { type: string; value?: string } | null;
  copilot_handoff_query?: string | null;
  error?: string;
}

type RecogLangMode = "auto" | "bn-BD" | "en-US";

const ORB_SIZE = 44;

function getBounds(width: number, height: number) {
  const isMobile = width < 1024;
  return {
    minX: 12,
    maxX: Math.max(12, width - ORB_SIZE - 12),
    minY: isMobile ? 72 : 84,
    maxY: Math.max(isMobile ? 72 : 84, height - ORB_SIZE - (isMobile ? 96 : 20)),
  };
}

function clampPos(x: number, y: number, width: number, height: number) {
  const b = getBounds(width, height);
  return {
    x: Math.min(Math.max(x, b.minX), b.maxX),
    y: Math.min(Math.max(y, b.minY), b.maxY),
  };
}

function GeminiWaveform({ active }: { active: boolean }) {
  const bars = [0.45, 0.9, 0.65, 1.0, 0.55];
  return (
    <div className="flex items-center justify-center gap-0.5 h-5">
      {bars.map((peak, i) => (
        <motion.span
          key={i}
          className="w-1 rounded-full bg-gradient-to-t from-emerald-400 via-teal-300 to-cyan-300"
          animate={
            active
              ? {
                  height: ["5px", `${Math.round(peak * 18)}px`, "7px", `${Math.round(peak * 15)}px`, "5px"],
                  opacity: [0.7, 1, 0.85, 1, 0.7],
                }
              : { height: "5px", opacity: 0.45 }
          }
          transition={
            active
              ? {
                  duration: 0.85 + i * 0.12,
                  repeat: Infinity,
                  ease: "easeInOut",
                }
              : { duration: 0.25 }
          }
        />
      ))}
    </div>
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || "");
      const idx = dataUrl.indexOf(",");
      resolve(idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function VoiceCommandButton() {
  const pathname = usePathname();
  const router = useRouter();
  const { setTheme, toggleTheme } = useTheme();
  const { language, setLanguage } = useLanguage();

  const [isOpen, setIsOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [langMode, setLangMode] = useState<RecogLangMode>("auto");
  const [transcript, setTranscript] = useState("");
  const [result, setResult] = useState<VoiceCommandResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [orbPos, setOrbPos] = useState<{ x: number; y: number } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const isOpenRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechHintRef = useRef("");
  const recognitionRef = useRef<any>(null);
  const shouldProcessOnStopRef = useRef(false);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsObjectUrlRef = useRef<string | null>(null);

  const stopTtsPlayback = () => {
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.src = "";
      } catch {}
      ttsAudioRef.current = null;
    }
    if (ttsObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(ttsObjectUrlRef.current);
      } catch {}
      ttsObjectUrlRef.current = null;
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {}
  };

  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  const killMicrophone = (processRecorded = false) => {
    shouldProcessOnStopRef.current = processRecorded;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {}
      audioCtxRef.current = null;
    }

    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {}
    }

    const mr = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (mr && mr.state !== "inactive") {
      try {
        mr.stop();
      } catch {}
    } else if (!processRecorded) {
      chunksRef.current = [];
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      mediaStreamRef.current = null;
    }

    setIsListening(false);
  };

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (!isOpen) {
      killMicrophone(false);
      stopTtsPlayback();
    }
  }, [isOpen]);

  useEffect(() => {
    killMicrophone(false);
  }, [pathname]);

  useEffect(() => {
    const handleVisibilityOrHide = () => {
      if (document.hidden) {
        killMicrophone(false);
        stopTtsPlayback();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityOrHide);
    window.addEventListener("pagehide", handleVisibilityOrHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityOrHide);
      window.removeEventListener("pagehide", handleVisibilityOrHide);
    };
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        killMicrophone(false);
        if (!isProcessing) {
          setIsOpen(false);
        }
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen, isProcessing]);

  useEffect(() => {
    return () => {
      killMicrophone(false);
      stopTtsPlayback();
    };
  }, []);

  useEffect(() => {
    const initAndClamp = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setOrbPos((prev) => {
        if (!prev) {
          const isMobile = w < 1024;
          const defaultX = w - ORB_SIZE - (isMobile ? 16 : 24);
          const defaultY =
            pathname === "/assistant"
              ? h - ORB_SIZE - (isMobile ? 148 : 96)
              : h - ORB_SIZE - (isMobile ? 104 : 24);
          return clampPos(defaultX, defaultY, w, h);
        }
        return clampPos(prev.x, prev.y, w, h);
      });
    };
    initAndClamp();
    window.addEventListener("resize", initAndClamp);
    return () => window.removeEventListener("resize", initAndClamp);
  }, [pathname]);

  const speakReply = async (text: string, lang: "bn" | "en") => {
    if (!ttsEnabled || typeof window === "undefined" || !text.trim()) return;
    stopTtsPlayback();

    try {
      const resp = await fetch("/api/assistant/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, language: lang }),
      });
      if (resp.ok) {
        const blob = await resp.blob();
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          ttsObjectUrlRef.current = url;
          const audio = new Audio(url);
          ttsAudioRef.current = audio;
          audio.onended = () => {
            if (ttsObjectUrlRef.current === url) {
              URL.revokeObjectURL(url);
              ttsObjectUrlRef.current = null;
            }
          };
          await audio.play();
          return;
        }
      }
    } catch {}

    // Fallback to browser SpeechSynthesis only if a matching language voice exists
    if ("speechSynthesis" in window) {
      try {
        const voices = window.speechSynthesis.getVoices();
        const matched = voices.find((v) =>
          v.lang.toLowerCase().startsWith(lang === "bn" ? "bn" : "en")
        );
        if (!matched && lang === "bn") return;
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang === "bn" ? "bn-BD" : "en-US";
        if (matched) utter.voice = matched;
        utter.rate = 1.0;
        window.speechSynthesis.speak(utter);
      } catch {}
    }
  };

  const executePayload = async (payload: {
    transcript?: string;
    audioBase64?: string;
    mimeType?: string;
  }) => {
    setIsProcessing(true);
    setErrorMsg(null);
    setResult(null);

    try {
      const resp = await fetch("/api/voice/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          currentPath: pathname,
        }),
      });
      const data: VoiceCommandResult = await resp.json();
      if (!resp.ok || !data.success) {
        setErrorMsg(data.error || "Could not process voice command.");
        setIsProcessing(false);
        return;
      }

      if (data.transcript) {
        setTranscript(data.transcript);
      }
      setResult(data);

      if (data.spoken_reply) {
        speakReply(data.spoken_reply, data.detected_language || "en");
      }

      if (data.ui_action?.type === "toggle_theme") {
        toggleTheme();
      } else if (
        data.ui_action?.type === "set_theme" &&
        (data.ui_action.value === "dark" || data.ui_action.value === "light")
      ) {
        setTheme(data.ui_action.value);
      } else if (
        data.ui_action?.type === "set_language" &&
        (data.ui_action.value === "en" || data.ui_action.value === "bn" || data.ui_action.value === "es")
      ) {
        setLanguage(data.ui_action.value);
      }

      if (data.executed_actions && data.executed_actions.length > 0) {
        window.dispatchEvent(new CustomEvent("chronicai:voice-action", { detail: data }));
        router.refresh();
      }

      if (data.navigation?.path) {
        const target = data.copilot_handoff_query
          ? `${data.navigation.path}?q=${encodeURIComponent(data.copilot_handoff_query)}`
          : data.navigation.path;
        setTimeout(() => {
          router.push(target);
        }, 120);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Network error while executing command.");
    } finally {
      setIsProcessing(false);
    }
  };

  const startLiveHintSpeech = (overrideMode?: RecogLangMode) => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const activeMode = overrideMode || langMode;
    const recogLang =
      activeMode === "auto" ? (language === "bn" ? "bn-BD" : "en-US") : activeMode;

    const rec = new SpeechRecognition();
    rec.lang = recogLang;
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (event: any) => {
      let text = "";
      for (let i = 0; i < event.results.length; i++) {
        text += (event.results[i][0]?.transcript || "") + " ";
      }
      const trimmed = text.trim();
      if (trimmed) {
        speechHintRef.current = trimmed;
        setTranscript(trimmed);
      }
    };
    rec.onerror = () => {};
    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {}
  };

  const startListening = async (overrideMode?: RecogLangMode) => {
    setIsOpen(true);
    setErrorMsg(null);
    setResult(null);
    killMicrophone(false);
    speechHintRef.current = "";
    setTranscript("");

    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg("Microphone access is unavailable here. Type your command below.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isOpenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;
      chunksRef.current = [];
      shouldProcessOnStopRef.current = true;

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 32000 });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const shouldProcess = shouldProcessOnStopRef.current;
        const recordedChunks = [...chunksRef.current];
        chunksRef.current = [];
        const hint = speechHintRef.current.trim();

        if (!shouldProcess || recordedChunks.length === 0) return;

        const mime = recorder.mimeType || "audio/webm";
        const blob = new Blob(recordedChunks, { type: mime });
        if (blob.size < 800 && !hint) {
          setErrorMsg("No speech detected. Tap the mic and speak clearly.");
          return;
        }

        const audioBase64 = await blobToBase64(blob);
        await executePayload({
          audioBase64,
          mimeType: mime,
          transcript: hint || undefined,
        });
      };

      mediaRecorderRef.current = recorder;
      recorder.start(100);
      setIsListening(true);

      // Start optional live-caption hint (while Gemini processes real audio for accurate BN/EN)
      startLiveHintSpeech(overrideMode);

      // Web Audio RMS silence detector: auto-submits after 1.9s of silence once speech begins
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const buf = new Uint8Array(analyser.fftSize);
        let heardSpeech = false;
        let lastSoundTime = performance.now();
        const startedAt = lastSoundTime;

        const tick = () => {
          if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== "recording") return;
          analyser.getByteTimeDomainData(buf);
          let sumSq = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / buf.length);
          const now = performance.now();

          if (rms > 0.028) {
            heardSpeech = true;
            lastSoundTime = now;
          }

          if (heardSpeech && now - lastSoundTime > 900) {
            killMicrophone(true);
            return;
          }
          if (!heardSpeech && now - startedAt > 5500) {
            killMicrophone(false);
            setErrorMsg("Didn't hear anything. Tap the mic to try again or type below.");
            return;
          }

          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {}
    } catch (err: any) {
      setIsListening(false);
      setErrorMsg(
        err?.name === "NotAllowedError"
          ? "Microphone permission denied. Please allow mic access or type below."
          : "Could not access microphone. You can type your command below."
      );
    }
  };

  const handleOrbClick = () => {
    if (isListening) {
      killMicrophone(true);
    } else {
      startListening();
    }
  };

  const isAssistantPage = pathname === "/assistant";
  const showSheetBelow =
    orbPos && typeof window !== "undefined" ? orbPos.y < window.innerHeight * 0.42 : false;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!orbPos) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: orbPos.x,
      originY: orbPos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragStateRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      d.moved = true;
    }
    if (d.moved) {
      setOrbPos(clampPos(d.originX + dx, d.originY + dy, window.innerWidth, window.innerHeight));
    }
  };

  const handlePointerUp = () => {
    const wasMoved = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    if (!wasMoved) {
      handleOrbClick();
    }
  };

  return (
    <div
      ref={containerRef}
      style={orbPos ? { left: `${orbPos.x}px`, top: `${orbPos.y}px` } : undefined}
      className={cn(
        "fixed z-40 print:hidden touch-none select-none",
        !orbPos &&
          (isAssistantPage
            ? "bottom-[142px] right-3.5 lg:bottom-24 lg:right-6"
            : "bottom-[100px] right-4 lg:bottom-6 lg:right-6")
      )}
    >
      {/* Floating Gemini-Style Voice Sheet */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: showSheetBelow ? -12 : 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: showSheetBelow ? -10 : 12, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className={cn(
              "fixed left-3 right-3 mx-auto max-w-md sm:left-auto sm:right-6 sm:w-[390px] rounded-[26px] border border-emerald-400/35 dark:border-emerald-400/25 bg-white/95 dark:bg-[#071612]/95 p-4 shadow-[0_20px_60px_-12px_rgba(16,185,129,0.35)] backdrop-blur-2xl text-left overflow-hidden",
              showSheetBelow
                ? "top-[132px] lg:top-[142px]"
                : "bottom-[156px] lg:bottom-[82px]"
            )}
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400" />

            {/* Header */}
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="relative flex h-8 w-8 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-400 to-cyan-400 text-slate-950 shadow-md shadow-emerald-500/30">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white leading-none">
                    ChronicAI Voice Agent
                  </p>
                  <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                    {isListening
                      ? "Listening (Auto বাংলা & English)..."
                      : isProcessing
                        ? "Understanding & executing..."
                        : "Ready for voice or text command"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTtsEnabled((v) => !v)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  title={ttsEnabled ? "Mute voice reply" : "Unmute voice reply"}
                >
                  {ttsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    killMicrophone(false);
                    setIsOpen(false);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  aria-label="Close voice panel"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Animated Gemini Waveform Strip */}
            <div className="mt-3 flex items-center justify-between rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.07] px-3 py-2">
              <GeminiWaveform active={isListening || isProcessing} />

              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "auto", label: "Auto" },
                    { id: "bn-BD", label: "বাংলা" },
                    { id: "en-US", label: "EN" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setLangMode(m.id);
                      if (isListening) startListening(m.id);
                    }}
                    className={cn(
                      "px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer",
                      langMode === m.id
                        ? "bg-emerald-500 text-slate-950"
                        : "text-slate-500 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/10"
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Input / Live Transcript */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                killMicrophone(false);
                if (transcript.trim()) {
                  executePayload({ transcript: transcript.trim() });
                }
              }}
              className="mt-2.5 flex items-center gap-2"
            >
              <input
                type="text"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder={
                  isListening
                    ? "Speak now in বাংলা or English..."
                    : 'Try: "Log BP 120/80" or "ডাক্তার খুঁজো"'
                }
                className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => (isListening ? killMicrophone(true) : startListening())}
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl cursor-pointer transition-colors",
                  isListening
                    ? "bg-rose-500 text-white"
                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                )}
                title={isListening ? "Stop & Run" : "Start Listening"}
              >
                {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </button>
              <button
                type="submit"
                disabled={!transcript.trim() || isProcessing}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 disabled:opacity-40 cursor-pointer"
                aria-label="Run command"
              >
                {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              </button>
            </form>

            {errorMsg && (
              <p className="mt-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                {errorMsg}
              </p>
            )}

            {result && (
              <div className="mt-3 space-y-2 border-t border-slate-200/70 dark:border-white/10 pt-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {result.spoken_reply}
                  </p>
                  {result.detected_language && (
                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-extrabold uppercase text-emerald-700 dark:text-emerald-300">
                      {result.detected_language === "bn" ? "বাংলা" : "EN"}
                    </span>
                  )}
                </div>

                {result.executed_actions && result.executed_actions.length > 0 && (
                  <div className="space-y-1">
                    {result.executed_actions.map((act, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>{act.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                {result.doctors_found && result.doctors_found.length > 0 && (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {result.doctors_found.map((doc, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          router.push("/doctors");
                        }}
                        className="w-full flex items-center justify-between rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.04] px-2.5 py-1.5 text-left hover:border-emerald-400 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                            <Stethoscope className="h-3 w-3 text-emerald-500 shrink-0" />
                            {doc.name}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {[doc.specialty, doc.hospital].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {result.navigation?.path && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      router.push(result.navigation!.path);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <span>Opened {result.navigation.label || result.navigation.path}</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Draggable Gemini-Style Glowing Voice Orb */}
      <motion.button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragStateRef.current.active = false;
        }}
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.94 }}
        title="Drag or tap ChronicAI Voice Agent (বাংলা & English)"
        aria-label="Floating Voice Agent"
        className="group relative flex h-11 w-11 cursor-grab active:cursor-grabbing items-center justify-center rounded-full shadow-[0_8px_24px_-4px_rgba(16,185,129,0.55)] focus:outline-none touch-none"
      >
        <motion.span
          animate={{ rotate: 360, scale: isListening ? [1, 1.18, 1] : 1 }}
          transition={{
            rotate: { duration: isListening ? 2.5 : 8, repeat: Infinity, ease: "linear" },
            scale: { duration: 1.4, repeat: Infinity, ease: "easeInOut" },
          }}
          className={cn(
            "absolute -inset-1 rounded-full bg-gradient-to-tr from-emerald-400 via-cyan-400 to-teal-300 blur-[4px]",
            isListening ? "opacity-90" : "opacity-55 group-hover:opacity-85"
          )}
        />

        <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 via-teal-400 to-cyan-400 text-slate-950 ring-2 ring-white/50 dark:ring-white/25">
          {isProcessing ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : isListening ? (
            <GeminiWaveform active />
          ) : (
            <Mic className="h-5 w-5 stroke-[2.3]" />
          )}
        </span>
      </motion.button>
    </div>
  );
}
