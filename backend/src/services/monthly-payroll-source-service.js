import {
  MonthlyContributionDeclaration,
  MonthlyTfpDeclaration,
} from "../models/index.js";
import { getPayrollPeriod } from "./payroll-period.js";

function periodKey(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function sourceAnomaly(code, section, message, details = {}) {
  return {
    code,
    severity: "blocking",
    section,
    message,
    details: {
      ...details,
      source: "monthly_declaration_payroll_refresh",
    },
  };
}

function sourceMoney(result, field) {
  const value = result?.[field];
  return value === null || value === undefined || value === "" ? null : String(value);
}

function unavailableTaxSource({ applicable, code, label }) {
  return {
    applicable,
    status: applicable ? "missing" : "not_applicable",
    wage_base: null,
    tax: null,
    debt: null,
    credit: null,
    source_document_id: null,
    locked_at: null,
    result: null,
    source_note: applicable
      ? `${label} approuvé introuvable pour la période.`
      : `${label} non applicable selon le profil fiscal de l'entreprise.`,
  };
}

function approvedTfpSource(document, applicable, anomalies) {
  if (!applicable) return unavailableTaxSource({ applicable, code: "TFP", label: "TFP" });
  if (!document || document.status !== "approved") {
    anomalies.push(
      sourceAnomaly(
        "TFP_SOURCE_NOT_APPROVED",
        "tfp",
        "Une période TFP approuvée est requise avant de préparer la déclaration mensuelle.",
      ),
    );
    return unavailableTaxSource({ applicable, code: "TFP", label: "TFP" });
  }
  const tax = sourceMoney(document.result, "tax");
  const debt = sourceMoney(document.result, "debt");
  const credit = sourceMoney(document.result, "credit");
  if (tax === null || debt === null) {
    anomalies.push(
      sourceAnomaly(
        "TFP_RESULT_MISSING",
        "tfp",
        "Le résultat TFP approuvé ne contient pas les montants requis.",
        { source_document_id: String(document._id) },
      ),
    );
  }
  return {
    applicable: true,
    status: document.status,
    wage_base: document.wage_base ?? null,
    tax,
    debt,
    credit,
    source_document_id: String(document._id),
    locked_at: document.locked_at ?? null,
    result: document.result ?? null,
    source_note: "Copie exacte de la période TFP approuvée; aucune base ni aucun taux n'est dérivé ici.",
  };
}

function approvedFoprolosSource(document, applicable, anomalies) {
  if (!applicable) return unavailableTaxSource({ applicable, code: "FOPROLOS", label: "FOPROLOS" });
  if (!document || document.status !== "approved" || !document.foprolos_result) {
    anomalies.push(
      sourceAnomaly(
        "FOPROLOS_SOURCE_NOT_APPROVED",
        "foprolos",
        "Une période FOPROLOS approuvée est requise avant de préparer la déclaration mensuelle.",
      ),
    );
    return unavailableTaxSource({ applicable, code: "FOPROLOS", label: "FOPROLOS" });
  }
  const tax = sourceMoney(document.foprolos_result, "tax");
  const debt = sourceMoney(document.foprolos_result, "debt");
  if (tax === null || debt === null) {
    anomalies.push(
      sourceAnomaly(
        "FOPROLOS_RESULT_MISSING",
        "foprolos",
        "Le résultat FOPROLOS approuvé ne contient pas les montants requis.",
        { source_document_id: String(document._id) },
      ),
    );
  }
  return {
    applicable: true,
    status: document.status,
    wage_base: document.foprolos_wage_base ?? null,
    tax,
    debt,
    credit: null,
    source_document_id: String(document._id),
    locked_at: document.locked_at ?? null,
    result: document.foprolos_result ?? null,
    source_note:
      "Copie exacte de la période FOPROLOS approuvée; la masse salariale brute n'est pas utilisée comme base par défaut.",
  };
}

function approvedTclSource(document, applicable, anomalies) {
  if (!applicable) return unavailableTaxSource({ applicable, code: "TCL", label: "TCL" });
  if (!document || document.status !== "approved" || !document.tcl_result) {
    anomalies.push(
      sourceAnomaly(
        "TCL_SOURCE_NOT_APPROVED",
        "tcl",
        "Une période TCL approuvée est requise avant de préparer la déclaration mensuelle.",
      ),
    );
    return unavailableTaxSource({ applicable, code: "TCL", label: "TCL" });
  }
  const tax = sourceMoney(document.tcl_result, "tax");
  const debt = sourceMoney(document.tcl_result, "debt");
  if (tax === null || debt === null) {
    anomalies.push(
      sourceAnomaly(
        "TCL_RESULT_MISSING",
        "tcl",
        "Le résultat TCL approuvé ne contient pas les montants requis.",
        { source_document_id: String(document._id) },
      ),
    );
  }
  return {
    applicable: true,
    status: document.status,
    wage_base: null,
    tax,
    debt,
    credit: null,
    source_document_id: String(document._id),
    locked_at: document.locked_at ?? null,
    result: document.tcl_result ?? null,
    source_note: "Copie exacte de la période TCL approuvée; aucun taux local n'est recalculé ici.",
  };
}

/**
 * Load declaration payroll inputs from the payroll-owned integration contract.
 * The period endpoint supplies locking identity/date; payroll-fiscal supplies
 * the authoritative aggregates. This declaration service never derives them.
 */
export async function buildMonthlyPayrollSourceSnapshot({ workspace, userId, year, month }) {
  const period = periodKey(year, month);
  const [payrollPeriod, tfp, contributions] = await Promise.all([
    getPayrollPeriod(workspace._id, year, month),
    MonthlyTfpDeclaration.findOne({
      user_id: userId,
      workspace_id: workspace._id,
      period,
    }).lean(),
    MonthlyContributionDeclaration.findOne({
      user_id: userId,
      workspace_id: workspace._id,
      period,
    }).lean(),
  ]);

  const anomalies = [];
  if (!payrollPeriod || payrollPeriod.status !== "locked") {
    anomalies.push(
      sourceAnomaly(
        "PAYROLL_NOT_LOCKED",
        "payroll",
        "La période de paie doit être verrouillée avant son intégration dans la déclaration mensuelle.",
        { status: payrollPeriod?.status || "missing" },
      ),
    );
  }
  const payroll = payrollPeriod?.fiscal_snapshot || {};
  if (payrollPeriod?.status === "locked" && !payrollPeriod?.fiscal_snapshot) {
    anomalies.push(
      sourceAnomaly(
        "PAYROLL_SNAPSHOT_MISSING",
        "payroll",
        "La période de paie verrouillée ne contient pas de capture fiscale figée.",
        { payroll_period_id: String(payrollPeriod._id) },
      ),
    );
  }
  for (const item of payroll.anomalies || []) {
    anomalies.push({
      ...item,
      section: "payroll",
      details: {
        ...(item?.details || {}),
        source: "monthly_declaration_payroll_refresh",
      },
    });
  }

  const tfpSource = approvedTfpSource(tfp, Boolean(workspace.tfp_applicable), anomalies);
  const foprolosSource = approvedFoprolosSource(
    contributions,
    Boolean(workspace.foprolos_applicable),
    anomalies,
  );
  const tclSource = approvedTclSource(
    contributions,
    Boolean(workspace.tcl_method),
    anomalies,
  );

  return {
    version: 1,
    calculated_at: payrollPeriod?.locked_at || null,
    period,
    payroll_validation_status: payrollPeriod?.status || "missing",
    payroll_period: {
      id: payrollPeriod?._id ? String(payrollPeriod._id) : null,
      status: payrollPeriod?.status || "missing",
      locked_at: payrollPeriod?.locked_at || null,
    },
    is_confirmed: payrollPeriod?.status === "locked" && payroll.is_confirmed === true,
    is_complete: anomalies.length === 0,
    employee_count: payroll.employee_count ?? null,
    employees_with_payroll: payroll.employees_with_payroll ?? null,
    gross_payroll: payroll.gross_payroll ?? null,
    irpp: payroll.irpp ?? null,
    css: payroll.css ?? null,
    employee_cnss: payroll.employee_cnss ?? null,
    employer_cnss: payroll.employer_cnss ?? null,
    accident_insurance: payroll.accident_insurance ?? null,
    employee_lines: payroll.employee_lines || [],
    tfp: tfpSource,
    foprolos: foprolosSource,
    tcl: tclSource,
    source_note:
      "Les montants de paie proviennent de l'agrégat verrouillé, TFP/FOPROLOS de leurs périodes approuvées et TCL de la contribution assise sur le chiffre d'affaires. Aucune paie n'est recalculée.",
    anomalies,
  };
}
