import mongoose from "mongoose";
import { WageEntry, WageTable } from "../models/index.js";
import { calculatePayslip } from "./payroll.js";

const roundMoney = (value) => Math.round((Number(value) || 0) * 1000) / 1000;
const text = (value) => String(value ?? "").trim();
const normalized = (value) => text(value).normalize("NFKC").toLocaleLowerCase();

function nonNegativeNumber(value, fallback = 0) {
  if (value === "" || value === null || value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function parseEffectiveDate(value) {
  const raw = text(value);
  if (!raw) return 0;
  const direct = Date.parse(raw);
  if (Number.isFinite(direct)) return direct;
  const match = raw.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if (!match) return 0;
  return Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
}

function idOf(value) {
  return value?._id?.toString?.() || value?.id?.toString?.() || value?.toString?.() || null;
}

function uniqueValues(entries, field) {
  return [...new Set(entries.map((entry) => text(entry[field])).filter(Boolean))];
}

export class WageCalculationError extends Error {
  constructor(code, message, { status = 422, missingInputs = [], candidates = [] } = {}) {
    super(message);
    this.name = "WageCalculationError";
    this.code = code;
    this.status = status;
    this.missingInputs = missingInputs;
    this.candidates = candidates;
  }
}

export function monthlyHours(weeklyHours) {
  const hours = Number(weeklyHours);
  if (!Number.isFinite(hours) || hours <= 0) {
    throw new WageCalculationError(
      "WEEKLY_HOURS_REQUIRED",
      "Weekly working hours are required for an hourly wage table.",
      { missingInputs: ["weeklyHours"] },
    );
  }
  return roundMoney((hours * 52) / 12);
}

function selectEntry(entries, input) {
  let candidates = entries.filter((entry) => Number.isFinite(Number(entry.value)));
  if (!candidates.length) {
    throw new WageCalculationError("WAGE_ENTRY_NOT_FOUND", "No wage value matches the supplied criteria.");
  }

  if (input.classLabel) {
    candidates = candidates.filter(
      (entry) => normalized(entry.class_label) === normalized(input.classLabel),
    );
  }
  if (!candidates.length) {
    throw new WageCalculationError("WAGE_CLASS_NOT_FOUND", "The selected professional class was not found.");
  }

  if (input.degree !== undefined && input.degree !== null && text(input.degree)) {
    candidates = candidates.filter((entry) => normalized(entry.degree) === normalized(input.degree));
    if (!candidates.length) {
      throw new WageCalculationError("WAGE_DEGREE_NOT_FOUND", "The selected degree was not found.");
    }
  } else {
    const degrees = uniqueValues(candidates, "degree");
    if (degrees.length > 1) {
      throw new WageCalculationError("WAGE_DEGREE_REQUIRED", "A degree is required to select the wage value.", {
        missingInputs: ["degree"],
        candidates: degrees,
      });
    }
  }

  if (input.tenureYears !== undefined && input.tenureYears !== null && input.tenureYears !== "") {
    const tenure = nonNegativeNumber(input.tenureYears);
    const withTenure = candidates.filter((entry) => Number.isFinite(Number(entry.tenure_years)));
    if (withTenure.length) {
      const eligible = withTenure.filter((entry) => Number(entry.tenure_years) <= tenure);
      if (!eligible.length) {
        throw new WageCalculationError("WAGE_TENURE_NOT_FOUND", "No seniority value matches the supplied tenure.");
      }
      const bestTenure = Math.max(...eligible.map((entry) => Number(entry.tenure_years)));
      candidates = eligible.filter((entry) => Number(entry.tenure_years) === bestTenure);
    }
  } else {
    const tenures = [...new Set(candidates.map((entry) => entry.tenure_years).filter((v) => v != null))];
    if (tenures.length > 1) {
      throw new WageCalculationError(
        "WAGE_TENURE_REQUIRED",
        "Seniority is required to select the wage value.",
        { missingInputs: ["tenureYears"], candidates: tenures.sort((a, b) => a - b) },
      );
    }
  }

  const calculationTime = input.calculationDate
    ? parseEffectiveDate(input.calculationDate)
    : Date.now();
  if (input.calculationDate && !calculationTime) {
    throw new WageCalculationError("INVALID_CALCULATION_DATE", "The calculation date is invalid.");
  }
  const eligibleByDate = candidates.filter((entry) => {
    const effective = parseEffectiveDate(entry.effective_from);
    return !effective || effective <= calculationTime;
  });
  if (!eligibleByDate.length) {
    throw new WageCalculationError(
      "WAGE_TABLE_NOT_EFFECTIVE",
      "No matching wage table was effective on the calculation date.",
    );
  }
  const newestDate = Math.max(...eligibleByDate.map((entry) => parseEffectiveDate(entry.effective_from)));
  candidates = eligibleByDate.filter(
    (entry) => parseEffectiveDate(entry.effective_from) === newestDate,
  );

  const tableIds = [...new Set(candidates.map((entry) => idOf(entry.wage_table_id)).filter(Boolean))];
  if (tableIds.length > 1) {
    throw new WageCalculationError("WAGE_TABLE_AMBIGUOUS", "More than one wage table matches the supplied criteria.", {
      missingInputs: ["wageTableId"],
      candidates: tableIds,
    });
  }

  const values = [...new Set(candidates.map((entry) => Number(entry.value)))];
  if (values.length > 1) {
    throw new WageCalculationError("WAGE_VALUE_AMBIGUOUS", "More than one wage value matches the supplied criteria.", {
      candidates: candidates.map((entry) => ({
        value: entry.value,
        valueType: entry.value_type,
        sourceRow: entry.source_row,
        sourceCol: entry.source_col,
      })),
    });
  }
  return candidates[0];
}

export function calculateFromWageEntries({ entries, table = null, input = {} }) {
  if (!input.classLabel) {
    throw new WageCalculationError("WAGE_CLASS_REQUIRED", "Professional class is required.", {
      missingInputs: ["classLabel"],
      candidates: uniqueValues(entries, "class_label"),
    });
  }

  const entry = selectEntry(entries, input);
  const payUnit = entry.pay_unit || table?.pay_unit || "unknown";
  if (!['hourly', 'monthly'].includes(payUnit)) {
    throw new WageCalculationError(
      "WAGE_UNIT_UNSUPPORTED",
      "The selected table must have an hourly or monthly pay unit before calculation.",
      { missingInputs: ["payUnit"] },
    );
  }

  const hoursPerMonth = payUnit === "hourly" ? monthlyHours(input.weeklyHours) : null;
  const tableValue = roundMoney(entry.value);
  const tableMinimumBase = roundMoney(payUnit === "hourly" ? tableValue * hoursPerMonth : tableValue);
  const suppliedBase =
    input.actualBaseSalary === "" || input.actualBaseSalary === null || input.actualBaseSalary === undefined
      ? null
      : nonNegativeNumber(input.actualBaseSalary);
  const calculationBase = roundMoney(Math.max(tableMinimumBase, suppliedBase ?? tableMinimumBase));
  const allowances = roundMoney(nonNegativeNumber(input.allowances));
  const overtime = roundMoney(nonNegativeNumber(input.overtimeAmount));
  const benefits = roundMoney(nonNegativeNumber(input.benefits));
  const additions = roundMoney(allowances + overtime + benefits);
  const warnings = [];
  if (suppliedBase !== null && suppliedBase < tableMinimumBase) {
    warnings.push({
      code: "ACTUAL_BASE_BELOW_MINIMUM",
      message: "The supplied base salary is below the applicable table minimum; the minimum was used.",
      shortfall: roundMoney(tableMinimumBase - suppliedBase),
    });
  }

  const payroll = calculatePayslip({
    contractType: input.contractType || "CDI",
    baseSalary: calculationBase,
    allowances: additions,
    advances: input.advances,
    otherDeductions: input.otherDeductions,
    familyStatus: input.familyStatus,
    childrenCount: input.childrenCount,
    studentChildrenCount: input.studentChildrenCount,
    disabledChildrenCount: input.disabledChildrenCount,
    dependentParentsCount: input.dependentParentsCount,
    accidentRate: input.accidentRate,
  });

  return {
    tool: "wage.calculate",
    status: "completed",
    input: {
      calculationDate: input.calculationDate || new Date().toISOString().slice(0, 10),
      weeklyHours: payUnit === "hourly" ? Number(input.weeklyHours) : null,
      actualBaseSalary: suppliedBase,
      allowances,
      overtimeAmount: overtime,
      benefits,
    },
    source: {
      wageTableId: idOf(entry.wage_table_id) || idOf(table),
      legalDocumentId: idOf(entry.legal_document_id) || idOf(table?.legal_document_id),
      agreementSlug: entry.agreement_slug || table?.agreement_slug || null,
      agreementTitle: entry.agreement_title || table?.agreement_title || null,
      tableNumber: entry.table_number || table?.table_number || null,
      tableTitle: table?.table_title || table?.title || null,
      workerGroup: entry.worker_group || table?.worker_group || null,
      effectiveFrom: entry.effective_from || table?.effective_from || null,
      classLabel: entry.class_label,
      degree: entry.degree || null,
      tenureYears: entry.tenure_years ?? null,
      tenureLabel: entry.tenure_label || entry.seniority_label || null,
      valueType: entry.value_type || null,
      sourceFile: entry.source_file || table?.source_file || null,
      sourceRow: entry.source_row ?? null,
      sourceCol: entry.source_col ?? null,
    },
    breakdown: {
      payUnit,
      tableValue,
      monthlyHours: hoursPerMonth,
      tableMinimumBase,
      calculationBase,
      additions: { allowances, overtime, benefits, total: additions },
      grossSalary: payroll.gross,
    },
    payroll,
    warnings,
  };
}

export async function calculateWageFromMongo(input = {}) {
  const filter = { value: { $ne: null } };
  if (input.wageTableId) {
    if (!mongoose.Types.ObjectId.isValid(String(input.wageTableId))) {
      throw new WageCalculationError("INVALID_WAGE_TABLE_ID", "The wage table identifier is invalid.", {
        status: 400,
      });
    }
    filter.wage_table_id = input.wageTableId;
  } else if (input.agreementSlug) {
    filter.agreement_slug = text(input.agreementSlug);
  } else if (input.legalDocumentId && mongoose.Types.ObjectId.isValid(String(input.legalDocumentId))) {
    filter.legal_document_id = input.legalDocumentId;
  } else {
    throw new WageCalculationError(
      "WAGE_SOURCE_REQUIRED",
      "Select an agreement or wage table before calculating.",
      { missingInputs: ["wageTableIdOrAgreementSlug"] },
    );
  }
  if (input.tableNumber) filter.table_number = text(input.tableNumber);

  const entries = await WageEntry.find(filter).limit(5000).lean();
  const tableIds = [...new Set(entries.map((entry) => idOf(entry.wage_table_id)).filter(Boolean))];
  const tables = await WageTable.find({ _id: { $in: tableIds } }).lean();
  const tableById = new Map(tables.map((table) => [idOf(table), table]));
  const result = calculateFromWageEntries({ entries, input });
  const selectedTable = tableById.get(result.source.wageTableId) || null;
  return calculateFromWageEntries({
    entries: entries.filter((entry) => idOf(entry.wage_table_id) === result.source.wageTableId),
    table: selectedTable,
    input,
  });
}
