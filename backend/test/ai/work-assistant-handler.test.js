import test from "node:test";
import assert from "node:assert/strict";
import { createWorkAssistantHandler } from "../../src/ai/gateway/work-assistant-handler.js";

function fakeResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("handler validates and forwards a normalized request", async () => {
  let received;
  const handler = createWorkAssistantHandler({
    execute: async (input) => {
      received = input;
      return {
        requestId: input.request.requestId,
        sessionId: null,
        intent: "draft",
        status: "completed",
        answer: "done",
        citations: [],
        toolResults: [],
        missingInputs: [],
        warnings: [],
        nextSteps: [],
      };
    },
  });
  const response = fakeResponse();
  await handler(
    { body: { locale: "fr", mode: "draft", message: "Rédige" }, user: { _id: "user-1" } },
    response,
  );
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.success, true);
  assert.equal(received.userId, "user-1");
  assert.equal(received.request.message, "Rédige");
});

test("handler returns stable validation errors", async () => {
  const handler = createWorkAssistantHandler({ execute: async () => assert.fail("not called") });
  const response = fakeResponse();
  await handler({ body: { message: "", unknown: true }, user: { _id: "user-1" } }, response);
  assert.equal(response.statusCode, 400);
  assert.equal(response.body.success, false);
  assert.equal(response.body.error.code, "INVALID_WORK_REQUEST");
  assert.ok(Array.isArray(response.body.error.details));
});

test("handler maps orchestration errors without exposing a stack", async () => {
  const error = Object.assign(new Error("Workspace not found or not accessible."), {
    status: 404,
    code: "WORKSPACE_NOT_FOUND",
  });
  const handler = createWorkAssistantHandler({ execute: async () => Promise.reject(error) });
  const response = fakeResponse();
  await handler({ body: { message: "test" }, user: { _id: "user-1" } }, response);
  assert.equal(response.statusCode, 404);
  assert.equal(response.body.error.code, "WORKSPACE_NOT_FOUND");
  assert.equal("stack" in response.body.error, false);
});

test("handler replaces browser history with server memory and persists the verified response", async () => {
  let received;
  let finished;
  const sessionId = "64f000000000000000000010";
  const handler = createWorkAssistantHandler(
    {
      execute: async (input) => {
        received = input;
        return {
          requestId: input.request.requestId,
          sessionId,
          intent: "draft",
          status: "completed",
          answer: "done",
          citations: [],
          coverage: null,
          toolResults: [],
          missingInputs: [],
          warnings: [],
          nextSteps: [],
        };
      },
    },
    {
      memoryStore: {
        startTurn: async () => ({
          sessionId,
          history: [{ role: "assistant", body: "server history" }],
        }),
        finishTurn: async (input) => {
          finished = input;
        },
        failTurn: async () => assert.fail("not called"),
      },
    },
  );
  const response = fakeResponse();
  await handler(
    {
      body: {
        locale: "fr",
        mode: "draft",
        message: "Rédige",
        history: [{ role: "user", body: "untrusted browser history" }],
      },
      user: { _id: "user-1" },
    },
    response,
  );
  assert.deepEqual(received.request.history, [{ role: "assistant", body: "server history" }]);
  assert.equal(response.body.data.sessionId, sessionId);
  assert.equal(finished.response.answer, "done");
});

test("handler loads only session-owned attachment context before orchestration", async () => {
  let received;
  const sessionId = "64f000000000000000000010";
  const attachmentId = "64f000000000000000000011";
  const handler = createWorkAssistantHandler(
    {
      execute: async (input) => {
        received = input;
        return {
          requestId: input.request.requestId,
          sessionId,
          intent: "review",
          status: "completed",
          answer: "reviewed [F1]",
          citations: [],
          coverage: null,
          toolResults: [],
          missingInputs: [],
          warnings: [],
          nextSteps: [],
        };
      },
    },
    {
      memoryStore: {
        startTurn: async () => ({ sessionId, history: [] }),
        finishTurn: async () => undefined,
        failTurn: async () => undefined,
      },
      attachmentStore: {
        loadContext: async (input) => ({
          attachments: [{ citationId: "F1", text: "contract text" }],
          citations: [
            {
              id: "F1",
              type: "file",
              attachmentId,
              fileName: "contract.pdf",
              mimeType: "application/pdf",
              locator: { kind: "page", pageNumber: 1 },
              excerpt: "contract text",
              score: 1,
            },
          ],
          warnings: [],
          input,
        }),
      },
    },
  );
  await handler(
    {
      body: { mode: "review", message: "review", attachmentIds: [attachmentId] },
      user: { _id: "user-1" },
    },
    fakeResponse(),
  );
  assert.equal(received.request.fileContext.citations[0].id, "F1");
  assert.deepEqual(received.request.fileContext.input.attachmentIds, [attachmentId]);
});
