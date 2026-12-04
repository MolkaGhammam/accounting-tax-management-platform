import { normalizeArabic } from "../../utils.js";
import { WorkAiAttachment, WorkAiSession } from "../../models/index.js";
import { parseWorkFile, validateWorkFile, WORK_FILE_PARSER_VERSION } from "./work-file-parser.js";
import { createGeminiOcrProvider } from "./work-ocr-provider.js";

const PARSE_TIMEOUT_MS = 20_000;
const MAX_CONTEXT_CHARS = 14_000;
const MAX_CONTEXT_CHUNKS = 16;

function attachmentError(message, { status = 500, code = "WORK_ATTACHMENT_ERROR" } = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function asId(value) {
  return value?.toString?.() ?? String(value || "");
}

function publicAttachment(attachment, { includeChunks = false } = {}) {
  const value = attachment?.toObject ? attachment.toObject() : attachment;
  const output = {
    id: asId(value._id || value.id),
    sessionId: asId(value.session_id),
    workspaceId: value.workspace_id ? asId(value.workspace_id) : null,
    fileName: value.file_name,
    mimeType: value.file_mime,
    fileSize: value.file_size,
    checksumSha256: value.checksum_sha256,
    parseStatus: value.parse_status,
    parserVersion: value.parser_version,
    textLength: value.text_length || 0,
    chunkCount: value.chunks?.length || value.chunk_count || 0,
    pageCount: value.page_count ?? null,
    paragraphCount: value.paragraph_count ?? null,
    sheetCount: value.sheet_count ?? null,
    cellCount: value.cell_count ?? null,
    warnings: value.parse_warnings || [],
    ocr: value.ocr_provider
      ? {
          provider: value.ocr_provider,
          model: value.ocr_model,
          confidence: value.ocr_confidence,
          language: value.ocr_language,
          appliedAt: value.ocr_applied_at,
        }
      : null,
    errorCode: value.error_code || null,
    errorMessage: value.error_message || null,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
  };
  if (includeChunks) output.chunks = value.chunks || [];
  return output;
}

function withTimeout(promise, milliseconds) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_resolve, reject) => {
      timer = setTimeout(
        () =>
          reject(
            attachmentError("File parsing exceeded the time limit.", {
              status: 408,
              code: "FILE_PARSE_TIMEOUT",
            }),
          ),
        milliseconds,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}

function queryTerms(question) {
  return normalizeArabic(question)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length >= 3)
    .slice(0, 24);
}

function chunkScore(chunk, terms) {
  const text = normalizeArabic(chunk.text);
  return terms.reduce((score, term) => score + (text.includes(term) ? 1 : 0), 0);
}

export function createMongooseWorkAttachmentStore({
  AttachmentModel = WorkAiAttachment,
  SessionModel = WorkAiSession,
  parseFile = parseWorkFile,
  ocrProvider = createGeminiOcrProvider(),
  parseTimeoutMs = PARSE_TIMEOUT_MS,
} = {}) {
  async function requireOwnedActiveSession({ userId, sessionId }) {
    const session = await SessionModel.findOne({
      _id: sessionId,
      user_id: userId,
      status: "active",
    });
    if (!session) {
      throw attachmentError("Work AI session not found or not accessible.", {
        status: 404,
        code: "WORK_SESSION_NOT_FOUND",
      });
    }
    return session;
  }

  return {
    async upload({ userId, sessionId, fileName, mimeType, buffer }) {
      const session = await requireOwnedActiveSession({ userId, sessionId });
      const metadata = validateWorkFile({ fileName, mimeType, buffer });
      const duplicate = await AttachmentModel.findOne({
        session_id: session._id,
        user_id: userId,
        checksum_sha256: metadata.checksumSha256,
        parse_status: { $in: ["completed", "needs_ocr"] },
      });
      if (duplicate) return publicAttachment(duplicate);

      const attachment = await AttachmentModel.create({
        session_id: session._id,
        user_id: userId,
        workspace_id: session.workspace_id || null,
        file_name: fileName,
        file_mime: mimeType,
        file_size: metadata.fileSize,
        file_data: buffer,
        checksum_sha256: metadata.checksumSha256,
        parse_status: "processing",
        parser_version: WORK_FILE_PARSER_VERSION,
      });
      try {
        let parsed = await withTimeout(parseFile({ fileName, mimeType, buffer }), parseTimeoutMs);
        if (
          parsed.status === "needs_ocr" &&
          mimeType === "application/pdf" &&
          ocrProvider?.isEnabled?.()
        ) {
          parsed = await withTimeout(
            ocrProvider.extract({ fileName, mimeType, buffer }),
            Math.max(parseTimeoutMs, 50_000),
          );
        }
        attachment.parse_status = parsed.status;
        attachment.parser_version = parsed.parserVersion;
        attachment.extracted_text = parsed.extractedText;
        attachment.text_length = parsed.extractedText.length;
        attachment.chunks = parsed.chunks;
        attachment.chunk_count = parsed.chunks.length;
        attachment.page_count = parsed.metrics.pageCount ?? null;
        attachment.paragraph_count = parsed.metrics.paragraphCount ?? null;
        attachment.sheet_count = parsed.metrics.sheetCount ?? null;
        attachment.cell_count = parsed.metrics.cellCount ?? null;
        attachment.parse_warnings = parsed.warnings || [];
        attachment.ocr_provider = parsed.ocr?.provider || null;
        attachment.ocr_model = parsed.ocr?.model || null;
        attachment.ocr_confidence = parsed.ocr?.confidence ?? null;
        attachment.ocr_language = parsed.ocr?.language || null;
        attachment.ocr_applied_at = parsed.ocr ? new Date() : null;
        attachment.error_code = parsed.status === "needs_ocr" ? "OCR_REQUIRED" : null;
        attachment.error_message =
          parsed.status === "needs_ocr"
            ? "No usable text was found. This file may require OCR."
            : null;
        await attachment.save();
        return publicAttachment(attachment);
      } catch (error) {
        attachment.parse_status = "failed";
        attachment.error_code = error.code || "FILE_PARSE_FAILED";
        attachment.error_message = String(error.message || "File parsing failed.").slice(0, 1000);
        await attachment.save();
        throw error;
      }
    },

    async list({ userId, sessionId }) {
      await requireOwnedActiveSession({ userId, sessionId });
      const attachments = await AttachmentModel.find({ session_id: sessionId, user_id: userId })
        .select("-chunks")
        .sort({ created_at: -1 })
        .limit(30)
        .lean();
      return attachments.map(publicAttachment);
    },

    async read({ userId, sessionId, attachmentId }) {
      await requireOwnedActiveSession({ userId, sessionId });
      const attachment = await AttachmentModel.findOne({
        _id: attachmentId,
        session_id: sessionId,
        user_id: userId,
      }).lean();
      if (!attachment) {
        throw attachmentError("Attachment not found or not accessible.", {
          status: 404,
          code: "WORK_ATTACHMENT_NOT_FOUND",
        });
      }
      return publicAttachment(attachment, { includeChunks: true });
    },

    async remove({ userId, sessionId, attachmentId }) {
      await requireOwnedActiveSession({ userId, sessionId });
      const result = await AttachmentModel.deleteOne({
        _id: attachmentId,
        session_id: sessionId,
        user_id: userId,
      });
      if (!result.deletedCount) {
        throw attachmentError("Attachment not found or not accessible.", {
          status: 404,
          code: "WORK_ATTACHMENT_NOT_FOUND",
        });
      }
      return { ok: true };
    },

    async loadContext({ userId, sessionId, attachmentIds, question }) {
      if (!attachmentIds?.length) return { attachments: [], citations: [], warnings: [] };
      await requireOwnedActiveSession({ userId, sessionId });
      const attachments = await AttachmentModel.find({
        _id: { $in: attachmentIds },
        session_id: sessionId,
        user_id: userId,
      }).lean();
      if (attachments.length !== new Set(attachmentIds).size) {
        throw attachmentError("One or more attachments are not accessible in this session.", {
          status: 404,
          code: "WORK_ATTACHMENT_NOT_FOUND",
        });
      }

      const warnings = [];
      const terms = queryTerms(question);
      const candidates = [];
      for (const attachment of attachments) {
        if (attachment.parse_status === "needs_ocr") {
          warnings.push(`attachment_needs_ocr:${asId(attachment._id)}`);
          continue;
        }
        if (attachment.parse_status !== "completed") {
          warnings.push(`attachment_not_ready:${asId(attachment._id)}`);
          continue;
        }
        for (const chunk of attachment.chunks || []) {
          candidates.push({ attachment, chunk, score: chunkScore(chunk, terms) });
        }
      }
      candidates.sort((a, b) => b.score - a.score || a.chunk.index - b.chunk.index);

      const selected = [];
      let usedChars = 0;
      for (const candidate of candidates) {
        if (selected.length >= MAX_CONTEXT_CHUNKS || usedChars >= MAX_CONTEXT_CHARS) break;
        const available = MAX_CONTEXT_CHARS - usedChars;
        const text = candidate.chunk.text.slice(0, available);
        if (!text) break;
        selected.push({ ...candidate, text });
        usedChars += text.length;
      }
      if (selected.length < candidates.length) warnings.push("attachment_context_truncated");

      const citations = selected.map((item, index) => ({
        id: `F${index + 1}`,
        type: "file",
        attachmentId: asId(item.attachment._id),
        fileName: item.attachment.file_name,
        mimeType: item.attachment.file_mime,
        locator: item.chunk.locator,
        excerpt: item.text.slice(0, 800),
        score: item.score,
      }));
      return {
        attachments: citations.map((citation) => ({
          citationId: citation.id,
          attachmentId: citation.attachmentId,
          fileName: citation.fileName,
          mimeType: citation.mimeType,
          locator: citation.locator,
          text: citation.excerpt,
        })),
        citations,
        warnings: [...new Set(warnings)],
      };
    },
  };
}
