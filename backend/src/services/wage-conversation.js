import { WageEntry, WageTable } from "../models/index.js";
import { calculateWageFromMongo, WageCalculationError } from "./wage-calculation.js";

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const STOP_WORDS = new Set([
  "الاتفاقيه",
  "المشتركه",
  "القطاعيه",
  "اتفاقيه",
  "صناعه",
  "اعوان",
  "مؤسسات",
  "convention",
  "collective",
  "sectorielle",
  "secteur",
]);

function toWesternDigits(value = "") {
  return String(value)
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)));
}

function normalize(value = "") {
  return toWesternDigits(value)
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(value) {
  return normalize(value)
    .split(/[^a-z0-9\u0600-\u06ff]+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

function numberMatch(source, patterns) {
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (!match) continue;
    const value = Number(String(match[1]).replace(",", "."));
    if (Number.isFinite(value) && value >= 0) return value;
  }
  return undefined;
}

function tenureWordNumber(source) {
  const patterns = [
    [1, /(?:الاقدميه|اقدميه|اعمل منذ|اشتغل منذ)\s+(?:سنه|عام(?:\s+واحد)?)/i],
    [2, /(?:الاقدميه|اقدميه|اعمل منذ|اشتغل منذ)\s+(?:سنتين|سنتان|عامين)/i],
    [3, /(?:الاقدميه|اقدميه|اعمل منذ|اشتغل منذ)\s+ثلاث(?:ه)?\s+(?:سنوات|اعوام)/i],
    [4, /(?:الاقدميه|اقدميه|اعمل منذ|اشتغل منذ)\s+اربع(?:ه)?\s+(?:سنوات|اعوام)/i],
    [5, /(?:الاقدميه|اقدميه|اعمل منذ|اشتغل منذ)\s+خمس(?:ه)?\s+(?:سنوات|اعوام)/i],
    [1, /anciennet[eé]\s+(?:de\s*)?(?:un|une)\s+an/i],
    [2, /anciennet[eé]\s+(?:de\s*)?deux\s+ans/i],
    [3, /anciennet[eé]\s+(?:de\s*)?trois\s+ans/i],
  ];
  return patterns.find(([, pattern]) => pattern.test(source))?.[0];
}

function phraseScore(haystack, value) {
  const phraseTokens = [...new Set(tokens(value))];
  if (!phraseTokens.length) return 0;
  const normalizedHaystack = normalize(haystack);
  if (normalizedHaystack.includes(normalize(value))) return phraseTokens.length + 10;
  return phraseTokens.filter((token) => normalizedHaystack.includes(token)).length;
}

function unique(items) {
  return [...new Set(items.filter((item) => item !== null && item !== undefined && item !== ""))];
}

function tableId(table) {
  return table?._id?.toString?.() || table?.id?.toString?.() || null;
}

function workerGroupCore(value) {
  return normalize(value)
    .replace(/\([^)]*(?:بالساعه|بالشهر|horaire|mensuel)[^)]*\)/gi, "")
    .replace(/الخالصون\s+(?:بالساعه|بالشهر)/gi, "")
    .replace(/(?:remuneres?|payes?)\s+(?:a l heure|au mois)/gi, "")
    .trim();
}

function degreeFromTenure(entries, tenureYears) {
  if (tenureYears === undefined || tenureYears === null || tenureYears === "") return undefined;
  const steps = [];
  const seen = new Set();
  for (const entry of [...entries].sort((a, b) => (a.source_col ?? 0) - (b.source_col ?? 0))) {
    const degree = String(entry.degree || "").trim();
    if (!degree || seen.has(degree)) continue;
    seen.add(degree);
    steps.push({ degree, duration: Math.max(0, Number(entry.tenure_years) || 0) });
  }
  if (!steps.length) return undefined;
  let elapsed = 0;
  const tenure = Number(tenureYears);
  for (const step of steps) {
    const next = elapsed + step.duration;
    if (tenure < next || step.duration === 0) return step.degree;
    elapsed = next;
  }
  return steps.at(-1)?.degree;
}

function extractFacts(source) {
  const normalizedSource = normalize(source);
  const tableNumber = numberMatch(normalizedSource, [
    /(?:جدول(?:\s+الاجور)?(?:\s+عدد)?|tableau(?:\s+n[o°]?)?)\s*[:#-]?\s*(\d+)/i,
  ]);
  const degree = numberMatch(normalizedSource, [
    /(?:الدرجه|درجه|degr[eé]|[eé]chelon)\s*(?:عدد)?\s*[:#-]?\s*(\d+)/i,
  ]);
  const tenureYears = numberMatch(normalizedSource, [
    /(?:الاقدميه|اقدميه|anciennet[eé])\s*(?:هي|قدرها|de)?\s*[:#-]?\s*(\d+(?:[.,]\d+)?)/i,
    /(?:اعمل|اشتغل|عملت|anciennete de)\s+(?:منذ\s+)?(\d+(?:[.,]\d+)?)\s*(?:سنوات?|سنه|ans?)/i,
  ]) ?? tenureWordNumber(normalizedSource);
  const weeklyHours = numberMatch(normalizedSource, [
    /(\d+(?:[.,]\d+)?)\s*(?:ساعه|heures?|h)\s*(?:اسبوعيا|في الاسبوع|hebdomadaires?)/i,
    /(?:نظام العمل|horaire)\s*[:#-]?\s*(40|48)\b/i,
    /\b(40|48)\s*(?:ساعه|heures?|h)\b/i,
  ]);
  const actualBaseSalary = numberMatch(normalizedSource, [
    /(?:الاجر الاساسي(?:\s+الفعلي)?|اجري الاساسي|salaire de base)\s*(?:هو|قدر(?:ه)?|de)?\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i,
  ]);
  const allowances = numberMatch(normalizedSource, [
    /(?:مجموع المنح|المنح|primes?)\s*(?:هي|قدرها|de)?\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i,
  ]);
  const overtimeAmount = numberMatch(normalizedSource, [
    /(?:مبلغ الساعات الاضافيه|الساعات الاضافيه بقيمه|montant des heures supplementaires)\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i,
  ]);
  const benefits = numberMatch(normalizedSource, [
    /(?:الامتيازات|avantages?)\s*(?:هي|قدرها|de)?\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i,
  ]);
  const advances = numberMatch(normalizedSource, [
    /(?:التسبقات|تسبقه|avances?)\s*(?:هي|قدرها|de)?\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i,
  ]);
  const otherDeductions = numberMatch(normalizedSource, [
    /(?:اقتطاعات? اخرى|خصومات? اخرى|autres retenues?)\s*(?:هي|قدرها|de)?\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i,
  ]);
  const childrenCount = numberMatch(normalizedSource, [
    /(?:عدد الاطفال|لدي(?:ه|ها)?|enfants?)\s*[:=-]?\s*(\d+)\s*(?:اطفال?|enfants?)?/i,
  ]);

  return {
    tableNumber: tableNumber === undefined ? undefined : String(tableNumber),
    degree: degree === undefined ? undefined : String(degree),
    tenureYears,
    weeklyHours,
    actualBaseSalary,
    allowances,
    overtimeAmount,
    benefits,
    advances,
    otherDeductions,
    childrenCount,
    contractType: /\bcivp\b|\bsivp\b/i.test(normalizedSource)
      ? "CIVP"
      : /\bcdi\b|غير معين(?:ه)? المده/i.test(normalizedSource)
        ? "CDI"
        : undefined,
    familyStatus: /متزوج|رئيس عائله|marie|chef de famille/i.test(normalizedSource)
      ? "married"
      : /اعزب|celibataire/i.test(normalizedSource)
        ? "single"
        : undefined,
    payUnit: /بالساعه|خالصون بالساعه|اجره? ساعي|horaire/i.test(normalizedSource)
      ? "hourly"
      : /بالشهر|خالصون بالشهر|اجر شهري|mensuel/i.test(normalizedSource)
        ? "monthly"
        : undefined,
  };
}

export function isConversationalWageRequest({ mode, message = "", facts = "" }) {
  const source = normalize(`${message} ${facts}`);
  const wageTerm = /اجر|راتب|خلاص|cnss|irpp|salaire|paie|brut|net a payer/i.test(source);
  const workTerm = /احسب|حساب|صافي|خام|اساسي|ساعه|جدول|سلم|calcul|minimum|bareme/i.test(source);
  if (mode === "calculation") return wageTerm;
  return wageTerm && workTerm;
}

function missingAnswer(locale, missingInputs, options = {}) {
  const ar = locale !== "fr";
  const labels = {
    wageSource: ar ? "الاتفاقية المشتركة أو القطاع" : "la convention collective ou le secteur",
    workerGroup: ar ? "فرع النشاط أو مجموعة العمال" : "la branche d’activité ou le groupe de travailleurs",
    classLabel: ar ? "الصنف المهني" : "la classe professionnelle",
    degree: ar ? "الدرجة" : "le degré/échelon",
    tenureYears: ar ? "الأقدمية بالسنوات" : "l’ancienneté en années",
    weeklyHours: ar ? "عدد ساعات العمل الأسبوعية" : "les heures de travail hebdomadaires",
  };
  const lines = missingInputs.map((key) => `- ${labels[key] || key}`).join("\n");
  const choices = (options.tables || options.values || []).slice(0, 12);
  const choiceText = choices.length
    ? `\n\n${ar ? "الخيارات المطابقة المتاحة:" : "Options correspondantes :"}\n${choices
        .map((choice) => `- ${typeof choice === "string" ? choice : choice.label}`)
        .join("\n")}`
    : "";
  return ar
    ? `وجدت أن طلبك يتعلق بحساب الأجر، وسأستعمل جداول الأجور الموجودة في المنصة. ينقصني فقط:\n${lines}${choiceText}`
    : `J’ai détecté un calcul salarial et j’utiliserai les grilles disponibles dans la plateforme. Il me manque seulement :\n${lines}${choiceText}`;
}

export function formatWageResultAnswer(result, locale = "ar") {
  const ar = locale !== "fr";
  const amount = (value) => `${Number(value || 0).toFixed(3)} ${ar ? "د.ت" : "TND"}`;
  const warning = result.warnings?.find((item) => item.code === "ACTUAL_BASE_BELOW_MINIMUM");
  const sourceLine = [
    result.source.agreementTitle,
    result.source.tableNumber
      ? `${ar ? "جدول عدد" : "tableau n°"} ${result.source.tableNumber}`
      : null,
    `${ar ? "الصنف" : "classe"} ${result.source.classLabel}`,
    result.source.degree ? `${ar ? "الدرجة" : "degré"} ${result.source.degree}` : null,
  ]
    .filter(Boolean)
    .join(" — ");
  if (ar) {
    return [
      "تم تنفيذ الحساب باستعمال أداة الأجور وجداول Mongo الموثقة.",
      "",
      `- قيمة جدول الأجور: ${amount(result.breakdown.tableValue)} ${result.breakdown.payUnit === "hourly" ? "للساعة" : "شهريًا"}.`,
      result.breakdown.monthlyHours !== null
        ? `- الساعات الشهرية المعتمدة: ${result.breakdown.monthlyHours}.`
        : null,
      `- الحد الأدنى للأجر الأساسي: ${amount(result.breakdown.tableMinimumBase)}.`,
      `- الأجر الأساسي المعتمد: ${amount(result.breakdown.calculationBase)}.`,
      `- الأجر الخام: ${amount(result.payroll.gross)}.`,
      `- مساهمة CNSS: ${amount(result.payroll.employeeCnss)}.`,
      `- IRPP الشهري: ${amount(result.payroll.irppMonthly)}.`,
      `- الصافي للدفع: ${amount(result.payroll.netPayable)}.`,
      warning
        ? `- تنبيه: الأجر الأساسي المدخل أقل من الحد الأدنى، لذلك تم اعتماد الحد الأدنى. الفارق ${amount(warning.shortfall)}.`
        : null,
      "",
      `المصدر: ${sourceLine}.`,
    ]
      .filter((line) => line !== null)
      .join("\n");
  }
  return [
    "Le calcul a été exécuté avec l’outil salarial et les grilles Mongo vérifiées.",
    "",
    `- Valeur de grille : ${amount(result.breakdown.tableValue)} ${result.breakdown.payUnit === "hourly" ? "par heure" : "par mois"}.`,
    result.breakdown.monthlyHours !== null
      ? `- Heures mensuelles retenues : ${result.breakdown.monthlyHours}.`
      : null,
    `- Salaire de base minimum : ${amount(result.breakdown.tableMinimumBase)}.`,
    `- Base retenue : ${amount(result.breakdown.calculationBase)}.`,
    `- Salaire brut : ${amount(result.payroll.gross)}.`,
    `- CNSS : ${amount(result.payroll.employeeCnss)}.`,
    `- IRPP mensuel : ${amount(result.payroll.irppMonthly)}.`,
    `- Net à payer : ${amount(result.payroll.netPayable)}.`,
    warning
      ? `- Alerte : la base saisie était inférieure au minimum; écart ${amount(warning.shortfall)}.`
      : null,
    "",
    `Source : ${sourceLine}.`,
  ]
    .filter((line) => line !== null)
    .join("\n");
}

export async function orchestrateConversationalWage({
  locale = "ar",
  mode = "free",
  message = "",
  facts = "",
  history = [],
  selectedLegalDocumentIds = [],
  workspaceData = null,
} = {}) {
  const userHistory = history
    .filter((item) => item.role === "user")
    .map((item) => item.body)
    .join("\n");
  if (
    !isConversationalWageRequest({
      mode,
      message: `${userHistory}\n${message}`,
      facts,
    })
  ) {
    return null;
  }
  const conversationText = `${facts}\n${userHistory}\n${message}`;
  const employees = Array.isArray(workspaceData?.employees) ? workspaceData.employees : [];
  const namedEmployees = employees.filter((employee) =>
    [employee.fullName, employee.firstName, employee.lastName]
      .filter(Boolean)
      .some((name) => normalize(conversationText).includes(normalize(name))),
  );
  const selectedEmployee = namedEmployees.length === 1
    ? namedEmployees[0]
    : employees.length === 1
      ? employees[0]
      : null;
  const workspaceProfessional = workspaceData?.workspace?.legalAndProfessionalContext || {};
  const workspaceFacts = [
    workspaceProfessional.collectiveAgreement,
    workspaceProfessional.sector,
    workspaceData?.workspace?.collectiveAgreement,
    workspaceData?.workspace?.sector,
    selectedEmployee?.jobTitle,
    selectedEmployee?.category,
    selectedEmployee?.contractType,
  ]
    .filter(Boolean)
    .join("\n");
  const sourceText = `${workspaceFacts}\n${conversationText}`;
  const extracted = extractFacts(sourceText);
  const workspaceHours = numberMatch(
    normalize(
      workspaceProfessional.weeklyWorkingHours ||
        workspaceData?.workspace?.weeklyWorkingHours ||
        "",
    ),
    [/(\d+(?:[.,]\d+)?)/],
  );
  const employeeTenureYears = selectedEmployee?.startDate
    ? Math.max(
        0,
        Math.floor(
          (Date.now() - new Date(selectedEmployee.startDate).getTime()) /
            (365.25 * 24 * 60 * 60 * 1000),
        ),
      )
    : undefined;
  const inferredPayUnit = extracted.payUnit || (extracted.tableNumber ? undefined : "monthly");
  const allTables = await WageTable.find({}).sort({ effective_from: -1 }).lean();
  let candidateTables = allTables;

  if (selectedLegalDocumentIds.length) {
    const selected = new Set(selectedLegalDocumentIds.map(String));
    candidateTables = allTables.filter((table) => selected.has(String(table.legal_document_id)));
    if (!candidateTables.length) {
      return {
        status: "needs_input",
        answer: missingAnswer(locale, ["wageSource"]),
        request: { missingInputs: ["wageSource"], reason: "selected_source_has_no_wage_table" },
      };
    }
  } else {
    const agreements = new Map();
    for (const table of allTables) {
      const key = table.agreement_slug || table.agreement_title;
      const score = Math.max(
        phraseScore(sourceText, table.agreement_title),
        phraseScore(sourceText, table.agreement_slug),
      );
      const current = agreements.get(key);
      if (!current || score > current.score) agreements.set(key, { score, table });
    }
    const ranked = [...agreements.values()].sort((a, b) => b.score - a.score);
    const bestScore = ranked[0]?.score || 0;
    const bestAgreements = ranked.filter((item) => item.score === bestScore && bestScore > 0);
    if (bestAgreements.length !== 1) {
      const suggested = ranked
        .filter((item) => item.score > 0)
        .slice(0, 8)
        .map((item) => item.table.agreement_title);
      return {
        status: "needs_input",
        answer: missingAnswer(locale, ["wageSource"], { values: suggested }),
        request: { missingInputs: ["wageSource"], candidates: suggested },
      };
    }
    const agreementKey = bestAgreements[0].table.agreement_slug || bestAgreements[0].table.agreement_title;
    candidateTables = allTables.filter(
      (table) => (table.agreement_slug || table.agreement_title) === agreementKey,
    );
  }

  if (extracted.tableNumber) {
    candidateTables = candidateTables.filter(
      (table) => String(table.table_number) === extracted.tableNumber,
    );
  }
  if (inferredPayUnit) {
    const unitMatches = candidateTables.filter((table) => table.pay_unit === inferredPayUnit);
    if (unitMatches.length) candidateTables = unitMatches;
  }

  if (candidateTables.length > 1) {
    const scoredGroups = candidateTables
      .map((table) => ({ table, score: phraseScore(sourceText, table.worker_group) }))
      .sort((a, b) => b.score - a.score);
    if (scoredGroups[0]?.score > 0) {
      const maxScore = scoredGroups[0].score;
      const matches = scoredGroups.filter((item) => item.score === maxScore);
      if (matches.length === 1) candidateTables = [matches[0].table];
    }
  }

  const candidateIds = candidateTables.map(tableId).filter(Boolean);
  const entries = await WageEntry.find({ wage_table_id: { $in: candidateIds }, value: { $ne: null } })
    .sort({ source_row: 1, source_col: 1 })
    .lean();
  const classLabels = unique(entries.map((entry) => entry.class_label));
  const matchingClasses = classLabels.filter(
    (label) => !/^\d+$/.test(String(label)) && normalize(sourceText).includes(normalize(label)),
  );
  let classLabel = matchingClasses.sort((a, b) => normalize(b).length - normalize(a).length)[0];
  let professionalClassLabel = classLabel || null;

  if (!classLabel && candidateTables.some((table) => table.pay_unit === "monthly")) {
    const agreementKeys = new Set(
      candidateTables.map((table) => table.agreement_slug || table.agreement_title),
    );
    const hourlySiblings = allTables.filter(
      (table) =>
        table.pay_unit === "hourly" &&
        agreementKeys.has(table.agreement_slug || table.agreement_title) &&
        candidateTables.some(
          (candidate) => workerGroupCore(candidate.worker_group) === workerGroupCore(table.worker_group),
        ),
    );
    const hourlyEntries = hourlySiblings.length
      ? await WageEntry.find({
          wage_table_id: { $in: hourlySiblings.map(tableId) },
          value: { $ne: null },
        })
          .sort({ source_row: 1, source_col: 1 })
          .lean()
      : [];
    const namedClasses = unique(hourlyEntries.map((entry) => entry.class_label)).filter(
      (label) => !/^\d+$/.test(String(label)),
    );
    const namedMatch = namedClasses
      .filter((label) => normalize(sourceText).includes(normalize(label)))
      .sort((a, b) => normalize(b).length - normalize(a).length)[0];
    if (namedMatch) {
      const ordinal = namedClasses.findIndex((label) => label === namedMatch) + 1;
      if (ordinal > 0 && classLabels.includes(String(ordinal))) {
        classLabel = String(ordinal);
        professionalClassLabel = namedMatch;
      }
    }
  }
  if (classLabel) {
    const tableIdsForClass = new Set(
      entries
        .filter((entry) => normalize(entry.class_label) === normalize(classLabel))
        .map((entry) => String(entry.wage_table_id)),
    );
    candidateTables = candidateTables.filter((table) => tableIdsForClass.has(tableId(table)));
  }

  if (candidateTables.length !== 1) {
    const options = candidateTables.map((table) => ({
      id: tableId(table),
      label: [
        table.worker_group,
        table.pay_unit === "hourly"
          ? locale === "fr"
            ? "rémunération horaire"
            : "خالصون بالساعة"
          : locale === "fr"
            ? "rémunération mensuelle"
            : "خالصون بالشهر",
      ]
        .filter(Boolean)
        .join(" — "),
    }));
    return {
      status: "needs_input",
      answer: missingAnswer(locale, ["workerGroup"], { tables: options }),
      request: { missingInputs: ["workerGroup"], candidates: options },
    };
  }

  const selectedTable = candidateTables[0];
  const selectedEntries = entries.filter(
    (entry) => String(entry.wage_table_id) === tableId(selectedTable),
  );
  const selectedClasses = unique(selectedEntries.map((entry) => entry.class_label));
  const resolvedClass = classLabel || (selectedClasses.length === 1 ? selectedClasses[0] : null);
  if (!resolvedClass) {
    return {
      status: "needs_input",
      answer: missingAnswer(locale, ["classLabel"], { values: selectedClasses }),
      request: { missingInputs: ["classLabel"], candidates: selectedClasses },
    };
  }

  const resolvedTenureYears = extracted.tenureYears ?? employeeTenureYears;
  const classEntries = selectedEntries.filter(
    (entry) => normalize(entry.class_label) === normalize(resolvedClass),
  );
  const inferredDegree = degreeFromTenure(classEntries, resolvedTenureYears);

  const input = {
    wageTableId: tableId(selectedTable),
    classLabel: resolvedClass,
    degree: extracted.degree ?? inferredDegree,
    tenureYears: resolvedTenureYears,
    weeklyHours: extracted.weeklyHours ?? workspaceHours,
    actualBaseSalary: extracted.actualBaseSalary ?? selectedEmployee?.baseSalary ?? undefined,
    allowances: extracted.allowances,
    overtimeAmount: extracted.overtimeAmount,
    benefits: extracted.benefits,
    advances: extracted.advances,
    otherDeductions: extracted.otherDeductions,
    contractType: extracted.contractType || selectedEmployee?.contractType || "CDI",
    familyStatus: extracted.familyStatus,
    childrenCount: extracted.childrenCount,
  };

  try {
    const result = await calculateWageFromMongo(input);
    if (professionalClassLabel && professionalClassLabel !== result.source.classLabel) {
      result.source.tableClassKey = result.source.classLabel;
      result.source.classLabel = professionalClassLabel;
    }
    return { status: "completed", result, extractedInput: input };
  } catch (error) {
    if (!(error instanceof WageCalculationError)) throw error;
    const translatedMissing = error.missingInputs.map((key) => {
      if (key === "wageTableIdOrAgreementSlug") return "wageSource";
      if (key === "wageTableId") return "workerGroup";
      return key;
    });
    return {
      status: "needs_input",
      answer: missingAnswer(locale, translatedMissing, { values: error.candidates }),
      request: {
        missingInputs: translatedMissing,
        candidates: error.candidates,
        code: error.code,
        partialInput: input,
      },
    };
  }
}

export const wageConversationInternals = {
  degreeFromTenure,
  extractFacts,
  normalize,
  phraseScore,
  workerGroupCore,
};
