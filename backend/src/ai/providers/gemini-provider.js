import fs from "node:fs/promises";
import { parseWorkModelOutput } from "../schemas/work-response.schema.js";

const CONFIG_URL = new URL("../prompts/work-studio-assistant.json", import.meta.url);
let configPromise;

async function loadConfig() {
  if (!configPromise) {
    configPromise = fs
      .readFile(CONFIG_URL, "utf8")
      .then((text) => JSON.parse(text.replace(/^\uFEFF/, "")));
  }
  return configPromise;
}

function providerError(message, { status = 502, code = "AI_PROVIDER_ERROR" } = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

export function parseJsonObject(text) {
  const cleaned = String(text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const candidates = [cleaned];
  const object = cleaned.match(/\{[\s\S]*\}/)?.[0];
  if (object && object !== cleaned) candidates.push(object);
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try the next bounded candidate.
    }
  }
  return null;
}

function candidateText(payload) {
  return payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n") || "";
}

export function resolveIntentModelConfig(config, intent) {
  const base = config?.model || {};
  const profile = base.intentProfiles?.[intent] || {};
  return {
    modelName: profile.modelName || base.modelName || null,
    endpoint: profile.endpoint || base.endpoint || null,
    fallbackEndpoints: Array.isArray(profile.fallbackEndpoints)
      ? profile.fallbackEndpoints
      : Array.isArray(base.fallbackEndpoints)
        ? base.fallbackEndpoints
        : [],
    generationConfig: {
      ...(base.generationConfig || {}),
      ...(profile.generationConfig || {}),
    },
  };
}

export function createGeminiWorkProvider({
  fetchImpl = globalThis.fetch,
  getApiKey = async () => process.env.GEMINI_WORK_API_KEY?.trim() || "",
  getConfig = loadConfig,
} = {}) {
  async function requestModel({ endpoint, apiKey, generationConfig, prompt }) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-goog-api-key": apiKey },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            ...generationConfig,
            responseMimeType: "application/json",
          },
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw providerError(payload?.error?.message || "Gemini request failed.", {
          status: response.status,
        });
      }
      const text = candidateText(payload);
      if (!text.trim())
        throw providerError("Gemini returned an empty response.", { code: "AI_EMPTY_RESPONSE" });
      return text;
    } catch (error) {
      if (error?.name === "AbortError") {
        throw providerError("Gemini request timed out.", { status: 504, code: "AI_TIMEOUT" });
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    async generate({ prompt, intent }) {
      const [apiKey, config] = await Promise.all([getApiKey(), getConfig()]);
      if (!apiKey) {
        throw providerError("Work Studio Gemini API key is not configured.", {
          status: 500,
          code: "WORK_AI_KEY_MISSING",
        });
      }
      const modelConfig = resolveIntentModelConfig(config, intent);
      const endpoints = [modelConfig.endpoint, ...modelConfig.fallbackEndpoints].filter(Boolean);
      if (!endpoints.length) {
        throw providerError("Work Studio Gemini model endpoint is not configured.", {
          status: 500,
          code: "WORK_AI_MODEL_MISSING",
        });
      }
      let lastError;

      for (const endpoint of [...new Set(endpoints)]) {
        try {
          const rawText = await requestModel({
            endpoint,
            apiKey,
            generationConfig: modelConfig.generationConfig,
            prompt,
          });
          const parsed = parseJsonObject(rawText);
          const validated = parsed && parseWorkModelOutput(parsed);
          if (validated) return validated;
        } catch (error) {
          lastError = error;
          const canFallback =
            error?.status === 404 && /not available|not found|not supported/i.test(error.message);
          if (canFallback) continue;
          if (error?.name !== "ZodError") throw error;
        }

        try {
          const repairText = await requestModel({
            endpoint,
            apiKey,
            generationConfig: { ...modelConfig.generationConfig, temperature: 0 },
            prompt: `${prompt}\n\nYour previous output was invalid. Return the required JSON object only.`,
          });
          return parseWorkModelOutput(parseJsonObject(repairText));
        } catch (error) {
          lastError = error;
        }
      }

      throw providerError(lastError?.message || "Gemini returned invalid structured output.", {
        status: lastError?.status || 502,
        code: lastError?.code || "AI_INVALID_RESPONSE",
      });
    },
  };
}
