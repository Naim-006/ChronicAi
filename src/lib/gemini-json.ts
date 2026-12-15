/**
 * Parses a JSON answer from Gemini, which sometimes leaves line breaks inside strings unescaped.
 * Plain text becomes the reply. Broken JSON gives null: it must not be shown to the user.
 */
export function parseGeminiAnswer(text: string): any {
  const escaped = text.replace(/"(?:[^"\\]|\\[\s\S])*"/g, (literal) =>
    literal.replace(/\r?\n/g, "\\n").replace(/\t/g, "\\t")
  );
  for (const candidate of [text, escaped]) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return /^\s*(?:[{[]|```)/.test(text) ? null : { reply: text };
}
