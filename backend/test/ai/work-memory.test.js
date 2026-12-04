import test from "node:test";
import assert from "node:assert/strict";
import {
  createMongooseWorkMemoryStore,
  workMemoryPolicy,
} from "../../src/ai/memory/work-memory-store.js";
import { createWorkMemoryHandlers } from "../../src/ai/gateway/work-memory-handler.js";

const USER_ID = "64f000000000000000000000";
const SESSION_ID = "64f000000000000000000010";

class FakeDocument {
  constructor(value) {
    Object.assign(this, value);
  }
  async save() {
    this.updated_at = new Date("2026-08-05T12:00:00.000Z");
    return this;
  }
  toObject() {
    return { ...this };
  }
}

class FakeQuery {
  constructor(values) {
    this.values = values;
  }
  sort(spec) {
    const direction = Object.values(spec)[0];
    this.values.sort((a, b) =>
      direction < 0
        ? new Date(b.created_at || b.last_message_at) - new Date(a.created_at || a.last_message_at)
        : new Date(a.created_at || a.last_message_at) - new Date(b.created_at || b.last_message_at),
    );
    return this;
  }
  limit(value) {
    this.values = this.values.slice(0, value);
    return this;
  }
  async lean() {
    return this.values.map((value) => ({ ...value }));
  }
}

function fakeModels() {
  const sessions = [];
  const events = [];
  let eventIndex = 1;
  const SessionModel = {
    async create(value) {
      const session = new FakeDocument({
        _id: SESSION_ID,
        message_count: 0,
        created_at: new Date("2026-08-05T10:00:00.000Z"),
        updated_at: new Date("2026-08-05T10:00:00.000Z"),
        ...value,
      });
      sessions.push(session);
      return session;
    },
    async findOne(filter) {
      return (
        sessions.find(
          (session) =>
            String(session._id) === String(filter._id) &&
            String(session.user_id) === String(filter.user_id) &&
            (!filter.status || session.status === filter.status),
        ) || null
      );
    },
    find(filter) {
      return new FakeQuery(
        sessions.filter(
          (session) =>
            String(session.user_id) === String(filter.user_id) &&
            (!filter.status || session.status === filter.status),
        ),
      );
    },
  };
  const addEvent = (value) => {
    const event = {
      _id: String(eventIndex++).padStart(24, "0"),
      created_at: new Date(`2026-08-05T10:00:${String(eventIndex).padStart(2, "0")}.000Z`),
      ...value,
    };
    events.push(event);
    return new FakeDocument(event);
  };
  const EventModel = {
    async create(value) {
      return addEvent(value);
    },
    async insertMany(values) {
      return values.map(addEvent);
    },
    async updateMany(filter, update) {
      for (const event of events) {
        if (
          String(event.session_id) === String(filter.session_id) &&
          String(event.user_id) === String(filter.user_id)
        ) {
          Object.assign(event, update.$set);
        }
      }
    },
    find(filter) {
      return new FakeQuery(
        events.filter((event) => {
          if (String(event.session_id) !== String(filter.session_id)) return false;
          if (String(event.user_id) !== String(filter.user_id)) return false;
          if (filter.type?.$in && !filter.type.$in.includes(event.type)) return false;
          return true;
        }),
      );
    },
  };
  const AttachmentModel = { updateMany: async () => undefined };
  return { SessionModel, EventModel, AttachmentModel, sessions, events };
}

function request(overrides = {}) {
  return {
    requestId: "req-1",
    locale: "ar",
    mode: "question",
    contextSource: "auto",
    facts: "",
    message: "ما هي مدة الإعلام المسبق؟",
    workspaceId: undefined,
    sources: [],
    history: [],
    ...overrides,
  };
}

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

test("memory store creates a session and persists user, assistant, tool, citation and action events", async () => {
  const models = fakeModels();
  const store = createMongooseWorkMemoryStore({
    SessionModel: models.SessionModel,
    EventModel: models.EventModel,
    AttachmentModel: models.AttachmentModel,
    now: () => new Date("2026-08-05T10:00:00.000Z"),
  });
  const firstRequest = request();
  const turn = await store.startTurn({ userId: USER_ID, request: firstRequest });
  assert.equal(turn.sessionId, SESSION_ID);
  assert.deepEqual(turn.history, []);

  await store.finishTurn({
    userId: USER_ID,
    sessionId: SESSION_ID,
    request: firstRequest,
    response: {
      answer: "الإجابة [C1]",
      toolResults: [{ tool: "payroll.calculate", success: true }],
      citations: [{ id: "C1", documentTitle: "مجلة الشغل" }],
      nextSteps: [{ type: "open_document", label: "فتح المصدر" }],
    },
  });

  assert.deepEqual(
    models.events.map((event) => event.type),
    ["user_message", "assistant_message", "tool", "citation", "action"],
  );
  assert.equal(models.sessions[0].message_count, 2);

  const secondRequest = request({ requestId: "req-2", sessionId: SESSION_ID });
  const secondTurn = await store.startTurn({ userId: USER_ID, request: secondRequest });
  assert.deepEqual(secondTurn.history, [
    { role: "user", body: "ما هي مدة الإعلام المسبق؟" },
    { role: "assistant", body: "الإجابة [C1]" },
  ]);
});

test("memory store enforces ownership and archives sessions for delayed deletion", async () => {
  const models = fakeModels();
  const now = new Date("2026-08-05T10:00:00.000Z");
  const store = createMongooseWorkMemoryStore({
    SessionModel: models.SessionModel,
    EventModel: models.EventModel,
    AttachmentModel: models.AttachmentModel,
    now: () => now,
  });
  await store.startTurn({ userId: USER_ID, request: request() });
  await assert.rejects(
    () => store.readSession({ userId: "64f000000000000000000099", sessionId: SESSION_ID }),
    (error) => error.code === "WORK_SESSION_NOT_FOUND" && error.status === 404,
  );
  const archived = await store.archiveSession({ userId: USER_ID, sessionId: SESSION_ID });
  assert.equal(archived.status, "archived");
  assert.equal(
    models.sessions[0].delete_after.getTime() - now.getTime(),
    workMemoryPolicy.archiveRetentionDays * 24 * 60 * 60 * 1000,
  );
  assert.ok(models.events.every((event) => event.delete_after instanceof Date));
});

test("session HTTP handlers pass the authenticated owner and reject invalid ids", async () => {
  const calls = [];
  const handlers = createWorkMemoryHandlers({
    listSessions: async (input) => {
      calls.push(input);
      return [];
    },
    readSession: async () => assert.fail("invalid id must not reach the store"),
  });
  const listResponse = fakeResponse();
  await handlers.list({ user: { _id: USER_ID }, query: {} }, listResponse);
  assert.equal(listResponse.body.success, true);
  assert.equal(calls[0].userId, USER_ID);

  const readResponse = fakeResponse();
  await handlers.read({ user: { _id: USER_ID }, params: { id: "bad" } }, readResponse);
  assert.equal(readResponse.statusCode, 400);
  assert.equal(readResponse.body.error.code, "INVALID_WORK_SESSION_REQUEST");
});
