import { z } from "zod";
import { failure, success } from "../../utils.js";
import { WORK_CONTEXT_SOURCES, WORK_MODES } from "./work-request.schema.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid MongoDB ObjectId");
const sourceSchema = z
  .object({
    type: z.enum(["document", "section", "article"]),
    id: objectIdSchema,
  })
  .strict();

const sessionCreateSchema = z
  .object({
    locale: z.enum(["ar", "fr"]).default("ar"),
    mode: z.enum(WORK_MODES).default("free"),
    contextSource: z.enum(WORK_CONTEXT_SOURCES).default("auto"),
    facts: z.string().trim().max(1500).default(""),
    workspaceId: objectIdSchema.optional(),
    sources: z.array(sourceSchema).max(8).default([]),
    title: z.string().trim().min(1).max(160).optional(),
  })
  .strict();

const sessionUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    mode: z.enum(WORK_MODES).optional(),
    contextSource: z.enum(WORK_CONTEXT_SOURCES).optional(),
    facts: z.string().trim().max(1500).optional(),
    sources: z.array(sourceSchema).max(8).optional(),
    status: z.literal("active").optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one change is required.");

function validationError(issues) {
  const error = new Error("Invalid Work AI session request.");
  error.status = 400;
  error.code = "INVALID_WORK_SESSION_REQUEST";
  error.details = issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
  return error;
}

function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) throw validationError(result.error.issues);
  return result.data;
}

function parseSessionId(value) {
  return parse(objectIdSchema, value);
}

function sendError(res, error) {
  return res
    .status(error.status || 500)
    .json(
      failure(
        error.code || "WORK_MEMORY_ERROR",
        error.message || "Work AI memory unavailable.",
        error.details || null,
      ),
    );
}

export function createWorkMemoryHandlers(memoryStore) {
  if (!memoryStore) throw new TypeError("A Work AI memory store is required.");

  return {
    create: async (req, res) => {
      try {
        const input = parse(sessionCreateSchema, req.body || {});
        const session = await memoryStore.createSession({
          userId: req.user._id,
          title: input.title,
          request: {
            ...input,
            message: input.title || (input.locale === "fr" ? "Nouveau travail" : "عمل جديد"),
          },
        });
        return res.status(201).json(success(session));
      } catch (error) {
        return sendError(res, error);
      }
    },

    list: async (req, res) => {
      try {
        const workspaceId = req.query.workspaceId
          ? parse(objectIdSchema, req.query.workspaceId)
          : null;
        const sessions = await memoryStore.listSessions({
          userId: req.user._id,
          workspaceId,
          includeArchived: req.query.includeArchived === "true",
          limit: Math.min(Math.max(Number(req.query.limit) || 30, 1), 100),
        });
        return res.json(success(sessions));
      } catch (error) {
        return sendError(res, error);
      }
    },

    read: async (req, res) => {
      try {
        const data = await memoryStore.readSession({
          userId: req.user._id,
          sessionId: parseSessionId(req.params.id),
        });
        return res.json(success(data));
      } catch (error) {
        return sendError(res, error);
      }
    },

    update: async (req, res) => {
      try {
        const session = await memoryStore.updateSession({
          userId: req.user._id,
          sessionId: parseSessionId(req.params.id),
          changes: parse(sessionUpdateSchema, req.body || {}),
        });
        return res.json(success(session));
      } catch (error) {
        return sendError(res, error);
      }
    },

    archive: async (req, res) => {
      try {
        const session = await memoryStore.archiveSession({
          userId: req.user._id,
          sessionId: parseSessionId(req.params.id),
        });
        return res.json(success(session));
      } catch (error) {
        return sendError(res, error);
      }
    },
  };
}
