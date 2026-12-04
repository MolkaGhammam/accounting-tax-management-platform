import test from "node:test";
import assert from "node:assert/strict";
import { verifyWorkResponse } from "../../src/ai/verifier/response-verifier.js";

const request = { requestId: "req-1", locale: "ar", message: "ما هو أجل الإعلام المسبق؟" };
const citation = {
  id: "C1",
  documentId: "doc-1",
  documentTitle: "مجلة الشغل",
  documentSlug: "labor-code",
  sectionId: null,
  sectionTitle: null,
  articleId: "article-1",
  articleNumber: "14",
  excerpt: "النص",
  exactText: "النص الكامل",
  score: 100,
};

function modelOutput(overrides = {}) {
  return {
    answer: "إجابة [C1]",
    citationIds: ["C1"],
    missingInputs: [],
    warnings: [],
    nextSteps: [],
    ...overrides,
  };
}

test("keeps only real citations and strips internal exact text", () => {
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "legal_question" },
    retrieval: { citations: [citation], warnings: [] },
    modelOutput: modelOutput({ citationIds: ["C1", "C9"], answer: "إجابة [C1] [C9]" }),
  });
  assert.equal(result.status, "completed");
  assert.equal(result.citations.length, 1);
  assert.equal("exactText" in result.citations[0], false);
  assert.doesNotMatch(result.answer, /C9/);
  assert.ok(result.warnings.includes("invalid_citation_removed:C9"));
});

test("blocks an unsupported legal answer without verified citations", () => {
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "legal_question" },
    retrieval: { citations: [], warnings: ["no_legal_sources_found"] },
    modelOutput: modelOutput({ citationIds: [], answer: "جواب بلا مصدر" }),
  });
  assert.equal(result.status, "blocked");
  assert.deepEqual(result.citations, []);
  assert.equal(result.missingInputs.length, 0);
  assert.ok(result.warnings.includes("legal_corpus_gap"));
  assert.equal(result.nextSteps[0].type, "review_sources");
});

test("explains when the indexed corpus has no general legal document", () => {
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "legal_question" },
    retrieval: {
      citations: [],
      warnings: [
        "no_general_legal_documents_found",
        "no_legal_sources_found",
      ],
    },
    modelOutput: modelOutput({ citationIds: [], answer: "جواب بلا مصدر" }),
  });
  assert.equal(result.status, "blocked");
  assert.match(result.answer, /قاعدة النصوص|فهرستها/);
  assert.equal(result.missingInputs.length, 0);
  assert.equal(result.nextSteps[0].type, "review_sources");
});

test("requests sector scope for a collective-agreement search", () => {
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "legal_question" },
    retrieval: {
      citations: [],
      warnings: ["collective_agreement_scope_required", "no_legal_sources_found"],
    },
    modelOutput: modelOutput({ citationIds: [], answer: "جواب بلا مصدر" }),
  });
  assert.match(result.answer, /القطاع أو الاتفاقية/);
  assert.equal(result.missingInputs[0].field, "workspaceSector");
});

test("keeps an explicit legal scope as a hard boundary and may ask for another source", () => {
  const result = verifyWorkResponse({
    request: { ...request, contextSource: "labor-code", sources: [] },
    intentResult: { intent: "legal_question" },
    retrieval: { citations: [], warnings: ["no_legal_sources_found"] },
    modelOutput: modelOutput({ citationIds: [], answer: "جواب بلا مصدر" }),
  });
  assert.equal(result.status, "needs_input");
  assert.equal(result.missingInputs[0].field, "legalSource");
});

test("blocks an automatic answer when the model ignores retrieved citations", () => {
  const result = verifyWorkResponse({
    request: { ...request, contextSource: "auto", sources: [] },
    intentResult: { intent: "legal_question" },
    retrieval: { citations: [citation], warnings: [] },
    modelOutput: modelOutput({ citationIds: [], answer: "جواب لم يذكر المصدر" }),
  });
  assert.equal(result.status, "blocked");
  assert.equal(result.missingInputs.length, 0);
  assert.ok(result.warnings.includes("model_failed_to_cite_retrieved_sources"));
});

test("requires missing payroll inputs instead of trusting the model", () => {
  const missing = [{ field: "baseSalary", label: "الأجر الأساسي", reason: "مطلوب" }];
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "calculation" },
    retrieval: { citations: [], warnings: [] },
    toolResults: [
      { tool: "payroll.calculate", success: false, data: null, missingInputs: missing, error: null },
    ],
    modelOutput: modelOutput({ citationIds: [], answer: "الصافي 999" }),
  });
  assert.equal(result.status, "needs_input");
  assert.deepEqual(result.missingInputs, missing);
  assert.doesNotMatch(result.answer, /999/);
});

test("replaces conflicting payroll numbers with canonical tool values", () => {
  const payrollData = {
    gross: 2000,
    employeeCnss: 193.6,
    irppMonthly: 100,
    cssMonthly: 10,
    netPayable: 1696.4,
  };
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "calculation" },
    retrieval: { citations: [], warnings: [] },
    toolResults: [
      {
        tool: "payroll.calculate",
        success: true,
        data: payrollData,
        missingInputs: [],
        error: null,
      },
    ],
    modelOutput: modelOutput({ citationIds: [], answer: "صافي الأجر هو 999" }),
  });
  assert.equal(result.status, "completed");
  assert.match(result.answer, /1696\.4/);
  assert.doesNotMatch(result.answer, /999/);
  assert.ok(result.warnings.includes("model_calculation_conflict_replaced"));
});

test("corrects claims that an action was already executed", () => {
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "draft" },
    retrieval: { citations: [], warnings: [] },
    modelOutput: modelOutput({
      citationIds: [],
      answer: "تم إنشاء الوثيقة وحفظها.",
      nextSteps: [{ type: "open_document", label: "فتح الوثيقة" }],
    }),
  });
  assert.ok(result.warnings.includes("unexecuted_action_claim_corrected"));
  assert.match(result.answer, /لم يتم تنفيذ أي إجراء/);
});

test("does not mark an exhaustive legal answer complete when coverage is insufficient", () => {
  const result = verifyWorkResponse({
    request: {
      ...request,
      message: "ما هي جميع حالات الطرد التعسفي؟ أريد جوابا نهائيا مع أرقام الفصول.",
    },
    intentResult: { intent: "legal_question" },
    retrieval: { citations: [citation], warnings: [] },
    modelOutput: modelOutput({ answer: "هذه جميع الحالات [C1]" }),
    orchestrationWarnings: ["prompt_legal_context_truncated"],
  });
  assert.equal(result.status, "needs_input");
  assert.ok(result.warnings.includes("legal_coverage_incomplete"));
  assert.match(result.answer, /نتائج جزئية موثقة/);
  assert.match(result.answer, /الحالات الموثقة في المصادر المسترجعة/);
  assert.match(result.answer, /\[C1\]/);
});

test("allows an exhaustive answer when full retrieval coverage is proven", () => {
  const result = verifyWorkResponse({
    request: {
      ...request,
      message: "اذكر جميع حالات الطرد التعسفي في النص المختار.",
    },
    intentResult: { intent: "legal_question" },
    retrieval: {
      citations: [citation],
      warnings: [],
      coverage: {
        mode: "exhaustive",
        scope: "selected",
        documents: [{ id: "doc-1", title: "مجلة الشغل", slug: "labor-code" }],
        totalArticles: 496,
        articlesScanned: 496,
        matchingArticles: 1,
        matchesCollected: 1,
        eligibleArticles: 1,
        citationsReturned: 1,
        scanComplete: true,
        matchesCollectedComplete: true,
        answerCoverageComplete: true,
        hardLimit: 2000,
      },
    },
    modelOutput: modelOutput({ answer: "الحالة المثبتة في النص [C1]" }),
  });
  assert.equal(result.status, "completed");
  assert.equal(result.coverage.answerCoverageComplete, true);
  assert.ok(!result.warnings.includes("legal_coverage_incomplete"));
});

test("keeps a focused legal answer complete when it has a verified citation", () => {
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "legal_question" },
    retrieval: { citations: [citation], warnings: [] },
    modelOutput: modelOutput(),
  });
  assert.equal(result.status, "completed");
  assert.equal(result.citations.length, 1);
  assert.ok(!result.warnings.includes("legal_coverage_incomplete"));
});

test("does not accept a citation already marked ineligible by retrieval", () => {
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "legal_question" },
    retrieval: {
      citations: [{ ...citation, relevance: { eligible: false } }],
      warnings: ["low_relevance_sources_removed"],
    },
    modelOutput: modelOutput(),
  });
  assert.equal(result.status, "blocked");
  assert.deepEqual(result.citations, []);
  assert.ok(result.warnings.includes("legal_answer_missing_verified_citations"));
});

test("keeps verified file citations for document review", () => {
  const fileCitation = {
    id: "F1",
    type: "file",
    attachmentId: "attachment-1",
    fileName: "contract.pdf",
    mimeType: "application/pdf",
    locator: { kind: "page", pageNumber: 2 },
    excerpt: "Termination clause",
    score: 2,
  };
  const result = verifyWorkResponse({
    request: {
      ...request,
      fileContext: { citations: [fileCitation], warnings: [] },
    },
    intentResult: { intent: "review" },
    retrieval: { citations: [], warnings: [] },
    modelOutput: modelOutput({
      answer: "The clause is on page two [F1]",
      citationIds: ["F1"],
    }),
  });
  assert.equal(result.status, "completed");
  assert.equal(result.citations[0].type, "file");
  assert.equal(result.citations[0].locator.pageNumber, 2);
});

test("does not treat an uploaded file as an official legal citation", () => {
  const result = verifyWorkResponse({
    request: {
      ...request,
      fileContext: {
        citations: [
          {
            id: "F1",
            type: "file",
            attachmentId: "attachment-1",
            fileName: "notes.txt",
            mimeType: "text/plain",
            locator: { kind: "line_range", startLine: 1, endLine: 2 },
            excerpt: "Unofficial notes",
            score: 1,
          },
        ],
      },
    },
    intentResult: { intent: "legal_question" },
    retrieval: { citations: [], warnings: [] },
    modelOutput: modelOutput({ answer: "Answer [F1]", citationIds: ["F1"] }),
  });
  assert.equal(result.status, "blocked");
  assert.ok(result.warnings.includes("legal_answer_missing_verified_citations"));
});

test("does not contradict a confirmed server-side context update", () => {
  const result = verifyWorkResponse({
    request,
    intentResult: { intent: "context_update" },
    retrieval: { citations: [], warnings: [] },
    modelOutput: modelOutput({
      citationIds: [],
      answer: "تم حفظ المعطيات التي قدمتها ضمن سياق هذه المحادثة.",
    }),
  });
  assert.equal(result.status, "completed");
  assert.doesNotMatch(result.answer, /لم يتم تنفيذ أي إجراء/);
  assert.ok(!result.warnings.includes("unexecuted_action_claim_corrected"));
});
