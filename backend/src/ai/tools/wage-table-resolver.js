import { WageEntry, WageTable } from "../../models/index.js";
import { calculatePayslip } from "../../services/payroll.js";

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

function text(value) {
  return String(value ?? "").trim();
}

export function normalizeWageText(value = "") {
  return text(value)
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)))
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
  return normalizeWageText(value)
    .split(/[^a-z0-9\u0600-\u06ff]+/)
    .filter((token) => token.length >= 3);
}

export function wagePhraseScore(haystack, value) {
  const needle = normalizeWageText(value);
  if (!needle) return 0;
  const source = normalizeWageText(haystack);
  const parts = [...new Set(tokens(needle))];
  return (source.includes(needle) ? 20 : 0) + parts.filter((part) => source.includes(part)).length;
}

function idOf(value) {
  return value?._id?.toString?.() || value?.id?.toString?.() || value?.toString?.() || null;
}

function unique(values) {
  return [
    ...new Set(values.filter((value) => value !== null && value !== undefined && value !== "")),
  ];
}

function numberFrom(source, patterns) {
  const normalized = normalizeWageText(source);
  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (!match) continue;
    const value = Number(match[1].replace(",", "."));
    if (Number.isFinite(value) && value >= 0) return value;
  }
  return undefined;
}

const ARABIC_MONTHS = new Map(
  Object.entries({
    جانفي: 1,
    يناير: 1,
    فيفري: 2,
    فبراير: 2,
    مارس: 3,
    افريل: 4,
    ابريل: 4,
    ماي: 5,
    مايو: 5,
    جوان: 6,
    يونيو: 6,
    جويليه: 7,
    يوليو: 7,
    اوت: 8,
    اغسطس: 8,
    سبتمبر: 9,
    اكتوبر: 10,
    نوفمبر: 11,
    ديسمبر: 12,
  }),
);

export function extractEmploymentStartDate(source) {
  const normalized = normalizeWageText(source);
  const match = normalized.match(
    /(?:بدات\s+العمل|تاريخ\s+بدايه\s+العمل|بدايه\s+العمل)[^\d]{0,24}(\d{1,2})\s+([\p{L}]+)\s+(\d{4})/iu,
  );
  if (!match) return undefined;
  const month = ARABIC_MONTHS.get(match[2]);
  const day = Number(match[1]);
  const year = Number(match[3]);
  if (!month || day < 1 || day > 31 || year < 1900 || year > 2200) return undefined;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function extractWageFacts(source) {
  return {
    classLabel:
      text(
        normalizeWageText(source).match(
          /(?:الصنف|صنف(?:ي)?|classe|class|categorie|catégorie)\s*(?:المهني)?\s*[:#=-]?\s*(\d+)/i,
        )?.[1],
      ) || undefined,
    employmentStartDate: extractEmploymentStartDate(source),
    tenureYears:
      numberFrom(source, [
        /(?:الاقدميه|اقدميه|anciennete)\s*(?:هي|قدرها|de)?\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i,
        /(?:اعمل|اشتغل|عملت)\s+(?:منذ\s+)?(\d+(?:[.,]\d+)?)\s*(?:سنوات?|سنه|ans?)/i,
      ]) ?? (/اقدميه\s+(?:سنه|عام واحد)/i.test(normalizeWageText(source)) ? 1 : undefined),
    degree: numberFrom(source, [/(?:الدرجه|درجه|degre|echelon)\s*(?:عدد)?\s*[:=-]?\s*(\d+)/i]),
    weeklyHours: numberFrom(source, [
      /(\d+(?:[.,]\d+)?)\s*(?:ساعه|heures?|h)\s*(?:اسبوعيا|في الاسبوع|hebdomadaires?)/i,
      /\b(40|48)\s*(?:ساعه|heures?|h)\b/i,
    ]),
    overtimeAmount: numberFrom(source, [
      /(?:مبلغ الساعات الاضافيه|الساعات الاضافيه بقيمه|heures supplementaires)\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i,
    ]),
    benefits: numberFrom(source, [
      /(?:الامتيازات|avantages?)\s*(?:هي|قدرها|de)?\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i,
    ]),
  };
}

function employeeFromContext(context, source) {
  const employees = context.employees || [];
  const named = employees.filter(
    (employee) =>
      employee.fullName && normalizeWageText(source).includes(normalizeWageText(employee.fullName)),
  );
  return named.length === 1 ? named[0] : employees.length === 1 ? employees[0] : null;
}

function yearsSince(value) {
  if (!value) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return undefined;
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 31_557_600_000));
}

function workerGroupCore(value) {
  return normalizeWageText(value)
    .replace(/\([^)]*(?:بالساعه|بالشهر|horaire|mensuel)[^)]*\)/gi, "")
    .replace(/الخالصون\s+(?:بالساعه|بالشهر)/gi, "")
    .trim();
}

export function degreeFromSeniority(entries, tenureYears) {
  if (tenureYears === undefined) return undefined;
  const steps = [];
  const seen = new Set();
  for (const entry of [...entries].sort((a, b) => (a.source_col ?? 0) - (b.source_col ?? 0))) {
    const degree = text(entry.degree);
    if (!degree || seen.has(degree)) continue;
    seen.add(degree);
    steps.push({ degree, duration: Math.max(0, Number(entry.tenure_years) || 0) });
  }
  let elapsed = 0;
  for (const step of steps) {
    const next = elapsed + step.duration;
    if (Number(tenureYears) < next || step.duration === 0) return step.degree;
    elapsed = next;
  }
  return steps.at(-1)?.degree;
}

export function createMongoWageRepository() {
  return {
    listTables: () => WageTable.find({}).sort({ effective_from: -1 }).lean(),
    listEntries: (tableIds) =>
      WageEntry.find({ wage_table_id: { $in: tableIds }, value: { $ne: null } })
        .sort({ source_row: 1, source_col: 1 })
        .lean(),
  };
}

function missing(locale, field, candidates = []) {
  const labels = {
    wageSource:
      locale === "fr" ? "Convention collective ou secteur" : "الاتفاقية المشتركة أو قطاع النشاط",
    workerGroup:
      locale === "fr"
        ? "Branche d’activité ou groupe de travailleurs"
        : "فرع النشاط أو مجموعة العمال",
    classLabel: locale === "fr" ? "Classe professionnelle" : "الصنف المهني",
    tenureYears: locale === "fr" ? "Ancienneté" : "الأقدمية بالسنوات",
    weeklyHours: locale === "fr" ? "Horaire hebdomadaire" : "نظام العمل الأسبوعي",
  };
  return {
    tool: "payroll.calculate",
    success: false,
    data: null,
    missingInputs: [
      {
        field,
        label: labels[field] || field,
        reason:
          locale === "fr"
            ? `Cette information reste ambiguë après la recherche automatique.${candidates.length ? ` Options: ${candidates.slice(0, 6).join("، ")}.` : ""}`
            : `تعذر استنتاج هذه المعلومة بشكل موثوق بعد البحث التلقائي.${candidates.length ? ` الخيارات المطابقة: ${candidates.slice(0, 6).join("، ")}.` : ""}`,
      },
    ],
    error: null,
  };
}

function selectAgreement(tables, source, selectedDocumentIds) {
  if (selectedDocumentIds.length) {
    const selected = new Set(selectedDocumentIds.map(String));
    return tables.filter((table) => selected.has(String(table.legal_document_id)));
  }
  const groups = new Map();
  for (const table of tables) {
    const key = table.agreement_slug || table.agreement_title;
    const score = Math.max(
      wagePhraseScore(source, table.agreement_title),
      wagePhraseScore(source, table.agreement_slug),
    );
    const current = groups.get(key);
    if (!current || score > current.score) groups.set(key, { score, key });
  }
  const ranked = [...groups.values()].sort((a, b) => b.score - a.score);
  if (!ranked[0]?.score || ranked[1]?.score === ranked[0].score) return [];
  return tables.filter(
    (table) => (table.agreement_slug || table.agreement_title) === ranked[0].key,
  );
}

function pickNewest(entries) {
  return [...entries].sort((a, b) =>
    String(b.effective_from || "").localeCompare(String(a.effective_from || "")),
  )[0];
}

export async function resolveWageTablePayroll({
  request,
  context,
  payrollInput,
  repository = createMongoWageRepository(),
} = {}) {
  const history = (context.history || [])
    .filter((item) => item.role === "user")
    .map((item) => item.body)
    .join("\n");
  const employee = employeeFromContext(context, `${history}\n${request.message}`);
  const professional = context.workspace?.legalContext || {};
  const source = [
    professional.collectiveAgreement,
    professional.sector,
    employee?.jobTitle,
    employee?.category,
    request.facts,
    history,
    request.message,
  ]
    .filter(Boolean)
    .join("\n");
  const wageRequest = /أجر|اجر|راتب|خلاص|cnss|irpp|salaire|paie|brut|net/i.test(source);
  if (!wageRequest) return null;

  // A supplied salary is already a valid deterministic payroll base. Wage-table
  // lookup is needed only when the user explicitly asks for the legal/sectoral
  // minimum or when no salary base is available.
  const explicitSectorClassification =
    /(?:الصنف|صنف|classe|class|categorie|catégorie)/iu.test(source) &&
    /(?:قطاع|اتفاقيه|اتفاقية|sector|secteur|convention)/iu.test(source);
  const minimumWageRequest =
    explicitSectorClassification ||
    /(?:الاجر|الأجر|salaire).{0,30}(?:الادنى|الأدنى|minimum)|(?:جدول|جداول|سلم).{0,20}(?:الاجور|الأجور|salaires?)|حسب\s+(?:الاتفاقيه|الاتفاقية|convention)/iu.test(
      source,
    );
  if (payrollInput.baseSalary !== undefined && !minimumWageRequest) return null;

  const facts = extractWageFacts(source);
  const allTables = await repository.listTables();
  if (!allTables.length) return null;
  const selectedDocumentIds = (request.sources || [])
    .filter((item) => item.type === "document")
    .map((item) => item.id);
  let tables = selectAgreement(allTables, source, selectedDocumentIds);
  if (!tables.length) return missing(request.locale, "wageSource");

  const monthly = tables.filter((table) => table.pay_unit === "monthly");
  if (monthly.length) tables = monthly;
  const groupScores = tables.map((table) => ({
    table,
    score: wagePhraseScore(source, table.worker_group),
  }));
  const bestGroupScore = Math.max(...groupScores.map((item) => item.score));
  if (bestGroupScore > 0)
    tables = groupScores.filter((item) => item.score === bestGroupScore).map((item) => item.table);

  const entries = await repository.listEntries(tables.map(idOf));
  const explicitClassLabel =
    facts.classLabel && entries.some((entry) => text(entry.class_label) === facts.classLabel)
      ? facts.classLabel
      : undefined;
  let classLabel =
    explicitClassLabel ||
    unique(entries.map((entry) => text(entry.class_label)))
      .filter(
        (label) =>
          !/^\d+$/.test(label) && normalizeWageText(source).includes(normalizeWageText(label)),
      )
      .sort((a, b) => b.length - a.length)[0];
  let publicClassLabel = classLabel;

  if (!classLabel && tables.some((table) => table.pay_unit === "monthly")) {
    const agreementKeys = new Set(
      tables.map((table) => table.agreement_slug || table.agreement_title),
    );
    const siblings = allTables.filter(
      (table) =>
        table.pay_unit === "hourly" &&
        agreementKeys.has(table.agreement_slug || table.agreement_title) &&
        tables.some(
          (candidate) =>
            workerGroupCore(candidate.worker_group) === workerGroupCore(table.worker_group),
        ),
    );
    if (siblings.length) {
      const siblingEntries = await repository.listEntries(siblings.map(idOf));
      const namedClasses = unique(siblingEntries.map((entry) => text(entry.class_label))).filter(
        (label) => !/^\d+$/.test(label),
      );
      publicClassLabel = namedClasses
        .filter((label) => normalizeWageText(source).includes(normalizeWageText(label)))
        .sort((a, b) => b.length - a.length)[0];
      const ordinal = namedClasses.indexOf(publicClassLabel) + 1;
      if (ordinal > 0 && entries.some((entry) => text(entry.class_label) === String(ordinal)))
        classLabel = String(ordinal);
    }
  }

  const classes = unique(entries.map((entry) => text(entry.class_label)));
  if (!classLabel && classes.length === 1) classLabel = classes[0];
  if (!classLabel) return missing(request.locale, "classLabel", classes);
  tables = tables.filter((table) =>
    entries.some(
      (entry) =>
        idOf(entry.wage_table_id) === idOf(table) && text(entry.class_label) === classLabel,
    ),
  );
  if (tables.length > 1) {
    const cores = unique(tables.map((table) => workerGroupCore(table.worker_group)));
    if (cores.length > 1)
      return missing(
        request.locale,
        "workerGroup",
        unique(tables.map((table) => table.worker_group)),
      );
    tables = [pickNewest(tables)];
  }
  const table = tables[0];
  const classEntries = entries.filter(
    (entry) => idOf(entry.wage_table_id) === idOf(table) && text(entry.class_label) === classLabel,
  );
  const tenureYears =
    facts.tenureYears ?? yearsSince(facts.employmentStartDate ?? employee?.startDate);
  const degree = text(facts.degree ?? degreeFromSeniority(classEntries, tenureYears));
  let candidates = degree
    ? classEntries.filter((entry) => text(entry.degree) === degree)
    : classEntries;
  if (tenureYears !== undefined && candidates.some((entry) => entry.tenure_years !== null)) {
    const eligible = candidates.filter(
      (entry) => Number(entry.tenure_years) <= Number(tenureYears),
    );
    if (eligible.length) {
      const maxTenure = Math.max(...eligible.map((entry) => Number(entry.tenure_years)));
      candidates = eligible.filter((entry) => Number(entry.tenure_years) === maxTenure);
    }
  }
  const entry = pickNewest(candidates);
  if (!entry)
    return missing(request.locale, tenureYears === undefined ? "tenureYears" : "classLabel");

  const weeklyHours =
    facts.weeklyHours ?? numberFrom(professional.weeklyWorkingHours, [/(\d+(?:[.,]\d+)?)/]);
  if (table.pay_unit === "hourly" && !weeklyHours) return missing(request.locale, "weeklyHours");
  const monthlyHours =
    table.pay_unit === "hourly" ? Math.round(((weeklyHours * 52) / 12) * 1000) / 1000 : null;
  const tableMinimumBase = Math.round(Number(entry.value) * (monthlyHours || 1) * 1000) / 1000;
  const suppliedBase = payrollInput.baseSalary ?? employee?.baseSalary ?? null;
  const calculationBase = Math.max(tableMinimumBase, suppliedBase ?? tableMinimumBase);
  const additions = payrollInput.allowances ?? (facts.overtimeAmount || 0) + (facts.benefits || 0);
  const payroll = calculatePayslip({
    ...payrollInput,
    contractType: payrollInput.contractType || employee?.contractType || "CDI",
    baseSalary: calculationBase,
    allowances: additions,
    familyStatus: payrollInput.familyStatus || "single",
    childrenCount: payrollInput.childrenCount || 0,
  });
  return {
    tool: "payroll.calculate",
    success: true,
    data: {
      ...payroll,
      wageSource: {
        wageTableId: idOf(table),
        legalDocumentId: idOf(table.legal_document_id),
        agreementSlug: table.agreement_slug || null,
        agreementTitle: table.agreement_title,
        tableNumber: table.table_number || null,
        workerGroup: table.worker_group || null,
        effectiveFrom: entry.effective_from || table.effective_from || null,
        classLabel: publicClassLabel || classLabel,
        tableClassKey: publicClassLabel && publicClassLabel !== classLabel ? classLabel : null,
        degree: entry.degree || degree || null,
        // Entry tenure is the duration of the selected step, not the worker's
        // cumulative seniority supplied in the request.
        tenureYears: tenureYears ?? entry.tenure_years ?? null,
      },
      wageBreakdown: {
        payUnit: table.pay_unit,
        tableValue: Number(entry.value),
        weeklyHours: table.pay_unit === "hourly" ? weeklyHours : null,
        monthlyHours,
        tableMinimumBase,
        suppliedBase,
        calculationBase,
      },
      wageWarnings:
        suppliedBase !== null && suppliedBase < tableMinimumBase
          ? ["actual_base_below_wage_table_minimum"]
          : [],
    },
    missingInputs: [],
    error: null,
  };
}
