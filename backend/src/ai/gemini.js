import fs from "node:fs/promises";
import path from "node:path";

const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent";
const PROMPT_CONFIG_URL = new URL("./prompts/labor-legal-assistant.json", import.meta.url);

let promptConfigPromise = null;

export async function askGeminiLegalAssistant({ locale, documentTitle, mode, question, sources }) {
  const [apiKey, promptConfig] = await Promise.all([getGeminiApiKey(), getPromptConfig()]);
  if (!apiKey) {
    const err = new Error("Gemini API key is not configured.");
    err.status = 500;
    err.code = "AI_KEY_MISSING";
    throw err;
  }

  const promptSources = preparePromptSources(sources, promptConfig);
  const prompt = buildPrompt({
    locale,
    documentTitle,
    mode,
    question,
    sources: promptSources,
    promptConfig,
  });
  const rawText = await generateCompleteText({ apiKey, prompt, promptConfig });
  return normalizeTextResponse(rawText, promptSources, locale, promptConfig);
}

async function generateCompleteText({ apiKey, prompt, promptConfig }) {
  const chunks = [];
  const continuation = promptConfig.model.continuation || {};
  const maxCalls = Number(continuation.maxCalls || 0);
  const retryReasons = new Set(continuation.finishReasons || []);
  let payload = await callGemini({ apiKey, prompt, promptConfig });
  let candidate = payload?.candidates?.[0];
  let text = candidate?.content?.parts?.map((part) => part.text).join("\n") || "";
  if (text.trim()) chunks.push(text.trim());

  for (
    let continuationCount = 0;
    retryReasons.has(candidate?.finishReason) && continuationCount < maxCalls;
    continuationCount += 1
  ) {
    payload = await callGemini({
      apiKey,
      promptConfig,
      contents: [
        { role: "user", parts: [{ text: prompt }] },
        { role: "model", parts: [{ text: chunks.join("\n\n") }] },
        {
          role: "user",
          parts: [
            {
              text:
                continuation.instruction ||
                "Continue exactly from where the previous answer stopped.",
            },
          ],
        },
      ],
    });
    candidate = payload?.candidates?.[0];
    text = candidate?.content?.parts?.map((part) => part.text).join("\n") || "";
    if (text.trim()) chunks.push(text.trim());
  }

  return chunks.join("\n\n");
}

async function callGemini({ apiKey, prompt, promptConfig, contents }) {
  const endpoints = [
    promptConfig.model.endpoint || GEMINI_ENDPOINT,
    ...(Array.isArray(promptConfig.model.fallbackEndpoints)
      ? promptConfig.model.fallbackEndpoints
      : []),
  ].filter(Boolean);
  let lastError = null;

  for (const endpoint of [...new Set(endpoints)]) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: contents || [{ parts: [{ text: prompt }] }],
        generationConfig: promptConfig.model.generationConfig,
      }),
    });

    const payload = await response.json().catch(() => null);
    if (response.ok) return payload;

    const err = new Error(payload?.error?.message || "Gemini request failed.");
    err.status = response.status;
    err.code = "AI_PROVIDER_ERROR";
    lastError = err;

    const canFallback =
      response.status === 404 &&
      /no longer available|not available|not found|is not found|not supported/i.test(err.message);
    if (!canFallback) throw err;
  }

  throw lastError || new Error("Gemini request failed.");
}

function buildPrompt({ locale, documentTitle, mode, question, sources, promptConfig }) {
  const normalizedMode = promptConfig.modeInstructions[mode] ? mode : "chat";
  const languageInstruction =
    promptConfig.languageInstructions[locale] || promptConfig.languageInstructions.ar;
  const modeInstruction =
    promptConfig.modeInstructions[normalizedMode]?.[locale] ||
    promptConfig.modeInstructions[normalizedMode]?.ar ||
    promptConfig.modeInstructions.chat.ar;
  const sourceArticles = sources
    .map((source) =>
      applyTemplate(promptConfig.sourceTemplate, {
        citationId: source.citation_id,
        articleNumber: source.article_number,
        sectionTitle: source.section_title || "N/A",
        content: source.prompt_content,
      }),
    )
    .join("\n\n---\n");

  return applyTemplate(promptConfig.promptTemplate, {
    systemRules: promptConfig.systemRules.join("\n"),
    languageInstruction,
    documentTitle,
    mode: normalizedMode,
    modeInstruction,
    question,
    sourceArticles,
  });
}

function applyTemplate(template, values) {
  return Object.entries(values).reduce(
    (output, [key, value]) => output.replaceAll(`{${key}}`, String(value ?? "")),
    template,
  );
}

function preparePromptSources(sources, promptConfig) {
  const limit = Number(promptConfig.sourceLimits.maxSourcesForPrompt || 80);
  return sources.slice(0, limit).map((source, index) => ({
    ...source,
    citation_id: index + 1,
    prompt_content: truncateSource(source.content, promptConfig),
  }));
}

function truncateSource(content, promptConfig) {
  const text = String(content || "").trim();
  const maxChars = Number(promptConfig.sourceLimits.maxSourceCharacters || 1800);
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n${promptConfig.sourceLimits.truncationNotice}`;
}

function normalizeTextResponse(rawText, sources, locale, promptConfig) {
  const cleaned = cleanModelText(rawText);
  const answer = cleaned || getUnsupportedAnswer(locale, promptConfig);
  const citedIds = extractCitedIds(answer, sources);
  const fallbackIds = citedIds.length
    ? citedIds
    : sources.slice(0, 4).map((source) => source.citation_id);
  const citations = fallbackIds
    .map((id) => sources.find((source) => source.citation_id === id))
    .filter(Boolean)
    .map((source) => ({
      id: source.citation_id,
      source_id: source.source_id,
      article_id: source.article_id,
      article_number: source.article_number,
      section_title: source.section_title,
      exact_text: source.content,
      note: promptConfig.citationNotes[locale] || promptConfig.citationNotes.ar,
    }));

  return {
    answer: ensureCitationMarkers(answer, citations, locale, promptConfig),
    citations,
  };
}

function cleanModelText(rawText = "") {
  const trimmed = String(rawText).trim();
  if (!trimmed) return "";

  const parsed = tryParseJsonAnswer(trimmed);
  if (parsed) return parsed;

  return trimmed
    .replace(/^```(?:json|markdown|md)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function tryParseJsonAnswer(text) {
  const candidates = [text];
  const objectMatch = text.match(/\{[\s\S]*\}/);
  if (objectMatch) candidates.push(objectMatch[0]);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (typeof parsed === "string") return parsed.trim();
      if (parsed?.answer) return String(parsed.answer).trim();
    } catch {
      // Plain text is the expected response.
    }
  }
  return "";
}

function extractCitedIds(answer, sources) {
  const validIds = new Set(sources.map((source) => source.citation_id));
  const ids = new Set();
  for (const match of answer.matchAll(/\[(\d+)\]/g)) {
    const id = Number(match[1]);
    if (validIds.has(id)) ids.add(id);
  }
  return [...ids];
}

function ensureCitationMarkers(answer, citations, locale, promptConfig) {
  if (!citations.length) return answer || getUnsupportedAnswer(locale, promptConfig);
  const hasMarker = citations.some((citation) => answer.includes(`[${citation.id}]`));
  if (hasMarker) return answer;
  return `${answer} ${citations.map((citation) => `[${citation.id}]`).join(" ")}`;
}

function getUnsupportedAnswer(locale, promptConfig) {
  return promptConfig.fallbackAnswers[locale] || promptConfig.fallbackAnswers.ar;
}

async function getPromptConfig() {
  if (!promptConfigPromise) {
    promptConfigPromise = fs
      .readFile(PROMPT_CONFIG_URL, "utf8")
      .then((text) => JSON.parse(text.replace(/^\uFEFF/, "")));
  }
  return promptConfigPromise;
}

async function getGeminiApiKey(envName = "GEMINI_API_KEY") {
  if (process.env[envName]) return process.env[envName].trim();
  if (envName !== "GEMINI_API_KEY") return null;

  const txtPath = path.resolve(process.cwd(), "..", "ai", "gemani.txt");
  try {
    const text = await fs.readFile(txtPath, "utf8");
    return text.match(/X-goog-api-key:\s*([^\s'"\\]+)/)?.[1]?.trim() || null;
  } catch {
    return null;
  }
}
