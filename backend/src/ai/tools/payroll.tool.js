import { z } from "zod";
import { calculatePayslip } from "../../services/payroll.js";
import { ToolRegistry } from "./registry.js";

const nonNegativeNumber = z.coerce.number().finite().nonnegative();

export const payrollInputSchema = z
  .object({
    contractType: z.enum(["CDI", "CIVP"]),
    baseSalary: nonNegativeNumber.positive(),
    allowances: nonNegativeNumber.default(0),
    advances: nonNegativeNumber.default(0),
    otherDeductions: nonNegativeNumber.default(0),
    familyStatus: z.enum(["single", "married", "family_head"]).default("single"),
    childrenCount: z.coerce.number().int().min(0).max(4).default(0),
    accidentRate: z.coerce.number().finite().min(0).max(1).default(0.021),
  })
  .strict();

const INPUT_LABELS = Object.freeze({
  contractType: { ar: "نوع العقد (CDI أو CIVP)", fr: "Type de contrat (CDI ou CIVP)" },
  baseSalary: { ar: "الأجر الأساسي", fr: "Salaire de base" },
  familyStatus: { ar: "الحالة العائلية", fr: "Situation familiale" },
  childrenCount: { ar: "عدد الأطفال", fr: "Nombre d'enfants" },
});

function missingInput(field, locale, reason) {
  return {
    field,
    label: INPUT_LABELS[field]?.[locale] || field,
    reason,
  };
}

function normalizedNumber(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const number = Number(String(value).replace(",", "."));
  return Number.isFinite(number) ? number : undefined;
}

function extractAmount(text, labels) {
  for (const label of labels) {
    const after = text.match(
      new RegExp(
        `${label}(?:\\s+[\\p{L}]{2,18}){0,3}\\s*(?:[:=]|هو|de|à)?\\s*(\\d+(?:[.,]\\d+)?)`,
        "iu",
      ),
    );
    if (after) return normalizedNumber(after[1]);
    const before = text.match(
      new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:دينار(?:ا)?|dt|tnd)?\\s*${label}`, "iu"),
    );
    if (before) return normalizedNumber(before[1]);
  }
  return undefined;
}

export function extractPayrollInputFromText(text) {
  const value = String(text || "");
  const contractType = /\b(?:civp|sivp)\b/iu.test(value)
    ? "CIVP"
    : /\bcdi\b|(?:عقد\s+)?غير\s+(?:معين|محدد)\s+المدة|(?:عقد\s+)?دون\s+تحديد\s+المدة|contrat\s+(?:de\s+travail\s+)?(?:à|a)\s+dur[eé]e\s+ind[eé]termin[eé]e/iu.test(
          value,
        )
      ? "CDI"
      : undefined;
  const familyStatus = /(?:mari[eé]|married|متزوج|رب عائلة|رئيس عائلة|chef de famille)/iu.test(
    value,
  )
    ? /(?:رب عائلة|رئيس عائلة|chef de famille)/iu.test(value)
      ? "family_head"
      : "married"
    : /(?:c[eé]libataire|single|أعزب|اعزب|عزباء)/iu.test(value)
      ? "single"
      : undefined;
  const childrenMatch =
    value.match(/(\d+)\s*(?:enfants?|children|أطفال|اطفال|أبناء|ابناء)/iu) ||
    value.match(
      /(?:nombre\s+d['’]enfants?|children\s*count|عدد\s+)?(?:الأطفال|الاطفال|الأبناء|الابناء)\s*(?:[:=]|هو|de)?\s*(\d+)/iu,
    );

  const allowanceAmount = extractAmount(value, [
    "allowances?",
    "primes?",
    "indemnit[eé]s?",
    "منح(?:ة)?",
  ]);
  const overtimeAmount = extractAmount(value, [
    "heures? suppl[eé]mentaires?",
    "ساعات? إضافية",
    "ساعات? اضافية",
  ]);
  const benefitsAmount = extractAmount(value, ["avantages?", "امتيازات?"]);
  const additions = [allowanceAmount, overtimeAmount, benefitsAmount]
    .filter((amount) => amount !== undefined)
    .reduce((sum, amount) => sum + amount, 0);

  return {
    contractType,
    baseSalary: extractAmount(value, [
      "baseSalary",
      "salaire(?: de base| brut)?",
      "الأجر(?: الأساسي| الخام)?",
      "الاجر(?: الاساسي| الخام)?",
      "أجري(?: الأساسي| الخام)?",
      "اجري(?: الاساسي| الخام)?",
      "راتب(?:ي)?",
    ]),
    allowances: additions || undefined,
    advances: extractAmount(value, ["advances?", "avances?", "تسبقة", "تسبقات"]),
    otherDeductions: extractAmount(value, [
      "otherDeductions",
      "autres? retenues?",
      "اقتطاعات أخرى",
      "اقتطاعات اخري",
    ]),
    familyStatus,
    childrenCount: childrenMatch ? normalizedNumber(childrenMatch[1]) : undefined,
  };
}

export function mergePayrollInputs(...inputs) {
  return Object.assign(
    {},
    ...inputs.map((input) =>
      Object.fromEntries(Object.entries(input || {}).filter(([, value]) => value !== undefined)),
    ),
  );
}

export function createPayrollTool() {
  return {
    name: "payroll.calculate",
    description: "Calculate a Tunisian payroll result using the deterministic payroll service.",
    async execute(rawInput, { locale = "ar" } = {}) {
      const required = ["contractType", "baseSalary"];
      const absent = required.filter(
        (field) =>
          rawInput?.[field] === undefined || rawInput?.[field] === null || rawInput?.[field] === "",
      );
      if (absent.length) {
        return {
          tool: "payroll.calculate",
          success: false,
          data: null,
          missingInputs: absent.map((field) =>
            missingInput(
              field,
              locale,
              locale === "fr"
                ? "Information requise pour le calcul."
                : "معلومة ضرورية لإجراء الحساب.",
            ),
          ),
          error: null,
        };
      }

      const parsed = payrollInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return {
          tool: "payroll.calculate",
          success: false,
          data: null,
          missingInputs: parsed.error.issues.map((issue) => ({
            field: issue.path.join("."),
            label: INPUT_LABELS[issue.path[0]]?.[locale] || issue.path.join("."),
            reason: issue.message,
          })),
          error: { code: "INVALID_TOOL_INPUT", message: "Invalid payroll input." },
        };
      }

      return {
        tool: "payroll.calculate",
        success: true,
        data: calculatePayslip(parsed.data),
        missingInputs: [],
        error: null,
      };
    },
  };
}

export function createDefaultToolRegistry() {
  return new ToolRegistry().register(createPayrollTool());
}
