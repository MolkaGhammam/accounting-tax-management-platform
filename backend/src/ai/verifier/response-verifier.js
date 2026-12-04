import { parseWorkResponse } from "../schemas/work-response.schema.js";
import { normalizeArabic } from "../../utils.js";

const LEGAL_INTENTS = new Set(["legal_question", "research", "case_analysis"]);
const ACTION_CLAIM =
  /(?:لقد\s+)?تم\s+(?:إنشاء|حفظ|إضافة)|j['’]ai\s+(?:créé|enregistré)|a\s+été\s+créé/iu;

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function publicCitation({ exactText: _exactText, relevance: _relevance, ...citation }) {
  return citation;
}

function extractCitationIds(answer) {
  return [...String(answer || "").matchAll(/\[((?:C|F)\d+)\]/g)].map((match) => match[1]);
}

function warningCodes(warnings) {
  return new Set((warnings || []).map((warning) => String(warning).split(":", 1)[0]));
}

function noSourceAnswer(locale, warnings) {
  const codes = warningCodes(warnings);
  if (codes.has("collective_agreement_scope_required")) {
    return locale === "fr"
      ? "La recherche concerne une convention collective, mais le secteur ou la convention applicable n'est pas défini. Sélectionnez l'espace de travail concerné ou la convention à examiner."
      : "البحث يتعلق باتفاقية مشتركة، لكن القطاع أو الاتفاقية المنطبقة غير محددين. اختر مساحة العمل المعنية أو الاتفاقية المطلوب فحصها.";
  }
  if (codes.has("no_general_legal_documents_found")) {
    return locale === "fr"
      ? "Le corpus actuel ne contient aucun texte juridique général publié correspondant à cette langue et à ce contexte. Sélectionnez le Code du travail s'il apparaît dans les sources; sinon, un administrateur doit l'importer et l'indexer."
      : "لا تتوفر في قاعدة النصوص الحالية وثيقة قانونية عامة منشورة تطابق اللغة والسياق. اختر مجلة الشغل إن كانت ظاهرة ضمن المصادر؛ وإن لم تظهر فيجب على مسؤول المنصة استيرادها وفهرستها.";
  }
  if (
    codes.has("no_matching_legal_articles_found") ||
    codes.has("selected_document_no_matching_articles")
  ) {
    return locale === "fr"
      ? "Les textes juridiques sont disponibles, mais aucun article ne correspond suffisamment à la question. Sélectionnez le document applicable ou reformulez avec le numéro d'article, le thème ou un synonyme juridique."
      : "النصوص القانونية موجودة، لكن لم يُعثر على فصل مرتبط بالسؤال بدرجة كافية. اختر الوثيقة المنطبقة أو أضف رقم الفصل أو الموضوع أو مصطلحًا قانونيًا مرادفًا.";
  }
  if (codes.has("all_candidates_below_relevance_threshold")) {
    return locale === "fr"
      ? "Des articles ont été trouvés, mais leur lien avec la question est trop faible pour produire une réponse juridique fiable. Sélectionnez une source plus précise."
      : "تم العثور على فصول، لكن صلتها بالسؤال ضعيفة ولا تسمح بإجابة قانونية موثوقة. اختر مصدرًا أكثر تحديدًا.";
  }
  return locale === "fr"
    ? "Je ne peux pas fournir une réponse juridique vérifiée sans source pertinente. Sélectionnez un texte juridique applicable."
    : "لا يمكنني تقديم إجابة قانونية موثقة دون مصدر مرتبط. اختر النص القانوني المنطبق.";
}

function noSourceMissingInput(locale, warnings) {
  const codes = warningCodes(warnings);
  if (codes.has("collective_agreement_scope_required")) {
    return {
      field: "workspaceSector",
      label: locale === "fr" ? "Secteur ou convention applicable" : "القطاع أو الاتفاقية المنطبقة",
      reason:
        locale === "fr"
          ? "Ce contexte est requis pour limiter la recherche à la bonne convention collective."
          : "هذا السياق ضروري لحصر البحث في الاتفاقية المشتركة الصحيحة.",
    };
  }
  return {
    field: "legalSource",
    label: locale === "fr" ? "Source juridique applicable" : "المصدر القانوني المنطبق",
    reason:
      locale === "fr"
        ? "Sélectionnez un document ou un article permettant de vérifier la réponse."
        : "اختر وثيقة أو فصلًا يمكن الاستناد إليه للتحقق من الإجابة.",
  };
}

function automaticCorpusGapAnswer(locale) {
  return locale === "fr"
    ? "La recherche automatique a couvert les textes juridiques publiés disponibles, mais n'a trouvé aucune disposition suffisamment pertinente pour produire une réponse vérifiée. Il s'agit d'une lacune du corpus ou de son index, et non d'une source que vous devez connaître ou sélectionner."
    : "بحث النظام تلقائيًا في النصوص القانونية المنشورة المتاحة، لكنه لم يعثر على حكم ذي صلة كافية لإعداد إجابة موثقة. هذا نقص في قاعدة النصوص أو فهرستها، وليس مطلوبًا منك معرفة المصدر أو اختياره.";
}

function automaticCitationFailureAnswer(locale) {
  return locale === "fr"
    ? "Des sources pertinentes ont été récupérées automatiquement, mais la réponse générée ne les a pas citées correctement. La réponse juridique a donc été bloquée en attendant une nouvelle tentative."
    : "تم العثور تلقائيًا على مصادر مرتبطة بالسؤال، لكن الإجابة المولدة لم تستشهد بها بصورة صحيحة؛ لذلك تم إيقاف الجواب القانوني إلى حين إعادة المحاولة.";
}

function isExhaustiveLegalRequest(message) {
  const normalized = normalizeArabic(String(message || ""));
  return (
    /(?:جميع|كافه|كل\s+(?:الحالات|الفصول|الاحكام)|حصر|نهائي(?:ا)?|شامل(?:ا|ه)?)/u.test(
      normalized,
    ) ||
    /(?:tous\s+les\s+cas|toutes\s+les\s+situations|exhausti(?:f|ve)|r[eé]ponse\s+d[eé]finitive)/iu.test(
      String(message || ""),
    )
  );
}

function incompleteCoverageAnswer(locale, supportedAnswer) {
  const sanitized =
    locale === "fr"
      ? String(supportedAnswer || "")
          .replace(
            /(?:voici\s+)?tous\s+les\s+cas/giu,
            "Voici les cas vérifiés dans les sources récupérées",
          )
          .replace(/r[eé]ponse\s+(?:exhaustive|d[eé]finitive)/giu, "réponse partielle vérifiée")
      : String(supportedAnswer || "")
          .replace(/(?:هذه\s+)?جميع\s+الحالات/gu, "الحالات الموثقة في المصادر المسترجعة")
          .replace(/(?:إجابة|اجابة)\s+(?:نهائية|شاملة)/gu, "إجابة جزئية موثقة");
  const caution =
    locale === "fr"
      ? "Résultats partiels vérifiés : la réponse ci-dessous est limitée aux articles récupérés et ne constitue pas une liste exhaustive. Sélectionnez le texte à couvrir pour demander un recensement complet."
      : "نتائج جزئية موثقة: الإجابة أدناه محصورة في الفصول المسترجعة ولا تمثل حصرًا شاملاً. اختر النص المطلوب تغطيته إذا أردت حصرًا كاملاً.";
  return sanitized.trim() ? `${caution}\n\n${sanitized.trim()}` : caution;
}

function actionClaimWarning(locale) {
  return locale === "fr"
    ? "Aucune action n'a été exécutée. Une action doit être confirmée séparément."
    : "لم يتم تنفيذ أي إجراء. يجب تأكيد الإجراء بصورة منفصلة.";
}

function canonicalCalculationAnswer(locale, data) {
  if (locale === "fr") {
    return `Calcul vérifié par l'outil de paie : brut ${data.gross}, CNSS salarié ${data.employeeCnss}, IRPP mensuel ${data.irppMonthly}, CSS mensuelle ${data.cssMonthly}, net à payer ${data.netPayable}.`;
  }
  return `حساب موثّق بواسطة أداة الأجور: الأجر الخام ${data.gross}، مساهمة الأجير في CNSS ${data.employeeCnss}، الضريبة الشهرية IRPP ${data.irppMonthly}، المساهمة الشهرية CSS ${data.cssMonthly}، وصافي المبلغ المستحق ${data.netPayable}.`;
}

function numericValues(value, output = []) {
  if (typeof value === "number" && Number.isFinite(value)) output.push(value);
  else if (Array.isArray(value)) value.forEach((item) => numericValues(item, output));
  else if (value && typeof value === "object")
    Object.values(value).forEach((item) => numericValues(item, output));
  return output;
}

function hasConflictingCalculationNumber(answer, toolData) {
  const canonical = numericValues(toolData);
  const mentioned = [...String(answer || "").matchAll(/\b\d+(?:[.,]\d+)?\b/g)].map((match) =>
    Number(match[0].replace(",", ".")),
  );
  return mentioned.some(
    (number) => number >= 1 && !canonical.some((value) => Math.abs(value - number) < 0.001),
  );
}

export function verifyWorkResponse({
  request,
  intentResult,
  retrieval,
  toolResults = [],
  modelOutput,
  orchestrationWarnings = [],
}) {
  const citationById = new Map(
    [
      ...retrieval.citations
        .filter((citation) => citation.relevance?.eligible !== false)
        .map((citation) => ({ ...citation, type: "legal" })),
      ...(request.fileContext?.citations || []),
    ].map((citation) => [citation.id, citation]),
  );
  const requestedCitationIds = unique([
    ...(modelOutput.citationIds || []),
    ...extractCitationIds(modelOutput.answer),
  ]);
  const invalidCitationIds = requestedCitationIds.filter((id) => !citationById.has(id));
  const citations = requestedCitationIds
    .map((id) => citationById.get(id))
    .filter(Boolean)
    .map(publicCitation);
  let answer = modelOutput.answer.replace(/\[((?:C|F)\d+)\]/g, (marker, id) =>
    citationById.has(id) ? marker : "",
  );
  let status = "completed";
  let missingInputs = [...(modelOutput.missingInputs || [])];
  const warnings = unique([
    ...orchestrationWarnings,
    ...(retrieval.warnings || []),
    ...(modelOutput.warnings || []),
    ...invalidCitationIds.map((id) => `invalid_citation_removed:${id}`),
  ]);
  let nextSteps = modelOutput.nextSteps || [];
  const legalCitations = citations.filter((citation) => citation.type === "legal");
  const automaticDiscovery =
    (request.contextSource || "auto") === "auto" && !(request.sources || []).length;

  if (missingInputs.length) status = "needs_input";

  if (LEGAL_INTENTS.has(intentResult.intent) && !legalCitations.length) {
    const corpusHasMatches = (retrieval.citations || []).length > 0;
    if (automaticDiscovery && !warningCodes(warnings).has("collective_agreement_scope_required")) {
      status = "blocked";
      answer = corpusHasMatches
        ? automaticCitationFailureAnswer(request.locale)
        : automaticCorpusGapAnswer(request.locale);
      missingInputs = missingInputs.filter((input) => input.field !== "legalSource");
      warnings.push(
        corpusHasMatches ? "model_failed_to_cite_retrieved_sources" : "legal_corpus_gap",
      );
      warnings.push("legal_answer_missing_verified_citations");
      nextSteps = [
        {
          type: "review_sources",
          label:
            request.locale === "fr"
              ? "Élargir le corpus juridique"
              : "توسيع قاعدة النصوص القانونية",
        },
      ];
    } else {
      status = "needs_input";
      answer = noSourceAnswer(request.locale, warnings);
      const requiredSource = noSourceMissingInput(request.locale, warnings);
      if (!missingInputs.some((input) => input.field === requiredSource.field)) {
        missingInputs.push(requiredSource);
      }
      warnings.push("legal_answer_missing_verified_citations");
      nextSteps = [
        {
          type: "review_sources",
          label:
            request.locale === "fr" ? "Sélectionner une source juridique" : "اختيار مصدر قانوني",
        },
      ];
    }
  }

  const truncatedLegalContext = warnings.some(
    (warning) =>
      warning === "prompt_legal_context_truncated" ||
      warning === "legal_context_truncated" ||
      warning === "retrieval_truncated",
  );
  if (
    LEGAL_INTENTS.has(intentResult.intent) &&
    legalCitations.length > 0 &&
    isExhaustiveLegalRequest(request.message) &&
    (retrieval.coverage?.answerCoverageComplete !== true || truncatedLegalContext)
  ) {
    status = "needs_input";
    answer = incompleteCoverageAnswer(request.locale, answer);
    warnings.push("legal_coverage_incomplete");
    nextSteps = [
      {
        type: "review_sources",
        label:
          request.locale === "fr"
            ? "Définir les sources à couvrir"
            : "تحديد المصادر المطلوب تغطيتها",
      },
    ];
  }

  if (intentResult.intent === "calculation") {
    const payroll = toolResults.find((result) => result.tool === "payroll.calculate");
    if (!payroll?.success) {
      status = "needs_input";
      missingInputs = payroll?.missingInputs || missingInputs;
      answer =
        request.locale === "fr"
          ? "Le calcul ne peut pas être exécuté avant de fournir les informations manquantes."
          : "لا يمكن تنفيذ الحساب قبل توفير المعطيات الناقصة.";
      nextSteps = [
        {
          type: "provide_inputs",
          label: request.locale === "fr" ? "Compléter les informations" : "استكمال المعطيات",
        },
      ];
    } else if (hasConflictingCalculationNumber(answer, payroll.data)) {
      answer = canonicalCalculationAnswer(request.locale, payroll.data);
      warnings.push("model_calculation_conflict_replaced");
    }
  }

  if (intentResult.intent !== "context_update" && ACTION_CLAIM.test(answer)) {
    answer = `${answer}\n\n${actionClaimWarning(request.locale)}`;
    warnings.push("unexecuted_action_claim_corrected");
  }

  return parseWorkResponse({
    requestId: request.requestId,
    sessionId: request.sessionId || null,
    intent: intentResult.intent,
    status,
    answer: answer.trim(),
    citations,
    coverage: retrieval.coverage || null,
    toolResults,
    missingInputs,
    warnings: unique(warnings),
    nextSteps,
  });
}
