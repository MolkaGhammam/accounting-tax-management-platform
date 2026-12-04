import { WorkAiAttachment, WorkAiEvent, WorkAiSession } from "../../models/index.js";

const HISTORY_LIMIT = 8;
const HISTORY_BODY_LIMIT = 1200;
const ARCHIVE_RETENTION_DAYS = 30;

function memoryError(message, { status = 500, code = "WORK_MEMORY_ERROR" } = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function asId(value) {
  return value?.toString?.() ?? String(value || "");
}

function sessionTitle(message, locale) {
  const clean = String(message || "")
    .replace(/\s+/g, " ")
    .trim();
  const fallback = locale === "fr" ? "Nouveau travail" : "عمل جديد";
  if (!clean) return fallback;
  return clean.length > 80 ? `${clean.slice(0, 77)}...` : clean;
}

function sessionSummary(answer) {
  const clean = String(answer || "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > 180 ? `${clean.slice(0, 177)}...` : clean;
}

function publicSession(session) {
  const value = session?.toObject ? session.toObject() : session;
  if (!value) return null;
  return {
    id: asId(value._id || value.id),
    workspaceId: value.workspace_id ? asId(value.workspace_id) : null,
    locale: value.locale,
    mode: value.mode,
    contextSource: value.context_source,
    facts: value.facts || "",
    sources: (value.sources || []).map((source) => ({ type: source.type, id: asId(source.id) })),
    title: value.title,
    summary: value.summary || "",
    status: value.status,
    messageCount: value.message_count || 0,
    lastMessageAt: value.last_message_at,
    archivedAt: value.archived_at || null,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
  };
}

function publicEvent(event) {
  const value = event?.toObject ? event.toObject() : event;
  return {
    id: asId(value._id || value.id),
    sessionId: asId(value.session_id),
    type: value.type,
    role: value.role,
    body: value.body || "",
    requestId: value.request_id || null,
    payload: value.payload ?? null,
    createdAt: value.created_at,
  };
}

function sessionSettings(request) {
  return {
    workspace_id: request.workspaceId || null,
    locale: request.locale,
    mode: request.mode,
    context_source: request.contextSource,
    facts: request.facts,
    sources: request.sources,
  };
}

export function createMongooseWorkMemoryStore({
  SessionModel = WorkAiSession,
  EventModel = WorkAiEvent,
  AttachmentModel = WorkAiAttachment,
  now = () => new Date(),
} = {}) {
  async function findOwnedSession({ userId, sessionId, includeArchived = true }) {
    const filter = { _id: sessionId, user_id: userId };
    if (!includeArchived) filter.status = "active";
    return SessionModel.findOne(filter);
  }

  async function requireOwnedSession(input) {
    const session = await findOwnedSession(input);
    if (!session) {
      throw memoryError("Work AI session not found or not accessible.", {
        status: 404,
        code: "WORK_SESSION_NOT_FOUND",
      });
    }
    return session;
  }

  const store = {
    async createSession({ userId, request, title }) {
      const session = await SessionModel.create({
        user_id: userId,
        ...sessionSettings(request),
        title: String(title || sessionTitle(request.message, request.locale)).slice(0, 160),
        summary: "",
        status: "active",
        last_message_at: now(),
      });
      return publicSession(session);
    },

    async listSessions({ userId, workspaceId = null, includeArchived = false, limit = 30 }) {
      const filter = { user_id: userId };
      if (!includeArchived) filter.status = "active";
      if (workspaceId) filter.workspace_id = workspaceId;
      const sessions = await SessionModel.find(filter)
        .sort({ last_message_at: -1, _id: -1 })
        .limit(Math.min(Math.max(Number(limit) || 30, 1), 100))
        .lean();
      return sessions.map(publicSession);
    },

    async readSession({ userId, sessionId }) {
      const session = await requireOwnedSession({ userId, sessionId });
      const events = await EventModel.find({ session_id: sessionId, user_id: userId })
        .sort({ created_at: 1, _id: 1 })
        .limit(500)
        .lean();
      return { session: publicSession(session), events: events.map(publicEvent) };
    },

    async updateSession({ userId, sessionId, changes }) {
      const session = await requireOwnedSession({ userId, sessionId });
      if (changes.title !== undefined) session.title = changes.title;
      if (changes.mode !== undefined) session.mode = changes.mode;
      if (changes.contextSource !== undefined) session.context_source = changes.contextSource;
      if (changes.facts !== undefined) session.facts = changes.facts;
      if (changes.sources !== undefined) session.sources = changes.sources;
      if (changes.status === "active") {
        session.status = "active";
        session.archived_at = null;
        session.delete_after = null;
        await EventModel.updateMany(
          { session_id: session._id, user_id: userId },
          { $set: { delete_after: null } },
        );
        await AttachmentModel.updateMany(
          { session_id: session._id, user_id: userId },
          { $set: { delete_after: null } },
        );
      }
      await session.save();
      return publicSession(session);
    },

    async archiveSession({ userId, sessionId }) {
      const session = await requireOwnedSession({ userId, sessionId });
      const archivedAt = now();
      session.status = "archived";
      session.archived_at = archivedAt;
      session.delete_after = new Date(
        archivedAt.getTime() + ARCHIVE_RETENTION_DAYS * 24 * 60 * 60 * 1000,
      );
      await EventModel.updateMany(
        { session_id: session._id, user_id: userId },
        { $set: { delete_after: session.delete_after } },
      );
      await AttachmentModel.updateMany(
        { session_id: session._id, user_id: userId },
        { $set: { delete_after: session.delete_after } },
      );
      await session.save();
      return publicSession(session);
    },

    async startTurn({ userId, request }) {
      let session;
      if (request.sessionId) {
        session = await requireOwnedSession({ userId, sessionId: request.sessionId });
        if (session.status !== "active") {
          throw memoryError("Archived Work AI sessions must be restored before use.", {
            status: 409,
            code: "WORK_SESSION_ARCHIVED",
          });
        }
        const sessionWorkspaceId = session.workspace_id ? asId(session.workspace_id) : null;
        if (request.workspaceId && request.workspaceId !== sessionWorkspaceId) {
          throw memoryError("The request workspace does not match the Work AI session.", {
            status: 409,
            code: "WORK_SESSION_WORKSPACE_MISMATCH",
          });
        }
        request.workspaceId = sessionWorkspaceId || undefined;
      } else {
        const created = await store.createSession({ userId, request });
        session = await requireOwnedSession({ userId, sessionId: created.id });
      }

      const historyEvents = await EventModel.find({
        session_id: session._id,
        user_id: userId,
        type: { $in: ["user_message", "assistant_message"] },
      })
        .sort({ created_at: -1, _id: -1 })
        .limit(HISTORY_LIMIT)
        .lean();
      const history = historyEvents.reverse().map((event) => ({
        role: event.role,
        body: String(event.body || "")
          .trim()
          .slice(0, HISTORY_BODY_LIMIT),
      }));

      await EventModel.create({
        session_id: session._id,
        user_id: userId,
        workspace_id: session.workspace_id || null,
        type: "user_message",
        role: "user",
        body: request.message,
        request_id: request.requestId,
        payload: {
          locale: request.locale,
          mode: request.mode,
          contextSource: request.contextSource,
          sources: request.sources,
        },
      });
      Object.assign(session, sessionSettings(request), { last_message_at: now() });
      session.message_count += 1;
      await session.save();
      return { sessionId: asId(session._id), history };
    },

    async finishTurn({ userId, sessionId, request, response }) {
      const session = await requireOwnedSession({ userId, sessionId });
      const events = [
        {
          session_id: session._id,
          user_id: userId,
          workspace_id: session.workspace_id || null,
          type: "assistant_message",
          role: "assistant",
          body: response.answer,
          request_id: request.requestId,
          payload: { response },
        },
        ...(response.toolResults || []).map((tool) => ({
          session_id: session._id,
          user_id: userId,
          workspace_id: session.workspace_id || null,
          type: "tool",
          role: "system",
          body: tool.tool,
          request_id: request.requestId,
          payload: tool,
        })),
        ...(response.citations || []).map((citation) => ({
          session_id: session._id,
          user_id: userId,
          workspace_id: session.workspace_id || null,
          type: "citation",
          role: "system",
          body: citation.documentTitle || citation.fileName || citation.id,
          request_id: request.requestId,
          payload: citation,
        })),
        ...(response.nextSteps || []).map((action) => ({
          session_id: session._id,
          user_id: userId,
          workspace_id: session.workspace_id || null,
          type: "action",
          role: "system",
          body: action.label,
          request_id: request.requestId,
          payload: action,
        })),
      ];
      await EventModel.insertMany(events);
      session.summary = sessionSummary(response.answer);
      session.last_message_at = now();
      session.message_count += 1;
      await session.save();
      return publicSession(session);
    },

    async failTurn({ userId, sessionId, request, error }) {
      if (!sessionId) return;
      const session = await findOwnedSession({ userId, sessionId });
      if (!session) return;
      await EventModel.create({
        session_id: session._id,
        user_id: userId,
        workspace_id: session.workspace_id || null,
        type: "error",
        role: "system",
        body: String(error?.message || "Work assistant unavailable.").slice(0, 1000),
        request_id: request?.requestId || null,
        payload: { code: error?.code || "WORK_AI_ERROR" },
      });
    },
  };

  return store;
}

export const workMemoryPolicy = Object.freeze({
  historyLimit: HISTORY_LIMIT,
  historyBodyLimit: HISTORY_BODY_LIMIT,
  archiveRetentionDays: ARCHIVE_RETENTION_DAYS,
});
