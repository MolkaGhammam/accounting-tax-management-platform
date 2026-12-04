import test from "node:test";
import assert from "node:assert/strict";
import { buildPersistedPayrollPeriodSnapshot } from "../../src/services/payroll-period-snapshot.js";

function payslip({ id, employeeId, fiscalValues, stale = false }) {
  return {
    _id: id,
    employee_id: employeeId,
    status: "final",
    document_type: "fiche de paie",
    period_year: 2026,
    period_month: 10,
    notes: JSON.stringify({
      generated: true,
      needsRecalculation: stale,
      issuedAt: "2026-10-31T10:00:00.000Z",
      period: { year: 2026, month: 10 },
      fiscalValues,
    }),
  };
}

test("locked payroll snapshot aggregates persisted payslip values without recalculating", () => {
  const snapshot = buildPersistedPayrollPeriodSnapshot({
    year: 2026,
    month: 10,
    frozenAt: "2026-11-01T09:00:00.000Z",
    employees: [{ _id: "employee-1", status: "active" }, { _id: "employee-2", status: "active" }],
    documents: [
      payslip({
        id: "slip-1",
        employeeId: "employee-1",
        fiscalValues: {
          gross: "1000.125",
          irpp: "20.100",
          css: "3.500",
          employeeCnss: "96.813",
          employerCnss: "170.721",
          accidentInsurance: "21.003",
        },
      }),
      payslip({
        id: "slip-2",
        employeeId: "employee-2",
        fiscalValues: {
          gross: "1500.250",
          irpp: "40.200",
          css: "6.750",
          employeeCnss: "145.224",
          employerCnss: "256.393",
          accidentInsurance: "31.505",
        },
      }),
    ],
  });

  assert.equal(snapshot.is_confirmed, true);
  assert.equal(snapshot.employee_count, 2);
  assert.equal(snapshot.employees_with_payroll, 2);
  assert.equal(snapshot.gross_payroll, "2500.375");
  assert.equal(snapshot.irpp, "60.300");
  assert.equal(snapshot.css, "10.250");
  assert.equal(snapshot.employer_cnss, "427.114");
  assert.equal(snapshot.anomalies.length, 0);
});

test("incomplete locked payroll snapshot blocks use instead of converting missing data to zero", () => {
  const snapshot = buildPersistedPayrollPeriodSnapshot({
    year: 2026,
    month: 10,
    employees: [{ _id: "employee-1", status: "active" }],
    documents: [
      payslip({
        id: "legacy-slip",
        employeeId: "employee-1",
        fiscalValues: {
          gross: "1000.000",
          irpp: "20.000",
          css: "3.000",
          employeeCnss: "96.800",
          employerCnss: "170.700",
        },
      }),
    ],
  });

  assert.equal(snapshot.is_confirmed, false);
  assert.equal(snapshot.gross_payroll, null);
  assert.equal(snapshot.irpp, null);
  assert.equal(snapshot.anomalies[0].code, "PAYROLL_FISCAL_VALUES_MISSING");
  assert.deepEqual(snapshot.anomalies[0].details.missing_fields, ["accidentInsurance"]);
});
