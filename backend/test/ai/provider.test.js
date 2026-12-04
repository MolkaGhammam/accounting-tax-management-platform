import test from "node:test";
import assert from "node:assert/strict";
import {
  createGeminiWorkProvider,
  parseJsonObject,
  resolveIntentModelConfig,
} from "../../src/ai/providers/gemini-provider.js";
import { createGeminiLegalQueryResolver } from "../../src/ai/providers/gemini-legal-query-resolver.js";

const validOutput = {
  answer: "Réponse [C1]",
  citationIds: ["C1"],
  missingInputs: [],
  warnings: [],
  nextSteps: [],
};

function responseWithText(text, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () =>
      ok
        ? { candidates: [{ content: { parts: [{ text }] } }] }
        : { error: { message: text } },
  };
}

test("parses plain and fenced JSON objects", () => {
  assert.deepEqual(parseJsonObject(JSON.stringify(validOutput)), validOutput);
  assert.deepEqual(parseJsonObject(`\`\`\`json\n${JSON.stringify(validOutput)}\n\`\`\``), validOutput);
});

test("provider returns validated structured output without a real API call", async () => {
  const provider = createGeminiWorkProvider({
    getApiKey: async () => "test-key",
    getConfig: async () => ({ model: { endpoint: "https://example.test", generationConfig: {} } }),
    fetchImpl: async () => responseWithText(JSON.stringify(validOutput)),
  });
  const result = await provider.generate({ prompt: "test" });
  assert.deepEqual(result, validOutput);
});

test("provider routes complex legal work to its stronger intent profile", async () => {
  let calledUrl = "";
  let requestBody;
  const provider = createGeminiWorkProvider({
    getApiKey: async () => "test-key",
    getConfig: async () => ({
      model: {
        endpoint: "https://lite.example.test",
        generationConfig: { maxOutputTokens: 4096, temperature: 0.25 },
        intentProfiles: {
          research: {
            endpoint: "https://flash.example.test",
            generationConfig: { maxOutputTokens: 8192, temperature: 0.1 },
          },
        },
      },
    }),
    fetchImpl: async (url, options) => {
      calledUrl = url;
      requestBody = JSON.parse(options.body);
      return responseWithText(JSON.stringify(validOutput));
    },
  });
  await provider.generate({ prompt: "test", intent: "research" });
  assert.equal(calledUrl, "https://flash.example.test");
  assert.equal(requestBody.generationConfig.maxOutputTokens, 8192);
  assert.equal(requestBody.generationConfig.temperature, 0.1);
});

test("keeps deterministic calculation on the default economical profile", () => {
  const selected = resolveIntentModelConfig({
    model: {
      endpoint: "https://lite.example.test",
      generationConfig: { maxOutputTokens: 4096 },
      intentProfiles: { research: { endpoint: "https://flash.example.test" } },
    },
  }, "calculation");
  assert.equal(selected.endpoint, "https://lite.example.test");
  assert.equal(selected.generationConfig.maxOutputTokens, 4096);
});

test("provider performs only one repair request for malformed output", async () => {
  let calls = 0;
  const provider = createGeminiWorkProvider({
    getApiKey: async () => "test-key",
    getConfig: async () => ({ model: { endpoint: "https://example.test", generationConfig: {} } }),
    fetchImpl: async () => {
      calls += 1;
      return responseWithText(calls === 1 ? "not-json" : JSON.stringify(validOutput));
    },
  });
  const result = await provider.generate({ prompt: "test" });
  assert.equal(calls, 2);
  assert.equal(result.answer, validOutput.answer);
});

test("provider rejects missing API configuration safely", async () => {
  const provider = createGeminiWorkProvider({
    getApiKey: async () => "",
    getConfig: async () => ({ model: { endpoint: "https://example.test", generationConfig: {} } }),
    fetchImpl: async () => responseWithText("unused"),
  });
  await assert.rejects(() => provider.generate({ prompt: "test" }), {
    code: "WORK_AI_KEY_MISSING",
  });
});

test("provider maps an empty candidate to a controlled provider error", async () => {
  const provider = createGeminiWorkProvider({
    getApiKey: async () => "test-key",
    getConfig: async () => ({ model: { endpoint: "https://example.test", generationConfig: {} } }),
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ candidates: [] }) }),
  });
  await assert.rejects(() => provider.generate({ prompt: "test" }), {
    code: "AI_EMPTY_RESPONSE",
  });
});

test("legal query resolver returns bounded structured expansion without answering the question", async () => {
  const resolver = createGeminiLegalQueryResolver({
    getApiKey: async () => "test-key",
    getConfig: async () => ({ model: { endpoint: "https://example.test" } }),
    fetchImpl: async () =>
      responseWithText(
        JSON.stringify({
          domains: ["labor", "criminal"],
          searchTerms: ["تشغيل القصر", "السن الأدنى للعمل"],
          documentHints: ["مجلة الشغل"],
        }),
      ),
  });
  const result = await resolver.resolve({
    question: "هل يمكن تشغيل شخص عمره 15 سنة؟",
    locale: "ar",
    domains: ["labor"],
    terms: ["تشغيل", "عمره"],
  });
  assert.deepEqual(result.domains, ["labor", "criminal"]);
  assert.equal(result.searchTerms.length, 2);
});

test("legal query resolver fails open when Gemini is unavailable", async () => {
  const resolver = createGeminiLegalQueryResolver({
    getApiKey: async () => "",
    getConfig: async () => ({ model: { endpoint: "https://example.test" } }),
  });
  assert.equal(
    await resolver.resolve({ question: "question", locale: "fr", domains: [], terms: [] }),
    null,
  );
});
