import { Decimal } from "decimal.js";
import {
  MonthlyVatDeclaration,
  MonthlyRsDeclaration,
  MonthlyTfpDeclaration,
  MonthlyContributionDeclaration,
} from "../models/index.js";
import { assertCompanyWorkspace, assertPeriod } from "./guards.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

class SummaryError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
    this.name = "SummaryError";
  }
}

function debtOf(result) {
  return result?.debt || "0.000";
}

function creditOf(result) {
  return result?.credit || "0.000";
}

function sumMoney(...values) {
  return values
    .reduce((acc, value) => acc.plus(new Decimal(String(value || "0").replace(",", "."))), new Decimal(0))
    .toDecimalPlaces(3, Decimal.ROUND_HALF_UP)
    .toFixed(3);
}

/**
 * Agrège TVA + RS + TFP + FOPROLOS + TCL (sans compensation inter-taxes).
 */
export async function getMonthlyDeclarationSummary(userId, workspace, period) {
  assertCompanyWorkspace(workspace, SummaryError, "La déclaration mensuelle");
  period = assertPeriod(period, SummaryError);

  const [vat, rs, tfp, contrib] = await Promise.all([
    MonthlyVatDeclaration.findOne({ user_id: userId, workspace_id: workspace._id, period }).lean(),
    MonthlyRsDeclaration.findOne({ user_id: userId, workspace_id: workspace._id, period }).lean(),
    MonthlyTfpDeclaration.findOne({ user_id: userId, workspace_id: workspace._id, period }).lean(),
    MonthlyContributionDeclaration.findOne({
      user_id: userId,
      workspace_id: workspace._id,
      period,
    }).lean(),
  ]);

  const vatDebt = debtOf(vat?.result);
  const rsDebt = debtOf(rs?.result);
  const tfpDebt = debtOf(tfp?.result);
  const foprolosDebt = debtOf(contrib?.foprolos_result);
  const tclDebt = debtOf(contrib?.tcl_result);

  return {
    period,
    company: {
      id: String(workspace._id),
      name: workspace.name,
      vat_status: workspace.vat_status,
      withholding_collector: Boolean(workspace.withholding_collector),
      tfp_applicable: Boolean(workspace.tfp_applicable),
      foprolos_applicable: Boolean(workspace.foprolos_applicable),
      tcl_method: workspace.tcl_method || null,
    },
    taxes: {
      vat: {
        status: vat?.status || "missing",
        debt: vatDebt,
        credit: creditOf(vat?.result),
        explanation: vat?.result?.explanation || null,
      },
      rs: {
        status: rs?.status || "missing",
        debt: rsDebt,
        credit: "0.000",
        explanation: rs?.result?.explanation || null,
      },
      tfp: {
        status: tfp?.status || "missing",
        debt: tfpDebt,
        credit: creditOf(tfp?.result),
        explanation: tfp?.result?.explanation || null,
      },
      foprolos: {
        status: contrib?.foprolos_result ? contrib.status : "missing",
        debt: foprolosDebt,
        credit: "0.000",
        explanation: contrib?.foprolos_result?.explanation || null,
      },
      tcl: {
        status: contrib?.tcl_result ? contrib.status : "missing",
        debt: tclDebt,
        credit: "0.000",
        explanation: contrib?.tcl_result?.explanation || null,
      },
    },
    totals: {
      total_to_pay: sumMoney(vatDebt, rsDebt, tfpDebt, foprolosDebt, tclDebt),
      note: "Somme des dettes sans compensation entre taxes (préparation déclaration mensuelle).",
    },
  };
}

/** Texte simple pour export / impression (préparation hors dépôt Jibaya). */
export function formatDeclarationExportText(summary) {
  const lines = [
    `Déclaration mensuelle — ${summary.period}`,
    `Société : ${summary.company.name}`,
    "",
    `TVA à payer      : ${summary.taxes.vat.debt}`,
    `RS à reverser    : ${summary.taxes.rs.debt}`,
    `TFP à payer      : ${summary.taxes.tfp.debt}`,
    `FOPROLOS         : ${summary.taxes.foprolos.debt}`,
    `TCL              : ${summary.taxes.tcl.debt}`,
    "",
    `TOTAL À PAYER    : ${summary.totals.total_to_pay}`,
    "",
    summary.totals.note,
    "Document préparatoire — ne constitue pas un dépôt sur jibaya.tn / TEJ.",
  ];
  return lines.join("\n");
}
