import test from "node:test";
import assert from "node:assert/strict";
import { aggregateWorkEvaluation, scoreWorkEvaluationCase } from "../../src/ai/evaluation/work-evaluator.js";

test("scores intent, status, tool use and citations deterministically", () => {
  const result = scoreWorkEvaluationCase(
    { id: "case-1", expected: { intent: "legal_question", status: "completed", tool: "payroll.calculate", citationIds: ["C1"] } },
    { intent: "legal_question", status: "completed", tools: ["payroll.calculate"], citationIds: ["C1"] },
  );
  assert.equal(result.score, 1);
  assert.equal(result.measured, 5);
});

test("detects invented citations and aggregates failed checks", () => {
  const first = scoreWorkEvaluationCase(
    { id: "case-1", expected: { intent: "legal_question", citationIds: ["C1"] } },
    { intent: "draft", citationIds: ["C1", "C9"] },
  );
  const second = scoreWorkEvaluationCase(
    { id: "case-2", expected: { intent: "review" } },
    { intent: "review", citationIds: [] },
  );
  const summary = aggregateWorkEvaluation([first, second]);
  assert.equal(first.checks.noInventedCitations, false);
  assert.equal(summary.cases, 2);
  assert.ok(summary.failed >= 2);
});
