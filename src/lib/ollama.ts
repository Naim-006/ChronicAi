/**
 * Local LLM (Ollama) for the assistant chat, server side only. Same settings as the backend:
 *   LLM_PROVIDER     gemini (default) | hybrid (Ollama first, Gemini fallback) | ollama (Ollama only)
 *   OLLAMA_BASE_URL  default http://127.0.0.1:11434
 *   OLLAMA_MODEL     default qwen2.5:1.5b; also the fallback when a task's model is not installed
 *   OLLAMA_KNOWLEDGE_MODEL  the model for answers grounded in records and guidelines (the
 *                    assistant chat); empty means OLLAMA_MODEL
 *   OLLAMA_SUMMARY_MODEL    the model for the doctor's pre-visit brief; empty means OLLAMA_MODEL
 *   OLLAMA_SUMMARY_TIMEOUT  seconds for one brief, default 180: briefs are long and cached
 *   OLLAMA_TIMEOUT   seconds for one answer, default 90
 *   OLLAMA_NUM_CTX   context window in tokens, default 8192
 */

export type LlmProvider = "gemini" | "hybrid" | "ollama";

export function llmProvider(): LlmProvider {
  const value = (process.env.LLM_PROVIDER || "gemini").trim().toLowerCase();
  return value === "hybrid" || value === "ollama" ? value : "gemini";
}

export function ollamaModel(): string {
  return process.env.OLLAMA_MODEL || "qwen2.5:1.5b";
}

function withDefault(model: string | undefined): string[] {
  return [...new Set([model?.trim(), ollamaModel()].filter((m): m is string => Boolean(m)))];
}

/** The models to try for grounded answers, in order: the knowledge model, then the default one. */
export function knowledgeModels(): string[] {
  return withDefault(process.env.OLLAMA_KNOWLEDGE_MODEL);
}

/** The models to try for summaries of records, in order: the summary model, then the default one. */
export function summaryModels(): string[] {
  return withDefault(process.env.OLLAMA_SUMMARY_MODEL);
}

class MissingModel extends Error {}

type GeminiTurn = { role: string; parts: { text?: string }[] };

/** Gemini-style turns as Ollama chat messages. */
function toMessages(system: string, contents: GeminiTurn[]) {
  return [
    ...(system ? [{ role: "system", content: system }] : []),
    ...contents
      .map((turn) => ({
        role: turn.role === "model" ? "assistant" : "user",
        content: turn.parts.map((part) => part.text || "").filter(Boolean).join("\n\n"),
      }))
      .filter((message) => message.content),
  ];
}

type ChatOptions = { json?: boolean; temperature?: number; timeoutMs?: number; maxTokens?: number };

/**
 * The answer of the first of `models` that is installed, and its name. A slow or bad answer is not
 * passed to the next model: it would take as long. Throws like ollamaChat.
 */
export async function ollamaChatWithFallback(
  models: string[],
  system: string,
  contents: GeminiTurn[],
  options: ChatOptions = {}
): Promise<{ text: string; model: string }> {
  for (const [index, model] of models.entries()) {
    try {
      return { text: await ollamaChat(system, contents, { ...options, model }), model };
    } catch (err) {
      if (!(err instanceof MissingModel) || index === models.length - 1) throw err;
      console.warn(`Local model ${model} is not installed; using ${models[index + 1]}`);
    }
  }
  throw new Error("No local model is configured.");
}

/**
 * The local model's answer, as text (JSON text when `json` is set). Throws an Error whose message
 * says why, safe to show: Ollama not running, model not installed, too slow, or an empty answer.
 */
export async function ollamaChat(
  system: string,
  contents: GeminiTurn[],
  { json = false, temperature = 0.2, timeoutMs, maxTokens, model = ollamaModel() }: ChatOptions & { model?: string } = {}
): Promise<string> {
  const baseUrl = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const timeout = timeoutMs ?? (Number(process.env.OLLAMA_TIMEOUT) || 90) * 1000;
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: toMessages(system, contents),
        stream: false,
        keep_alive: process.env.OLLAMA_KEEP_ALIVE || "30m",
        ...(json ? { format: "json" } : {}),
        options: {
          temperature,
          num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 8192,
          ...(maxTokens ? { num_predict: maxTokens } : {}),
        },
      }),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (err: any) {
    if (err?.name === "TimeoutError") throw new Error(`The local model gave no answer within ${Math.round(timeout / 1000)} s.`);
    throw new Error(`Ollama is not reachable at ${baseUrl}.`);
  }
  if (res.status === 404) throw new MissingModel(`The local model ${model} is not installed. Run: ollama pull ${model}`);
  if (!res.ok) throw new Error(`Ollama returned status ${res.status}: ${(await res.text()).slice(0, 180)}`);
  const body = await res.json().catch(() => null);
  const text = String(body?.message?.content || "").trim();
  if (!text) throw new Error("The local model returned an empty answer.");
  return text;
}
