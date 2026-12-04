import test from "node:test";
import assert from "node:assert/strict";
import { routeWorkIntent } from "../../src/ai/intent/intent-router.js";

test("explicit UI mode is authoritative", () => {
  const result = routeWorkIntent({ mode: "draft", message: "احسب الأجر" });
  assert.equal(result.intent, "draft");
  assert.equal(result.source, "explicit_mode");
  assert.equal(result.confidence, 1);
});

test("maps every explicit mode to its canonical intent", () => {
  const cases = {
    question: "legal_question",
    calculation: "calculation",
    draft: "draft",
    review: "review",
    research: "research",
    case: "case_analysis",
  };
  for (const [mode, intent] of Object.entries(cases)) {
    assert.equal(routeWorkIntent({ mode, message: "ignored" }).intent, intent);
  }
});

test("classifies Arabic payroll requests", () => {
  const result = routeWorkIntent({ mode: "free", message: "احسب صافي الأجر بعد CNSS" });
  assert.equal(result.intent, "calculation");
});

test("classifies French drafting requests", () => {
  const result = routeWorkIntent({ mode: "free", message: "Rédige une lettre de mise en demeure" });
  assert.equal(result.intent, "draft");
});

test("classifies mixed-language review requests", () => {
  const result = routeWorkIntent({ mode: "free", message: "راجع هذا contrat et corrige les erreurs" });
  assert.equal(result.intent, "review");
});

test("falls back safely for ambiguous professional input", () => {
  const result = routeWorkIntent({ mode: "free", message: "ساعدني في هذا الموضوع" });
  assert.equal(result.intent, "legal_question");
  assert.equal(result.source, "fallback");
});

test("does not treat unrelated numbers as a payroll request", () => {
  const result = routeWorkIntent({ mode: "free", message: "أريد معرفة الفصل 14" });
  assert.equal(result.intent, "legal_question");
});

test("routes a salary memory question to context recall instead of payroll", () => {
  const result = routeWorkIntent({
    mode: "free",
    message: "وما هو الأجر الذي ذكرته لك؟",
  });
  assert.equal(result.intent, "context_recall");
  assert.equal(result.source, "memory_classifier");
});

test("routes the full Arabic multi-fact recall screenshot to server memory", () => {
  const result = routeWorkIntent({
    mode: "free",
    message: "دون أن أكرر المعلومات، أخبرني: ما نوع عقدي، وما أجري الخام، وما صنفي، ومتى بدأت العمل، وما حالتي العائلية؟",
  });
  assert.equal(result.intent, "context_recall");
  assert.equal(result.source, "memory_classifier");
});

test("routes a corporate tax-rate question to legal research instead of payroll", () => {
  const result = routeWorkIntent({
    mode: "free",
    message: "ما هي نسبة الضريبة على الشركات الناشئة في تونس؟",
  });
  assert.equal(result.intent, "legal_question");
});

test("requires both a calculation action and a payroll subject in free mode", () => {
  assert.equal(
    routeWorkIntent({ mode: "free", message: "احسب صافي الأجر بعد CNSS" }).intent,
    "calculation",
  );
  assert.notEqual(
    routeWorkIntent({ mode: "free", message: "ما هو الأجر الأدنى القانوني؟" }).intent,
    "calculation",
  );
});

test("recognizes a fact-only message as a context update", () => {
  const result = routeWorkIntent({
    mode: "free",
    message: "أنا أعمل في شركة خاصة منذ 6 سنوات بعقد غير معين المدة وأجري الخام 1800 دينار.",
  });
  assert.equal(result.intent, "context_update");
});

test("does not treat an Arabic fact-prefixed assault question as a context update", () => {
  const result = routeWorkIntent({
    mode: "free",
    message:
      "أنا أعمل في شركة خاصة بتطوير البرمجيات وقام صاحب الشركة بضربي وتعنيفي لفظيا ومعنويا وماذا أفعل وما هي النصوص القانونية التي تتحدث عن هذه الاعتداءات",
  });
  assert.equal(result.intent, "case_analysis");
});

test("does not mistake Arabic contract questions for drafting", () => {
  const result = routeWorkIntent({
    mode: "free",
    message: "هل يجب على المؤجر احترام أجل الإعلام المسبق قبل إنهاء عقد الشغل؟",
  });
  assert.equal(result.intent, "legal_question");
});

test("does not mistake French contract questions for drafting", () => {
  const result = routeWorkIntent({
    mode: "free",
    message: "Quel est le délai de préavis avant la rupture d'un contrat à durée indéterminée ?",
  });
  assert.equal(result.intent, "legal_question");
});
