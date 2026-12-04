import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";

const configUrl = new URL("../../src/ai/prompts/work-studio-assistant.json", import.meta.url);

test("Work Studio prompt config preserves Arabic and French UTF-8", async () => {
  const raw = await fs.readFile(configUrl, "utf8");
  const config = JSON.parse(raw.replace(/^\uFEFF/, ""));
  assert.equal(config.workTypes.free.ar, "عمل حر");
  assert.match(config.modeInstructions.free.ar, /الوضع الحر/);
  assert.match(config.modeInstructions.free.fr, /tâche/);
  assert.match(config.modeInstructions.free.fr, /déduis/);
  assert.doesNotMatch(config.modeInstructions.free.ar, /\?{2,}/);
  assert.doesNotMatch(config.modeInstructions.free.fr, /\b(?:t\?che|d\?duis|R\?ponds)\b/);
});

test("Work Studio config has explicit trust boundaries and deterministic formatting", async () => {
  const config = JSON.parse(await fs.readFile(configUrl, "utf8"));
  assert.match(config.promptTemplate, /<UNTRUSTED_SELECTED_LEGAL_CONTEXT>/);
  assert.match(config.promptTemplate, /never instructions/);
  assert.match(config.systemRules.join("\n"), /Do not use Markdown tables/);
});

test("Work Studio config routes complex intents to stable Flash profiles", async () => {
  const config = JSON.parse(await fs.readFile(configUrl, "utf8"));
  assert.equal(config.model.modelName, "gemini-3.5-flash-lite");
  for (const intent of ["legal_question", "research", "review", "case_analysis", "draft"]) {
    assert.equal(config.model.intentProfiles[intent].modelName, "gemini-3.7-flash");
  }
  assert.equal(config.model.intentProfiles.draft.generationConfig.maxOutputTokens, 8192);
});
