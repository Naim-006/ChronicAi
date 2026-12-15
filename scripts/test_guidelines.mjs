import assert from "node:assert";
import fs from "node:fs";
import ts from "typescript";

/**
 * Guideline evidence in the website chat: citations, notices and failures.
 */

async function load(path) {
  const { outputText } = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}
const lib = await load("../src/lib/guidelines.ts");
const { parseGeminiAnswer } = await load("../src/lib/gemini-json.ts");

const passage = (ref, citation, year) => ({
  ref, citation, year, title: "T", organization: "Org", region: "Global",
  source_path: "x.pdf", page_number: 1, page_end: 1, text: `text of ${ref}`,
});
const passages = [passage("G1", "WHO 2021, PDF p. 30", 2021), passage("G2", "India 2016, PDF p. 12", 2016)];

// Tags become citations, and tags that match no passage disappear
{
  const { reply, cited } = lib.applyCitations("A [G1, G2]. B (G2). C [G1; G7]. D [G9]. E [1].", passages);
  assert.equal(
    reply,
    "A (WHO 2021, PDF p. 30; India 2016, PDF p. 12). B (India 2016, PDF p. 12). C (WHO 2021, PDF p. 30). D. E [1]."
  );
  assert.deepEqual(cited.map((p) => p.ref), ["G1", "G2"]);
  assert.deepEqual(lib.applyCitations("Invented [G1]", []), { reply: "Invented", cited: [] });
}

// Notices: the model cannot claim support it did not cite
{
  const { evidenceNotice } = lib;
  assert.equal(evidenceNotice("ok", 1, "sufficient", "en"), null);
  assert.equal(evidenceNotice("no_match", 0, "not_needed", "en"), null);
  assert.match(evidenceNotice("ok", 0, "sufficient", "en"), /not contain enough evidence/);
  assert.match(evidenceNotice("ok", 1, "insufficient", "en"), /not contain enough evidence/);
  assert.match(evidenceNotice("unavailable", 0, undefined, "fr"), /could not be consulted/);
  assert.match(evidenceNotice("no_match", 0, undefined, "bn"), /[\u0980-\u09ff]/);
}

// What the model sees
{
  const text = lib.formatGuidelines({ status: "ok", passages });
  assert.match(text, /\[G2\].*year 2016 \(OLDER\)/);
  for (const status of ["no_match", "empty_index", "unavailable"]) {
    assert.match(lib.formatGuidelines({ status, passages: [] }), /Do not state what any guideline recommends/);
  }
}

// Follow-ups are searched with the question before them, without attachment markers
{
  const messages = [{ role: "user", content: "[Attached Reference: a.pdf] About salt" }, { role: "assistant", content: "x" }];
  assert.equal(lib.guidelineSearchText("And for children?", messages), "About salt\nAnd for children?");
  const long = "How much salt should a healthy adult eat on a normal day?";
  assert.equal(lib.guidelineSearchText(long, messages), long);
}

// Failures never throw
{
  const unavailable = { status: "unavailable", passages: [] };
  const realFetch = globalThis.fetch;
  const realError = console.error;
  console.error = () => {};
  delete process.env.RAG_BACKEND_URL;
  assert.deepEqual(await lib.fetchGuidelines("q", "token"), unavailable);

  process.env.RAG_BACKEND_URL = "http://backend.test/";
  let request;
  globalThis.fetch = async (url, init) => ((request = { url, init }), Response.json({ status: "ok", passages }));
  assert.equal((await lib.fetchGuidelines("q", "token")).passages.length, 2);
  assert.equal(request.url, "http://backend.test/api/v1/rag/guidelines/search");
  assert.equal(request.init.headers.Authorization, "Bearer token");

  for (const reply of [
    async () => new Response("no", { status: 503 }),
    async () => Response.json({ unexpected: true }),
    async () => { throw new TypeError("network down"); },
  ]) {
    globalThis.fetch = reply;
    assert.deepEqual(await lib.fetchGuidelines("q", "token"), unavailable);
  }
  globalThis.fetch = realFetch;
  console.error = realError;
}

// Gemini's JSON, with and without its usual defects
{
  assert.deepEqual(parseGeminiAnswer('{"reply": "a\\nb"}'), { reply: "a\nb" });
  assert.deepEqual(parseGeminiAnswer('{\n "reply": "a\n\n- \\"b\\"",\n "ok": true\n}'), { reply: 'a\n\n- "b"', ok: true });
  assert.deepEqual(parseGeminiAnswer("Just text"), { reply: "Just text" });
  for (const broken of ['{"reply": "cut off', "[1, 2]", "```json\n{"]) assert.equal(parseGeminiAnswer(broken), null);
}

console.log("All guideline chat tests passed");
