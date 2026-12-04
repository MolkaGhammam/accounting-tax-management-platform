import { buildWorkContext, createMongooseContextLoaders } from "./context/context-builder.js";
import { assessWorkRequestReadiness } from "./context/request-readiness.js";
import { routeWorkIntent } from "./intent/intent-router.js";
import { createGeminiWorkProvider } from "./providers/gemini-provider.js";
import { createGeminiLegalQueryResolver } from "./providers/gemini-legal-query-resolver.js";
import { buildWorkPrompt } from "./prompts/work-prompt-builder.js";
import { retrieveLegalContext } from "./retrieval/legal-retrieval.js";
import {
  createDefaultToolRegistry,
  extractPayrollInputFromText,
  mergePayrollInputs,
} from "./tools/payroll.tool.js";
import { resolveWageTablePayroll } from "./tools/wage-table-resolver.js";
import { verifyWorkResponse } from "./verifier/response-verifier.js";

const RETRIEVAL_INTENTS = new Set([
  "legal_question",
  "draft",
  "review",
  "research",
  "case_analysis",
]);
const VERIFIED_SOURCE_REQUIRED = new Set(["legal_question", "research", "case_analysis"]);
const MEMORY_ONLY_INTENTS = new Set(["context_recall", "context_update"]);

function orchestrationError(message, { status = 500, code = "WORK_ORCHESTRATION_ERROR" } = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function emptyRetrieval() {
  return {
    schemaVersion: "legal-retrieval.v1",
    query: { articleNumber: null, terms: [], normalizedQuestion: "" },
    citations: [],
    warnings: [],
    diagnostics: {
      selectedSourceCount: 0,
      documentsFound: 0,
      documentsInScope: 0,
      articlesMatched: 0,
      candidatesCollected: 0,
      citationsReturned: 0,
    },
    coverage: null,
  };
}

function withRequiredInputs(modelOutput, requiredInputs) {
  if (!requiredInputs.length) return modelOutput;
  const missingInputs = new Map(
    [...(modelOutput.missingInputs || []), ...requiredInputs].map((input) => [input.field, input]),
  );
  return { ...modelOutput, missingInputs: [...missingInputs.values()] };
}

function shortCircuitModelOutput(request, type) {
  const isFrench = request.locale === "fr";
  if (type === "context_update_ack") {
    return {
      answer: isFrench
        ? "Les informations fournies ont été enregistrées dans le contexte de cette conversation."
        : "تم حفظ المعطيات التي قدمتها ضمن سياق هذه المحادثة.",
      citationIds: [],
      missingInputs: [],
      warnings: [],
      nextSteps: [],
    };
  }
  if (type === "missing_review_material") {
    return {
      answer: isFrench
        ? "Le texte du document à réviser est manquant."
        : "نص الوثيقة المطلوب مراجعتها غير متوفر.",
      citationIds: [],
      missingInputs: [
        {
          field: "documentText",
          label: isFrench ? "Texte du document" : "نص الوثيقة",
          reason: isFrench
            ? "Joignez le fichier à réviser ou collez son texte dans votre message."
            : "أرفق الملف المطلوب مراجعته أو ألصق نصه داخل الرسالة.",
        },
      ],
      warnings: [],
      nextSteps: [
        {
          type: "provide_inputs",
          label: isFrench ? "Fournir le document" : "توفير الوثيقة",
        },
      ],
    };
  }
  return {
    answer:
      type === "missing_tool_input"
        ? isFrench
          ? "Les informations requises pour le calcul sont incomplètes."
          : "المعطيات الضرورية لإجراء الحساب غير مكتملة."
        : isFrench
          ? "Aucune source juridique vérifiable n'a été trouvée."
          : "لم يتم العثور على مصدر قانوني قابل للتحقق.",
    citationIds: [],
    missingInputs: [],
    warnings: [],
    nextSteps: [],
  };
}

function hasPastedReviewMaterial(request) {
  const facts = String(request.facts || "").trim();
  if (facts.length >= 80) return true;

  const message = String(request.message || "").trim();
  const withoutInstruction = message
    .replace(
      /^(?:راجع|مراجعة|حلل|دقق|تحقق|صحح|révise|réviser|analyse|analyser|vérifie|review)(?:\s+)[^\n:؛]{0,160}(?:[:؛]\s*|\n+)/iu,
      "",
    )
    .trim();
  return (
    withoutInstruction.length >= 200 ||
    (withoutInstruction.length >= 120 && /\n/.test(withoutInstruction))
  );
}

function hasReviewMaterial(request) {
  const hasParsedAttachment = (request.fileContext?.citations || []).some(
    (citation) => citation.type === "file" && String(citation.excerpt || "").trim(),
  );
  return hasParsedAttachment || hasPastedReviewMaterial(request);
}

export function createWorkOrchestrator({
  contextLoaders = createMongooseContextLoaders(),
  buildContext = buildWorkContext,
  retrieve = retrieveLegalContext,
  legalRepository,
  legalQueryResolver = createGeminiLegalQueryResolver(),
  toolRegistry = createDefaultToolRegistry(),
  provider = createGeminiWorkProvider(),
  buildPrompt = buildWorkPrompt,
  verify = verifyWorkResponse,
  routeIntent = routeWorkIntent,
  resolveWagePayroll = resolveWageTablePayroll,
  logger = console,
} = {}) {
  return {
    async execute({ request, userId }) {
      const startedAt = Date.now();
      const intentResult = routeIntent(request);
      const complete = (response) => {
        logger?.info?.({
          event: "work_ai_completed",
          requestId: request.requestId,
          intent: intentResult.intent,
          status: response.status,
          citationCount: response.citations.length,
          tools: response.toolResults.map((result) => result.tool),
          durationMs: Date.now() - startedAt,
        });
        return response;
      };
      let workspace = null;
      if (request.workspaceId) {
        workspace = await contextLoaders.findOwnedWorkspace({
          userId,
          workspaceId: request.workspaceId,
        });
        if (!workspace) {
          throw orchestrationError("Workspace not found or not accessible.", {
            status: 404,
            code: "WORKSPACE_NOT_FOUND",
          });
        }
      }

      const context = await buildContext(
        {
          userId,
          workspace,
          intent: intentResult.intent,
          quickFacts: request.facts,
          history: request.history,
          attachments: request.fileContext?.attachments || [],
        },
        { loaders: contextLoaders },
      );
      const requiredInputs = assessWorkRequestReadiness({
        request,
        intent: intentResult.intent,
        context,
      });

      if (intentResult.intent === "context_update") {
        return complete(
          verify({
            request,
            intentResult,
            retrieval: emptyRetrieval(),
            toolResults: [],
            modelOutput: shortCircuitModelOutput(request, "context_update_ack"),
            orchestrationWarnings: [...context.warnings, ...(request.fileContext?.warnings || [])],
          }),
        );
      }

      const needsRetrieval =
        !MEMORY_ONLY_INTENTS.has(intentResult.intent) &&
        (RETRIEVAL_INTENTS.has(intentResult.intent) || request.sources.length > 0);
      const retrieval = needsRetrieval
        ? await retrieve(
            {
              question: request.message,
              locale: request.locale,
              intent: intentResult.intent,
              contextSource: request.contextSource,
              sources: request.sources,
              workspaceSector: context.workspace?.legalContext?.sector || null,
              workspaceCollectiveAgreement:
                context.workspace?.legalContext?.collectiveAgreement || null,
            },
            {
              ...(legalRepository ? { repository: legalRepository } : {}),
              queryResolver: legalQueryResolver,
            },
          )
        : emptyRetrieval();
      if (needsRetrieval) {
        logger?.info?.({
          event: "work_ai_retrieval",
          requestId: request.requestId,
          intent: intentResult.intent,
          ...(retrieval.diagnostics || {}),
          warningCodes: [
            ...new Set((retrieval.warnings || []).map((warning) => warning.split(":", 1)[0])),
          ],
        });
      }

      const toolResults = [];
      if (intentResult.intent === "calculation") {
        const historyFacts = context.history
          .filter((item) => item.role === "user")
          .map((item) => item.body)
          .join("\n");
        const historicalInput = extractPayrollInputFromText(historyFacts);
        const currentInput = extractPayrollInputFromText(`${request.facts}\n${request.message}`);
        const payrollInput = mergePayrollInputs(historicalInput, currentInput, request.toolInput);
        const wageResult = await resolveWagePayroll({ request, context, payrollInput });
        toolResults.push(
          wageResult ||
            (await toolRegistry.execute("payroll.calculate", payrollInput, {
              locale: request.locale,
              userId,
              workspaceId: request.workspaceId || null,
            })),
        );
      }

      const missingToolInputs = toolResults.some(
        (result) => !result.success && result.missingInputs?.length,
      );
      const missingVerifiedSources =
        VERIFIED_SOURCE_REQUIRED.has(intentResult.intent) && !retrieval.citations.length;
      const missingReviewMaterial = intentResult.intent === "review" && !hasReviewMaterial(request);

      if (missingToolInputs || missingVerifiedSources || missingReviewMaterial) {
        return complete(
          verify({
            request,
            intentResult,
            retrieval,
            toolResults,
            modelOutput: withRequiredInputs(
              shortCircuitModelOutput(
                request,
                missingToolInputs
                  ? "missing_tool_input"
                  : missingVerifiedSources
                    ? "missing_legal_source"
                    : "missing_review_material",
              ),
              requiredInputs,
            ),
            orchestrationWarnings: [...context.warnings, ...(request.fileContext?.warnings || [])],
          }),
        );
      }

      const promptResult = buildPrompt({
        request,
        intentResult,
        context,
        retrieval,
        toolResults,
        requiredInputs,
      });
      const providerOutput = await provider.generate({
        prompt: promptResult.prompt,
        requestId: request.requestId,
        intent: intentResult.intent,
      });
      const modelOutput = withRequiredInputs(providerOutput, requiredInputs);

      return complete(
        verify({
          request,
          intentResult,
          retrieval,
          toolResults,
          modelOutput,
          orchestrationWarnings: [
            ...context.warnings,
            ...(request.fileContext?.warnings || []),
            ...promptResult.warnings,
          ],
        }),
      );
    },
  };
}
