import { Decimal } from "decimal.js";
import { OpeningBalance, MonthlyContributionDeclaration, WorkspaceEmployee } from "../models/index.js";
import { computeFoprolos, computeTcl, ContribError, CONTRIBUTIONS_CATALOG } from "./contributions-engine.js";
import { assertCompanyWorkspace, assertNotLocked, assertPeriod, sanitizeMoney } from "./guards.js";
import { buildEmployeePayrollResponse } from "../services/payroll-data.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

function mapDoc(doc) {
  if (!doc) return null;
  const item = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return {
    id: String(item._id),
    workspace_id: item.workspace_id?.toString?.() ?? item.workspace_id,
    period: item.period,
    status: item.status,
    foprolos_wage_base: item.foprolos_wage_base,
    foprolos_result: item.foprolos_result,
    tcl_ca_local: item.tcl_ca_local,
    tcl_ca_export: item.tcl_ca_export,
    tcl_result: item.tcl_result,
    calculated_by: item.calculated_by?.toString?.() ?? item.calculated_by ?? null,
    calculated_at: item.calculated_at?.toISOString?.() ?? item.calculated_at ?? null,
    locked_at: item.locked_at?.toISOString?.() ?? item.locked_at ?? null,
  };
}

export async function getContributionsBootstrap(userId, workspace) {
  assertCompanyWorkspace(workspace, ContribError, "FOPROLOS/TCL");
  const opening = await OpeningBalance.findOne({ user_id: userId, workspace_id: workspace._id }).lean();
  const declarations = await MonthlyContributionDeclaration.find({
    user_id: userId,
    workspace_id: workspace._id,
  })
    .sort({ period: -1 })
    .limit(12)
    .lean();
  return {
    catalog: CONTRIBUTIONS_CATALOG,
    company: {
      id: String(workspace._id),
      name: workspace.name,
      foprolos_applicable: Boolean(workspace.foprolos_applicable),
      tcl_method: workspace.tcl_method || null,
    },
    opening_tcl_cumulative: opening?.tcl_cumulative || "0.000",
    declarations: declarations.map(mapDoc),
  };
}

export async function getOrCreateContributionsPeriod(userId, workspace, period) {
  assertCompanyWorkspace(workspace, ContribError, "FOPROLOS/TCL");
  period = assertPeriod(period, ContribError);
  let doc = await MonthlyContributionDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  });
  if (!doc) {
    doc = await MonthlyContributionDeclaration.create({
      user_id: userId,
      workspace_id: workspace._id,
      period,
      status: "draft",
      foprolos_wage_base: "0.000",
      tcl_ca_local: "0.000",
      tcl_ca_export: "0.000",
    });
  }
  return mapDoc(doc);
}

export async function saveAndCalculateContributions(userId, workspace, period, body = {}) {
  assertCompanyWorkspace(workspace, ContribError, "FOPROLOS/TCL");
  period = assertPeriod(period, ContribError);

  const existing = await MonthlyContributionDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  }).lean();
  assertNotLocked(existing, ContribError, "période contributions");

  const wage = sanitizeMoney(body.foprolos_wage_base ?? body.wage_base, "foprolos_wage_base", ContribError);
  const caLocal = sanitizeMoney(body.tcl_ca_local ?? body.ca_local, "tcl_ca_local", ContribError);
  const caExport = sanitizeMoney(body.tcl_ca_export ?? body.ca_export, "tcl_ca_export", ContribError);

  let foprolos_result = null;
  let tcl_result = null;
  try {
    if (workspace.foprolos_applicable) {
      foprolos_result = computeFoprolos({ wage_base: wage });
    }
    if (workspace.tcl_method) {
      tcl_result = computeTcl({
        ca_local: caLocal,
        ca_export: caExport,
        method: workspace.tcl_method,
        tax_override: body.tcl_tax_override,
      });
    }
  } catch (error) {
    if (error instanceof ContribError) {
      error.status = 422;
      throw error;
    }
    throw error;
  }

  if (!foprolos_result && !tcl_result) {
    const error = new ContribError(
      "CONTRIB_NOT_APPLICABLE",
      "Activez FOPROLOS et/ou une méthode TCL sur la fiche société.",
    );
    error.status = 422;
    throw error;
  }

  const doc = await MonthlyContributionDeclaration.findOneAndUpdate(
    { user_id: userId, workspace_id: workspace._id, period },
    {
      $set: {
        user_id: userId,
        workspace_id: workspace._id,
        period,
        status: "calculated",
        foprolos_wage_base: wage,
        foprolos_result,
        tcl_ca_local: caLocal,
        tcl_ca_export: caExport,
        tcl_result,
        calculated_by: userId,
        calculated_at: new Date(),
      },
    },
    { upsert: true, new: true, runValidators: true },
  );
  return mapDoc(doc);
}

export async function approveContributionsPeriod(userId, workspace, period) {
  assertCompanyWorkspace(workspace, ContribError, "FOPROLOS/TCL");
  period = assertPeriod(period, ContribError);
  const doc = await MonthlyContributionDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  });
  if (!doc || doc.status !== "calculated" || (!doc.foprolos_result && !doc.tcl_result)) {
    const error = new ContribError("PERIOD_NOT_CALCULATED", "Calculez la période avant de la verrouiller.");
    error.status = 422;
    throw error;
  }
  doc.status = "approved";
  doc.locked_at = new Date();
  await doc.save();
  return mapDoc(doc);
}

/**
 * Bridge paie → bases fiscales du mois :
 * - wage_base (TFP / FOPROLOS)
 * - RS01 = somme IRPP
 * - RS03 = somme CSS
 */
export async function suggestPayrollFiscalBases(userId, workspace, period) {
  assertCompanyWorkspace(workspace, ContribError, "Paie fiscale");
  period = assertPeriod(period, ContribError);
  const [year, month] = period.split("-").map(Number);

  const { getPayrollPeriod, serializePayrollPeriod } = await import(
    "../services/payroll-period.js"
  );
  const payrollPeriod = await getPayrollPeriod(workspace._id, year, month);
  const periodStatus = payrollPeriod?.status || "open";

  const employees = await WorkspaceEmployee.find({
    user_id: userId,
    workspace_id: workspace._id,
    status: { $nin: ["archived", "left"] },
  }).lean();

  let totalIrpp = new Decimal(0);
  let totalCss = new Decimal(0);
  let totalGross = new Decimal(0);
  let totalEmployerCnss = new Decimal(0);
  let totalAccident = new Decimal(0);
  const lines = [];

  for (const employee of employees) {
    try {
      const payroll = await buildEmployeePayrollResponse(employee, year, month, {
        includePending: false,
      });
      const irpp = new Decimal(String(payroll?.statutory?.irppMonthly ?? 0));
      const css = new Decimal(String(payroll?.statutory?.cssMonthly ?? 0));
      const gross = new Decimal(String(payroll?.gross ?? 0));
      const employerCnss = new Decimal(String(payroll?.statutory?.employerCnss ?? 0));
      const accident = new Decimal(String(payroll?.statutory?.accidentInsurance ?? 0));
      if (irpp.gt(0) || css.gt(0) || gross.gt(0)) {
        totalIrpp = totalIrpp.plus(irpp);
        totalCss = totalCss.plus(css);
        totalGross = totalGross.plus(gross);
        totalEmployerCnss = totalEmployerCnss.plus(employerCnss);
        totalAccident = totalAccident.plus(accident);
        lines.push({
          employee_id: String(employee._id),
          name: `${employee.first_name || ""} ${employee.last_name || ""}`.trim(),
          gross: gross.toFixed(3),
          irpp: irpp.toFixed(3),
          css: css.toFixed(3),
        });
      }
    } catch {
      // skip employees without payroll data
    }
  }

  const suggestedRs01 = totalIrpp.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3);
  const suggestedRs03 = totalCss.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3);
  const wageBase = totalGross.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3);
  const activeHeadcount = await WorkspaceEmployee.countDocuments({
    user_id: userId,
    workspace_id: workspace._id,
    status: "active",
  });

  return {
    period,
    payroll_validation_status: periodStatus,
    payroll_period: serializePayrollPeriod(payrollPeriod) || {
      id: null,
      workspaceId: String(workspace._id),
      year,
      month,
      status: "open",
      openedAt: null,
      closedAt: null,
      lockedAt: null,
    },
    wage_base: wageBase,
    masse_salariale_brute: wageBase,
    total_irpp: suggestedRs01,
    total_css: suggestedRs03,
    total_employer_cnss: totalEmployerCnss.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3),
    total_accident_insurance: totalAccident
      .toDecimalPlaces(3, Decimal.ROUND_HALF_UP)
      .toFixed(3),
    employee_count: activeHeadcount,
    employees_with_payroll: lines.length,
    tfp_applicable: Boolean(workspace.tfp_applicable),
    tfp_activity_category: workspace.tfp_activity_category || null,
    foprolos_applicable: Boolean(workspace.foprolos_applicable),
    cnss_employer_number: workspace.cnss_employer_number || null,
    rs01: {
      code: "RS01",
      suggested_tax: suggestedRs01,
    },
    rs03: {
      code: "RS03",
      suggested_tax: suggestedRs03,
    },
    /** Compat endpoint historique suggest-rs01 */
    code: "RS01",
    suggested_tax: suggestedRs01,
    lines,
    note:
      "Bases issues de la paie approuvée du mois (hors pending_review). Vérifiez avant déclaration.",
  };
}

/** @deprecated alias — utiliser suggestPayrollFiscalBases */
export async function suggestRs01FromPayroll(userId, workspace, period) {
  return suggestPayrollFiscalBases(userId, workspace, period);
}
