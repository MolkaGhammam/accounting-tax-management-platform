import { failure, success } from "../../utils.js";
import { normalizeWorkRequest } from "./work-request.schema.js";

export function createWorkAssistantHandler(
  orchestrator,
  { memoryStore = null, attachmentStore = null } = {},
) {
  if (!orchestrator?.execute) throw new TypeError("A Work orchestrator is required.");

  return async function workAssistantHandler(req, res) {
    let request = null;
    let sessionId = null;
    try {
      request = normalizeWorkRequest(req.body);
      if (memoryStore) {
        const turn = await memoryStore.startTurn({ userId: req.user._id, request });
        sessionId = turn.sessionId;
        request.sessionId = sessionId;
        request.history = turn.history;
      }
      if (request.attachmentIds.length) {
        if (!attachmentStore || !sessionId) {
          const error = new Error("Work AI attachments require a server session.");
          error.status = 409;
          error.code = "WORK_ATTACHMENT_SESSION_REQUIRED";
          throw error;
        }
        request.fileContext = await attachmentStore.loadContext({
          userId: req.user._id,
          sessionId,
          attachmentIds: request.attachmentIds,
          question: request.message,
        });
      }
      const orchestrationResponse = await orchestrator.execute({
        request,
        userId: req.user._id,
      });
      const response = sessionId ? { ...orchestrationResponse, sessionId } : orchestrationResponse;
      if (memoryStore && sessionId) {
        await memoryStore.finishTurn({
          userId: req.user._id,
          sessionId,
          request,
          response,
        });
      }
      return res.json(success(response));
    } catch (error) {
      if (memoryStore && sessionId) {
        try {
          await memoryStore.failTurn({
            userId: req.user._id,
            sessionId,
            request,
            error,
          });
        } catch {
          // Preserve the original Work AI error even if audit persistence fails.
        }
      }
      return res
        .status(error.status || 502)
        .json(
          failure(
            error.code || "WORK_AI_ERROR",
            error.message || "Work assistant unavailable.",
            error.details || null,
          ),
        );
    }
  };
}
