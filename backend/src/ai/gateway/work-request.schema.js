import { randomUUID } from "node:crypto";
import { z } from "zod";

export const WORK_MODES = [
  "free",
  "question",
  "calculation",
  "case",
  "draft",
  "research",
  "review",
];

export const WORK_CONTEXT_SOURCES = [
  "auto",
  "labor-code",
  "collective-agreement",
  "social-security",
  "tax",
  "business",
];

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid MongoDB ObjectId");

const historyItemSchema = z
  .object({
    role: z.enum(["user", "assistant", "system"]),
    body: z.string().trim().min(1).max(1200),
  })
  .strict();

const sourceSchema = z
  .object({
    type: z.enum(["document", "section", "article"]),
    id: objectIdSchema,
  })
  .strict();

export const workRequestSchema = z
  .object({
    locale: z.enum(["ar", "fr"]).default("ar"),
    mode: z.enum(WORK_MODES).default("question"),
    contextSource: z.enum(WORK_CONTEXT_SOURCES).default("auto"),
    message: z.string().trim().min(1).max(2500),
    facts: z.string().trim().max(1500).default(""),
    sessionId: objectIdSchema.optional(),
    workspaceId: objectIdSchema.optional(),
    attachmentIds: z.array(objectIdSchema).max(5).default([]),
    sources: z.array(sourceSchema).max(8).default([]),
    history: z.array(historyItemSchema).max(30).default([]),
    toolInput: z.record(z.unknown()).optional(),
  })
  .strict();

export class WorkRequestValidationError extends Error {
  constructor(issues) {
    super("Invalid Work AI request.");
    this.name = "WorkRequestValidationError";
    this.status = 400;
    this.code = "INVALID_WORK_REQUEST";
    this.details = issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
  }
}

export function normalizeWorkRequest(body, { requestId = randomUUID() } = {}) {
  const parsed = workRequestSchema.safeParse(body ?? {});
  if (!parsed.success) throw new WorkRequestValidationError(parsed.error.issues);

  return {
    requestId,
    ...parsed.data,
    history: parsed.data.history.slice(-8),
    sources: parsed.data.sources.slice(0, 8),
  };
}
