import ExcelJS from "exceljs";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const PAYSLIP_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const DEFAULT_TEMPLATE_PATH = fileURLToPath(
  new URL("../../templates/fiche-de-paie-template.xlsx", import.meta.url),
);

const IRPP_BRACKETS = [
  { upTo: 5000, rate: 0 },
  { upTo: 10000, rate: 0.15 },
  { upTo: 20000, rate: 0.25 },
  { upTo: 30000, rate: 0.3 },
  { upTo: 40000, rate: 0.33 },
  { upTo: 50000, rate: 0.36 },
  { upTo: 70000, rate: 0.38 },
  { upTo: Infinity, rate: 0.4 },
];

function money(value) {
  return Math.round((Number(value) || 0) * 1000) / 1000;
}

function normalizeContractType(value) {
  const contract = String(value || "").toLowerCase();
  if (contract.includes("civp") || contract.includes("sivp")) return "CIVP";
  return "CDI";
}

function marginalTax(annualTaxableIncome) {
  let remaining = Math.max(0, annualTaxableIncome);
  let lowerBound = 0;
  let total = 0;

  for (const bracket of IRPP_BRACKETS) {
    if (remaining <= 0) break;
    const bracketSize = bracket.upTo === Infinity ? remaining : bracket.upTo - lowerBound;
    const taxablePart = Math.min(remaining, bracketSize);
    total += taxablePart * bracket.rate;
    remaining -= taxablePart;
    lowerBound = bracket.upTo;
  }

  return total;
}

function cleanNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function isFamilyHeadStatus(familyStatus) {
  return ["head", "family_head", "chef"].includes(String(familyStatus || "").toLowerCase());
}

/**
 * Art. 40 CIRPPIS family deductions (annual DT).
 * Parents: min(5% of net before parent deduction, 450) each.
 */
export function computeFamilyDeductionAnnual({
  isFamilyHead = false,
  childrenCount = 0,
  studentChildrenCount = 0,
  disabledChildrenCount = 0,
  dependentParentsCount = 0,
  annualNetBeforeParents = 0,
} = {}) {
  const childrenUnder20 = Math.min(4, Math.round(cleanNumber(childrenCount)));
  const students = Math.max(0, Math.round(cleanNumber(studentChildrenCount)));
  const disabledChildren = Math.max(0, Math.round(cleanNumber(disabledChildrenCount)));
  const parents = Math.min(2, Math.max(0, Math.round(cleanNumber(dependentParentsCount))));

  const chef = isFamilyHead ? 300 : 0;
  const childrenDeduction = childrenUnder20 * 100;
  const studentDeduction = students * 1000;
  const disabledDeduction = disabledChildren * 2000;
  const baseBeforeParents = chef + childrenDeduction + studentDeduction + disabledDeduction;

  const netBase = Math.max(0, Number(annualNetBeforeParents) || 0);
  const perParent = money(Math.min(netBase * 0.05, 450));
  const parentsDeduction = money(parents * perParent);

  return {
    chef,
    childrenDeduction,
    studentDeduction,
    disabledDeduction,
    parentsDeduction,
    total: money(baseBeforeParents + parentsDeduction),
  };
}

export function calculatePayslip({
  contractType,
  baseSalary,
  allowances = 0,
  /** Gains soumis CNSS (hors base). null = tous les allowances. */
  cnssSubjectAllowances = null,
  /** Gains exclus de l'assiette IRPP. */
  irppExemptAllowances = 0,
  advances = 0,
  otherDeductions = 0,
  familyStatus = "single",
  childrenCount = 0,
  studentChildrenCount = 0,
  disabledChildrenCount = 0,
  dependentParentsCount = 0,
  accidentRate = 0.021,
} = {}) {
  const normalizedContract = normalizeContractType(contractType);
  const base = cleanNumber(baseSalary);
  const totalAllowances = cleanNumber(allowances);
  const cnssAllow =
    cnssSubjectAllowances == null ? totalAllowances : cleanNumber(cnssSubjectAllowances);
  const irppExempt = Math.max(0, cleanNumber(irppExemptAllowances));
  const gross = money(base + totalAllowances);
  const cnssBase = money(base + cnssAllow);
  const irppSubjectGross = money(Math.max(0, base + totalAllowances - irppExempt));
  const isFamilyHead = isFamilyHeadStatus(familyStatus);
  const advanceValue = money(cleanNumber(advances));
  const otherDeductionValue = money(cleanNumber(otherDeductions));

  if (normalizedContract === "CIVP") {
    return {
      contractType: normalizedContract,
      gross,
      cnssBase,
      taxableGross: 0,
      employeeCnss: 0,
      professionalExpensesAnnual: 0,
      familyDeductionAnnual: 0,
      annualTaxableIncome: 0,
      irppAnnual: 0,
      irppMonthly: 0,
      cssAnnual: 0,
      cssMonthly: 0,
      netSalary: money(gross),
      advances: advanceValue,
      otherDeductions: otherDeductionValue,
      netPayable: money(gross - advanceValue - otherDeductionValue),
      employerCnss: 0,
      accidentInsurance: 0,
      totalEmployerContributions: 0,
      hourlyRate: money(gross / 173.33),
      bases: {
        cnssSubjectAllowances: money(cnssAllow),
        irppExemptAllowances: money(irppExempt),
        irppSubjectGross,
      },
      rates: {
        employeeCnss: 0,
        employerCnss: 0,
        css: 0,
        accident: 0,
      },
    };
  }

  const employeeCnss = money(cnssBase * 0.0968);
  const taxableGross = money(Math.max(0, irppSubjectGross - employeeCnss));
  const annualAfterCnss = taxableGross * 12;
  const professionalExpensesAnnual = money(Math.min(annualAfterCnss * 0.1, 2000));
  const annualNetBeforeParents = money(
    Math.max(0, annualAfterCnss - professionalExpensesAnnual),
  );
  const familyBreakdown = computeFamilyDeductionAnnual({
    isFamilyHead,
    childrenCount,
    studentChildrenCount,
    disabledChildrenCount,
    dependentParentsCount,
    annualNetBeforeParents,
  });
  const familyDeductionAnnual = familyBreakdown.total;
  const annualTaxableIncome = money(
    Math.max(0, annualNetBeforeParents - familyDeductionAnnual),
  );
  const irppAnnual = money(marginalTax(annualTaxableIncome));
  const irppMonthly = money(irppAnnual / 12);
  const cssAnnual = annualTaxableIncome < 5000 ? 0 : money(annualTaxableIncome * 0.005);
  const cssMonthly = money(cssAnnual / 12);
  const netSalary = money(gross - employeeCnss - irppMonthly - cssMonthly);
  const employerCnss = money(cnssBase * 0.1707);
  const accidentInsurance = money(cnssBase * cleanNumber(accidentRate, 0.021));

  return {
    contractType: normalizedContract,
    gross,
    cnssBase,
    taxableGross,
    employeeCnss,
    professionalExpensesAnnual,
    familyDeductionAnnual: money(familyDeductionAnnual),
    familyDeductionBreakdown: familyBreakdown,
    annualTaxableIncome,
    irppAnnual,
    irppMonthly,
    cssAnnual,
    cssMonthly,
    netSalary,
    advances: advanceValue,
    otherDeductions: otherDeductionValue,
    netPayable: money(netSalary - advanceValue - otherDeductionValue),
    employerCnss,
    accidentInsurance,
    totalEmployerContributions: money(employerCnss + accidentInsurance),
    hourlyRate: money(gross / 173.33),
    bases: {
      cnssSubjectAllowances: money(cnssAllow),
      irppExemptAllowances: money(irppExempt),
      irppSubjectGross,
    },
    rates: {
      employeeCnss: 9.68,
      employerCnss: 17.07,
      css: 0.5,
      accident: money(cleanNumber(accidentRate, 0.021) * 100),
    },
  };
}

const DASH = "-";

function setCell(sheet, address, value) {
  const cell = sheet.getCell(address);
  cell.value = value;
}

function setMoneyCell(sheet, address, value) {
  const cell = sheet.getCell(address);
  cell.value = money(value);
  // Format compact (sans séparateur de milliers) pour éviter les « ###### »
  // quand les colonnes du bulletin sont étroites.
  cell.numFmt = "0.000";
  cell.alignment = { ...(cell.alignment || {}), horizontal: "right", vertical: "middle" };
}

/** Largeurs minimales pour que les montants restent lisibles (évite ######). */
function ensurePayslipColumnWidths(sheet) {
  const minWidths = {
    A: 22,
    C: 12,
    D: 10,
    F: 12,
    G: 8,
    I: 12,
    J: 12,
    K: 12,
    M: 8,
    P: 14,
    R: 12,
  };
  for (const [letter, min] of Object.entries(minWidths)) {
    const col = sheet.getColumn(letter);
    const current = Number(col.width) || 0;
    if (current < min) col.width = min;
  }
}

function safeText(value, fallback = "") {
  return String(value ?? fallback).trim();
}

/** Texte vide → « - » (cases du bulletin). */
function textOrDash(value, fallback = DASH) {
  const text = safeText(value);
  return text || fallback;
}

/** Montant optionnel : 0 / vide → « - », sinon montant formaté. */
function setMoneyOrDash(sheet, address, value, { keepZero = false } = {}) {
  const amount = money(value);
  if (!keepZero && amount === 0) {
    setCell(sheet, address, DASH);
    return;
  }
  setMoneyCell(sheet, address, amount);
}

function setRateOrDash(sheet, address, value) {
  if (value == null || value === "" || Number(value) === 0) {
    setCell(sheet, address, DASH);
    return;
  }
  setCell(sheet, address, Number(value));
}

function monthLabel(month, locale = "fr") {
  const monthIndex = Math.min(11, Math.max(0, Number(month || 1) - 1));
  const labels = {
    fr: [
      "Janvier",
      "Fevrier",
      "Mars",
      "Avril",
      "Mai",
      "Juin",
      "Juillet",
      "Aout",
      "Septembre",
      "Octobre",
      "Novembre",
      "Decembre",
    ],
    ar: [
      "جانفي",
      "فيفري",
      "مارس",
      "أفريل",
      "ماي",
      "جوان",
      "جويلية",
      "أوت",
      "سبتمبر",
      "أكتوبر",
      "نوفمبر",
      "ديسمبر",
    ],
  };
  return labels[locale]?.[monthIndex] || labels.fr[monthIndex];
}

function addCalculationSheet(workbook, payroll, period, employee, workspace) {
  const existing = workbook.getWorksheet("Calcul Paie");
  if (existing) workbook.removeWorksheet(existing.id);
  const sheet = workbook.addWorksheet("Calcul Paie");
  sheet.columns = [
    { header: "Champ", key: "label", width: 42 },
    { header: "Valeur", key: "value", width: 24 },
  ];
  sheet.addRows([
    { label: "Employe", value: `${employee.first_name} ${employee.last_name}`.trim() },
    { label: "Workspace", value: safeText(workspace?.name) },
    { label: "Contrat", value: payroll.contractType },
    { label: "Periode", value: `${monthLabel(period.month, "fr")} ${period.year}` },
    { label: "Salaire brut", value: payroll.gross },
    { label: "CNSS salariale", value: payroll.employeeCnss },
    { label: "Salaire brut imposable mensuel", value: payroll.taxableGross },
    { label: "Frais professionnels annuels", value: payroll.professionalExpensesAnnual },
    { label: "Deduction familiale annuelle", value: payroll.familyDeductionAnnual },
    { label: "Revenu net imposable annuel", value: payroll.annualTaxableIncome },
    { label: "IRPP annuel", value: payroll.irppAnnual },
    { label: "IRPP mensuel", value: payroll.irppMonthly },
    { label: "CSS mensuelle", value: payroll.cssMonthly },
    { label: "Salaire net", value: payroll.netSalary },
    { label: "Avance", value: payroll.advances },
    { label: "Autres deductions", value: payroll.otherDeductions },
    { label: "Net a payer", value: payroll.netPayable },
    { label: "CNSS patronale", value: payroll.employerCnss },
    { label: "Accident de travail", value: payroll.accidentInsurance },
  ]);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

function tunisieFamilyLabel(familyStatus, isHead) {
  const key = String(familyStatus || "").toLowerCase();
  if (
    isHead ||
    ["married", "family_head", "head", "chef", "widowed", "divorced"].includes(key)
  ) {
    return "Marié";
  }
  return "Célibataire";
}

function paymentMethodLabel(method) {
  const key = String(method || "").toLowerCase();
  if (key === "bank_transfer") return "Virement";
  if (key === "cash") return "Espèces";
  if (key === "cheque") return "Chèque";
  return textOrDash(method);
}

function clearCells(sheet, addresses) {
  for (const address of addresses) {
    sheet.getCell(address).value = null;
  }
}

function clearGainRows(sheet, fromRow, toRow) {
  for (let row = fromRow; row <= toRow; row += 1) {
    clearCells(sheet, [
      `A${row}`,
      `B${row}`,
      `D${row}`,
      `E${row}`,
      `F${row}`,
      `G${row}`,
      `H${row}`,
      `I${row}`,
      `J${row}`,
      `K${row}`,
    ]);
  }
}

function writeGainLine(sheet, row, { label, nombre, base, gain, tauxPct = null }) {
  setCell(sheet, `A${row}`, label);
  setCell(sheet, `D${row}`, nombre != null ? nombre : DASH);
  if (base != null) setMoneyCell(sheet, `F${row}`, base);
  else setCell(sheet, `F${row}`, DASH);
  setCell(sheet, `G${row}`, tauxPct != null ? tauxPct : DASH);
  if (gain != null && gain !== 0) setMoneyCell(sheet, `J${row}`, gain);
  else setCell(sheet, `J${row}`, DASH);
}

/**
 * Remplit templates/fiche-de-paie-template.xlsx (feuille Feuil1).
 */
export async function generatePayslipWorkbook({
  employee,
  workspace,
  payroll,
  period,
  familyStatus = "single",
  childrenCount = 0,
  breakdown = null,
} = {}) {
  const templatePath = process.env.PAYSLIP_TEMPLATE_PATH || DEFAULT_TEMPLATE_PATH;
  const workbook = new ExcelJS.Workbook();

  if (existsSync(templatePath)) {
    await workbook.xlsx.readFile(templatePath);
  } else {
    workbook.addWorksheet("Feuil1");
  }

  const sheet =
    workbook.getWorksheet("Feuil1") ||
    workbook.getWorksheet("Bulletin") ||
    workbook.getWorksheet(1) ||
    workbook.addWorksheet("Feuil1");

  const fullName = `${employee.first_name || ""} ${employee.last_name || ""}`.trim();
  const paymentDate = period.paymentDate || new Date().toISOString().slice(0, 10);
  const cnssNumber = safeText(
    employee.cnss_number ||
      employee.metadata?.cnss ||
      employee.metadata?.cnss_number ||
      employee.metadata?.cnssNumber,
  );
  const baseSalary = money(
    breakdown?.adjustedBase ?? breakdown?.baseSalary ?? employee.base_salary ?? payroll.gross,
  );
  const additions = breakdown?.additions || [];
  const primes = money(breakdown?.additionsTotal ?? Math.max(0, payroll.gross - baseSalary));
  const holidayPremium = money(
    additions
      .filter((row) => row.type === "holiday_worked")
      .reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
  );
  const conventionLines = additions.filter(
    (row) =>
      row.type === "convention_allowance" ||
      row.label === "convention_allowance" ||
      Boolean(row.allowanceKey),
  );
  const conventionTotal = money(
    conventionLines.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
  );
  const overtimeLines = additions.filter((row) =>
    String(row.type || "").startsWith("overtime"),
  );
  const overtimeTotal = money(
    overtimeLines.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
  );
  const primesOnly = money(
    Math.max(0, primes - holidayPremium - conventionTotal - overtimeTotal),
  );
  const hoursMonth = money(
    employee.hours_per_month != null
      ? employee.hours_per_month
      : employee.weekly_hours != null
        ? ((Number(employee.weekly_hours) || 40) * 52) / 12
        : 173.33,
  );
  const hourlyRate = hoursMonth > 0 ? money(baseSalary / hoursMonth) : money(payroll.hourlyRate);
  const children = Math.min(4, Math.round(cleanNumber(childrenCount)));
  const isHead =
    ["family_head", "head", "chef"].includes(String(familyStatus || "").toLowerCase()) ||
    Boolean(employee.is_head_of_family);
  const companyName = safeText(workspace?.name || workspace?.commercial_name);
  const companyAddress = safeText(
    workspace?.location ||
      [workspace?.address_street, workspace?.postal_code, workspace?.city]
        .filter(Boolean)
        .join(" "),
  );
  const employerCnss = safeText(workspace?.cnss_employer_number);
  const employeeAddress = safeText(employee.address || companyAddress);

  setCell(sheet, "A4", companyName || DASH);
  setCell(sheet, "A5", companyAddress || DASH);
  setCell(
    sheet,
    "A6",
    employerCnss ? `Affiliation CNSS: ${employerCnss}` : `Affiliation CNSS: ${DASH}`,
  );
  setCell(sheet, "P4", period.year);
  setCell(sheet, "P5", monthLabel(period.month, "fr"));
  setCell(sheet, "P6", paymentDate);

  setCell(sheet, "C9", textOrDash(employee.employee_number));
  setCell(sheet, "H9", textOrDash(employee.job_title));
  setCell(sheet, "L9", `Nom & Prénom: ${fullName || DASH}`);
  setCell(sheet, "C10", textOrDash(employee.cin));
  setCell(sheet, "I10", textOrDash(employee.category));
  setCell(sheet, "C11", textOrDash(cnssNumber));
  setCell(sheet, "I11", textOrDash(employee.degree || employee.metadata?.echelon));
  setCell(sheet, "L11", `Adresse: ${employeeAddress || DASH}`);
  setCell(sheet, "C12", tunisieFamilyLabel(familyStatus || employee.marital_status, isHead));
  setCell(sheet, "C13", children);
  setMoneyCell(sheet, "I12", baseSalary);
  setMoneyCell(sheet, "I13", hourlyRate);

  clearGainRows(sheet, 18, 29);
  writeGainLine(sheet, 18, {
    label: "Salaire de base",
    nombre: hoursMonth,
    base: hourlyRate,
    gain: baseSalary,
  });

  let nextRow = 19;
  const maxGainRow = 29;
  for (const row of conventionLines) {
    if (nextRow > maxGainRow) break;
    writeGainLine(sheet, nextRow, {
      label: safeText(row.description) || "Prime de convention",
      nombre: 1,
      base: money(row.amount),
      gain: money(row.amount),
    });
    nextRow += 1;
  }
  if (primesOnly > 0 && nextRow <= maxGainRow) {
    writeGainLine(sheet, nextRow, {
      label: "Primes / indemnités soumises",
      nombre: 1,
      base: primesOnly,
      gain: primesOnly,
    });
    nextRow += 1;
  }
  if (holidayPremium > 0 && nextRow <= maxGainRow) {
    writeGainLine(sheet, nextRow, {
      label: "Jours fériés travaillés",
      nombre: 1,
      base: holidayPremium,
      gain: holidayPremium,
    });
    nextRow += 1;
  }
  if (overtimeLines.length === 0 && nextRow <= maxGainRow) {
    writeGainLine(sheet, nextRow, {
      label: "Heures supplémentaires",
      nombre: null,
      base: null,
      gain: 0,
    });
  } else {
    for (const row of overtimeLines) {
      if (nextRow > maxGainRow) break;
      const pct = Math.round((Number(row.premiumRate) || 0) * 100);
      const hours = row.hours != null ? money(row.hours) : null;
      const rate = row.hourlyRate != null ? money(row.hourlyRate) : hourlyRate;
      writeGainLine(sheet, nextRow, {
        label: pct > 0 ? `Heures supp. +${pct}%` : "Heures supplémentaires",
        nombre: hours,
        base: rate,
        tauxPct: pct > 0 ? pct / 100 : null,
        gain: money(row.amount),
      });
      nextRow += 1;
    }
  }

  setMoneyCell(sheet, "J30", payroll.gross);

  setMoneyCell(sheet, "F32", payroll.gross);
  setCell(sheet, "G32", payroll.rates.employeeCnss);
  setMoneyCell(sheet, "K32", payroll.employeeCnss);

  setMoneyCell(sheet, "F33", payroll.gross);
  setCell(sheet, "M33", payroll.rates.employerCnss);
  setMoneyCell(sheet, "R33", payroll.employerCnss);

  setMoneyCell(sheet, "F34", payroll.gross);
  setCell(sheet, "M34", payroll.rates.accident);
  setMoneyCell(sheet, "R34", payroll.accidentInsurance);

  setMoneyCell(sheet, "K36", payroll.employeeCnss);
  setMoneyCell(sheet, "R36", payroll.totalEmployerContributions);

  setMoneyCell(sheet, "K38", payroll.taxableGross);
  setMoneyOrDash(sheet, "K40", money(payroll.familyDeductionAnnual / 12));
  setMoneyOrDash(sheet, "K41", money(payroll.professionalExpensesAnnual / 12));
  setMoneyOrDash(sheet, "K42", payroll.otherDeductions);
  setMoneyOrDash(sheet, "K44", payroll.irppMonthly);
  setMoneyOrDash(sheet, "K45", money(payroll.annualTaxableIncome / 12), { keepZero: true });
  setMoneyOrDash(sheet, "K46", payroll.cssMonthly);

  setMoneyCell(sheet, "J50", payroll.netSalary);
  setMoneyOrDash(sheet, "K51", payroll.advances);
  setMoneyCell(sheet, "J52", payroll.netPayable);
  setMoneyCell(sheet, "P55", payroll.netPayable);

  setCell(sheet, "A58", paymentMethodLabel(employee.payment_method));
  setCell(sheet, "C58", textOrDash(employee.bank_name));
  setCell(sheet, "F58", textOrDash(employee.rib || employee.iban));

  ensurePayslipColumnWidths(sheet);
  addCalculationSheet(workbook, payroll, period, employee, workspace);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}


export function payslipFileName(employee, period) {
  const name = `${employee.first_name}-${employee.last_name}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return `fiche-de-paie-${name || "employe"}-${period.year}-${String(period.month).padStart(
    2,
    "0",
  )}.xlsx`;
}
