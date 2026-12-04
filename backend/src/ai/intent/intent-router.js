export const WORK_INTENTS = [
  "context_recall",
  "context_update",
  "legal_question",
  "calculation",
  "draft",
  "review",
  "research",
  "case_analysis",
];

const MODE_TO_INTENT = Object.freeze({
  question: "legal_question",
  calculation: "calculation",
  draft: "draft",
  review: "review",
  research: "research",
  case: "case_analysis",
});

const INTENT_PRIORITY = [
  "calculation",
  "draft",
  "review",
  "research",
  "case_analysis",
  "legal_question",
];

const MEMORY_RECALL_PATTERNS = [
  /(?:ما|ماذا|كم|أي|اي)\s+(?:هو|هي|كان|كانت)?\s*[^؟?]{0,80}(?:ذكرت|قلت|أخبرت|اعطيت|أعطيت)(?:ه|ها)?\s+(?:لك|سابقا|سابقًا)/u,
  /(?:هل\s+تتذكر|ذكّرني|ذكرني)\s+[^؟?]{0,120}/u,
  /(?:what\s+did\s+i\s+(?:tell|mention)|what\s+(?:salary|contract|information)\s+did\s+i|do\s+you\s+remember)/iu,
  /(?:qu['’]est-ce\s+que\s+je\s+t['’]ai\s+(?:dit|indiqu[eé])|rappelle-moi\s+(?:ce\s+que|les\s+informations))/iu,
  /(?:دون\s+(?:ان|أن)\s+(?:اكرر|أكرر)|استرجع|اعرض|أعرض)\s+[^؟?]{0,120}(?:المعلومات|المعطيات|البيانات)/iu,
  /(?:ما\s+(?:هو\s+|هي\s+)?(?:نوع\s+)?عقدي|ما\s+(?:هو\s+)?[اأ]جري|ما\s+(?:هو\s+)?صنفي|متى\s+بد[اأ]ت\s+العمل|ما\s+(?:هي\s+)?حالتي\s+العائلي[هة])/iu,
];

const CONTEXT_FACT_PATTERN =
  /(?:أنا\s+أعمل|انا\s+اعمل|أعمل\s+في|اعمل\s+في|أجري|اجري|راتبي|عقدي|مدة\s+عملي|je\s+travaille|mon\s+salaire|mon\s+contrat|anciennet[eé])/iu;
const QUESTION_OR_TASK_PATTERN =
  /[؟?]|(?:^|\s|[،,؛;.])(?:و|ف)?(?:هل|ما|ماذا|كيف|كم|لماذا|احسب|أحسب|اكتب|راجع|ابحث|حلل|est-ce|quel(?:le)?|comment|combien|calcule|r[eé]dige|analyse|cherche)(?:\s|$)/iu;
const SAVE_CONTEXT_PATTERN =
  /(?:احتفظ|احفظ|تذكر|سجل)\s+(?:بهذه|هذه|تلك)?\s*(?:المعلومات|المعطيات|البيانات)|(?:m[eé]morise|retiens|enregistre)\s+(?:ces?|les?)?\s*(?:informations?|donn[eé]es?)/iu;

const CALCULATION_ACTION_PATTERN =
  /(?:حساب|احسب|أحسب|احتسب|استخرج\s+(?:قيمة|مبلغ)|كم\s+(?:يبلغ|يساوي)|calcul(?:e|er|ez|ons)?|compute|calculate|work\s+out)/iu;
const PAYROLL_SUBJECT_PATTERN =
  /(?:الأجر|الاجر|أجري|اجري|راتب|صافي|خام|اقتطاع|قسيمة\s+الأجر|بطاقة\s+خلاص|ضريبة\s+(?:الأجر|الراتب)|salaire|paie|paye|net|brut|cnss|irpp|css|retenue|cotisation|fiche\s+de\s+paie)/iu;

const DRAFT_ACTION_PATTERN =
  /(?:^|[\s،,؛:])(?:r[eé]dig(?:e|er|ez|e-moi)?|[eé]cri(?:s|re|vez)|pr[eé]pare(?:r|z)?|g[eé]n[eè]re(?:r|z)?|cr[eé]e(?:r|z)?|اكتب|حرر|صياغة|صغ|أعد|اعد|إعداد|اعداد|أنشئ|انشئ|جهز)(?=$|[\s،,؛:])/iu;

const KEYWORDS = Object.freeze({
  calculation: [CALCULATION_ACTION_PATTERN, PAYROLL_SUBJECT_PATTERN],
  draft: [DRAFT_ACTION_PATTERN],
  review: [
    /(?:r[eé]vis|review|v[eé]rifi|corrig|relire|analyse ce document)/iu,
    /(?:راجع|مراجعة|دقق|تحقق|صحح|تدقيق|حلل الوثيقة)/u,
  ],
  research: [
    /(?:recherch|cherche|trouve|jurisprudence|textes? applicables?|articles? li[eé]s?)/iu,
    /(?:ابحث|بحث|فتش|اعثر|النصوص المنطبقة|الفصول المتعلقة|السوابق)/u,
  ],
  case_analysis: [
    /(?:cas|dossier|litige|conflit|faits|chronologie|strat[eé]gie)/iu,
    /(?:قضية|ملف|نزاع|وقائع|تسلسل زمني|استراتيجية|حالة|اعتداء|عنف|ضرب|تهديد|تحرش|إهانة|اهانة)/u,
  ],
  legal_question: [
    /(?:loi|droit|l[eé]gal|article|code|obligation|d[eé]lai|licenciement|contrat)/iu,
    /(?:قانون|قانوني|الفصل|مجلة|حق|واجب|التزام|أجل|طرد|عقد)/u,
  ],
});

function scoreIntent(message, patterns) {
  return patterns.reduce((score, pattern) => score + (pattern.test(message) ? 1 : 0), 0);
}

function matchesAny(message, patterns) {
  return patterns.some((pattern) => pattern.test(message));
}

export function routeWorkIntent({ mode, message }) {
  if (mode && mode !== "free" && MODE_TO_INTENT[mode]) {
    return {
      intent: MODE_TO_INTENT[mode],
      confidence: 1,
      source: "explicit_mode",
      reason: `UI mode '${mode}' maps directly to '${MODE_TO_INTENT[mode]}'.`,
    };
  }

  const normalizedMessage = String(message || "")
    .trim()
    .toLowerCase();
  if (matchesAny(normalizedMessage, MEMORY_RECALL_PATTERNS)) {
    return {
      intent: "context_recall",
      confidence: 0.95,
      source: "memory_classifier",
      reason: "The user is asking to recall information from server-side conversation history.",
    };
  }
  if (
    (SAVE_CONTEXT_PATTERN.test(normalizedMessage) ||
      CONTEXT_FACT_PATTERN.test(normalizedMessage)) &&
    !QUESTION_OR_TASK_PATTERN.test(normalizedMessage)
  ) {
    return {
      intent: "context_update",
      confidence: 0.9,
      source: "memory_classifier",
      reason: "The user supplied facts to retain without asking for legal analysis or calculation.",
    };
  }
  const scores = Object.fromEntries(
    Object.entries(KEYWORDS).map(([intent, patterns]) => [
      intent,
      scoreIntent(normalizedMessage, patterns),
    ]),
  );
  if (!(
    CALCULATION_ACTION_PATTERN.test(normalizedMessage) &&
    PAYROLL_SUBJECT_PATTERN.test(normalizedMessage)
  )) {
    scores.calculation = 0;
  }
  const bestIntent = INTENT_PRIORITY.reduce((best, intent) => {
    if (scores[intent] > scores[best]) return intent;
    return best;
  }, INTENT_PRIORITY[0]);
  const bestScore = scores[bestIntent];

  if (!bestScore) {
    return {
      intent: "legal_question",
      confidence: 0.35,
      source: "fallback",
      reason: "No strong deterministic keyword match; using the safe legal-question fallback.",
    };
  }

  const totalMatches = Object.values(scores).reduce((total, score) => total + score, 0);
  return {
    intent: bestIntent,
    confidence: Math.min(
      0.95,
      0.6 + bestScore * 0.15 - Math.max(0, totalMatches - bestScore) * 0.05,
    ),
    source: "keyword_classifier",
    reason: `Deterministic keyword score selected '${bestIntent}'.`,
  };
}
