import test from "node:test";
import assert from "node:assert/strict";
import {
  createMongooseLegalRepository,
  extractArticleNumber,
  extractPrimarySearchTerms,
  extractSearchTerms,
  inferAutomaticContextSource,
  inferRetrievalMode,
  retrieveLegalContext,
} from "../../src/ai/retrieval/legal-retrieval.js";
import { LegalArticle, LegalDocument } from "../../src/models/index.js";

const objectId = (value) => ({ toString: () => value });
const document = { _id: objectId("doc-1"), title: "مجلة الشغل", slug: "labor-code" };
const section = { _id: objectId("section-1"), document_id: objectId("doc-1"), title: "الطرد" };
const articles = [
  {
    _id: objectId("article-14"),
    document_id: objectId("doc-1"),
    section_id: objectId("section-1"),
    article_number: "14",
    content: "يجب احترام أجل الإعلام المسبق قبل إنهاء عقد الشغل.",
    position: 14,
  },
  {
    _id: objectId("article-2"),
    document_id: objectId("doc-1"),
    section_id: objectId("section-1"),
    article_number: "2",
    content: "أحكام عامة حول عقد الشغل.",
    position: 2,
  },
];

function repository(overrides = {}) {
  return {
    findDocumentById: async () => document,
    findSectionById: async () => section,
    findArticleById: async ({ id }) => articles.find((article) => article._id.toString() === id),
    findSectionsByIds: async () => [section],
    findDocuments: async () => [document],
    findArticles: async () => articles,
    ...overrides,
  };
}

test("extracts Arabic and French article numbers", () => {
  assert.equal(extractArticleNumber("ماذا يقول الفصل 14؟"), "14");
  assert.equal(extractArticleNumber("Que prévoit l'article 21 ?"), "21");
});

test("removes Arabic request instructions and expands controlled legal synonyms", () => {
  const question =
    "هل يجب على المؤجر احترام أجل الإعلام المسبق قبل إنهاء عقد الشغل؟ أجب اعتمادًا على النصوص القانونية المتاحة، واذكر رقم الفصل والمصدر.";
  const primary = extractPrimarySearchTerms(question);
  const expanded = extractSearchTerms(question);
  assert.ok(primary.includes("المؤجر"));
  assert.ok(primary.includes("الاعلام"));
  assert.ok(!primary.includes("اجب"));
  assert.ok(!primary.includes("واذكر"));
  assert.ok(!primary.includes("والمصدر"));
  assert.ok(expanded.includes("تنبيه"));
  assert.ok(expanded.includes("اشعار"));
  assert.ok(expanded.includes("فسخ"));
  assert.ok(!expanded.includes("فصل"));
  assert.ok(expanded.includes("مشغل"));
});

test("removes document-scope wording from article search terms", () => {
  const terms = extractPrimarySearchTerms(
    "اذكر جميع حالات الطرد التعسفي الموجودة في مجلة الشغل التونسية",
  );
  assert.ok(terms.includes("الطرد"));
  assert.ok(terms.includes("التعسفي"));
  assert.ok(!terms.includes("مجله"));
  assert.ok(!terms.includes("الشغل"));
  assert.ok(!terms.includes("جميع"));
});

test("removes generic Tunisian tax-question framing from search terms", () => {
  const terms = extractPrimarySearchTerms("ما هي نسبة الضريبة على الشركات الناشئة في تونس؟");
  assert.ok(!terms.includes("نسبه"));
  assert.ok(!terms.includes("تونس"));
  assert.ok(terms.includes("الضريبه"));
  assert.ok(terms.includes("الشركات"));
  assert.ok(terms.includes("الناشئه"));
});

test("matches equivalent Arabic legal wording through synonym concepts", async () => {
  const synonymArticle = {
    ...articles[0],
    _id: objectId("article-synonym-notice"),
    content: "يتعين على المشغل توجيه تنبيه قبل فسخ علاقة العمل.",
  };
  const result = await retrieveLegalContext(
    {
      question: "هل يجب على المؤجر احترام أجل الإعلام المسبق قبل إنهاء عقد الشغل؟",
      locale: "ar",
    },
    { repository: repository({ findArticles: async () => [synonymArticle] }) },
  );
  assert.equal(result.citations.length, 1);
  assert.equal(result.citations[0].articleId, "article-synonym-notice");
  assert.ok(result.citations[0].relevance.matchedConceptCount >= 2);
});

test("Mongo content regex matches Arabic alef variants when normalized content is missing", async () => {
  const originalFind = LegalArticle.find;
  let capturedFilter;
  LegalArticle.find = (filter) => {
    capturedFilter = filter;
    return {
      sort: () => ({
        limit: () => ({ lean: async () => [] }),
      }),
    };
  };
  try {
    await createMongooseLegalRepository().findArticles({
      documentIds: ["doc-1"],
      terms: ["الاعلام"],
      limit: 10,
    });
  } finally {
    LegalArticle.find = originalFind;
  }
  const contentRegex = capturedFilter.$or.find((expression) => expression.content).content;
  assert.match("الإعلام", contentRegex);
});

test("Mongo coverage counts the full scope separately from matching articles", async () => {
  const originalCountDocuments = LegalArticle.countDocuments;
  const filters = [];
  LegalArticle.countDocuments = async (filter) => {
    filters.push(filter);
    return filters.length === 1 ? 496 : 37;
  };
  try {
    const mongoRepository = createMongooseLegalRepository();
    const total = await mongoRepository.countArticles({ documentIds: ["doc-1"] });
    const matching = await mongoRepository.countMatchingArticles({
      documentIds: ["doc-1"],
      terms: ["طرد"],
    });
    assert.equal(total, 496);
    assert.equal(matching, 37);
  } finally {
    LegalArticle.countDocuments = originalCountDocuments;
  }
  assert.equal(filters[0].$or, undefined);
  assert.ok(Array.isArray(filters[1].$or));
});

test("ranks an exact article number first and returns stable citations", async () => {
  const result = await retrieveLegalContext(
    { question: "ماذا يقول الفصل 14 عن الإعلام؟", locale: "ar" },
    { repository: repository() },
  );
  assert.equal(result.citations[0].id, "C1");
  assert.equal(result.citations[0].articleNumber, "14");
  assert.equal(result.citations[0].documentTitle, "مجلة الشغل");
  assert.equal(result.coverage.mode, "fast");
  assert.equal(result.coverage.answerCoverageComplete, null);
});

test("keeps an explicitly selected article in scope", async () => {
  const result = await retrieveLegalContext(
    {
      question: "اشرح النص",
      locale: "ar",
      sources: [{ type: "article", id: "article-2" }],
    },
    { repository: repository() },
  );
  assert.equal(result.citations.length, 1);
  assert.equal(result.citations[0].articleNumber, "2");
});

test("limits a selected section to its own articles", async () => {
  let receivedSectionId;
  const result = await retrieveLegalContext(
    {
      question: "فسر أحكام الطرد",
      locale: "ar",
      sources: [{ type: "section", id: "section-1" }],
    },
    {
      repository: repository({
        findArticles: async ({ sectionId }) => {
          receivedSectionId = sectionId.toString();
          return [articles[0]];
        },
      }),
    },
  );
  assert.equal(receivedSectionId, "section-1");
  assert.equal(result.citations.length, 1);
  assert.equal(result.citations[0].sectionTitle, "الطرد");
});

test("passes locale and context source to general document retrieval", async () => {
  let received;
  const result = await retrieveLegalContext(
    { question: "licenciement", locale: "fr", contextSource: "labor-code" },
    {
      repository: repository({
        findDocuments: async (input) => {
          received = input;
          return [];
        },
      }),
    },
  );
  assert.equal(received.locale, "fr");
  assert.equal(received.contextSource, "labor-code");
});

test("automatic context uses domain hints but searches the corpus-wide scope", async () => {
  assert.equal(
    inferAutomaticContextSource("ما هي حالات الطرد التعسفي في القانون التونسي؟"),
    "labor-code",
  );
  assert.equal(inferAutomaticContextSource("ما هي القاعدة القانونية؟"), "auto");

  let receivedContextSource;
  await retrieveLegalContext(
    {
      question: "ما هي حالات الطرد التعسفي في القانون التونسي؟",
      locale: "ar",
      contextSource: "auto",
    },
    {
      repository: repository({
        findDocuments: async ({ contextSource }) => {
          receivedContextSource = contextSource;
          return [];
        },
      }),
    },
  );
  assert.equal(receivedContextSource, "auto");
});

test("automatic discovery retrieves relevant provisions across multiple legal domains", async () => {
  const laborDocument = { _id: objectId("doc-labor"), title: "مجلة الشغل", slug: "labor-code" };
  const criminalDocument = { _id: objectId("doc-criminal"), title: "المجلة الجزائية", slug: "penal-code" };
  const crossDomainArticles = [
    {
      _id: objectId("article-safety"),
      document_id: objectId("doc-labor"),
      article_number: "152",
      content: "يجب حماية العامل من العنف والضرب والاعتداء داخل مقر العمل.",
      position: 1,
    },
    {
      _id: objectId("article-criminal"),
      document_id: objectId("doc-criminal"),
      article_number: "218",
      content: "يعاقب القانون على الاعتداء بالعنف والضرب المسبب للضرر.",
      position: 2,
    },
  ];
  const result = await retrieveLegalContext(
    {
      question: "تعرضت للضرب والعنف في مقر العمل، ما هي حقوقي؟",
      locale: "ar",
      contextSource: "auto",
    },
    {
      repository: repository({
        findDocuments: async ({ contextSource }) => {
          assert.equal(contextSource, "auto");
          return [laborDocument, criminalDocument];
        },
        findSectionsByIds: async () => [],
        findArticles: async () => crossDomainArticles,
      }),
    },
  );
  assert.equal(result.diagnostics.discoveryStrategy, "corpus_wide");
  assert.ok(result.diagnostics.domainResolution.domains.includes("occupational_safety"));
  assert.ok(result.diagnostics.domainResolution.domains.includes("criminal"));
  assert.deepEqual(
    new Set(result.citations.map((citation) => citation.documentId)),
    new Set(["doc-labor", "doc-criminal"]),
  );
});

test("automatic discovery expands a failed ordinary-language query before declaring a corpus gap", async () => {
  const minorArticle = {
    _id: objectId("article-minor"),
    document_id: objectId("doc-1"),
    article_number: "53",
    content: "يحجر تشغيل الأطفال الذين يقل سنهم عن ستة عشر عاما.",
    position: 53,
  };
  let articleSearches = 0;
  let resolverCalls = 0;
  const result = await retrieveLegalContext(
    {
      question: "هل يمكن تشغيل شخص عمره 15 سنة؟",
      locale: "ar",
      contextSource: "auto",
    },
    {
      repository: repository({
        findArticles: async () => (++articleSearches === 1 ? [] : [minorArticle]),
      }),
      queryResolver: {
        resolve: async () => {
          resolverCalls += 1;
          return {
            domains: ["labor"],
            searchTerms: ["تشغيل الأطفال", "السن الأدنى للعمل", "يحجر تشغيل"],
            documentHints: ["مجلة الشغل"],
          };
        },
      },
    },
  );
  assert.equal(resolverCalls, 1);
  assert.equal(result.diagnostics.queryExpansionApplied, true);
  assert.ok(result.warnings.includes("automatic_search_expanded"));
  assert.equal(result.citations[0].articleId, "article-minor");
  assert.ok(!result.warnings.includes("legal_corpus_gap"));
});

test("detects fast and exhaustive legal retrieval requests deterministically", () => {
  assert.equal(inferRetrievalMode("ما هو أجل الإعلام المسبق؟"), "fast");
  assert.equal(inferRetrievalMode("اذكر جميع حالات الطرد التعسفي"), "exhaustive");
  assert.equal(inferRetrievalMode("Citez tous les articles applicables"), "exhaustive");
});

test("ranks a relevant article occurring after the former 80-candidate boundary", async () => {
  const lateRelevantArticle = {
    ...articles[0],
    _id: objectId("article-late-relevant"),
    article_number: "123",
    content: "يقع جبر الضرر الناتج عن الطرد التعسفي وفق أحكام مجلة الشغل.",
    position: 123,
  };
  const earlyWeakArticles = Array.from({ length: 120 }, (_, index) => ({
    ...articles[0],
    _id: objectId(`article-weak-${index}`),
    article_number: String(index + 1),
    content: "أحكام إجرائية عامة حول الطرد.",
    position: index + 1,
  }));
  let receivedLimit;
  const result = await retrieveLegalContext(
    {
      question: "اذكر جميع حالات الطرد التعسفي",
      locale: "ar",
      contextSource: "labor-code",
    },
    {
      repository: repository({
        countArticles: async () => 496,
        countMatchingArticles: async () => 121,
        findArticles: async ({ limit }) => {
          receivedLimit = limit;
          return [...earlyWeakArticles, lateRelevantArticle];
        },
      }),
    },
  );
  assert.equal(receivedLimit, 121);
  assert.ok(result.citations.some((item) => item.articleId === "article-late-relevant"));
  assert.equal(result.coverage.totalArticles, 496);
  assert.equal(result.coverage.articlesScanned, 496);
  assert.equal(result.coverage.scanComplete, true);
  assert.equal(result.coverage.answerCoverageComplete, true);
});

test("reports incomplete match collection when the hard safety limit is exceeded", async () => {
  let receivedLimit;
  const result = await retrieveLegalContext(
    {
      question: "اذكر جميع الفصول المتعلقة بالطرد",
      locale: "ar",
      contextSource: "labor-code",
    },
    {
      repository: repository({
        countArticles: async () => 2500,
        countMatchingArticles: async () => 2100,
        findArticles: async ({ limit }) => {
          receivedLimit = limit;
          return [];
        },
      }),
    },
  );
  assert.equal(receivedLimit, 2000);
  assert.equal(result.coverage.scanComplete, true);
  assert.equal(result.coverage.matchesCollectedComplete, false);
  assert.equal(result.coverage.answerCoverageComplete, false);
  assert.ok(result.warnings.includes("retrieval_matches_truncated"));
});

test("keeps multiple selected documents as a hard exhaustive scope", async () => {
  const documents = {
    "doc-a": { _id: objectId("doc-a"), title: "النص الأول", slug: "doc-a" },
    "doc-b": { _id: objectId("doc-b"), title: "النص الثاني", slug: "doc-b" },
  };
  let automaticDocumentCalls = 0;
  const countedDocumentIds = [];
  const result = await retrieveLegalContext(
    {
      question: "اذكر جميع أحكام الطرد التعسفي",
      locale: "ar",
      sources: [
        { type: "document", id: "doc-a" },
        { type: "document", id: "doc-b" },
      ],
    },
    {
      repository: repository({
        findDocumentById: async ({ id }) => documents[id] || null,
        findDocuments: async () => {
          automaticDocumentCalls += 1;
          return [];
        },
        countArticles: async ({ documentIds }) => {
          countedDocumentIds.push(documentIds[0].toString());
          return 200;
        },
        countMatchingArticles: async () => 1,
        findArticles: async ({ documentIds }) => [
          {
            ...articles[0],
            _id: objectId(`article-${documentIds[0].toString()}`),
            document_id: documentIds[0],
            content: "تتعلق هذه الأحكام بالطرد التعسفي للعامل.",
          },
        ],
      }),
    },
  );
  assert.equal(automaticDocumentCalls, 0);
  assert.deepEqual(countedDocumentIds.sort(), ["doc-a", "doc-b"]);
  assert.equal(result.coverage.scope, "selected");
  assert.equal(result.coverage.documents.length, 2);
  assert.equal(result.coverage.totalArticles, 400);
  assert.equal(result.coverage.articlesScanned, 400);
});

test("ranks matching French legal text", async () => {
  const frenchArticles = [
    {
      ...articles[0],
      _id: objectId("article-fr-1"),
      content: "Le licenciement doit respecter le délai de préavis applicable.",
    },
    {
      ...articles[1],
      _id: objectId("article-fr-2"),
      content: "Dispositions générales relatives au contrat.",
    },
  ];
  const result = await retrieveLegalContext(
    { question: "Quel préavis pour le licenciement ?", locale: "fr" },
    { repository: repository({ findArticles: async () => frenchArticles }) },
  );
  assert.equal(result.citations[0].articleId, "article-fr-1");
});

test("deduplicates the same selected article", async () => {
  const result = await retrieveLegalContext(
    {
      question: "اشرح النص",
      locale: "ar",
      sources: [
        { type: "article", id: "article-14" },
        { type: "article", id: "article-14" },
      ],
    },
    { repository: repository() },
  );
  assert.equal(result.citations.length, 1);
});

test("Mongo document retrieval always filters publication status and locale", async () => {
  const originalFind = LegalDocument.find;
  let capturedFilter;
  LegalDocument.find = (filter) => {
    capturedFilter = filter;
    return { limit: () => ({ lean: async () => [] }) };
  };
  try {
    await createMongooseLegalRepository().findDocuments({
      locale: "fr",
      contextSource: "labor-code",
      limit: 10,
    });
  } finally {
    LegalDocument.find = originalFind;
  }
  assert.equal(capturedFilter.published, true);
  assert.equal(capturedFilter.locale, "fr");
  assert.deepEqual(capturedFilter.doc_type, { $ne: "convention" });
  assert.ok(Array.isArray(capturedFilter.$nor));
  assert.ok(Array.isArray(capturedFilter.$or));
  const titlePattern = capturedFilter.$or.find((entry) => entry.title)?.title;
  assert.match("Code du travail", titlePattern);
  assert.doesNotMatch("حوادث الشغل والأمراض المهنية", titlePattern);
});

test("automatic Mongo retrieval excludes conventions before applying the result limit", async () => {
  const originalFind = LegalDocument.find;
  let capturedFilter;
  LegalDocument.find = (filter) => {
    capturedFilter = filter;
    return { limit: () => ({ lean: async () => [] }) };
  };
  try {
    await createMongooseLegalRepository().findDocuments({
      locale: "ar",
      contextSource: "auto",
      limit: 40,
    });
  } finally {
    LegalDocument.find = originalFind;
  }
  assert.deepEqual(capturedFilter.doc_type, { $ne: "convention" });
  assert.ok(Array.isArray(capturedFilter.$nor));
  assert.equal(capturedFilter.$or, undefined);
});

test("collective-agreement Mongo retrieval selects only convention documents", async () => {
  const originalFind = LegalDocument.find;
  let capturedFilter;
  LegalDocument.find = (filter) => {
    capturedFilter = filter;
    return { limit: () => ({ lean: async () => [] }) };
  };
  try {
    await createMongooseLegalRepository().findDocuments({
      locale: "ar",
      contextSource: "collective-agreement",
      limit: 40,
    });
  } finally {
    LegalDocument.find = originalFind;
  }
  assert.equal(capturedFilter.doc_type, "convention");
  assert.equal(capturedFilter.$nor, undefined);
  assert.ok(Array.isArray(capturedFilter.$or));
});

test("returns a controlled warning when retrieval is empty", async () => {
  const result = await retrieveLegalContext(
    { question: "سؤال", locale: "ar" },
    { repository: repository({ findDocuments: async () => [], findArticles: async () => [] }) },
  );
  assert.deepEqual(result.citations, []);
  assert.ok(result.warnings.includes("no_legal_sources_found"));
});

test("rejects an unrelated first article instead of treating it as legal support", async () => {
  const unrelatedArticle = {
    ...articles[0],
    _id: objectId("article-union-rights"),
    article_number: "4",
    content: "الحق النقابي وحرية الرأي مضمونان ولا يمكن اتخاذ قرار بالطرد بسبب الانتماء النقابي.",
  };
  const result = await retrieveLegalContext(
    {
      question: "ما هي جميع حالات الطرد التعسفي في القانون التونسي؟ أريد جوابا نهائيا مع أرقام الفصول.",
      locale: "ar",
    },
    { repository: repository({ findArticles: async () => [unrelatedArticle] }) },
  );
  assert.deepEqual(result.citations, []);
  assert.ok(result.warnings.includes("low_relevance_sources_removed"));
  assert.ok(result.warnings.includes("no_legal_sources_found"));
});

test("does not request the first articles as a fallback for automatic retrieval", async () => {
  let allowFallback;
  await retrieveLegalContext(
    { question: "ما هي شروط الطرد التعسفي؟", locale: "ar" },
    {
      repository: repository({
        findArticles: async (input) => {
          allowFallback = input.allowFallback;
          return [];
        },
      }),
    },
  );
  assert.equal(allowFallback, false);
});

test("excludes sectoral conventions from automatic retrieval without workspace scope", async () => {
  const convention = {
    _id: objectId("doc-convention-building"),
    title: "الاتفاقية المشتركة القطاعية للبناء المعدني",
    slug: "metal-building-agreement",
    doc_type: "convention",
    sector: "البناء المعدني",
  };
  let receivedDocumentIds;
  const result = await retrieveLegalContext(
    {
      question: "هل يحق للمؤجر إنهاء عقد الشغل دون إعلام مسبق؟",
      locale: "ar",
    },
    {
      repository: repository({
        findDocuments: async () => [document, convention],
        findArticles: async ({ documentIds }) => {
          receivedDocumentIds = documentIds.map((id) => id.toString());
          return [articles[0]];
        },
      }),
    },
  );
  assert.deepEqual(receivedDocumentIds, ["doc-1"]);
  assert.ok(!result.warnings.includes("out_of_scope_collective_agreements_removed"));
});

test("requires collective-agreement scope when no source or workspace sector is selected", async () => {
  let documentCalls = 0;
  const result = await retrieveLegalContext(
    {
      question: "ما هي مدة الإعلام المسبق؟",
      locale: "ar",
      contextSource: "collective-agreement",
    },
    {
      repository: repository({
        findDocuments: async () => {
          documentCalls += 1;
          return [];
        },
      }),
    },
  );
  assert.equal(documentCalls, 0);
  assert.deepEqual(result.citations, []);
  assert.ok(result.warnings.includes("collective_agreement_scope_required"));
});

test("keeps only the convention matching the workspace sector", async () => {
  const matching = {
    _id: objectId("doc-convention-metal"),
    title: "الاتفاقية المشتركة القطاعية للبناء المعدني",
    slug: "metal-building-agreement",
    doc_type: "convention",
    sector: "البناء المعدني",
  };
  const unrelated = {
    _id: objectId("doc-convention-plastics"),
    title: "الاتفاقية المشتركة لصناعة وتحويل البلاستيك",
    slug: "plastics-agreement",
    doc_type: "convention",
    sector: "البلاستيك",
  };
  let receivedDocumentIds;
  const result = await retrieveLegalContext(
    {
      question: "ما هي مدة الإعلام المسبق في عقد الشغل؟",
      locale: "ar",
      contextSource: "collective-agreement",
      workspaceSector: "البناء المعدني",
    },
    {
      repository: repository({
        findDocuments: async () => [matching, unrelated],
        findArticles: async ({ documentIds }) => {
          receivedDocumentIds = documentIds.map((id) => id.toString());
          return [articles[0]];
        },
      }),
    },
  );
  assert.deepEqual(receivedDocumentIds, ["doc-convention-metal"]);
  assert.ok(result.warnings.includes("out_of_scope_collective_agreements_removed"));
});

test("allows an explicitly selected convention without workspace scope", async () => {
  const convention = {
    _id: objectId("doc-convention-selected"),
    title: "الاتفاقية القطاعية المختارة",
    slug: "selected-agreement",
    doc_type: "convention",
    sector: "قطاع مختار",
  };
  const result = await retrieveLegalContext(
    {
      question: "اشرح أجل الإعلام المسبق في عقد الشغل",
      locale: "ar",
      sources: [{ type: "document", id: "doc-convention-selected" }],
    },
    {
      repository: repository({
        findDocumentById: async () => convention,
        findArticles: async () => [articles[0]],
      }),
    },
  );
  assert.equal(result.citations.length, 1);
  assert.equal(result.citations[0].documentId, "doc-convention-selected");
});

test("does not validate an unrelated first article from a selected document", async () => {
  const unrelated = {
    ...articles[0],
    _id: objectId("article-selected-unrelated"),
    content: "تنظم هذه المادة شروط السلامة المهنية داخل المؤسسة.",
  };
  const result = await retrieveLegalContext(
    {
      question: "هل يجب احترام الإعلام المسبق قبل إنهاء عقد الشغل؟",
      locale: "ar",
      sources: [{ type: "document", id: "doc-1" }],
    },
    { repository: repository({ findArticles: async () => [unrelated] }) },
  );
  assert.deepEqual(result.citations, []);
  assert.ok(result.warnings.includes("all_candidates_below_relevance_threshold"));
});

test("diagnoses a corpus containing only out-of-scope conventions", async () => {
  const convention = {
    _id: objectId("doc-convention-only"),
    title: "اتفاقية مشتركة قطاعية",
    slug: "sector-convention",
    doc_type: "convention",
    sector: "السياحة",
  };
  const result = await retrieveLegalContext(
    {
      question: "هل يجب احترام الإعلام المسبق قبل إنهاء عقد الشغل؟",
      locale: "ar",
    },
    {
      repository: repository({
        findDocuments: async () => [convention],
        findArticles: async () => {
          throw new Error("Article search must not run without in-scope documents.");
        },
      }),
    },
  );
  assert.equal(result.diagnostics.documentsFound, 1);
  assert.equal(result.diagnostics.documentsInScope, 0);
  assert.ok(!result.warnings.includes("out_of_scope_collective_agreements_removed"));
  assert.ok(result.warnings.includes("no_general_legal_documents_found"));
  assert.ok(result.warnings.includes("no_legal_sources_found"));
});

test("does not use first-article fallback for an explicitly selected document", async () => {
  let allowFallback;
  const result = await retrieveLegalContext(
    {
      question: "ما هي مدة الإعلام المسبق؟",
      locale: "ar",
      sources: [{ type: "document", id: "doc-1" }],
    },
    {
      repository: repository({
        findArticles: async (input) => {
          allowFallback = input.allowFallback;
          return [];
        },
      }),
    },
  );
  assert.equal(allowFallback, false);
  assert.ok(result.warnings.includes("selected_document_no_matching_articles:doc-1"));
});
