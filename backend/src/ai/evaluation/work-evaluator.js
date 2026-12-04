function unique(values) {
  return [...new Set((values || []).filter(Boolean))];
}

export function scoreWorkEvaluationCase(testCase, actual) {
  const expected = testCase.expected || {};
  const actualCitationIds = unique(actual.citationIds || actual.citations?.map((item) => item.id));
  const expectedCitationIds = unique(expected.citationIds);
  const checks = {
    intent: expected.intent ? actual.intent === expected.intent : null,
    status: expected.status ? actual.status === expected.status : null,
    tool: expected.tool
      ? (actual.tools || actual.toolResults?.map((item) => item.tool) || []).includes(expected.tool)
      : null,
    citations: expectedCitationIds.length
      ? expectedCitationIds.every((id) => actualCitationIds.includes(id))
      : null,
    noInventedCitations:
      expected.allowExtraCitations === true
        ? null
        : actualCitationIds.every((id) => expectedCitationIds.includes(id)),
  };
  const measured = Object.values(checks).filter((value) => value !== null);
  const passed = measured.filter(Boolean).length;
  return {
    id: testCase.id,
    checks,
    passed,
    measured: measured.length,
    score: measured.length ? passed / measured.length : 1,
  };
}

export function aggregateWorkEvaluation(results) {
  const measured = results.reduce((sum, result) => sum + result.measured, 0);
  const passed = results.reduce((sum, result) => sum + result.passed, 0);
  return {
    cases: results.length,
    measured,
    passed,
    failed: measured - passed,
    score: measured ? passed / measured : 1,
  };
}
