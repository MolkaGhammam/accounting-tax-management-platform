import { LegalArticle, LegalDocument, LegalSection } from "../../models/index.js";
import { normalizeArabic } from "../../utils.js";
import { resolveLegalDomains } from "./legal-domain-resolver.js";

const MAX_CANDIDATES = 80;
const MAX_SCOPE_MATCHES = 2000;
const MAX_RESULTS = 10;
const MAX_EXCERPT = 1400;
const MIN_GENERAL_TERM_MATCHES = 2;
const MAX_SEARCH_TERMS = 40;
const DRAFT_DOCUMENT_FILTERS = [
  { title: /مشروع\s+قانون|مقترح\s+قانون|projet\s+de\s+loi|proposition\s+de\s+loi/iu },
  { slug: /(?:^|[-_/])(draft|project|projet|proposition)(?:[-_/]|$)/iu },
];
const AUTO_CONTEXT_RULES = [
  [
    "social-security",
    /ضمان\s+اجتماعي|تقاعد|جراية|cnss|sécurité\s+sociale|securite\s+sociale|retraite/iu,
  ],
  ["tax", /ضريب|جبائ|أداء|irpp|fiscal|imp[oô]t|taxe/iu],
  ["business", /شركة|شركات|تجاري|تجارة|سجل\s+تجاري|commercial|société|societe|entreprise/iu],
  [
    "labor-code",
    /طرد|تعسف|عقد\s+الشغل|أجير|اجير|مؤجر|مشغل|licenciement|contrat\s+de\s+travail|préavis|preavis/iu,
  ],
];
const EXHAUSTIVE_REQUEST_PATTERN =
  /(?:جميع|كاف[ةه]|كل\s+(?:الحالات|الفصول|الأحكام|الاحكام|البنود)|حصر|شامل|كامل|tous\s+les\s+(?:cas|articles)|toutes\s+les\s+situations|exhausti(?:f|ve)|inventaire\s+complet)/iu;
const STOP_WORDS = new Set(
  [
    "afin",
    "ainsi",
    "article",
    "articles",
    "base",
    "citer",
    "citez",
    "dans",
    "disponible",
    "disponibles",
    "avec",
    "pour",
    "quel",
    "quelle",
    "quels",
    "est",
    "une",
    "des",
    "les",
    "sur",
    "هل",
    "وما",
    "وماهي",
    "ما",
    "هذا",
    "هذه",
    "التي",
    "الذي",
    "الى",
    "إلى",
    "على",
    "ماذا",
    "ماهو",
    "ماهي",
    "يمكن",
    "يجب",
    "احترام",
    "قبل",
    "اجب",
    "اعتمادا",
    "حسب",
    "المتاحه",
    "القانونيه",
    "النصوص",
    "اذكر",
    "رقم",
    "ارقام",
    "الفصل",
    "الفصول",
    "المصدر",
    "المصادر",
    "جميع",
    "كافه",
    "كل",
    "حاله",
    "حالات",
    "الموجوده",
    "المختاره",
    "اربط",
    "مجله",
    "الشغل",
    "القانون",
    "التونسي",
    "التونسيه",
    "دون",
    "فقط",
    "نسبه",
    "تونس",
    "تونسي",
    "تونسيه",
  ].map((term) => normalizeArabic(term)),
);
const SEARCH_TERM_GROUPS = [
  ["اعلام", "اشعار", "تنبيه", "اخطار", "préavis", "preavis", "notice"],
  ["مسبق", "مهله", "اجل", "délai", "delai"],
  ["انهاء", "فسخ", "طرد", "تسريح", "licenciement", "rupture"],
  ["عقد", "علاقه", "contrat"],
  ["شغل", "عمل", "تشغيل", "انتداب", "استخدام", "emploi", "travail", "embauche"],
  ["مؤجر", "مشغل", "employeur"],
  ["عامل", "اجير", "salarié", "salarie", "travailleur"],
  ["تعسفي", "abusif", "injustifié", "injustifie"],
  ["طفل", "اطفال", "قاصر", "قصر", "حدث", "mineur", "enfant"],
  ["عمر", "عمره", "سن", "سنه", "سنهم", "age"],
].map((group) => [...new Set(group.map((term) => normalizeArabic(term)))]);
const TERM_EXPANSIONS = new Map(
  SEARCH_TERM_GROUPS.flatMap((group) => group.map((term) => [term, group])),
);
const EMPLOYMENT_AGE_CONCEPT = ["تشغيل", "انتداب", "استخدام", "عمل", "emploi", "embauche"].map(
  (term) => normalizeArabic(term),
);
const MINOR_AGE_CONCEPT = [
  "طفل",
  "اطفال",
  "قاصر",
  "قصر",
  "حدث",
  "سن",
  "سنهم",
  "العمر",
  "mineur",
  "enfant",
  "age",
].map((term) => normalizeArabic(term));
const VIOLENCE_CONCEPT = ["عنف", "العنف", "ضرب", "الضرب", "اعتداء", "الاعتداء", "تهديد"].map(
  (term) => normalizeArabic(term),
);
const SCOPE_STOP_WORDS = new Set(
  [
    "accord",
    "agreement",
    "collectif",
    "collective",
    "convention",
    "sectoriel",
    "sectorielle",
    "اتفاق",
    "اتفاقيه",
    "القطاع",
    "القطاعي",
    "القطاعيه",
    "المشتركه",
  ].map((term) => normalizeArabic(term)),
);

function idOf(value) {
  return value?._id?.toString?.() ?? value?.id?.toString?.() ?? null;
}

function idValue(value) {
  return idOf(value) ?? value?.toString?.() ?? null;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholeTerm(text, term) {
  if (!term) return false;
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(term)}(?=$|[^\\p{L}\\p{N}])`, "iu").test(
    text,
  );
}

function contentSearchPattern(term) {
  const variants = {
    ا: "[اأإآ]",
    ي: "[يى]",
    ه: "[هة]",
  };
  return [...String(term || "")]
    .map((character) => variants[character] || escapeRegExp(character))
    .join("");
}

function expansionGroupForTerm(term) {
  const withoutDefiniteArticle = term.startsWith("ال") && term.length > 4 ? term.slice(2) : term;
  return TERM_EXPANSIONS.get(term) || TERM_EXPANSIONS.get(withoutDefiniteArticle) || null;
}

function genericArabicVariants(term) {
  const variants = new Set([term]);
  if (!/[\u0600-\u06ff]/u.test(term)) return [...variants];
  const addBareForm = (value) => {
    if (value.length >= 3) variants.add(value);
    if (value.startsWith("ال") && value.length >= 5) variants.add(value.slice(2));
  };
  addBareForm(term);
  if (term.startsWith("لل") && term.length >= 5) {
    addBareForm(`ال${term.slice(2)}`);
    addBareForm(term.slice(2));
  }
  if (/^[وفبلك]/u.test(term) && term.length >= 4) addBareForm(term.slice(1));
  if (/^[وف][بلك]/u.test(term) && term.length >= 5) addBareForm(term.slice(2));
  return [...variants];
}

function ageBelowMajority(question) {
  const normalized = normalizeArabic(String(question || ""));
  if (/(?:طفل|اطفال|قاصر|mineur|enfant)/iu.test(normalized)) return true;
  const match = normalized.match(/(?:عمر|سن)[^\d]{0,12}(\d{1,2})/u);
  return Boolean(match && Number(match[1]) < 18);
}

function derivedLegalTerms(question) {
  return ageBelowMajority(question) ? ["طفل", "اطفال", "قاصر", "سن", "تشغيل"] : [];
}

function criticalLegalConcepts(question) {
  if (ageBelowMajority(question)) return [EMPLOYMENT_AGE_CONCEPT, MINOR_AGE_CONCEPT];
  return /(?:عنف|ضرب|اعتداء|تهديد|agression|violence)/iu.test(String(question || ""))
    ? [VIOLENCE_CONCEPT]
    : [];
}

function semanticProfile(question) {
  if (ageBelowMajority(question)) return "minor_employment";
  const text = String(question || "");
  const violence = /(?:عنف|ضرب|اعتداء|تهديد|agression|violence)/iu.test(text);
  const workplace = /(?:عمل|شغل|مؤجر|مشغل|اجير|عامل|مؤسسه|entreprise|travail|emploi)/iu.test(text);
  return violence && workplace ? "workplace_violence" : null;
}

function matchesCriticalConcept(articleText, concept) {
  if (concept !== VIOLENCE_CONCEPT) {
    return concept.some((term) => containsWholeTerm(articleText, term));
  }
  if (
    ["عنف", "العنف", "اعتداء", "الاعتداء", "تهديد"].some((term) =>
      containsWholeTerm(articleText, normalizeArabic(term)),
    )
  ) {
    return true;
  }
  const strike = /(?:^|[^\p{L}\p{N}])(الضرب|ضرب)(?=$|[^\p{L}\p{N}])/giu;
  for (const match of articleText.matchAll(strike)) {
    const nearby = articleText.slice(Math.max(0, match.index - 45), match.index + 45);
    if (!/(?:ناتج|متحصل|حاصل|قاعده حساب|نسبه|اجره سنويه)/iu.test(nearby)) return true;
  }
  return false;
}

function buildSearchConcepts(primaryTerms) {
  const concepts = new Map();
  for (const term of primaryTerms) {
    const morphological = genericArabicVariants(term);
    const expanded = [
      ...new Set(
        morphological.flatMap(
          (variant) => expansionGroupForTerm(variant) || genericArabicVariants(variant),
        ),
      ),
    ];
    const key = expanded.join("|");
    if (!concepts.has(key)) concepts.set(key, expanded);
  }
  return [...concepts.values()];
}

function isStopWord(term) {
  if (STOP_WORDS.has(term)) return true;
  return ["و", "ف", "ب", "ل"].some(
    (prefix) =>
      term.startsWith(prefix) &&
      term.length > prefix.length + 1 &&
      STOP_WORDS.has(term.slice(prefix.length)),
  );
}

export function inferAutomaticContextSource(question) {
  const value = String(question || "");
  return AUTO_CONTEXT_RULES.find(([, pattern]) => pattern.test(value))?.[0] || "auto";
}

export function inferRetrievalMode(question) {
  return EXHAUSTIVE_REQUEST_PATTERN.test(String(question || "")) ? "exhaustive" : "fast";
}

function contextDocumentFilter(contextSource) {
  // Sectoral conventions are opt-in. Their library paths also contain "labor",
  // so leaving them in a broad query can consume the result limit before the
  // actual labor code is reached.
  if (!contextSource || contextSource === "auto") {
    return { doc_type: { $ne: "convention" }, $nor: DRAFT_DOCUMENT_FILTERS };
  }
  if (contextSource === "labor-code") {
    return {
      doc_type: { $ne: "convention" },
      $nor: DRAFT_DOCUMENT_FILTERS,
      $or: [
        { sector: /^labor-code$/i },
        { library_path: /^social\/labor\/code(?:\/|$)/i },
        { slug: /^(?:labor-code|code-du-travail)(?:[-_/]|$)/i },
        { title: /^(?:مجلة الشغل|code du travail)(?:\s|$|و)/iu },
      ],
    };
  }
  const patterns = {
    "collective-agreement": /agreement|convention|اتفاق/i,
    "social-security": /social-security|security|sécurité|ضمان|اجتماعي/i,
    tax: /tax|fiscal|جبائي|ضريب/i,
    business: /business|commercial|affaires|أعمال|تجاري|شركات/i,
  };
  const pattern = patterns[contextSource];
  if (!pattern) {
    return { doc_type: { $ne: "convention" }, $nor: DRAFT_DOCUMENT_FILTERS };
  }
  return {
    doc_type: contextSource === "collective-agreement" ? "convention" : { $ne: "convention" },
    ...(contextSource === "collective-agreement" ? {} : { $nor: DRAFT_DOCUMENT_FILTERS }),
    $or: [{ title: pattern }, { slug: pattern }, { library_path: pattern }, { sector: pattern }],
  };
}

function articleSearchFilter({ documentIds, sectionId, terms, articleNumber }) {
  const filter = {};
  if (documentIds?.length) filter.document_id = { $in: documentIds };
  if (sectionId) filter.section_id = sectionId;
  const expressions = [];
  if (articleNumber) {
    expressions.push({
      article_number: new RegExp(`^${escapeRegExp(articleNumber)}$`, "i"),
    });
  }
  for (const term of terms || []) {
    const normalizedRegex = new RegExp(escapeRegExp(term), "iu");
    const contentRegex = new RegExp(contentSearchPattern(term), "iu");
    expressions.push({ content: contentRegex }, { normalized_content: normalizedRegex });
  }
  if (expressions.length) filter.$or = expressions;
  return filter;
}

export function createMongooseLegalRepository() {
  return {
    findDocumentById: ({ id, locale }) =>
      LegalDocument.findOne({ _id: id, published: true, locale }).lean(),
    findSectionById: ({ id }) => LegalSection.findById(id).lean(),
    findArticleById: ({ id }) => LegalArticle.findById(id).lean(),
    findSectionsByIds: ({ ids }) => LegalSection.find({ _id: { $in: ids } }).lean(),
    findDocuments: ({ locale, contextSource, limit = 40 }) => {
      const query = LegalDocument.find({
        published: true,
        locale,
        ...contextDocumentFilter(contextSource),
      });
      return (Number.isFinite(limit) ? query.limit(limit) : query).lean();
    },
    countDocuments: ({ locale, contextSource }) =>
      LegalDocument.countDocuments({
        published: true,
        locale,
        ...contextDocumentFilter(contextSource),
      }),
    countArticles: ({ documentIds, sectionId }) =>
      LegalArticle.countDocuments(articleSearchFilter({ documentIds, sectionId })),
    countMatchingArticles: ({ documentIds, sectionId, terms, articleNumber }) =>
      LegalArticle.countDocuments(
        articleSearchFilter({ documentIds, sectionId, terms, articleNumber }),
      ),
    findArticles: async ({
      documentIds,
      sectionId,
      terms,
      articleNumber,
      allowFallback = false,
      limit = MAX_CANDIDATES,
    }) => {
      const filter = articleSearchFilter({ documentIds, sectionId, terms, articleNumber });

      let articles = await LegalArticle.find(filter)
        .sort({ position: 1, article_number: 1 })
        .limit(limit)
        .lean();
      if (allowFallback && !articles.length && filter.$or?.length) {
        const fallback = { ...filter };
        delete fallback.$or;
        articles = await LegalArticle.find(fallback)
          .sort({ position: 1, article_number: 1 })
          .limit(Math.min(limit, MAX_RESULTS))
          .lean();
      }
      return articles;
    },
  };
}

export function extractArticleNumber(question) {
  return (
    String(question || "").match(/(?:الفصل|فصل|article|art\.?)[\s:°nº-]*(\d+[a-zأ-ي-]*)/iu)?.[1] ||
    null
  );
}

export function extractPrimarySearchTerms(question) {
  const normalized = normalizeArabic(String(question || ""));
  return [...new Set(normalized.split(/[^\p{L}\p{N}-]+/u))]
    .filter((term) => term.length >= 3 && !isStopWord(term))
    .slice(0, 16);
}

export function extractSearchTerms(question) {
  const primaryTerms = extractPrimarySearchTerms(question);
  const expandedTerms = [];
  for (const term of primaryTerms) {
    for (const variant of genericArabicVariants(term)) {
      expandedTerms.push(variant, ...(expansionGroupForTerm(variant) || []));
    }
  }
  return [...new Set(expandedTerms)].slice(0, MAX_SEARCH_TERMS);
}

function documentDomainTags(document) {
  const text = normalizeArabic(
    `${document?.title || ""} ${document?.slug || ""} ${document?.library_path || ""} ${document?.sector || ""}`,
  );
  const tags = new Set();
  if (
    /(?:social\/security|ضمان اجتماعي|تقاعد|cnss|social-security|securite sociale)/iu.test(text)
  ) {
    tags.add("social_security");
  }
  if (/(?:social\/labor\/code|مجله الشغل|labor-code|code-travail|code du travail)/iu.test(text)) {
    tags.add("labor");
  }
  if (/(?:حوادث|امراض مهنيه|سلامه مهنيه|occupational|accident)/iu.test(text)) {
    tags.add("occupational_safety");
    tags.add("labor");
  }
  if (/(?:جزائي|عقوبات|penal|criminal)/iu.test(text)) tags.add("criminal");
  if (/(?:ضريب|جبائي|اداء|tax|fiscal)/iu.test(text)) tags.add("tax");
  if (/(?:شركات|تجاري|اعمال|business|commercial)/iu.test(text)) tags.add("business");
  if (isCollectiveAgreement(document)) tags.add("collective_agreement");
  return tags;
}

function scoreCandidate(
  candidate,
  {
    normalizedQuestion,
    terms,
    concepts,
    articleNumber,
    domains = ["general"],
    minimumConceptMatches = MIN_GENERAL_TERM_MATCHES,
    criticalConcepts = [],
    semanticProfile: profile = null,
  },
) {
  const articleText = normalizeArabic(candidate.article.content || "");
  const articleNo = normalizeArabic(candidate.article.article_number || "");
  const normalizedArticleNumber = normalizeArabic(articleNumber || "");
  const exactArticleMatch = Boolean(articleNumber && articleNo === normalizedArticleNumber);
  const exactQuestionMatch = Boolean(
    normalizedQuestion.length >= 8 && articleText.includes(normalizedQuestion),
  );
  const matchedTerms = terms.filter(
    (term) => articleText.includes(term) || articleNo.includes(term),
  );
  const matchedConcepts = concepts.filter((concept) =>
    concept.some((term) => articleText.includes(term) || articleNo.includes(term)),
  );
  const explicitlySelected = Boolean(candidate.forceEligible);
  const criticalConceptMatches = criticalConcepts.filter(
    (concept) =>
      matchesCriticalConcept(articleText, concept) || concept.some((term) => articleNo === term),
  ).length;
  const satisfiesCriticalConcepts =
    !criticalConcepts.length || criticalConceptMatches === criticalConcepts.length;
  const documentDomains = documentDomainTags(candidate.document);
  const matchedDomains = domains.filter((domain) => documentDomains.has(domain));
  const domainAwareMinimum =
    minimumConceptMatches >= 3 && matchedDomains.length
      ? 2
      : minimumConceptMatches >= 3 && documentDomains.size && domains[0] !== "general"
        ? minimumConceptMatches + 1
        : minimumConceptMatches;
  const requiredConceptMatches = Math.min(domainAwareMinimum, concepts.length);
  let score = candidate.selectionWeight || 0;
  if (exactArticleMatch) score += 100;
  if (exactQuestionMatch) score += 30;
  score += matchedConcepts.length * 8;
  score += Math.min(matchedTerms.length, matchedConcepts.length + 2) * 2;
  score += Math.min(20, matchedDomains.length * 10);
  if (domains[0] !== "general" && documentDomains.size && !matchedDomains.length) score -= 12;
  if (matchedConcepts.length === concepts.length && concepts.length > 1) score += 10;
  const minorEmploymentProximity =
    profile === "minor_employment" &&
    /(?:(?:تشغيل|انتداب|استخدام).{0,60}(?:طفل|اطفال|قاصر|سن)|(?:طفل|اطفال|قاصر|سن).{0,60}(?:تشغيل|انتداب|استخدام))/iu.test(
      articleText,
    );
  if (minorEmploymentProximity) score += 45;
  if (articleText.length > 5000) score -= 25;
  else if (articleText.length > 2000) score -= 12;
  const satisfiesSemanticProfile =
    (profile !== "minor_employment" || minorEmploymentProximity) &&
    (profile !== "workplace_violence" || matchedDomains.length > 0);
  return {
    score,
    relevance: {
      eligible:
        explicitlySelected ||
        exactArticleMatch ||
        exactQuestionMatch ||
        (satisfiesCriticalConcepts &&
          satisfiesSemanticProfile &&
          requiredConceptMatches > 0 &&
          matchedConcepts.length >= requiredConceptMatches),
      explicitlySelected,
      exactArticleMatch,
      exactQuestionMatch,
      matchedTerms,
      matchedConceptCount: matchedConcepts.length,
      matchedDomains,
      criticalConceptMatches,
      semanticProfileMatch: Boolean(minorEmploymentProximity),
    },
  };
}

function citationFrom(candidate, index, score, relevance) {
  const exactText = String(candidate.article.content || "").trim();
  return {
    id: `C${index + 1}`,
    documentId: idOf(candidate.document),
    documentTitle: candidate.document.title,
    documentSlug: candidate.document.slug,
    sectionId: idOf(candidate.section),
    sectionTitle: candidate.section?.title || null,
    articleId: idOf(candidate.article),
    articleNumber: String(candidate.article.article_number || ""),
    excerpt: exactText.length > MAX_EXCERPT ? `${exactText.slice(0, MAX_EXCERPT)}…` : exactText,
    exactText,
    score,
    relevance,
  };
}

function isCollectiveAgreement(document) {
  if (document?.doc_type === "convention") return true;
  return /(?:agreement|convention|اتفاقي)/iu.test(
    `${document?.slug || ""} ${document?.library_path || ""} ${document?.title || ""}`,
  );
}

function scopeTerms(value) {
  return normalizeArabic(String(value || ""))
    .split(/[^\p{L}\p{N}-]+/u)
    .filter((term) => term.length >= 3 && !SCOPE_STOP_WORDS.has(term));
}

function documentMatchesWorkspaceScope(document, workspaceSector, workspaceCollectiveAgreement) {
  const documentText = normalizeArabic(
    `${document?.title || ""} ${document?.slug || ""} ${document?.library_path || ""} ${document?.sector || ""}`,
  );
  return [workspaceCollectiveAgreement, workspaceSector].filter(Boolean).some((scope) => {
    const normalizedScope = normalizeArabic(scope);
    if (normalizedScope.length >= 3 && documentText.includes(normalizedScope)) return true;
    const terms = scopeTerms(scope);
    const matches = terms.filter((term) => documentText.includes(term)).length;
    return terms.length > 0 && matches >= Math.min(2, terms.length);
  });
}

function filterAutomaticDocuments(
  documents,
  { contextSource, workspaceSector, workspaceCollectiveAgreement },
  warnings,
) {
  const hasWorkspaceScope = Boolean(workspaceSector || workspaceCollectiveAgreement);
  let removedConventions = 0;
  const filtered = documents.filter((document) => {
    const convention = isCollectiveAgreement(document);
    if (!convention) return contextSource !== "collective-agreement";
    if (contextSource !== "auto" && contextSource !== "collective-agreement") {
      removedConventions += 1;
      return false;
    }
    if (
      !hasWorkspaceScope ||
      !documentMatchesWorkspaceScope(document, workspaceSector, workspaceCollectiveAgreement)
    ) {
      removedConventions += 1;
      return false;
    }
    return true;
  });
  if (removedConventions && hasWorkspaceScope) {
    warnings.push("out_of_scope_collective_agreements_removed");
  }
  return filtered;
}

async function searchCompleteArticleScope(
  { documentIds, sectionId, terms, articleNumber, allowFallback = false },
  repository,
) {
  const canMeasureCoverage =
    typeof repository.countArticles === "function" &&
    typeof repository.countMatchingArticles === "function";
  let totalArticles = null;
  let matchingArticles = null;
  if (canMeasureCoverage) {
    [totalArticles, matchingArticles] = await Promise.all([
      repository.countArticles({ documentIds, sectionId }),
      repository.countMatchingArticles({ documentIds, sectionId, terms, articleNumber }),
    ]);
  }
  const limit = canMeasureCoverage
    ? Math.min(
        MAX_SCOPE_MATCHES,
        matchingArticles > 0 ? matchingArticles : allowFallback ? MAX_RESULTS : 1,
      )
    : MAX_CANDIDATES;
  const articles = await repository.findArticles({
    documentIds,
    sectionId,
    terms,
    articleNumber,
    allowFallback,
    limit,
  });
  const usedFallback = Boolean(allowFallback && matchingArticles === 0 && articles.length);
  const collectedMatchCount = usedFallback ? 0 : articles.length;
  return {
    articles,
    coverage: {
      documentIds: (documentIds || []).map((id) => idValue(id)),
      sectionId: idValue(sectionId),
      totalArticles,
      articlesScanned: canMeasureCoverage ? totalArticles : articles.length,
      matchingArticles,
      matchesCollected: collectedMatchCount,
      scanComplete: canMeasureCoverage,
      matchesCollectedComplete:
        canMeasureCoverage &&
        (usedFallback || collectedMatchCount === matchingArticles) &&
        Number(matchingArticles || 0) <= MAX_SCOPE_MATCHES,
      hardLimit: MAX_SCOPE_MATCHES,
    },
  };
}

async function collectSelectedCandidates(sources, locale, query, repository, warnings) {
  const candidates = [];
  const coverageScopes = [];
  const selectedDocumentById = new Map();
  const seen = new Set();

  const add = ({ article, document, section, selectionWeight, forceEligible = false }) => {
    if (!article || !document) return;
    const articleId = idOf(article);
    if (seen.has(articleId)) return;
    seen.add(articleId);
    candidates.push({ article, document, section, selectionWeight, forceEligible });
  };

  for (const source of sources) {
    if (source.type === "document") {
      const document = await repository.findDocumentById({ id: source.id, locale });
      if (!document) {
        warnings.push(`selected_document_not_found:${source.id}`);
        continue;
      }
      selectedDocumentById.set(idOf(document), document);
      if (!query.terms.length && !query.articleNumber) {
        warnings.push(`selected_document_query_too_broad:${source.id}`);
        continue;
      }
      const search = await searchCompleteArticleScope(
        {
          documentIds: [document._id || document.id],
          terms: query.terms,
          articleNumber: query.articleNumber,
          allowFallback: false,
        },
        repository,
      );
      const { articles } = search;
      coverageScopes.push(search.coverage);
      if (!articles.length) warnings.push(`selected_document_no_matching_articles:${source.id}`);
      const sectionIds = [
        ...new Set(articles.map((article) => article.section_id?.toString?.()).filter(Boolean)),
      ];
      const sections = sectionIds.length
        ? await repository.findSectionsByIds({ ids: sectionIds })
        : [];
      const sectionById = new Map(sections.map((section) => [idOf(section), section]));
      for (const article of articles) {
        add({
          article,
          document,
          section: sectionById.get(article.section_id?.toString?.()) || null,
          selectionWeight: 25,
          forceEligible: false,
        });
      }
    } else if (source.type === "section") {
      const section = await repository.findSectionById({ id: source.id });
      if (!section) {
        warnings.push(`selected_section_not_found:${source.id}`);
        continue;
      }
      const document = await repository.findDocumentById({ id: section.document_id, locale });
      if (!document) {
        warnings.push(`selected_section_document_not_found:${source.id}`);
        continue;
      }
      selectedDocumentById.set(idOf(document), document);
      const search = await searchCompleteArticleScope(
        {
          documentIds: [document._id || document.id],
          sectionId: section._id || section.id,
          terms: query.terms,
          articleNumber: query.articleNumber,
          allowFallback: true,
        },
        repository,
      );
      const { articles } = search;
      coverageScopes.push(search.coverage);
      for (const article of articles) {
        add({ article, document, section, selectionWeight: 45, forceEligible: true });
      }
    } else if (source.type === "article") {
      const article = await repository.findArticleById({ id: source.id });
      if (!article) {
        warnings.push(`selected_article_not_found:${source.id}`);
        continue;
      }
      const document = await repository.findDocumentById({ id: article.document_id, locale });
      if (!document) {
        warnings.push(`selected_article_document_not_found:${source.id}`);
        continue;
      }
      selectedDocumentById.set(idOf(document), document);
      const section = article.section_id
        ? await repository.findSectionById({ id: article.section_id })
        : null;
      add({ article, document, section, selectionWeight: 80, forceEligible: true });
      coverageScopes.push({
        documentIds: [idOf(document)],
        sectionId: idOf(section),
        totalArticles: 1,
        articlesScanned: 1,
        matchingArticles: 1,
        matchesCollected: 1,
        scanComplete: true,
        matchesCollectedComplete: true,
        hardLimit: MAX_SCOPE_MATCHES,
      });
    }
  }

  return {
    candidates,
    coverageScopes,
    documents: [...selectedDocumentById.values()],
  };
}

function sumCoverage(scopes, field) {
  if (!scopes.length || scopes.some((scope) => !Number.isFinite(scope[field]))) return null;
  return scopes.reduce((sum, scope) => sum + Number(scope[field]), 0);
}

function buildCoverage({
  mode,
  scope,
  documents,
  coverageScopes,
  eligibleArticles,
  citationsReturned,
}) {
  const scanComplete =
    coverageScopes.length > 0 && coverageScopes.every((item) => item.scanComplete === true);
  const matchesCollectedComplete =
    coverageScopes.length > 0 &&
    coverageScopes.every((item) => item.matchesCollectedComplete === true);
  const answerCoverageComplete =
    mode === "exhaustive"
      ? scanComplete && matchesCollectedComplete && eligibleArticles <= citationsReturned
      : null;
  return {
    mode,
    scope,
    documents: documents.map((document) => ({
      id: idOf(document),
      title: document.title,
      slug: document.slug || null,
    })),
    totalArticles: sumCoverage(coverageScopes, "totalArticles"),
    articlesScanned: sumCoverage(coverageScopes, "articlesScanned"),
    matchingArticles: sumCoverage(coverageScopes, "matchingArticles"),
    matchesCollected: sumCoverage(coverageScopes, "matchesCollected"),
    eligibleArticles,
    citationsReturned,
    scanComplete,
    matchesCollectedComplete,
    answerCoverageComplete,
    hardLimit: MAX_SCOPE_MATCHES,
  };
}

function rankCandidates(candidates, query) {
  return candidates
    .map((candidate) => ({ candidate, ...scoreCandidate(candidate, query) }))
    .filter(({ relevance }) => relevance.eligible)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(a.candidate.article.position || 0) - Number(b.candidate.article.position || 0),
    );
}

function mergeExpandedQuery(query, expansion) {
  const expandedQuestion = [
    ...(query.primaryTerms || []),
    ...(expansion?.searchTerms || []),
    ...(expansion?.documentHints || []),
  ].join(" ");
  const primaryTerms = extractPrimarySearchTerms(expandedQuestion);
  return {
    ...query,
    terms: extractSearchTerms(expandedQuestion),
    primaryTerms,
    concepts: buildSearchConcepts(primaryTerms),
    expansion: expansion || null,
  };
}

async function collectDocumentCandidates(documents, query, repository) {
  const documentById = new Map(documents.map((document) => [idOf(document), document]));
  const search = await searchCompleteArticleScope(
    {
      documentIds: documents.map((document) => document._id || document.id),
      terms: query.terms,
      articleNumber: query.articleNumber,
      allowFallback: false,
    },
    repository,
  );
  const sectionIds = [
    ...new Set(search.articles.map((article) => article.section_id?.toString?.()).filter(Boolean)),
  ];
  const sections = sectionIds.length ? await repository.findSectionsByIds({ ids: sectionIds }) : [];
  const sectionById = new Map(sections.map((section) => [idOf(section), section]));
  return {
    coverage: search.coverage,
    candidates: search.articles
      .map((article) => ({
        article,
        document: documentById.get(article.document_id?.toString?.()),
        section: sectionById.get(article.section_id?.toString?.()) || null,
        selectionWeight: 0,
      }))
      .filter((candidate) => candidate.document),
  };
}

export async function retrieveLegalContext(
  {
    question,
    locale,
    intent = "legal_question",
    contextSource = "auto",
    sources = [],
    workspaceSector = null,
    workspaceCollectiveAgreement = null,
    maxResults = MAX_RESULTS,
  },
  { repository = createMongooseLegalRepository(), queryResolver = null } = {},
) {
  const warnings = [];
  const retrievalMode = inferRetrievalMode(question);
  const primaryTerms = [
    ...new Set([...extractPrimarySearchTerms(question), ...derivedLegalTerms(question)]),
  ];
  const automaticDiscovery = contextSource === "auto" && !sources.length;
  const domainResolution = resolveLegalDomains(question);
  const effectiveContextSource = automaticDiscovery ? "auto" : contextSource;
  let query = {
    articleNumber: extractArticleNumber(question),
    terms: [
      ...new Set([
        ...extractSearchTerms(question),
        ...derivedLegalTerms(question).flatMap((term) => [
          ...genericArabicVariants(normalizeArabic(term)),
          ...(expansionGroupForTerm(normalizeArabic(term)) || []),
        ]),
      ]),
    ].slice(0, MAX_SEARCH_TERMS),
    primaryTerms,
    concepts: buildSearchConcepts(primaryTerms),
    normalizedQuestion: normalizeArabic(question),
    retrievalMode,
    domains: domainResolution.domains,
    minimumConceptMatches: automaticDiscovery ? 3 : MIN_GENERAL_TERM_MATCHES,
    criticalConcepts: automaticDiscovery ? criticalLegalConcepts(question) : [],
    semanticProfile: automaticDiscovery ? semanticProfile(question) : null,
  };
  const diagnostics = {
    requestedContextSource: contextSource,
    effectiveContextSource,
    selectedSourceCount: sources.length,
    documentsFound: 0,
    documentsInScope: 0,
    articlesMatched: 0,
    candidatesCollected: 0,
    citationsReturned: 0,
    discoveryStrategy: automaticDiscovery ? "corpus_wide" : "scoped",
    domainResolution,
    queryExpansionApplied: false,
  };
  const selected = await collectSelectedCandidates(sources, locale, query, repository, warnings);
  let candidates = selected.candidates;
  const coverageScopes = [...selected.coverageScopes];
  let scopedDocuments = [...selected.documents];
  diagnostics.candidatesCollected = candidates.length;

  if (
    !sources.length &&
    effectiveContextSource === "collective-agreement" &&
    !workspaceSector &&
    !workspaceCollectiveAgreement
  ) {
    warnings.push("collective_agreement_scope_required");
  } else if (!sources.length) {
    const totalDocuments =
      automaticDiscovery && typeof repository.countDocuments === "function"
        ? await repository.countDocuments({ locale, contextSource: "auto" })
        : null;
    let foundDocuments = await repository.findDocuments({
      locale,
      contextSource: effectiveContextSource,
      limit: automaticDiscovery ? null : 40,
    });
    if (automaticDiscovery && (workspaceSector || workspaceCollectiveAgreement)) {
      const scopedAgreements = await repository.findDocuments({
        locale,
        contextSource: "collective-agreement",
        limit: null,
      });
      const existingIds = new Set(foundDocuments.map(idOf));
      foundDocuments = [
        ...foundDocuments,
        ...scopedAgreements.filter((document) => !existingIds.has(idOf(document))),
      ];
    }
    diagnostics.documentCatalogComplete =
      !Number.isFinite(totalDocuments) || totalDocuments <= foundDocuments.length;
    diagnostics.documentsFound = foundDocuments.length;
    const documents = filterAutomaticDocuments(
      foundDocuments,
      {
        contextSource: effectiveContextSource,
        workspaceSector,
        workspaceCollectiveAgreement,
      },
      warnings,
    );
    diagnostics.documentsInScope = documents.length;
    if (!documents.length) warnings.push("no_general_legal_documents_found");
    if (documents.length) {
      scopedDocuments = documents;
      let collected = await collectDocumentCandidates(documents, query, repository);
      const preliminaryRanked = rankCandidates(collected.candidates, query);
      if (
        automaticDiscovery &&
        (!preliminaryRanked.length ||
          (domainResolution.domains.length > 1 && preliminaryRanked.length < 3)) &&
        queryResolver?.resolve
      ) {
        const expansion = await queryResolver.resolve({
          question,
          locale,
          domains: domainResolution.domains,
          terms: query.primaryTerms,
        });
        if (expansion) {
          query = mergeExpandedQuery(query, expansion);
          collected = await collectDocumentCandidates(documents, query, repository);
          diagnostics.queryExpansionApplied = true;
          warnings.push("automatic_search_expanded");
        }
      }
      coverageScopes.push(collected.coverage);
      diagnostics.articlesMatched =
        collected.coverage.matchingArticles ?? collected.candidates.length;
      if (!collected.candidates.length) warnings.push("no_matching_legal_articles_found");
      candidates = collected.candidates;
      diagnostics.candidatesCollected = candidates.length;
    }
  }

  const rankedAll = rankCandidates(candidates, query);
  const citationLimit = Math.max(1, Math.min(12, maxResults));
  const ranked = rankedAll.slice(0, citationLimit);
  if (rankedAll.length < candidates.length) warnings.push("low_relevance_sources_removed");
  if (candidates.length && !rankedAll.length)
    warnings.push("all_candidates_below_relevance_threshold");
  if (!rankedAll.length) {
    warnings.push("no_legal_sources_found");
    if (automaticDiscovery) warnings.push("legal_corpus_gap");
  }
  diagnostics.citationsReturned = ranked.length;
  const coverage = buildCoverage({
    mode: retrievalMode,
    scope: sources.length ? "selected" : "automatic",
    documents: scopedDocuments,
    coverageScopes,
    eligibleArticles: rankedAll.length,
    citationsReturned: ranked.length,
  });
  if (coverage.scanComplete && !coverage.matchesCollectedComplete) {
    warnings.push("retrieval_matches_truncated");
  }

  return {
    schemaVersion: "legal-retrieval.v2",
    query: { ...query, intent },
    citations: ranked.map(({ candidate, score, relevance }, index) =>
      citationFrom(candidate, index, score, relevance),
    ),
    warnings,
    diagnostics,
    coverage,
  };
}

export function serializeLegalContext(retrieval) {
  const citations = retrieval.citations.map(
    ({ exactText, excerpt: _excerpt, relevance: _relevance, ...citation }) => ({
      ...citation,
      text: exactText,
    }),
  );
  return JSON.stringify({ ...retrieval, citations }, null, 2);
}
