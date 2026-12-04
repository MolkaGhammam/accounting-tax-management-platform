import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeWorkRequest,
  WorkRequestValidationError,
} from "../../src/ai/gateway/work-request.schema.js";

const VALID_ID = "64f000000000000000000001";

test("normalizes a valid Arabic Work request", () => {
  const request = normalizeWorkRequest(
    {
      locale: "ar",
      mode: "question",
      contextSource: "labor-code",
      message: "  ما هو أجل الإعلام بالطرد؟  ",
      workspaceId: VALID_ID,
      sources: [{ type: "document", id: VALID_ID }],
      history: [{ role: "user", body: "سؤال سابق" }],
    },
    { requestId: "req-test" },
  );

  assert.equal(request.requestId, "req-test");
  assert.equal(request.message, "ما هو أجل الإعلام بالطرد؟");
  assert.equal(request.locale, "ar");
  assert.equal(request.sources.length, 1);
});

test("applies safe defaults to a minimal French request", () => {
  const request = normalizeWorkRequest({ locale: "fr", message: "Question juridique" });
  assert.equal(request.mode, "question");
  assert.equal(request.contextSource, "auto");
  assert.deepEqual(request.sources, []);
  assert.deepEqual(request.history, []);
});

test("accepts a MongoDB Work session id", () => {
  const request = normalizeWorkRequest({
    message: "Question",
    sessionId: VALID_ID,
    attachmentIds: [VALID_ID],
  });
  assert.equal(request.sessionId, VALID_ID);
  assert.deepEqual(request.attachmentIds, [VALID_ID]);
});

test("accepts the bounded multi-turn history emitted by the Work UI", () => {
  const request = normalizeWorkRequest({
    locale: "ar",
    message: "ما هي القواعد المتعلقة بإنهاء عقد الشغل؟",
    history: Array.from({ length: 8 }, (_, index) => ({
      role: index % 2 === 0 ? "user" : "assistant",
      body: "ن".repeat(1200),
    })),
  });

  assert.equal(request.history.length, 8);
  assert.ok(request.history.every((item) => item.body.length === 1200));
});

test("rejects empty messages and unknown fields", () => {
  assert.throws(
    () => normalizeWorkRequest({ message: " ", unexpected: true }),
    WorkRequestValidationError,
  );
});

test("rejects invalid workspace and excessively large history payloads", () => {
  assert.throws(
    () =>
      normalizeWorkRequest({
        message: "test",
        workspaceId: "not-an-id",
        history: Array.from({ length: 31 }, () => ({ role: "user", body: "x" })),
      }),
    WorkRequestValidationError,
  );
});
