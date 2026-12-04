const DEFAULT_OCR_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent";
export const WORK_OCR_VERSION = "work-file-ocr.v1";

function ocrError(message, { status = 502, code = "OCR_PROVIDER_ERROR" } = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function parseJson(text) {
  const cleaned = String(text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

function normalizeOcrResult(payload, model) {
  const pages = Array.isArray(payload?.pages) ? payload.pages : [];
  const chunks = pages
    .map((page, index) => ({
      index,
      text: String(page?.text || "")
        .trim()
        .slice(0, 4000),
      locator: { kind: "page", pageNumber: Number(page?.pageNumber) || index + 1 },
    }))
    .filter((chunk) => chunk.text);
  const extractedText = chunks
    .map((chunk) => chunk.text)
    .join("\n\n")
    .slice(0, 500_000);
  const confidence = Math.max(0, Math.min(1, Number(payload?.confidence) || 0));
  if (!extractedText) throw ocrError("Gemini OCR returned no usable text.", { code: "OCR_EMPTY" });
  return {
    status: "completed",
    extractedText,
    chunks,
    metrics: { pageCount: pages.length || null },
    warnings: ["ocr_applied", ...(confidence < 0.7 ? ["ocr_low_confidence"] : [])],
    parserVersion: WORK_OCR_VERSION,
    ocr: {
      provider: "google",
      model,
      confidence,
      language: String(payload?.language || "und").slice(0, 16),
    },
  };
}

export function createGeminiOcrProvider({
  fetchImpl = globalThis.fetch,
  getApiKey = () =>
    process.env.GEMINI_OCR_API_KEY?.trim() || process.env.GEMINI_WORK_API_KEY?.trim() || "",
  getEnabled = () => process.env.WORK_OCR_ENABLED === "true",
  endpoint = process.env.GEMINI_OCR_ENDPOINT || DEFAULT_OCR_ENDPOINT,
} = {}) {
  const model = endpoint.match(/\/models\/([^:]+):/)?.[1] || "gemini";
  return {
    isEnabled: () => Boolean(getEnabled() && getApiKey()),
    async extract({ buffer, mimeType, fileName }) {
      if (!getEnabled()) throw ocrError("OCR is disabled.", { status: 503, code: "OCR_DISABLED" });
      const apiKey = getApiKey();
      if (!apiKey)
        throw ocrError("OCR API key is not configured.", { status: 500, code: "OCR_KEY_MISSING" });
      if (mimeType !== "application/pdf") {
        throw ocrError("OCR currently supports scanned PDF files only.", {
          status: 415,
          code: "OCR_UNSUPPORTED_TYPE",
        });
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45_000);
      try {
        const response = await fetchImpl(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-goog-api-key": apiKey },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: `Extract all readable Arabic and French text from ${fileName}. Preserve page order and wording. Return JSON only: {"language":"ar|fr|mixed|und","confidence":0.0,"pages":[{"pageNumber":1,"text":"..."}]}. Do not summarize or add text.`,
                  },
                  { inlineData: { mimeType, data: buffer.toString("base64") } },
                ],
              },
            ],
            generationConfig: { temperature: 0, responseMimeType: "application/json" },
          }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          throw ocrError(body?.error?.message || "Gemini OCR request failed.", {
            status: response.status,
          });
        }
        const text = body?.candidates?.[0]?.content?.parts
          ?.map((part) => part.text || "")
          .join("\n");
        const parsed = parseJson(text);
        if (!parsed)
          throw ocrError("Gemini OCR returned invalid JSON.", { code: "OCR_INVALID_RESPONSE" });
        return normalizeOcrResult(parsed, model);
      } catch (error) {
        if (error?.name === "AbortError") {
          throw ocrError("Gemini OCR timed out.", { status: 504, code: "OCR_TIMEOUT" });
        }
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
