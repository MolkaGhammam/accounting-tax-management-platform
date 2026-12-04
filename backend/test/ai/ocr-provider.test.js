import test from "node:test";
import assert from "node:assert/strict";
import { createGeminiOcrProvider } from "../../src/ai/files/work-ocr-provider.js";

test("keeps Gemini OCR opt-in and rejects disabled execution", async () => {
  const provider = createGeminiOcrProvider({ getEnabled: () => false, getApiKey: () => "test-key" });
  assert.equal(provider.isEnabled(), false);
  await assert.rejects(
    () => provider.extract({ buffer: Buffer.from("pdf"), mimeType: "application/pdf", fileName: "scan.pdf" }),
    { code: "OCR_DISABLED", status: 503 },
  );
});

test("extracts structured Arabic and French OCR text without a real provider call", async () => {
  let requestBody;
  const provider = createGeminiOcrProvider({
    getEnabled: () => true,
    getApiKey: () => "test-key",
    endpoint: "https://example.test/v1beta/models/test-ocr:generateContent",
    fetchImpl: async (_url, options) => {
      requestBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ language: "mixed", confidence: 0.92, pages: [{ pageNumber: 1, text: "عقد عمل" }, { pageNumber: 2, text: "Contrat de travail" }] }) }] } }],
        }),
      };
    },
  });
  const result = await provider.extract({ buffer: Buffer.from("%PDF-test"), mimeType: "application/pdf", fileName: "scan.pdf" });
  assert.equal(provider.isEnabled(), true);
  assert.equal(result.status, "completed");
  assert.equal(result.ocr.confidence, 0.92);
  assert.equal(result.ocr.model, "test-ocr");
  assert.match(result.extractedText, /عقد عمل/);
  assert.match(result.extractedText, /Contrat de travail/);
  assert.equal(result.chunks[1].locator.pageNumber, 2);
  assert.ok(requestBody.contents[0].parts[1].inlineData.data);
});

test("flags low-confidence OCR output", async () => {
  const provider = createGeminiOcrProvider({
    getEnabled: () => true,
    getApiKey: () => "test-key",
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '{"language":"ar","confidence":0.4,"pages":[{"pageNumber":1,"text":"نص"}]}' }] } }] }),
    }),
  });
  const result = await provider.extract({ buffer: Buffer.from("%PDF-test"), mimeType: "application/pdf", fileName: "scan.pdf" });
  assert.ok(result.warnings.includes("ocr_low_confidence"));
});
