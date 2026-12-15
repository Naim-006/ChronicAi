"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Loader2,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  Pill,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { AIMessage, AICitation, MedicalDocument } from "@/types/medical";
import { formatDate, cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getDocuments } from "@/lib/supabase/services/documents";
import {
  createConversation,
  deleteConversation,
  getConversations,
  getMessages,
  renameConversation,
  saveMessage,
} from "@/lib/supabase/services/copilot";
import { useRealtimeTable } from "@/hooks/useRealtime";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface ExecutedActionBadge {
  type: string;
  label: string;
  status: "done" | "skipped";
}

interface ChatMessage extends AIMessage {
  executedActions?: ExecutedActionBadge[];
}

interface ChatSession {
  id: string;
  title: string;
  date: string;
  isLocalOnly?: boolean;
  messages: ChatMessage[];
}

const PROMPT_SUGGESTIONS = [
  {
    text: "Summarize my latest lab report & key findings",
    sub: "Grounded in your vault",
    icon: FileText,
  },
  {
    text: "Log my BP 122/80 and fasting glucose 108",
    sub: "Update vitals directly",
    icon: Activity,
  },
  {
    text: "Add Metformin 500mg twice daily after meals",
    sub: "Manage medications",
    icon: Pill,
  },
  {
    text: "What questions should I ask my doctor next visit?",
    sub: "Visit preparation",
    icon: Stethoscope,
  },
];

const DEFAULT_TITLES = new Set(["New Chat", "New Health Consultation", "Health Consultation"]);

function isUuid(val: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
}

export default function AssistantPage() {
  const { profile, user, effectiveUserId } = useAuth();
  const { language } = useLanguage();
  const patientName =
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "there";

  const [userDocs, setUserDocs] = useState<MedicalDocument[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([
    {
      id: "conv-local-initial",
      title: "New Chat",
      date: "Today",
      isLocalOnly: true,
      messages: [],
    },
  ]);
  const [activeSessionId, setActiveSessionId] = useState<string>("conv-local-initial");
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [explanationDepth, setExplanationDepth] = useState<"plain" | "clinical">("plain");

  const [inputQuery, setInputQuery] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [activeCitation, setActiveCitation] = useState<AICitation | null>(null);
  const [emergencyWarning, setEmergencyWarning] = useState<string | null>(null);
  const [attachedDoc, setAttachedDoc] = useState<MedicalDocument | null>(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeVoiceLang = language === "bn" ? "bn-BD" : language === "es" ? "es-ES" : "en-US";
  const storageKey = effectiveUserId ? `chronicai_copilot_sessions_${effectiveUserId}` : null;

  const currentSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0];

  // Persist sessions locally as a resilient backup
  useEffect(() => {
    if (!storageKey || typeof window === "undefined") return;
    try {
      const nonEmpty = sessions.filter((s) => s.messages.length > 0 || isUuid(s.id));
      if (nonEmpty.length > 0) {
        localStorage.setItem(storageKey, JSON.stringify(nonEmpty.slice(0, 25)));
      }
    } catch {}
  }, [sessions, storageKey]);

  const loadFromServer = useCallback(
    async (keepActiveId?: string) => {
      if (!effectiveUserId) return;
      try {
        const convs = await getConversations(effectiveUserId);
        if (convs && convs.length > 0) {
          const loaded: ChatSession[] = await Promise.all(
            convs.map(async (c) => {
              const msgs = await getMessages(c.id);
              return {
                id: c.id,
                title: c.title || "New Chat",
                date: formatDate(c.updated_at),
                isLocalOnly: false,
                messages: msgs,
              };
            })
          );
          setSessions((prev) => {
            // Preserve any unsaved local draft session that still has 0 messages
            const localDraft = prev.find(
              (s) => s.isLocalOnly && s.messages.length === 0 && s.id === activeSessionId
            );
            return localDraft ? [localDraft, ...loaded] : loaded;
          });
          if (!keepActiveId) {
            setActiveSessionId((curr) =>
              curr === "conv-local-initial" && loaded.length > 0 ? loaded[0].id : curr
            );
          }
          return;
        }
      } catch {}

      // Fallback to local cache if server has 0 conversations
      if (storageKey && typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem(storageKey);
          if (raw) {
            const cached: ChatSession[] = JSON.parse(raw);
            if (Array.isArray(cached) && cached.length > 0) {
              setSessions(cached);
              setActiveSessionId(cached[0].id);
            }
          }
        } catch {}
      }
    },
    [effectiveUserId, storageKey, activeSessionId]
  );

  useEffect(() => {
    if (!effectiveUserId) return;
    getDocuments(effectiveUserId).then((docs) => setUserDocs(docs || []));
    loadFromServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveUserId]);

  useRealtimeTable({
    table: "ai_conversations",
    filter: effectiveUserId ? `user_id=eq.${effectiveUserId}` : undefined,
    enabled: Boolean(effectiveUserId),
    onChange: () => {
      loadFromServer(activeSessionId);
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentSession?.messages.length, isTyping]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const cleanMarkdownForSpeech = (md: string) =>
    md
      .replace(/###?\s+/g, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[📊💡🩺📋⚠️•\-]/g, "")
      .replace(/\n+/g, " ")
      .trim();

  const handleSpeak = (msgId: string, content: string) => {
    if (speakingMsgId === msgId) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setSpeakingMsgId(null);
      setIsAudioLoading(false);
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const plainText = cleanMarkdownForSpeech(content);
    if (!plainText) return;

    const hasBengali = /[\u0980-\u09FF]/.test(plainText);
    const targetLang = hasBengali ? "bn" : language === "es" ? "es" : "en";

    setSpeakingMsgId(msgId);
    setIsAudioLoading(true);

    const storedKey =
      (typeof window !== "undefined" ? localStorage.getItem("chronicai_gemini_key") : null) ||
      (profile?.preferences as any)?.gemini_api_key ||
      "";

    fetch("/api/assistant/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: plainText.slice(0, 850),
        lang: targetLang,
        apiKey: storedKey || undefined,
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        const audio = new Audio(objectUrl);
        audioRef.current = audio;

        audio.onplay = () => {
          setIsAudioLoading(false);
          setSpeakingMsgId(msgId);
        };
        audio.onended = () => {
          setSpeakingMsgId(null);
          setIsAudioLoading(false);
          URL.revokeObjectURL(objectUrl);
          audioRef.current = null;
        };
        audio.onerror = () => {
          setIsAudioLoading(false);
          setSpeakingMsgId(null);
          URL.revokeObjectURL(objectUrl);
        };
        return audio.play();
      })
      .catch(() => {
        setIsAudioLoading(false);
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          const utterance = new SpeechSynthesisUtterance(plainText.slice(0, 400));
          utterance.lang = activeVoiceLang;
          utterance.rate = activeVoiceLang === "bn-BD" ? 0.95 : 1.0;
          utterance.onend = () => setSpeakingMsgId(null);
          utterance.onerror = () => setSpeakingMsgId(null);
          window.speechSynthesis.speak(utterance);
        } else {
          setSpeakingMsgId(null);
        }
      });
  };

  const handleToggleVoice = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice input is not supported in this browser. Please try Chrome or Edge.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = activeVoiceLang;
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: any) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setInputQuery(transcript);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    recognition.start();
  };

  const handleCreateNewSession = async () => {
    const existingEmpty = sessions.find((s) => s.messages.length === 0);
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      setShowHistoryMobile(false);
      setAttachedDoc(null);
      return;
    }

    const localId = `conv-local-${Date.now()}`;
    const newSession: ChatSession = {
      id: localId,
      title: "New Chat",
      date: "Just now",
      isLocalOnly: true,
      messages: [],
    };
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(localId);
    setShowHistoryMobile(false);
    setAttachedDoc(null);
    setEmergencyWarning(null);
  };

  const handleStartRename = (sess: ChatSession, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(sess.id);
    setEditingTitle(sess.title);
  };

  const handleCommitRename = async (sessId: string) => {
    const trimmed = editingTitle.trim();
    setEditingId(null);
    if (!trimmed) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === sessId ? { ...s, title: trimmed } : s))
    );
    if (effectiveUserId && isUuid(sessId)) {
      await renameConversation(sessId, effectiveUserId, trimmed);
    }
  };

  const handleDeleteSession = async (sessId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== sessId);
      if (remaining.length === 0) {
        const fallback: ChatSession = {
          id: `conv-local-${Date.now()}`,
          title: "New Chat",
          date: "Today",
          isLocalOnly: true,
          messages: [],
        };
        setActiveSessionId(fallback.id);
        return [fallback];
      }
      if (activeSessionId === sessId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });

    if (effectiveUserId && isUuid(sessId)) {
      await deleteConversation(sessId, effectiveUserId);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSend = async (textToSend?: string) => {
    const query = (textToSend ?? inputQuery).trim();
    if (!query || isTyping) return;

    const redFlags = [
      "chest pain",
      "shortness of breath",
      "severe bleeding",
      "stroke",
      "loss of consciousness",
      "can't breathe",
      "heart attack",
      "coughing up blood",
      "anaphylaxis",
    ];
    if (redFlags.some((rf) => query.toLowerCase().includes(rf))) {
      setEmergencyWarning(
        "Critical Triage Alert: These symptoms may indicate a medical emergency. Please seek immediate emergency medical care."
      );
    } else {
      setEmergencyWarning(null);
    }

    const autoTitle = query.length > 38 ? `${query.slice(0, 38)}…` : query;
    let targetSessionId = activeSessionId;

    // Ensure a real persisted DB conversation exists before saving messages
    if (effectiveUserId && !isUuid(targetSessionId)) {
      try {
        const created = await createConversation(effectiveUserId, autoTitle);
        if (created?.id) {
          const oldId = targetSessionId;
          targetSessionId = created.id;
          setSessions((prev) =>
            prev.map((s) =>
              s.id === oldId
                ? { ...s, id: created.id, title: created.title, isLocalOnly: false }
                : s
            )
          );
          setActiveSessionId(created.id);
        }
      } catch {}
    } else if (
      effectiveUserId &&
      isUuid(targetSessionId) &&
      DEFAULT_TITLES.has(currentSession?.title || "")
    ) {
      renameConversation(targetSessionId, effectiveUserId, autoTitle).catch(() => {});
    }

    const userMessage: ChatMessage = {
      id: `msg-${Date.now()}`,
      conversation_id: targetSessionId,
      role: "user",
      content: query + (attachedDoc ? `\n[Attached Reference: ${attachedDoc.file_name}]` : ""),
      created_at: new Date().toISOString(),
    };

    const currentHistory = currentSession?.messages || [];

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id === targetSessionId) {
          return {
            ...s,
            title: DEFAULT_TITLES.has(s.title) ? autoTitle : s.title,
            date: "Just now",
            messages: [...s.messages, userMessage],
          };
        }
        return s;
      })
    );

    if (!textToSend) setInputQuery("");
    const currentAttachedDoc = attachedDoc;
    setAttachedDoc(null);
    setShowAttachMenu(false);
    setIsTyping(true);

    if (effectiveUserId && isUuid(targetSessionId)) {
      saveMessage({ ...userMessage, userId: effectiveUserId }).catch(() => {});
    }

    try {
      const storedKey =
        (typeof window !== "undefined" ? localStorage.getItem("chronicai_gemini_key") : null) ||
        (profile?.preferences as any)?.gemini_api_key ||
        "";

      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: effectiveUserId,
          query,
          messages: currentHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          attachedDocId: currentAttachedDoc?.id,
          explanationDepth,
          apiKey: storedKey || undefined,
          userLanguage: language,
        }),
      });

      const data = await res.json();

      if (data.success && data.reply) {
        const aiMessage: ChatMessage = {
          id: `msg-ai-${Date.now()}`,
          conversation_id: targetSessionId,
          role: "assistant",
          content: data.reply,
          citations: data.citations || [],
          executedActions: Array.isArray(data.executedActions) ? data.executedActions : [],
          is_emergency_flag: data.is_emergency_flag,
          created_at: new Date().toISOString(),
        };

        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? { ...s, messages: [...s.messages, aiMessage] }
              : s
          )
        );

        if (effectiveUserId && isUuid(targetSessionId)) {
          saveMessage({ ...aiMessage, userId: effectiveUserId }).catch(() => {});
        }
      } else {
        throw new Error(data.message || "Failed to generate clinical response.");
      }
    } catch (err: any) {
      const errMessage: ChatMessage = {
        id: `msg-err-${Date.now()}`,
        conversation_id: targetSessionId,
        role: "assistant",
        content: `I couldn't complete that request right now (${err?.message || "network error"}). Please try again.`,
        created_at: new Date().toISOString(),
      };
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? { ...s, messages: [...s.messages, errMessage] }
            : s
        )
      );
    } finally {
      setIsTyping(false);
    }
  };

  const renderHistoryList = (isMobile = false) => (
    <div className="flex-1 overflow-y-auto space-y-1 pr-1">
      {sessions.map((sess) => {
        const isActive = sess.id === activeSessionId;
        const isEditing = editingId === sess.id;
        return (
          <div
            key={sess.id}
            onClick={() => {
              if (isEditing) return;
              setActiveSessionId(sess.id);
              setAttachedDoc(null);
              if (isMobile) setShowHistoryMobile(false);
            }}
            className={cn(
              "group flex items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer",
              isActive
                ? "bg-emerald-500/12 text-emerald-800 border border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25"
                : "border border-transparent text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/[0.06]"
            )}
          >
            <MessageSquare
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                isActive ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"
              )}
            />
            <div className="min-w-0 flex-1">
              {isEditing ? (
                <input
                  autoFocus
                  value={editingTitle}
                  onChange={(e) => setEditingTitle(e.target.value)}
                  onBlur={() => handleCommitRename(sess.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCommitRename(sess.id);
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full rounded-md border border-emerald-400 bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-900 outline-none dark:bg-[#0b1715] dark:text-white"
                />
              ) : (
                <>
                  <span className="block truncate text-xs font-semibold">{sess.title}</span>
                  <span className="block text-[10px] text-slate-400 dark:text-white/40">
                    {sess.date} · {sess.messages.length} msgs
                  </span>
                </>
              )}
            </div>
            {!isEditing && (
              <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={(e) => handleStartRename(sess, e)}
                  title="Rename chat"
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/70 hover:text-emerald-600 dark:hover:bg-white/10 dark:hover:text-emerald-300 cursor-pointer"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => handleDeleteSession(sess.id, e)}
                  title="Delete chat"
                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-146px)] sm:h-[calc(100dvh-160px)] lg:h-[calc(100dvh-118px)] w-full max-w-6xl mx-auto gap-3 overflow-hidden">
      {/* Desktop ChatGPT/Gemini History Rail */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col rounded-3xl border border-slate-200/80 bg-white/80 p-3.5 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/85">
        <button
          type="button"
          onClick={handleCreateNewSession}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-3 py-2.5 text-xs font-extrabold text-white shadow-sm shadow-emerald-500/20 transition-all hover:brightness-110 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>New chat</span>
        </button>

        <div className="mt-3 mb-1.5 flex items-center justify-between px-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-white/45">
            History
          </span>
          <span className="text-[10px] font-bold text-slate-400">{sessions.length}</span>
        </div>

        {renderHistoryList(false)}

        <div className="mt-2 rounded-2xl border border-slate-200/70 bg-slate-50/80 p-2.5 text-[10px] leading-relaxed text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/50">
          <span className="font-bold text-slate-700 dark:text-white/80 block">
            Patient-Scoped Agent
          </span>
          Reads your vault &amp; can add, edit, or delete your own meds, vitals, visits, and conditions.
        </div>
      </aside>

      {/* Main Gemini/GPT-Style Conversation Surface */}
      <section className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white/85 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90">
        {/* Clean Minimal Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/70 px-3 py-2.5 dark:border-white/10 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowHistoryMobile(true)}
              aria-label="Open chat history"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-200 md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-xs">
              <Sparkles className="h-4 w-4" />
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xs font-extrabold text-slate-900 dark:text-white sm:text-sm">
                {currentSession?.title || "ChronicAI Copilot"}
              </h1>
              <p className="">
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex items-center rounded-full border border-slate-200/80 bg-slate-100/80 p-0.5 text-[10px] font-bold dark:border-white/10 dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => setExplanationDepth("plain")}
                className={cn(
                  "cursor-pointer rounded-full px-2.5 py-1 transition-all",
                  explanationDepth === "plain"
                    ? "bg-white text-slate-900 shadow-2xs dark:bg-emerald-500 dark:text-slate-950"
                    : "text-slate-500 dark:text-white/60"
                )}
              >
                Plain
              </button>
              <button
                type="button"
                onClick={() => setExplanationDepth("clinical")}
                className={cn(
                  "cursor-pointer rounded-full px-2.5 py-1 transition-all",
                  explanationDepth === "clinical"
                    ? "bg-white text-slate-900 shadow-2xs dark:bg-emerald-500 dark:text-slate-950"
                    : "text-slate-500 dark:text-white/60"
                )}
              >
                Clinical
              </button>
            </div>

            <button
              type="button"
              onClick={handleCreateNewSession}
              aria-label="New chat"
              title="New chat"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs hover:bg-emerald-700 md:hidden"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Emergency Triage Banner */}
        {emergencyWarning && (
          <div className="mx-3 mt-2.5 flex items-start gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200 sm:mx-5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span className="flex-1">{emergencyWarning}</span>
            <button
              type="button"
              onClick={() => setEmergencyWarning(null)}
              className="cursor-pointer text-rose-500 hover:text-rose-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Messages Area (Gemini/ChatGPT Centered Column) */}
        <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-5">
            {currentSession?.messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 sm:py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-lg shadow-emerald-500/25">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="mt-4 font-display text-xl font-black tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                  Hi {patientName}, how can I help?
                </h2>
                <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-white/60 sm:text-sm">
                  Ask about your lab reports, or tell me to add, update, or remove your medications, vitals, and appointments.
                </p>

                <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {PROMPT_SUGGESTIONS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.text}
                        type="button"
                        onClick={() => handleSend(item.text)}
                        className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/90 bg-white/80 p-3.5 text-left transition-all hover:border-emerald-400/60 hover:bg-emerald-50/40 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-emerald-500/40 dark:hover:bg-white/[0.07]"
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs font-bold text-slate-900 dark:text-white leading-snug">
                            {item.text}
                          </span>
                          <span className="mt-0.5 block text-[10px] font-medium text-slate-500 dark:text-white/50">
                            {item.sub}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              currentSession?.messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex w-full gap-3",
                      isUser ? "justify-end" : "justify-start"
                    )}
                  >
                    {!isUser && (
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-xs">
                        <Stethoscope className="h-3.5 w-3.5" />
                      </div>
                    )}

                    <div
                      className={cn(
                        "min-w-0 max-w-[88%] sm:max-w-[82%] space-y-2",
                        isUser && "flex flex-col items-end"
                      )}
                    >
                      <div
                        className={cn(
                          "rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed",
                          isUser
                            ? "rounded-br-md bg-emerald-600 text-white shadow-xs dark:bg-emerald-500/25 dark:text-white dark:border dark:border-emerald-500/35"
                            : "rounded-tl-md bg-slate-50/90 text-slate-800 border border-slate-200/70 dark:bg-white/[0.04] dark:text-slate-100 dark:border-white/10"
                        )}
                      >
                        {isUser ? (
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        ) : (
                          <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1.5 prose-ul:my-1.5 prose-li:my-0.5 prose-headings:my-2 prose-headings:font-bold">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {msg.content}
                            </ReactMarkdown>
                          </div>
                        )}
                      </div>

                      {/* Executed Patient-Scoped Actions */}
                      {!isUser && msg.executedActions && msg.executedActions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {msg.executedActions.map((act, idx) => (
                            <span
                              key={idx}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold",
                                act.status === "done"
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300"
                                  : "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-300"
                              )}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {act.label}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Grounded Citations */}
                      {!isUser && msg.citations && msg.citations.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {msg.citations.map((cit, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setActiveCitation(cit)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:text-emerald-300"
                            >
                              <FileText className="h-3 w-3 text-emerald-500" />
                              <span className="max-w-[160px] truncate">{cit.document_title}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Assistant Actions Row */}
                      {!isUser && (
                        <div className="flex items-center gap-2 pl-1">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.content)}
                            className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-white"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-500" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSpeak(msg.id, msg.content)}
                            className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                          >
                            {speakingMsgId === msg.id ? (
                              isAudioLoading ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <VolumeX className="h-3 w-3 text-emerald-500" />
                              )
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                            <span>{speakingMsgId === msg.id ? "Stop" : "Listen"}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isTyping && (
              <div className="flex items-center gap-3">
                <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white">
                  <Stethoscope className="h-3.5 w-3.5" />
                </div>
                <div className="flex items-center gap-1.5 rounded-2xl border border-slate-200/70 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/60">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                  <span>Thinking…</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Sticky Bottom Gemini/ChatGPT Pill Composer */}
        <div className="shrink-0 border-t border-slate-200/70 bg-white/90 px-3 py-2.5 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b1715]/95 sm:px-6 sm:py-3">
          <div className="mx-auto max-w-3xl">
            {attachedDoc && (
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300">
                <FileText className="h-3.5 w-3.5" />
                <span className="max-w-[200px] truncate">{attachedDoc.file_name}</span>
                <button
                  type="button"
                  onClick={() => setAttachedDoc(null)}
                  className="cursor-pointer hover:text-rose-500"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {showAttachMenu && (
              <div className="mb-2 max-h-40 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-lg dark:border-white/10 dark:bg-[#0b1715]">
                <div className="flex items-center justify-between px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Attach a record from your Vault</span>
                  <button
                    type="button"
                    onClick={() => setShowAttachMenu(false)}
                    className="cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {userDocs.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-slate-500">
                    No documents yet.{" "}
                    <Link href="/vault" className="font-bold text-emerald-600 underline">
                      Upload in Vault
                    </Link>
                  </p>
                ) : (
                  userDocs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setAttachedDoc(doc);
                        setShowAttachMenu(false);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span className="flex-1 truncate">{doc.file_name}</span>
                    </button>
                  ))
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-slate-50/90 px-2 py-1.5 shadow-xs focus-within:border-emerald-500/60 focus-within:ring-2 focus-within:ring-emerald-500/15 dark:border-white/15 dark:bg-white/[0.05]">
              <button
                type="button"
                onClick={() => setShowAttachMenu((v) => !v)}
                aria-label="Attach medical record"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <Paperclip className="h-4 w-4" />
              </button>

              <input
                type="text"
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ask Copilot or say 'Add Metformin 500mg'…"
                className="min-w-0 flex-1 bg-transparent px-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-white/40"
              />

              <button
                type="button"
                onClick={handleToggleVoice}
                aria-label={isListening ? "Stop listening" : "Voice input"}
                className={cn(
                  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors",
                  isListening
                    ? "bg-rose-500 text-white animate-pulse"
                    : "text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                )}
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => handleSend()}
                disabled={!inputQuery.trim() || isTyping}
                aria-label="Send message"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs transition-all hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Mobile Slide-In Left History Drawer (GPT/Gemini style) */}
      {showHistoryMobile && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setShowHistoryMobile(false)}
          />
          <div className="relative z-10 flex h-full w-[280px] max-w-[82vw] flex-col border-r border-slate-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-[#0b1715]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/70 dark:border-white/10">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
                Chat History ({sessions.length})
              </span>
              <button
                type="button"
                onClick={() => setShowHistoryMobile(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleCreateNewSession}
              className="my-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-3 py-2.5 text-xs font-extrabold text-white shadow-sm"
            >
              <Plus className="h-4 w-4" />
              <span>New chat</span>
            </button>

            {renderHistoryList(true)}
          </div>
        </div>
      )}

      {/* Citation Preview Modal */}
      {activeCitation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0b1715]">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 shrink-0 text-emerald-500" />
                <h3 className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                  {activeCitation.document_title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveCitation(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-white/75">
              {activeCitation.snippet}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Link
                href="/vault"
                className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Open in Vault
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
