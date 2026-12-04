import { z } from "zod";
import { WORK_INTENTS } from "../intent/intent-router.js";

export const missingInputSchema = z
  .object({
    field: z.string().min(1).max(120),
    label: z.string().min(1).max(240),
    reason: z.string().min(1).max(500),
  })
  .strict();

export const nextStepSchema = z
  .object({
    type: z.enum(["provide_inputs", "review_sources", "generate_payslip", "open_document"]),
    label: z.string().min(1).max(240),
    payload: z.record(z.unknown()).optional(),
  })
  .strict();

export const workModelOutputSchema = z
  .object({
    answer: z.string().trim().min(1).max(48000),
    citationIds: z
      .array(z.string().regex(/^(?:C|F)\d+$/))
      .max(20)
      .default([]),
    missingInputs: z.array(missingInputSchema).max(12).default([]),
    warnings: z.array(z.string().min(1).max(500)).max(12).default([]),
    nextSteps: z.array(nextStepSchema).max(8).default([]),
  })
  .strict();

const legalCitationSchema = z
  .object({
    id: z.string().regex(/^C\d+$/),
    type: z.literal("legal").default("legal"),
    documentId: z.string().min(1),
    documentTitle: z.string().min(1),
    documentSlug: z.string().nullable().optional(),
    sectionId: z.string().nullable(),
    sectionTitle: z.string().nullable(),
    articleId: z.string().min(1),
    articleNumber: z.string(),
    excerpt: z.string(),
    score: z.number(),
  })
  .strict();

const fileCitationSchema = z
  .object({
    id: z.string().regex(/^F\d+$/),
    type: z.literal("file"),
    attachmentId: z.string().min(1),
    fileName: z.string().min(1),
    mimeType: z.string().min(1),
    locator: z.record(z.unknown()),
    excerpt: z.string(),
    score: z.number(),
  })
  .strict();

const citationSchema = z.union([legalCitationSchema, fileCitationSchema]);

const toolResultSchema = z
  .object({
    tool: z.string().min(1),
    success: z.boolean(),
    data: z.record(z.unknown()).nullable(),
    missingInputs: z.array(missingInputSchema),
    error: z.object({ code: z.string(), message: z.string() }).strict().nullable(),
  })
  .strict();

const legalCoverageSchema = z
  .object({
    mode: z.enum(["fast", "exhaustive"]),
    scope: z.enum(["automatic", "selected"]),
    documents: z.array(
      z
        .object({
          id: z.string().min(1),
          title: z.string().min(1),
          slug: z.string().nullable(),
        })
        .strict(),
    ),
    totalArticles: z.number().int().nonnegative().nullable(),
    articlesScanned: z.number().int().nonnegative().nullable(),
    matchingArticles: z.number().int().nonnegative().nullable(),
    matchesCollected: z.number().int().nonnegative().nullable(),
    eligibleArticles: z.number().int().nonnegative(),
    citationsReturned: z.number().int().nonnegative(),
    scanComplete: z.boolean(),
    matchesCollectedComplete: z.boolean(),
    answerCoverageComplete: z.boolean().nullable(),
    hardLimit: z.number().int().positive(),
  })
  .strict();

export const workResponseSchema = z
  .object({
    requestId: z.string().min(1),
    sessionId: z.string().nullable(),
    intent: z.enum(WORK_INTENTS),
    status: z.enum(["completed", "needs_input", "blocked"]),
    answer: z.string().min(1),
    citations: z.array(citationSchema),
    coverage: legalCoverageSchema.nullable().default(null),
    toolResults: z.array(toolResultSchema),
    missingInputs: z.array(missingInputSchema),
    warnings: z.array(z.string()),
    nextSteps: z.array(nextStepSchema),
  })
  .strict();

export function parseWorkModelOutput(value) {
  return workModelOutputSchema.parse(value);
}

export function parseWorkResponse(value) {
  return workResponseSchema.parse(value);
}
