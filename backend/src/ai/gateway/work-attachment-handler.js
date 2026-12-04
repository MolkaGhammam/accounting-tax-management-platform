import { z } from "zod";
import { failure, success } from "../../utils.js";
import { WORK_FILE_MAX_BYTES, WORK_FILE_TYPES } from "../files/work-file-parser.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid MongoDB ObjectId");
const uploadSchema = z
  .object({
    fileName: z.string().trim().min(1).max(240),
    mimeType: z.enum(Object.keys(WORK_FILE_TYPES)),
    fileDataBase64: z
      .string()
      .min(1)
      .max(Math.ceil((WORK_FILE_MAX_BYTES * 4) / 3) + 16),
  })
  .strict();

function validationError(issues) {
  const error = new Error("Invalid Work AI attachment request.");
  error.status = 400;
  error.code = "INVALID_WORK_ATTACHMENT_REQUEST";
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

function decodeBase64(value) {
  const clean = String(value || "").replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length % 4 !== 0) {
    throw validationError([{ path: ["fileDataBase64"], message: "Invalid base64 data." }]);
  }
  const buffer = Buffer.from(clean, "base64");
  if (!buffer.length || buffer.length > WORK_FILE_MAX_BYTES) {
    const error = new Error("The file exceeds the 5 MB limit.");
    error.status = 413;
    error.code = "FILE_TOO_LARGE";
    throw error;
  }
  return buffer;
}

function sendError(res, error) {
  return res
    .status(error.status || 500)
    .json(
      failure(
        error.code || "WORK_ATTACHMENT_ERROR",
        error.message || "Work attachment unavailable.",
        error.details || null,
      ),
    );
}

export function createWorkAttachmentHandlers(attachmentStore) {
  if (!attachmentStore) throw new TypeError("A Work AI attachment store is required.");
  return {
    upload: async (req, res) => {
      try {
        const input = parse(uploadSchema, req.body || {});
        const attachment = await attachmentStore.upload({
          userId: req.user._id,
          sessionId: parse(objectIdSchema, req.params.sessionId),
          fileName: input.fileName,
          mimeType: input.mimeType,
          buffer: decodeBase64(input.fileDataBase64),
        });
        return res.status(201).json(success(attachment));
      } catch (error) {
        return sendError(res, error);
      }
    },

    list: async (req, res) => {
      try {
        const attachments = await attachmentStore.list({
          userId: req.user._id,
          sessionId: parse(objectIdSchema, req.params.sessionId),
        });
        return res.json(success(attachments));
      } catch (error) {
        return sendError(res, error);
      }
    },

    read: async (req, res) => {
      try {
        const attachment = await attachmentStore.read({
          userId: req.user._id,
          sessionId: parse(objectIdSchema, req.params.sessionId),
          attachmentId: parse(objectIdSchema, req.params.attachmentId),
        });
        return res.json(success(attachment));
      } catch (error) {
        return sendError(res, error);
      }
    },

    remove: async (req, res) => {
      try {
        const result = await attachmentStore.remove({
          userId: req.user._id,
          sessionId: parse(objectIdSchema, req.params.sessionId),
          attachmentId: parse(objectIdSchema, req.params.attachmentId),
        });
        return res.json(success(result));
      } catch (error) {
        return sendError(res, error);
      }
    },
  };
}
