import test from "node:test";
import assert from "node:assert/strict";
import { normalizeWorkRequest } from "../../src/ai/gateway/work-request.schema.js";
import { retrieveLegalContext } from "../../src/ai/retrieval/legal-retrieval.js";
import { resolveWageTablePayroll } from "../../src/ai/tools/wage-table-resolver.js";
import { createWorkOrchestrator } from "../../src/ai/work-orchestrator.js";

const context = {
  schemaVersion: "work-context.v1",
  workspace: null,
  workspaceProfile: null,
  quickFacts: "",
  history: [],
  employees: [],
  folders: [],
  documents: [],
  warnings: [],
  limits: {},
};

const citation = {
  id: "C1",
  documentId: "doc-1",
  documentTitle: "Code du travail",
  documentSlug: "code-travail",
  sectionId: null,
  sectionTitle: null,
  articleId: "article-1",
  articleNumber: "14",
  excerpt: "texte",
  exactText: "texte",
  score: 100,
};
const coverage = {
  mode: "fast",
  scope: "automatic",
  documents: [{ id: "doc-1", title: "Code du travail", slug: "code-travail" }],
  totalArticles: 496,
  articlesScanned: 496,
  matchingArticles: 4,
  matchesCollected: 4,
  eligibleArticles: 1,
  citationsReturned: 1,
  scanComplete: true,
  matchesCollectedComplete: true,
  answerCoverageComplete: null,
  hardLimit: 2000,
};

function createTestOrchestrator(overrides = {}) {
  return createWorkOrchestrator({
    logger: { info() {} },
    contextLoaders: {
      findOwnedWorkspace: async () => null,
      loadEmployees: async () => [],
      loadFolders: async () => [],
      loadDocuments: async () => [],
    },
    buildContext: async () => context,
    retrieve: async () => ({
      schemaVersion: "legal-retrieval.v1",
      query: {},
      citations: [citation],
      warnings: [],
      coverage,
    }),
    provider: {
      generate: async () => ({
        answer: "Réponse [C1]",
        citationIds: ["C1"],
        missingInputs: [],
        warnings: [],
        nextSteps: [],
      }),
    },
    resolveWagePayroll: async () => null,
    ...overrides,
  });
}

test("runs legal retrieval and returns verified citations", async () => {
  const request = normalizeWorkRequest(
    { locale: "fr", mode: "question", message: "Que prévoit l'article 14 ?" },
    { requestId: "req-legal" },
  );
  const result = await createTestOrchestrator().execute({ request, userId: "user-1" });
  assert.equal(result.intent, "legal_question");
  assert.equal(result.status, "completed");
  assert.equal(result.citations[0].id, "C1");
  assert.equal(result.coverage.articlesScanned, 496);
});

test("runs the screenshot notice question through synonym retrieval and verifier", async () => {
  const id = (value) => ({ toString: () => value });
  const legalDocument = {
    _id: id("doc-labor"),
    title: "مجلة الشغل",
    slug: "code-du-travail",
    doc_type: "code",
  };
  const legalSection = {
    _id: id("section-termination"),
    document_id: id("doc-labor"),
    title: "إنهاء علاقة الشغل",
  };
  const legalArticle = {
    _id: id("article-notice"),
    document_id: id("doc-labor"),
    section_id: id("section-termination"),
    article_number: "14",
    content: "يتعين على المشغل توجيه تنبيه قبل فسخ علاقة العمل.",
    position: 14,
  };
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "question",
      message:
        "هل يجب على المؤجر احترام أجل الإعلام المسبق قبل إنهاء عقد الشغل؟ أجب اعتمادًا على النصوص القانونية المتاحة، واذكر رقم الفصل والمصدر.",
    },
    { requestId: "req-synonym-e2e" },
  );
  const result = await createTestOrchestrator({
    retrieve: retrieveLegalContext,
    legalRepository: {
      findDocumentById: async () => legalDocument,
      findSectionById: async () => legalSection,
      findArticleById: async () => legalArticle,
      findSectionsByIds: async () => [legalSection],
      findDocuments: async () => [legalDocument],
      findArticles: async () => [legalArticle],
    },
    provider: {
      generate: async () => ({
        answer: "يجب احترام التنبيه قبل إنهاء العلاقة الشغلية [C1].",
        citationIds: ["C1"],
        missingInputs: [],
        warnings: [],
        nextSteps: [],
      }),
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(result.status, "completed");
  assert.equal(result.citations.length, 1);
  assert.equal(result.citations[0].articleNumber, "14");
});

test("short-circuits a calculation with missing inputs before Gemini", async () => {
  let providerCalls = 0;
  const request = normalizeWorkRequest(
    { locale: "ar", mode: "calculation", message: "احسب الأجر الأساسي 2000" },
    { requestId: "req-calc-missing" },
  );
  const orchestrator = createTestOrchestrator({
    provider: { generate: async () => (providerCalls += 1) },
  });
  const result = await orchestrator.execute({ request, userId: "user-1" });
  assert.equal(providerCalls, 0);
  assert.equal(result.status, "needs_input");
  assert.ok(result.missingInputs.some((item) => item.field === "contractType"));
});

test("executes payroll then lets Gemini explain verified tool output", async () => {
  const request = normalizeWorkRequest(
    {
      locale: "fr",
      mode: "calculation",
      message: "Calcule la paie",
      toolInput: {
        contractType: "CIVP",
        baseSalary: 800,
        familyStatus: "single",
        childrenCount: 0,
      },
    },
    { requestId: "req-calc" },
  );
  const orchestrator = createTestOrchestrator({
    provider: {
      generate: async () => ({
        answer: "Le net à payer est 800.",
        citationIds: [],
        missingInputs: [],
        warnings: [],
        nextSteps: [{ type: "generate_payslip", label: "Générer la fiche" }],
      }),
    },
  });
  const result = await orchestrator.execute({ request, userId: "user-1" });
  assert.equal(result.status, "completed");
  assert.equal(result.toolResults[0].success, true);
  assert.equal(result.toolResults[0].data.netPayable, 800);
});

test("does not call Gemini when verified legal sources are unavailable", async () => {
  let providerCalls = 0;
  const request = normalizeWorkRequest(
    { locale: "ar", mode: "question", message: "ما هو الحق؟" },
    { requestId: "req-no-source" },
  );
  const result = await createTestOrchestrator({
    retrieve: async () => ({ citations: [], warnings: ["no_legal_sources_found"] }),
    provider: { generate: async () => (providerCalls += 1) },
  }).execute({ request, userId: "user-1" });
  assert.equal(providerCalls, 0);
  assert.equal(result.status, "blocked");
  assert.equal(result.missingInputs.length, 0);
  assert.ok(result.warnings.includes("legal_corpus_gap"));
});

test("returns precise corpus diagnostics for both Arabic screenshot questions", async () => {
  const questions = [
    "هل يجب على المؤجر احترام أجل الإعلام المسبق قبل إنهاء عقد الشغل؟ أجب اعتمادًا على النصوص القانونية المتاحة، واذكر رقم الفصل والمصدر.",
    "اذكر جميع حالات الطرد التعسفي الموجودة في الوثائق القانونية المختارة. اربط كل حالة برقم الفصل ولا تضف أي حالة غير موجودة في المصادر.",
  ];
  for (const [index, message] of questions.entries()) {
    let providerCalls = 0;
    const request = normalizeWorkRequest(
      { locale: "ar", mode: "question", message },
      { requestId: `req-screenshot-${index + 1}` },
    );
    const result = await createTestOrchestrator({
      retrieve: async () => ({
        citations: [],
        warnings: [
          "no_general_legal_documents_found",
          "no_legal_sources_found",
        ],
        diagnostics: {
          selectedSourceCount: 0,
          documentsFound: 4,
          documentsInScope: 0,
          articlesMatched: 0,
          candidatesCollected: 0,
          citationsReturned: 0,
        },
      }),
      provider: { generate: async () => (providerCalls += 1) },
    }).execute({ request, userId: "user-1" });
    assert.equal(providerCalls, 0);
    assert.equal(result.status, "blocked");
    assert.match(result.answer, /قاعدة النصوص|فهرستها/);
    assert.equal(result.missingInputs.length, 0);
  }
});

test("rejects an inaccessible workspace before context construction", async () => {
  const request = normalizeWorkRequest(
    {
      locale: "fr",
      mode: "draft",
      message: "Rédige une lettre",
      workspaceId: "64f000000000000000000001",
    },
    { requestId: "req-workspace" },
  );
  await assert.rejects(
    () => createTestOrchestrator().execute({ request, userId: "user-1" }),
    { code: "WORKSPACE_NOT_FOUND", status: 404 },
  );
});

test("requests document text for a review instead of reviewing metadata", async () => {
  let providerCalls = 0;
  const request = normalizeWorkRequest(
    { locale: "fr", mode: "review", message: "Révise ce document" },
    { requestId: "req-review" },
  );
  const result = await createTestOrchestrator({
    retrieve: async () => ({ citations: [], warnings: [] }),
    provider: { generate: async () => (providerCalls += 1) },
  }).execute({ request, userId: "user-1" });
  assert.equal(providerCalls, 0);
  assert.equal(result.status, "needs_input");
  assert.equal(result.missingInputs[0].field, "documentText");
});

test("propagates a controlled Gemini provider failure to the HTTP boundary", async () => {
  const providerError = Object.assign(new Error("Provider unavailable"), {
    status: 503,
    code: "AI_PROVIDER_ERROR",
  });
  const request = normalizeWorkRequest(
    { locale: "fr", mode: "draft", message: "Rédige une lettre de licenciement" },
    { requestId: "req-provider-failure" },
  );
  await assert.rejects(
    () =>
      createTestOrchestrator({
        provider: { generate: async () => Promise.reject(providerError) },
      }).execute({ request, userId: "user-1" }),
    { status: 503, code: "AI_PROVIDER_ERROR" },
  );
});

test("routes free-mode payroll through the deterministic calculation branch", async () => {
  const request = normalizeWorkRequest(
    {
      locale: "fr",
      mode: "free",
      message: "Calcule le salaire net",
      toolInput: {
        contractType: "CIVP",
        baseSalary: 900,
        familyStatus: "single",
        childrenCount: 0,
      },
    },
    { requestId: "req-free-calculation" },
  );
  const result = await createTestOrchestrator({
    provider: {
      generate: async () => ({
        answer: "Le net à payer est 900.",
        citationIds: [],
        missingInputs: [],
        warnings: [],
        nextSteps: [],
      }),
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(result.intent, "calculation");
  assert.equal(result.toolResults[0].data.netPayable, 900);
});

test("builds a draft with an authorized company workspace context", async () => {
  let receivedWorkspace;
  const workspace = {
    _id: { toString: () => "64f000000000000000000001" },
    name: "ACME",
    kind: "company",
    status: "active",
  };
  const request = normalizeWorkRequest(
    {
      locale: "fr",
      mode: "draft",
      message: "Rédige une lettre de licenciement",
      workspaceId: "64f000000000000000000001",
    },
    { requestId: "req-draft-workspace" },
  );
  const result = await createTestOrchestrator({
    contextLoaders: {
      findOwnedWorkspace: async () => workspace,
      loadEmployees: async () => [],
      loadFolders: async () => [],
      loadDocuments: async () => [],
    },
    buildContext: async ({ workspace: loadedWorkspace }) => {
      receivedWorkspace = loadedWorkspace;
      return context;
    },
    provider: {
      generate: async () => ({
        answer: "Projet de lettre",
        citationIds: [],
        missingInputs: [],
        warnings: [],
        nextSteps: [],
      }),
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(receivedWorkspace.name, "ACME");
  assert.equal(result.intent, "draft");
  assert.equal(result.status, "completed");
});

test("passes workspace legal scope to retrieval", async () => {
  let retrievalInput;
  const scopedContext = {
    ...context,
    workspace: {
      identity: { name: "MetalCo" },
      legalContext: {
        sector: "البناء المعدني",
        collectiveAgreement: "اتفاقية البناء المعدني",
      },
    },
  };
  const workspace = {
    _id: { toString: () => "64f000000000000000000001" },
    name: "MetalCo",
    kind: "company",
  };
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "question",
      message: "ما هي مدة الإعلام المسبق؟",
      workspaceId: "64f000000000000000000001",
    },
    { requestId: "req-scoped-retrieval" },
  );
  const result = await createTestOrchestrator({
    contextLoaders: {
      findOwnedWorkspace: async () => workspace,
      loadEmployees: async () => [],
      loadFolders: async () => [],
      loadDocuments: async () => [],
    },
    buildContext: async () => scopedContext,
    retrieve: async (input) => {
      retrievalInput = input;
      return { citations: [citation], warnings: [] };
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(result.status, "completed");
  assert.equal(retrievalInput.workspaceSector, "البناء المعدني");
  assert.equal(retrievalInput.workspaceCollectiveAgreement, "اتفاقية البناء المعدني");
});

test("answers a memory recall from server-owned history without payroll or legal retrieval", async () => {
  let retrievalCalls = 0;
  let prompt = "";
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "free",
      message: "وما هو الأجر الذي ذكرته لك؟",
      history: [
        {
          role: "user",
          body: "أنا أعمل منذ 6 سنوات بعقد غير معين المدة وأجري الخام 1800 دينار.",
        },
      ],
    },
    { requestId: "req-context-recall" },
  );
  const result = await createTestOrchestrator({
    buildContext: async ({ history }) => ({ ...context, history }),
    retrieve: async () => {
      retrievalCalls += 1;
      return { citations: [], warnings: [] };
    },
    provider: {
      generate: async (input) => {
        prompt = input.prompt;
        return {
          answer: "الأجر الخام الذي ذكرته هو 1800 دينار.",
          citationIds: [],
          missingInputs: [],
          warnings: [],
          nextSteps: [],
        };
      },
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(result.intent, "context_recall");
  assert.equal(result.status, "completed");
  assert.equal(result.toolResults.length, 0);
  assert.equal(retrievalCalls, 0);
  assert.match(prompt, /1800/);
});

test("answers the screenshot multi-fact recall without legal retrieval", async () => {
  let retrievalCalls = 0;
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "free",
      message: "دون أن أكرر المعلومات، أخبرني: ما نوع عقدي، وما أجري الخام، وما صنفي، ومتى بدأت العمل، وما حالتي العائلية؟",
      history: [{ role: "user", body: "عقدي CDI وأجري 1800 وصنفي 3 وبدأت العمل بتاريخ 1 جانفي 2020 وأنا متزوج ولي طفلان." }],
    },
    { requestId: "req-multi-fact-recall" },
  );
  const result = await createTestOrchestrator({
    buildContext: async ({ history }) => ({ ...context, history }),
    retrieve: async () => {
      retrievalCalls += 1;
      return { citations: [], warnings: [] };
    },
    provider: {
      generate: async () => ({
        answer: "عقدك CDI وأجرك 1800 وصنفك 3 وبدأت العمل في 1 جانفي 2020 وحالتك العائلية متزوج وله طفلان.",
        citationIds: [], missingInputs: [], warnings: [], nextSteps: [],
      }),
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(result.intent, "context_recall");
  assert.equal(result.status, "completed");
  assert.equal(retrievalCalls, 0);
});

test("merges prior user facts into an Arabic payroll calculation", async () => {
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "calculation",
      message: "احسب صافي الأجر الآن.",
      history: [
        {
          role: "user",
          body: "نوع العقد غير معين المدة، الأجر الأساسي 1800، الحالة العائلية متزوج، عدد الأطفال 2.",
        },
      ],
    },
    { requestId: "req-history-payroll" },
  );
  const result = await createTestOrchestrator({
    buildContext: async ({ history }) => ({ ...context, history }),
    provider: {
      generate: async () => ({
        answer: "تم شرح نتيجة أداة الأجور.",
        citationIds: [],
        missingInputs: [],
        warnings: [],
        nextSteps: [],
      }),
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(result.status, "completed");
  assert.equal(result.toolResults[0].success, true);
  assert.equal(result.toolResults[0].data.gross, 1800);
  assert.equal(result.toolResults[0].data.contractType, "CDI");
});

test("calculates the screenshot salary without requesting a wage agreement", async () => {
  let tableReads = 0;
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "calculation",
      message: "أنا أعمل بعقد CDI وأجري الخام 1800 دينار. احسب الأجر الصافي.",
    },
    { requestId: "req-explicit-gross-no-agreement" },
  );
  const result = await createTestOrchestrator({
    resolveWagePayroll: (input) => resolveWageTablePayroll({
      ...input,
      repository: {
        listTables: async () => {
          tableReads += 1;
          return [];
        },
        listEntries: async () => [],
      },
    }),
    provider: {
      generate: async () => ({
        answer: "تم شرح نتيجة الحساب.", citationIds: [], missingInputs: [], warnings: [], nextSteps: [],
      }),
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(tableReads, 0);
  assert.equal(result.status, "completed");
  assert.equal(result.toolResults[0].data.gross, 1800);
});

test("adds a natural-language allowance and overtime to the remembered salary", async () => {
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "calculation",
      message: "أضف منحة شهرية قدرها 120 دينارا و50 دينارا ساعات إضافية واحسب الأجر الخام.",
      history: [{ role: "user", body: "أنا أعمل بعقد CDI وأجري الخام 1800 دينار." }],
    },
    { requestId: "req-natural-additions" },
  );
  const result = await createTestOrchestrator({
    buildContext: async ({ history }) => ({ ...context, history }),
    resolveWagePayroll: (input) => resolveWageTablePayroll({
      ...input,
      repository: { listTables: async () => [], listEntries: async () => [] },
    }),
    provider: {
      generate: async () => ({
        answer: "تم شرح نتيجة الحساب.", citationIds: [], missingInputs: [], warnings: [], nextSteps: [],
      }),
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(result.status, "completed");
  assert.equal(result.toolResults[0].data.gross, 1970);
});

test("marks a personal dismissal conclusion as needing essential case facts", async () => {
  let prompt = "";
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "free",
      message: "هل فصلي المؤجر بطريقة قانونية؟",
    },
    { requestId: "req-dismissal-readiness" },
  );
  const result = await createTestOrchestrator({
    provider: {
      generate: async (input) => {
        prompt = input.prompt;
        return {
          answer: "توجد قواعد عامة يجب التحقق منها [C1].",
          citationIds: ["C1"],
          missingInputs: [],
          warnings: [],
          nextSteps: [],
        };
      },
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(result.status, "needs_input");
  assert.ok(result.missingInputs.some((input) => input.field === "contractType"));
  assert.ok(result.missingInputs.some((input) => input.field === "terminationReason"));
  assert.ok(result.missingInputs.some((input) => input.field === "noticeDetails"));
  assert.ok(result.missingInputs.some((input) => input.field === "terminationDate"));
  assert.match(prompt, /terminationReason/);
});

test("acknowledges a context update deterministically without Gemini or retrieval", async () => {
  let providerCalls = 0;
  let retrievalCalls = 0;
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "free",
      message: "أنا أعمل منذ 6 سنوات بعقد غير معين المدة وأجري الخام 1800 دينار.",
      sources: [{ type: "document", id: "64f000000000000000000001" }],
    },
    { requestId: "req-context-update-guard" },
  );
  const result = await createTestOrchestrator({
    retrieve: async () => {
      retrievalCalls += 1;
      return { citations: [citation], warnings: [] };
    },
    provider: { generate: async () => (providerCalls += 1) },
  }).execute({ request, userId: "user-1" });
  assert.equal(result.intent, "context_update");
  assert.equal(result.status, "completed");
  assert.equal(providerCalls, 0);
  assert.equal(retrievalCalls, 0);
  assert.deepEqual(result.citations, []);
  assert.match(result.answer, /تم حفظ المعطيات/);
});

test("requests review material even when unrelated legal citations were retrieved", async () => {
  let providerCalls = 0;
  const request = normalizeWorkRequest(
    { locale: "ar", mode: "review", message: "راجع هذا العقد وحدد المخاطر القانونية." },
    { requestId: "req-review-citations-without-document" },
  );
  const result = await createTestOrchestrator({
    retrieve: async () => ({ citations: [citation], warnings: [] }),
    provider: { generate: async () => (providerCalls += 1) },
  }).execute({ request, userId: "user-1" });
  assert.equal(providerCalls, 0);
  assert.equal(result.status, "needs_input");
  assert.equal(result.missingInputs[0].field, "documentText");
  assert.equal(result.citations.length, 0);
});

test("reviews a pasted document when no file is attached", async () => {
  let providerCalls = 0;
  const pastedClause = `راجع النص التالي:\n${"يلتزم العامل بالمحافظة على السر المهني. ".repeat(8)}`;
  const request = normalizeWorkRequest(
    { locale: "ar", mode: "review", message: pastedClause },
    { requestId: "req-review-pasted-document" },
  );
  const result = await createTestOrchestrator({
    retrieve: async () => ({ citations: [], warnings: [] }),
    provider: {
      generate: async () => {
        providerCalls += 1;
        return {
          answer: "مراجعة منظمة للنص المقدم.",
          citationIds: [],
          missingInputs: [],
          warnings: [],
          nextSteps: [],
        };
      },
    },
  }).execute({ request, userId: "user-1" });
  assert.equal(providerCalls, 1);
  assert.equal(result.status, "completed");
});
