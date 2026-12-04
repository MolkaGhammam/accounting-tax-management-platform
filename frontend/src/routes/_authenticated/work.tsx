import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Bot,
  BriefcaseBusiness,
  Building2,
  Calculator,
  ChevronDown,
  ClipboardList,
  FileText,
  FolderOpen,
  Gavel,
  History,
  Menu,
  MessageSquareText,
  Paperclip,
  PanelLeftClose,
  PanelLeftOpen,
  PencilLine,
  Plus,
  Scale,
  Search,
  Settings2,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/BrandMark";
import { ChatSendButton } from "@/components/work/ChatSendButton";
import { useAccess } from "@/hooks/use-access";
import { useI18n } from "@/i18n";
import type { Locale } from "@/i18n/dict";
import { api } from "@/lib/api";
import type {
  LegalDocument,
  WorkAssistantContext,
  WorkAssistantMode,
  WorkAssistantLegalCitation,
  WorkAssistantResponse,
  WorkAiAttachment,
  WorkspaceClient,
} from "@/lib/api";

export const Route = createFileRoute("/_authenticated/work")({
  validateSearch: (search: Record<string, unknown>) => ({
    mode: typeof search.mode === "string" ? search.mode : undefined,
    prompt: typeof search.prompt === "string" ? search.prompt : undefined,
    workspaceId: typeof search.workspaceId === "string" ? search.workspaceId : undefined,
    workspaceName: typeof search.workspaceName === "string" ? search.workspaceName : undefined,
  }),
  component: WorkPage,
});

type WorkSession = {
  id: string;
  title: Record<Locale, string>;
  mode: WorkAssistantMode;
  updatedAt: string;
  summary: Record<Locale, string>;
};

type Message = {
  id: string;
  role: "user" | "assistant" | "system";
  body: Record<Locale, string>;
  status?: "thinking" | "typing" | "complete";
  response?: WorkAssistantResponse;
};

type SelectedWorkSource = {
  key: string;
  type: "document" | "section" | "article";
  id: string;
  documentSlug: string;
  label: string;
  detail?: string;
};

const WORK_REQUEST_MESSAGE_LIMIT = 2500;
const WORK_REQUEST_FACTS_LIMIT = 1500;
const WORK_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

const workAttachmentMimeByExtension: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
};

function workAttachmentMime(file: File) {
  const extension = file.name.toLowerCase().split(".").pop() || "";
  return workAttachmentMimeByExtension[extension] || file.type;
}

function fileAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error("Unable to read file."));
    reader.onload = () => {
      const value = String(reader.result || "");
      resolve(value.includes(",") ? value.slice(value.indexOf(",") + 1) : value);
    };
    reader.readAsDataURL(file);
  });
}

const modeIcon: Record<WorkAssistantMode, typeof MessageSquareText> = {
  free: Bot,
  question: MessageSquareText,
  calculation: Calculator,
  case: ClipboardList,
  draft: PencilLine,
  research: Search,
  review: FileText,
};

const workspaceKindIcon: Record<WorkspaceClient["kind"], LucideIcon> = {
  company: Building2,
  individual: UserRound,
  case: Gavel,
  office: BriefcaseBusiness,
  other: FolderOpen,
};

function workDocumentMatchesContext(doc: LegalDocument, context: WorkAssistantContext) {
  if (context === "auto") return true;

  const libraryPath = String(doc.library_path || "").toLowerCase();
  const title = String(doc.title || "").toLowerCase();
  const slug = String(doc.slug || "").toLowerCase();
  const sector = String(doc.sector || "").toLowerCase();
  const searchable = `${libraryPath} ${title} ${slug} ${sector}`;

  if (context === "collective-agreement") {
    return doc.doc_type === "convention" || libraryPath.includes("agreements");
  }

  if (context === "labor-code") {
    return (
      doc.doc_type === "code" &&
      !libraryPath.includes("legal-codes") &&
      !libraryPath.includes("social-security") &&
      !libraryPath.includes("tax") &&
      !libraryPath.includes("business")
    );
  }

  if (context === "social-security") {
    return /social-security|security|securite|ضمان|اجتماعي/.test(searchable);
  }

  if (context === "tax") {
    return /tax|fiscal|جبائي|ضريبة|ضرائب/.test(searchable);
  }

  if (context === "business") {
    return /business|commercial|company|societe|affaires|أعمال|تجاري|شركات/.test(searchable);
  }

  return true;
}

function hasStructuredWorkResponse(value: unknown): value is WorkAssistantResponse {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<WorkAssistantResponse>;
  return (
    typeof candidate.requestId === "string" &&
    Array.isArray(candidate.citations) &&
    Array.isArray(candidate.toolResults) &&
    Array.isArray(candidate.missingInputs) &&
    Array.isArray(candidate.warnings) &&
    Array.isArray(candidate.nextSteps)
  );
}

function formatHistoryTime(value: string, locale: Locale) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-TN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

const workCopy = {
  ar: {
    newWork: "عمل جديد",
    history: "سجل الأعمال",
    archiveSession: "أرشفة المحادثة",
    noHistory: "لا توجد محادثات محفوظة بعد.",
    allHistory: "عرض كل الأعمال",
    showHistory: "إظهار السجل",
    hideHistory: "إخفاء السجل",
    collapseSidebar: "طي الشريط الجانبي",
    expandSidebar: "فتح الشريط الجانبي",
    openSidebar: "فتح القائمة",
    closeSidebar: "إغلاق القائمة",
    platformName: "منصة القانون الذكي",
    activeWorkspace: "تعمل الآن داخل",
    workspacePickerTitle: "مساحة العمل",
    workspacePickerText: "اختر شركة أو عميل أو قضية من لوحة التحكم للعمل عليها هنا.",
    chooseWorkspace: "اختر مساحة عمل",
    noWorkspace: "بدون مساحة عمل",
    loadingWorkspaces: "جاري تحميل مساحات العمل...",
    noWorkspaces: "لا توجد مساحات عمل بعد.",
    openDashboard: "فتح لوحة التحكم",
    clearWorkspace: "إزالة الربط",
    welcomeTitle: "مرحباً بك في مساعدك القانوني الذكي",
    welcomeText: "اطرح سؤالك القانوني وسنقدم لك إجابة دقيقة ومبنية على مصادر موثوقة.",
    disclaimer: "تأكد من أن المعلومات المقدمة دقيقة وحديثة للحصول على أفضل النتائج.",
    attach: "إرفاق ملف",
    workSettings: "إعدادات نوع العمل",
    share: "مشاركة",
    more: "المزيد",
    appearance: "المظهر",
    signOut: "تسجيل الخروج",
    settings: "الإعدادات",
    userRole: "مستخدم مهني",
    untitled: "عمل جديد",
    modeLabel: "نوع العمل",
    contextLabel: "السياق القانوني",
    sourceScope: "مجال البحث",
    documentsLabel: "النصوص المتاحة",
    documentSearch: "ابحث عن نص أو اتفاقية...",
    chooseDocument: "اختر نصاً قانونياً",
    addDocument: "إضافة النص كاملاً",
    selectedSources: "المصادر المختارة",
    noSources: "اختر نصاً قانونياً ليُستعمل كسياق مباشر في المحادثة.",
    loadingSources: "جار تحميل النصوص...",
    noDocuments: "لا توجد نصوص منشورة في هذا المجال حالياً.",
    factsLabel: "معطيات سريعة",
    factsPlaceholder: "مثال: القطاع، الصنف المهني، الأجر، التاريخ، نوع العقد...",
    inputPlaceholder: "اكتب السؤال أو المهمة المهنية هنا...",
    send: "إرسال",
    suggestedTitle: "أمثلة سريعة",
    selectedCount: (count: number) => `${count} مصدر مختار`,
    modes: {
      free: {
        title: "عمل حر",
        text: "اكتب المهمة كما هي، والمساعد يختار طريقة المعالجة المناسبة تلقائياً.",
      },
      question: {
        title: "سؤال قانوني",
        text: "إجابة منظمة على سؤال مع ربطها بالنصوص المختارة.",
      },
      calculation: {
        title: "حسابات مهنية",
        text: "أجور، زيادات، منح، عطلة، تعويضات أو فروقات.",
      },
      case: {
        title: "تحليل حالة",
        text: "تفكيك الوقائع، الأسئلة الناقصة، المخاطر، والخطوات.",
      },
      draft: {
        title: "صياغة وثيقة",
        text: "مطلب، مراسلة، إنذار، مذكرة، أو ملخص استشارة.",
      },
      research: {
        title: "بحث داخل النصوص",
        text: "العثور على الفصول والاتفاقيات ذات العلاقة.",
      },
      review: {
        title: "مراجعة وثيقة",
        text: "تحليل عقد أو مراسلة أو كشف أجر عند دعم الرفع لاحقاً.",
      },
    },
    contexts: {
      auto: "اختيار ذكي تلقائي",
      "labor-code": "مجلة الشغل",
      "collective-agreement": "اتفاقية مشتركة",
      "social-security": "الضمان الاجتماعي",
      tax: "القانون الجبائي",
      business: "قانون الأعمال",
    },
    examples: ["احسب الفارق في الأجر لعامل لم يتحصل على زيادات منذ 2020."],
    sessions: [] as Array<{
      id: string;
      title: string;
      summary: string;
      updatedAt: string;
      mode: WorkAssistantMode;
    }>,
    thinking: "جاري إعداد الرد...",
    error: "تعذر تشغيل مساعد العمل.",
  },
  fr: {
    newWork: "Nouveau travail",
    history: "Historique",
    archiveSession: "Archiver la conversation",
    noHistory: "Aucune discussion enregistree pour le moment.",
    allHistory: "Voir tous les travaux",
    showHistory: "Afficher",
    hideHistory: "Masquer",
    collapseSidebar: "Reduire la barre laterale",
    expandSidebar: "Ouvrir la barre laterale",
    openSidebar: "Ouvrir le menu",
    closeSidebar: "Fermer le menu",
    platformName: "منصة القانون الذكي",
    activeWorkspace: "Espace actif",
    workspacePickerTitle: "Espace de travail",
    workspacePickerText:
      "Choisissez une entreprise, un client ou un dossier du dashboard pour travailler ici.",
    chooseWorkspace: "Choisir un espace",
    noWorkspace: "Sans espace",
    loadingWorkspaces: "Chargement des espaces...",
    noWorkspaces: "Aucun espace disponible.",
    openDashboard: "Ouvrir le dashboard",
    clearWorkspace: "Retirer le lien",
    welcomeTitle: "Bienvenue dans votre assistant juridique intelligent",
    welcomeText:
      "Posez votre question juridique et obtenez une reponse precise, fondee sur des sources fiables.",
    disclaimer:
      "Verifiez que les informations fournies sont exactes et a jour pour obtenir les meilleurs resultats.",
    attach: "Joindre un fichier",
    workSettings: "Regler le type de travail",
    share: "Partager",
    more: "Plus",
    appearance: "Apparence",
    signOut: "Deconnexion",
    settings: "Parametres",
    userRole: "Utilisateur professionnel",
    untitled: "Nouveau travail",
    modeLabel: "Type de travail",
    contextLabel: "Contexte juridique",
    sourceScope: "Champ de recherche",
    documentsLabel: "Textes disponibles",
    documentSearch: "Rechercher un texte ou une convention...",
    chooseDocument: "Choisir un texte juridique",
    addDocument: "Ajouter tout le texte",
    selectedSources: "Sources choisies",
    noSources: "Choisissez un texte juridique comme contexte direct de la conversation.",
    loadingSources: "Chargement des textes...",
    noDocuments: "Aucun texte publie n'est disponible dans ce champ pour le moment.",
    factsLabel: "Donnees rapides",
    factsPlaceholder: "Ex. : secteur, categorie, salaire, date, type de contrat...",
    inputPlaceholder: "Ecrivez ici la question ou la tache professionnelle...",
    send: "Envoyer",
    suggestedTitle: "Exemples rapides",
    selectedCount: (count: number) =>
      `${count} source${count > 1 ? "s" : ""} choisie${count > 1 ? "s" : ""}`,
    modes: {
      free: {
        title: "Libre",
        text: "Décrivez la tâche librement; l'assistant choisit la meilleure approche.",
      },
      question: {
        title: "Question juridique",
        text: "Reponse structuree a une question avec les textes choisis.",
      },
      calculation: {
        title: "Calculs professionnels",
        text: "Salaires, augmentations, primes, conges, indemnites ou ecarts.",
      },
      case: {
        title: "Analyse de cas",
        text: "Faits, informations manquantes, risques et prochaines etapes.",
      },
      draft: {
        title: "Redaction",
        text: "Demande, courrier, mise en demeure, note ou resume de consultation.",
      },
      research: {
        title: "Recherche dans les textes",
        text: "Trouver les articles et conventions pertinents.",
      },
      review: {
        title: "Revue de document",
        text: "Analyser un contrat, courrier ou fiche de paie quand l'import sera disponible.",
      },
    },
    contexts: {
      auto: "Selection intelligente automatique",
      "labor-code": "Code du travail",
      "collective-agreement": "Convention collective",
      "social-security": "Securite sociale",
      tax: "Droit fiscal",
      business: "Droit des affaires",
    },
    examples: ["Calculez l'ecart salarial d'un salarie sans augmentation depuis 2020."],
    sessions: [] as Array<{
      id: string;
      title: string;
      summary: string;
      updatedAt: string;
      mode: WorkAssistantMode;
    }>,
    thinking: "Preparation de la reponse...",
    error: "Impossible de lancer l'assistant de travail.",
  },
};

function WorkPage() {
  const { locale } = useI18n();
  const queryClient = useQueryClient();
  const copy = workCopy[locale];
  const search = Route.useSearch();
  const { data: access } = useAccess();
  const [mode, setMode] = useState<WorkAssistantMode>("free");
  const [contextSource, setContextSource] = useState<WorkAssistantContext>("auto");
  const [facts, setFacts] = useState("");
  const [draft, setDraft] = useState("");
  const [activeSession, setActiveSession] = useState("new");
  const [contextOpen, setContextOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typingMessageId, setTypingMessageId] = useState<string | null>(null);
  const [sourceQuery, setSourceQuery] = useState("");
  const [selectedDocSlug, setSelectedDocSlug] = useState("");
  const [selectedSources, setSelectedSources] = useState<SelectedWorkSource[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(search.workspaceId ?? "");
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const documentsQuery = useQuery({
    queryKey: ["work-documents", locale],
    queryFn: () => api.legalDocuments(false, locale),
  });
  const workspacesQuery = useQuery({
    queryKey: ["workspace-clients"],
    queryFn: api.workspaceClients,
  });
  const workspaceQuery = useQuery({
    queryKey: ["workspace-client", activeWorkspaceId],
    queryFn: () => api.workspaceClient(activeWorkspaceId),
    enabled: Boolean(activeWorkspaceId),
  });
  const workSessionsQuery = useQuery({
    queryKey: ["work-ai-sessions"],
    queryFn: () => api.workSessions({ limit: 30 }),
  });
  const activeSessionQuery = useQuery({
    queryKey: ["work-ai-session", activeSession],
    queryFn: () => api.workSession(activeSession),
    enabled: activeSession !== "new",
  });
  const attachmentsQuery = useQuery({
    queryKey: ["work-ai-attachments", activeSession],
    queryFn: () => api.workAttachments(activeSession),
    enabled: activeSession !== "new",
  });

  const filteredDocuments = useMemo(() => {
    const needle = sourceQuery.trim().toLowerCase();
    const docs = (documentsQuery.data ?? []).filter((doc) =>
      workDocumentMatchesContext(doc, contextSource),
    );
    if (!needle) return docs;
    return docs.filter((doc) =>
      [doc.title, doc.description, doc.sector, doc.doc_type]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    );
  }, [contextSource, documentsQuery.data, sourceQuery]);

  const selectedDoc = useMemo(
    () => filteredDocuments.find((doc) => doc.slug === selectedDocSlug) ?? null,
    [filteredDocuments, selectedDocSlug],
  );

  useEffect(() => {
    setSelectedDocSlug("");
    setSelectedSources([]);
  }, [contextSource]);

  useEffect(() => {
    setActiveWorkspaceId(search.workspaceId ?? "");
  }, [search.workspaceId]);

  const sessions: WorkSession[] = useMemo(
    () =>
      (workSessionsQuery.data ?? []).map((session) => ({
        id: session.id,
        mode: session.mode,
        updatedAt: formatHistoryTime(session.lastMessageAt, locale),
        title: {
          ar: session.title,
          fr: session.title,
        },
        summary: {
          ar: session.summary,
          fr: session.summary,
        },
      })),
    [locale, workSessionsQuery.data],
  );

  const contextEntries = Object.entries(copy.contexts) as Array<[WorkAssistantContext, string]>;
  const modeEntries = Object.entries(copy.modes) as Array<
    [WorkAssistantMode, { title: string; text: string }]
  >;
  const activeStoredSession = workSessionsQuery.data?.find(
    (session) => session.id === activeSession,
  );
  const workspaceTitle = messages.length
    ? (activeStoredSession?.title ?? copy.untitled)
    : copy.modes[mode].title;
  const workspaceSubtitle = activeWorkspaceId
    ? `${copy.activeWorkspace}: ${
        workspaceQuery.data?.name ||
        workspacesQuery.data?.find((workspace) => workspace.id === activeWorkspaceId)?.name ||
        search.workspaceName ||
        copy.chooseWorkspace
      }`
    : (selectedSources[0]?.label ?? copy.contexts[contextSource]);
  const activeWorkspace = useMemo<WorkspaceClient | null>(() => {
    if (workspaceQuery.data) return workspaceQuery.data;
    const listedWorkspace = workspacesQuery.data?.find(
      (workspace) => workspace.id === activeWorkspaceId,
    );
    if (listedWorkspace) return listedWorkspace;
    if (!activeWorkspaceId || !search.workspaceName || activeWorkspaceId !== search.workspaceId)
      return null;
    return {
      id: activeWorkspaceId,
      name: search.workspaceName,
      kind: "other",
      email: null,
      phone: null,
      identifier: null,
      notes: null,
      status: "active",
    };
  }, [
    activeWorkspaceId,
    search.workspaceId,
    search.workspaceName,
    workspaceQuery.data,
    workspacesQuery.data,
  ]);
  const userLabel = access?.email?.split("@")[0] || copy.userRole;
  const userRole = access?.isAdmin ? "Admin" : access?.subscribed ? "Premium" : copy.userRole;

  useEffect(() => {
    const detail = activeSessionQuery.data;
    if (!detail || detail.session.id !== activeSession) return;
    const session = detail.session;
    setMode(session.mode);
    setContextSource(session.contextSource);
    setFacts(session.facts);
    setActiveWorkspaceId(session.workspaceId || "");
    setSelectedSources(
      session.sources.map((source) => {
        const document = documentsQuery.data?.find((item) => item.id === source.id);
        return {
          key: `${source.type}:${source.id}`,
          type: source.type,
          id: source.id,
          documentSlug: document?.slug || "",
          label:
            document?.title ||
            (locale === "fr" ? `Source juridique ${source.id}` : `مصدر قانوني ${source.id}`),
          detail: document?.sector || undefined,
        };
      }),
    );
    setMessages(
      detail.events
        .filter((event) => event.type === "user_message" || event.type === "assistant_message")
        .map((event) => {
          const candidateResponse =
            event.payload && "response" in event.payload ? event.payload.response : undefined;
          return {
            id: event.id,
            role: event.role === "user" ? "user" : "assistant",
            body: { ar: event.body, fr: event.body },
            status: "complete" as const,
            response:
              candidateResponse && hasStructuredWorkResponse(candidateResponse)
                ? candidateResponse
                : undefined,
          };
        }),
    );
    setTypingMessageId(null);
  }, [activeSession, activeSessionQuery.data, documentsQuery.data, locale]);

  const askWork = useMutation({
    mutationFn: (message: string) =>
      api.askWorkAssistant({
        locale,
        mode,
        contextSource,
        facts: facts.trim().slice(0, WORK_REQUEST_FACTS_LIMIT),
        message,
        sessionId: activeSession === "new" ? undefined : activeSession,
        attachmentIds: (attachmentsQuery.data ?? []).slice(0, 5).map((item) => item.id),
        workspaceId: activeWorkspaceId || undefined,
        sources: selectedSources.map((source) => ({
          type: source.type,
          id: source.id,
        })),
      }),
    onSuccess: (data) => {
      if (data.sessionId) setActiveSession(data.sessionId);
      const assistantId = `assistant-${Date.now()}`;
      const structuredResponse = hasStructuredWorkResponse(data) ? data : undefined;
      setMessages((current) => [
        ...current.filter((item) => item.id !== "assistant-thinking"),
        {
          id: assistantId,
          role: "assistant",
          body: { ar: data.answer, fr: data.answer },
          status: "typing",
          response: structuredResponse,
        },
      ]);
      setTypingMessageId(assistantId);
      void queryClient.invalidateQueries({ queryKey: ["work-ai-sessions"] });
      if (data.sessionId) {
        void queryClient.invalidateQueries({ queryKey: ["work-ai-session", data.sessionId] });
      }
    },
    onError: (error) => {
      setMessages((current) => current.filter((item) => item.id !== "assistant-thinking"));
      toast.error(error instanceof Error ? error.message : copy.error);
    },
  });

  const archiveWorkSession = useMutation({
    mutationFn: (sessionId: string) => api.archiveWorkSession(sessionId),
    onSuccess: (session) => {
      if (activeSession === session.id) startNewWork();
      void queryClient.invalidateQueries({ queryKey: ["work-ai-sessions"] });
      queryClient.removeQueries({ queryKey: ["work-ai-session", session.id] });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : copy.error);
    },
  });

  const uploadWorkAttachment = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > WORK_ATTACHMENT_MAX_BYTES) {
        throw new Error(
          locale === "fr" ? "Le fichier dépasse 5 Mo." : "حجم الملف يتجاوز 5 ميغابايت.",
        );
      }
      const mimeType = workAttachmentMime(file);
      if (!Object.values(workAttachmentMimeByExtension).includes(mimeType)) {
        throw new Error(
          locale === "fr"
            ? "Formats acceptés : PDF, DOCX, XLSX et TXT."
            : "الصيغ المقبولة هي PDF وDOCX وXLSX وTXT.",
        );
      }
      let sessionId = activeSession;
      if (sessionId === "new") {
        const session = await api.createWorkSession({
          locale,
          mode,
          contextSource,
          facts: facts.trim().slice(0, WORK_REQUEST_FACTS_LIMIT),
          workspaceId: activeWorkspaceId || undefined,
          sources: selectedSources.map((source) => ({ type: source.type, id: source.id })),
          title: file.name,
        });
        sessionId = session.id;
      }
      const attachment = await api.uploadWorkAttachment(sessionId, {
        fileName: file.name,
        mimeType,
        fileDataBase64: await fileAsBase64(file),
      });
      return { sessionId, attachment };
    },
    onSuccess: ({ sessionId, attachment }) => {
      setActiveSession(sessionId);
      void queryClient.invalidateQueries({ queryKey: ["work-ai-sessions"] });
      void queryClient.invalidateQueries({ queryKey: ["work-ai-session", sessionId] });
      void queryClient.invalidateQueries({ queryKey: ["work-ai-attachments", sessionId] });
      if (attachment.parseStatus === "needs_ocr") {
        toast.warning(
          locale === "fr"
            ? "Le PDF ne contient pas de texte lisible et nécessite un OCR."
            : "ملف PDF لا يحتوي على نص قابل للقراءة ويحتاج إلى OCR.",
        );
      }
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : copy.error);
    },
  });

  const deleteWorkAttachment = useMutation({
    mutationFn: (attachmentId: string) => api.deleteWorkAttachment(activeSession, attachmentId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["work-ai-attachments", activeSession] });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : copy.error);
    },
  });

  function startNewWork() {
    setActiveSession("new");
    setDraft("");
    setFacts("");
    setMode("free");
    setContextSource("auto");
    setSourceQuery("");
    setSelectedDocSlug("");
    setSelectedSources([]);
    setMessages([]);
  }

  function selectStoredSession(sessionId: string) {
    setActiveSession(sessionId);
    setSelectedDocSlug("");
    setSourceQuery("");
    setDraft("");
    setTypingMessageId(null);
    setMessages([]);
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  function addSource(source: SelectedWorkSource) {
    setSelectedSources((current) => {
      if (current.some((item) => item.key === source.key)) return current;
      return [...current, source].slice(-8);
    });
  }

  function removeSource(key: string) {
    setSelectedSources((current) => current.filter((item) => item.key !== key));
  }

  function addDocumentSource(doc: LegalDocument) {
    addSource({
      key: `document:${doc.id}`,
      type: "document",
      id: doc.id,
      documentSlug: doc.slug,
      label: doc.title,
      detail:
        doc.sector ||
        copy.contexts[doc.doc_type === "convention" ? "collective-agreement" : "auto"],
    });
  }

  function submitWork() {
    const value = draft.trim();
    if (!value || askWork.isPending || uploadWorkAttachment.isPending) return;
    if (value.length > WORK_REQUEST_MESSAGE_LIMIT) {
      toast.error(
        locale === "ar"
          ? `يجب ألا يتجاوز السؤال ${WORK_REQUEST_MESSAGE_LIMIT} حرفًا.`
          : `La question ne doit pas dépasser ${WORK_REQUEST_MESSAGE_LIMIT} caractères.`,
      );
      return;
    }
    const now = Date.now();
    setMessages((current) => [
      ...current,
      {
        id: `user-${now}`,
        role: "user",
        body: { ar: value, fr: value },
      },
      {
        id: "assistant-thinking",
        role: "assistant",
        body: { ar: workCopy.ar.thinking, fr: workCopy.fr.thinking },
        status: "thinking",
      },
    ]);
    setDraft("");
    askWork.mutate(value);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    submitWork();
  }

  return (
    <div className="fixed inset-x-0 bottom-0 top-14 z-30 overflow-hidden bg-[#fbfcfd] sm:top-16">
      <div className="h-full min-h-0">
        <WorkSidebar
          copy={copy}
          locale={locale}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileSidebarOpen}
          contextOpen={contextOpen}
          historyOpen={historyOpen}
          sessions={sessions}
          activeSession={activeSession}
          contextEntries={contextEntries}
          contextSource={contextSource}
          sourceQuery={sourceQuery}
          selectedDocSlug={selectedDocSlug}
          selectedDoc={selectedDoc}
          selectedSources={selectedSources}
          filteredDocuments={filteredDocuments}
          documentsLoading={documentsQuery.isLoading}
          workspaces={workspacesQuery.data ?? []}
          activeWorkspaceId={activeWorkspaceId}
          activeWorkspace={activeWorkspace}
          workspaceLoading={workspaceQuery.isLoading}
          workspacesLoading={workspacesQuery.isLoading}
          facts={facts}
          userLabel={userLabel}
          userRole={userRole}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onToggleContext={() => setContextOpen((value) => !value)}
          onToggleHistory={() => setHistoryOpen((value) => !value)}
          onNewWork={startNewWork}
          onSelectSession={selectStoredSession}
          onArchiveSession={(sessionId) => archiveWorkSession.mutate(sessionId)}
          onContextSourceChange={setContextSource}
          onSourceQueryChange={setSourceQuery}
          onSelectedDocSlugChange={setSelectedDocSlug}
          onAddDocumentSource={addDocumentSource}
          onRemoveSource={removeSource}
          onActiveWorkspaceChange={setActiveWorkspaceId}
          onFactsChange={setFacts}
        />

        <main
          className={`flex h-full min-w-0 flex-col transition-[margin] duration-300 ${
            sidebarCollapsed ? "lg:me-[88px]" : "lg:me-[300px]"
          }`}
        >
          <WorkHeader
            copy={copy}
            locale={locale}
            title={workspaceTitle}
            subtitle={workspaceSubtitle}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={() => setSidebarCollapsed((value) => !value)}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          />

          <section className="relative flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-32 pt-4 sm:px-8 sm:pb-36 sm:pt-8 lg:px-10">
              {messages.length ? (
                <div className="mx-auto flex w-full max-w-[900px] flex-col gap-4">
                  {messages.map((message) => (
                    <ChatMessage
                      key={message.id}
                      message={message}
                      locale={locale}
                      typing={typingMessageId === message.id}
                      onTypingDone={() => {
                        setTypingMessageId((current) => (current === message.id ? null : current));
                        setMessages((current) =>
                          current.map((item) =>
                            item.id === message.id ? { ...item, status: "complete" } : item,
                          ),
                        );
                      }}
                    />
                  ))}
                  <div ref={messagesEndRef} />
                </div>
              ) : (
                <ChatEmptyState copy={copy} />
              )}
            </div>

            <ChatComposer
              copy={copy}
              locale={locale}
              draft={draft}
              mode={mode}
              modes={modeEntries}
              modeMenuOpen={modeMenuOpen}
              loading={askWork.isPending || uploadWorkAttachment.isPending}
              uploading={uploadWorkAttachment.isPending}
              attachments={attachmentsQuery.data ?? []}
              onDraftChange={setDraft}
              onSubmit={submitWork}
              onKeyDown={handleComposerKeyDown}
              onToggleModeMenu={() => setModeMenuOpen((value) => !value)}
              onSelectMode={(nextMode) => {
                setMode(nextMode);
                setModeMenuOpen(false);
              }}
              onAttachFile={(file) => uploadWorkAttachment.mutate(file)}
              onRemoveAttachment={(attachmentId) =>
                deleteWorkAttachment.mutate(attachmentId)
              }
            />
          </section>
        </main>
      </div>
    </div>
  );
}

type WorkCopy = (typeof workCopy)[Locale];

function WorkSidebar({
  copy,
  locale,
  collapsed,
  mobileOpen,
  contextOpen,
  historyOpen,
  sessions,
  activeSession,
  contextEntries,
  contextSource,
  sourceQuery,
  selectedDocSlug,
  selectedDoc,
  selectedSources,
  filteredDocuments,
  documentsLoading,
  workspaces,
  activeWorkspaceId,
  activeWorkspace,
  workspaceLoading,
  workspacesLoading,
  facts,
  userLabel,
  userRole,
  onCloseMobile,
  onToggleContext,
  onToggleHistory,
  onNewWork,
  onSelectSession,
  onArchiveSession,
  onContextSourceChange,
  onSourceQueryChange,
  onSelectedDocSlugChange,
  onAddDocumentSource,
  onRemoveSource,
  onActiveWorkspaceChange,
  onFactsChange,
}: {
  copy: WorkCopy;
  locale: Locale;
  collapsed: boolean;
  mobileOpen: boolean;
  contextOpen: boolean;
  historyOpen: boolean;
  sessions: WorkSession[];
  activeSession: string;
  contextEntries: Array<[WorkAssistantContext, string]>;
  contextSource: WorkAssistantContext;
  sourceQuery: string;
  selectedDocSlug: string;
  selectedDoc: LegalDocument | null;
  selectedSources: SelectedWorkSource[];
  filteredDocuments: LegalDocument[];
  documentsLoading: boolean;
  workspaces: WorkspaceClient[];
  activeWorkspaceId: string;
  activeWorkspace: WorkspaceClient | null;
  workspaceLoading: boolean;
  workspacesLoading: boolean;
  facts: string;
  userLabel: string;
  userRole: string;
  onCloseMobile: () => void;
  onToggleContext: () => void;
  onToggleHistory: () => void;
  onNewWork: () => void;
  onSelectSession: (sessionId: string) => void;
  onArchiveSession: (sessionId: string) => void;
  onContextSourceChange: (context: WorkAssistantContext) => void;
  onSourceQueryChange: (value: string) => void;
  onSelectedDocSlugChange: (slug: string) => void;
  onAddDocumentSource: (doc: LegalDocument) => void;
  onRemoveSource: (key: string) => void;
  onActiveWorkspaceChange: (workspaceId: string) => void;
  onFactsChange: (value: string) => void;
}) {
  const sidebarContent = (
    <div
      className={`flex h-full min-h-0 flex-col border-s border-line bg-white/95 shadow-[0_14px_40px_rgba(15,43,62,0.08)] transition-all duration-300 ${
        collapsed ? "w-[88px]" : "w-[300px]"
      }`}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-6">
        <button
          type="button"
          onClick={onNewWork}
          className={`inline-flex h-11 items-center justify-center gap-2 rounded-[8px] bg-teal px-4 text-sm font-bold text-white shadow-[0_10px_22px_rgba(31,138,125,0.22)] transition hover:bg-petrol ${
            collapsed ? "w-12 px-0" : "w-full"
          }`}
          aria-label={copy.newWork}
        >
          <Plus className="h-4 w-4" />
          {!collapsed ? <span>{copy.newWork}</span> : null}
        </button>

        {!collapsed ? (
          <>
            <WorkspacePicker
              copy={copy}
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              loading={workspacesLoading}
              onChange={onActiveWorkspaceChange}
            />

            {activeWorkspace || workspaceLoading ? (
              <WorkspaceSidebarCard
                locale={locale}
                workspace={activeWorkspace}
                loading={workspaceLoading}
              />
            ) : null}

            <SidebarSection
              icon={Archive}
              title={copy.contextLabel}
              count={selectedSources.length ? String(selectedSources.length) : undefined}
              open={contextOpen}
              onToggle={onToggleContext}
              locale={locale}
            >
              <LegalContextControls
                copy={copy}
                contextEntries={contextEntries}
                contextSource={contextSource}
                sourceQuery={sourceQuery}
                selectedDocSlug={selectedDocSlug}
                selectedDoc={selectedDoc}
                selectedSources={selectedSources}
                filteredDocuments={filteredDocuments}
                documentsLoading={documentsLoading}
                facts={facts}
                onContextSourceChange={onContextSourceChange}
                onSourceQueryChange={onSourceQueryChange}
                onSelectedDocSlugChange={onSelectedDocSlugChange}
                onAddDocumentSource={onAddDocumentSource}
                onRemoveSource={onRemoveSource}
                onFactsChange={onFactsChange}
              />
            </SidebarSection>

            <SidebarSection
              icon={History}
              title={copy.history}
              open={historyOpen}
              onToggle={onToggleHistory}
              locale={locale}
            >
              <WorkHistoryList
                copy={copy}
                locale={locale}
                sessions={sessions}
                activeSession={activeSession}
                onSelectSession={onSelectSession}
                onArchiveSession={onArchiveSession}
              />
            </SidebarSection>
          </>
        ) : (
          <div className="grid gap-3">
            {activeWorkspace || workspaceLoading ? (
              <CollapsedSidebarButton
                icon={activeWorkspace ? workspaceKindIcon[activeWorkspace.kind] : FolderOpen}
                label={activeWorkspace?.name ?? copy.activeWorkspace}
                onClick={() => undefined}
              />
            ) : null}
            <CollapsedSidebarButton
              icon={Archive}
              label={copy.contextLabel}
              onClick={onToggleContext}
            />
            <CollapsedSidebarButton icon={History} label={copy.history} onClick={onToggleHistory} />
          </div>
        )}
      </div>

      <SidebarAccount copy={copy} collapsed={collapsed} userLabel={userLabel} userRole={userRole} />
    </div>
  );

  return (
    <>
      <aside className="absolute bottom-0 end-0 top-0 z-40 hidden lg:block">{sidebarContent}</aside>
      {mobileOpen ? (
        <div className="absolute inset-0 z-50 bg-ink/30 backdrop-blur-sm lg:hidden">
          <div className="absolute inset-y-0 end-0 w-[min(86vw,320px)]">
            {sidebarContent}
            <button
              type="button"
              onClick={onCloseMobile}
              className="absolute start-3 top-3 grid h-8 w-8 place-items-center rounded-full border border-line bg-white text-ink-soft shadow-sm"
              aria-label={copy.closeSidebar}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

function WorkspacePicker({
  copy,
  workspaces,
  activeWorkspaceId,
  loading,
  onChange,
}: {
  copy: WorkCopy;
  workspaces: WorkspaceClient[];
  activeWorkspaceId: string;
  loading: boolean;
  onChange: (workspaceId: string) => void;
}) {
  return (
    <section className="rounded-[12px] border border-line bg-surface-2/70 p-3">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-teal/10 text-teal">
          <FolderOpen className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-extrabold text-ink">{copy.workspacePickerTitle}</h2>
          <p className="mt-1 text-xs leading-5 text-ink-soft">{copy.workspacePickerText}</p>
        </div>
      </div>

      <select
        value={activeWorkspaceId}
        disabled={loading}
        onChange={(event) => onChange(event.target.value)}
        className="mt-3 h-10 w-full rounded-[8px] border border-line bg-white px-3 text-sm font-semibold text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:opacity-70"
      >
        <option value="">{loading ? copy.loadingWorkspaces : copy.noWorkspace}</option>
        {workspaces.map((workspace) => (
          <option key={workspace.id} value={workspace.id}>
            {workspace.name}
          </option>
        ))}
      </select>

      {!loading && !workspaces.length ? (
        <p className="mt-2 text-xs leading-5 text-ink-soft">{copy.noWorkspaces}</p>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2">
        <Link
          to="/dashboard"
          className="inline-flex h-8 items-center justify-center rounded-[8px] border border-line bg-white px-3 text-xs font-bold text-teal transition hover:border-teal hover:bg-teal/5"
        >
          {copy.openDashboard}
        </Link>
        {activeWorkspaceId ? (
          <button
            type="button"
            onClick={() => onChange("")}
            className="inline-flex h-8 items-center justify-center rounded-[8px] px-2 text-xs font-bold text-ink-soft transition hover:bg-white hover:text-ink"
          >
            {copy.clearWorkspace}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function WorkspaceSidebarCard({
  locale,
  workspace,
  loading,
}: {
  locale: Locale;
  workspace: WorkspaceClient | null;
  loading: boolean;
}) {
  const labels =
    locale === "ar"
      ? {
          title: "مساحة العمل",
          loading: "جاري تحميل مساحة العمل...",
          open: "فتح ملف المساحة",
          kinds: {
            company: "شركة",
            individual: "عميل فردي",
            case: "قضية",
            office: "مكتب",
            other: "مساحة عمل",
          },
          fields: {
            sector: "النشاط",
            agreement: "الاتفاقية",
            identifier: "المرجع",
            contact: "جهة الاتصال",
            location: "الموقع",
          },
        }
      : {
          title: "Espace de travail",
          loading: "Chargement de l'espace...",
          open: "Ouvrir le dossier",
          kinds: {
            company: "Entreprise",
            individual: "Client individuel",
            case: "Dossier",
            office: "Cabinet",
            other: "Espace",
          },
          fields: {
            sector: "Activite",
            agreement: "Convention",
            identifier: "Reference",
            contact: "Contact",
            location: "Lieu",
          },
        };

  const Icon = workspace ? workspaceKindIcon[workspace.kind] : FolderOpen;
  const details = workspace
    ? [
        workspace.sector ? [labels.fields.sector, workspace.sector] : null,
        workspace.collective_agreement
          ? [labels.fields.agreement, workspace.collective_agreement]
          : null,
        workspace.identifier ? [labels.fields.identifier, workspace.identifier] : null,
        workspace.contact_name ? [labels.fields.contact, workspace.contact_name] : null,
        workspace.location ? [labels.fields.location, workspace.location] : null,
      ].filter(Boolean)
    : [];

  return (
    <section className="rounded-[12px] border border-teal/20 bg-teal/5 p-3 shadow-[0_10px_24px_rgba(31,138,125,0.07)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-teal">{labels.title}</p>
          {workspace ? (
            <>
              <h2 className="mt-1 truncate text-sm font-extrabold text-ink">{workspace.name}</h2>
              <p className="mt-1 text-xs font-semibold text-ink-soft">
                {labels.kinds[workspace.kind]}
              </p>
            </>
          ) : (
            <p className="mt-2 text-xs font-semibold text-ink-soft">{labels.loading}</p>
          )}
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-teal ring-1 ring-teal/15">
          <Icon className="h-5 w-5" />
        </span>
      </div>

      {details.length ? (
        <div className="mt-3 space-y-1.5">
          {details.slice(0, 3).map((item) => {
            const [label, value] = item as [string, string];
            return (
              <p
                key={`${label}-${value}`}
                className="grid grid-cols-[auto_1fr] gap-2 text-[11px] leading-5 text-ink-soft"
              >
                <span className="font-bold text-ink">{label}</span>
                <span className="truncate">{value}</span>
              </p>
            );
          })}
        </div>
      ) : null}

      {workspace ? (
        <Link
          to="/workspaces/$workspaceId"
          params={{ workspaceId: workspace.id }}
          className="mt-3 inline-flex h-8 w-full items-center justify-center rounded-[8px] border border-teal/30 bg-white text-xs font-bold text-teal transition hover:border-teal hover:bg-teal/10"
        >
          {labels.open}
        </Link>
      ) : null}
    </section>
  );
}

function SidebarSection({
  icon: Icon,
  title,
  count,
  open,
  onToggle,
  locale,
  children,
}: {
  icon: LucideIcon;
  title: string;
  count?: string;
  open: boolean;
  onToggle: () => void;
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line pt-4">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 text-start"
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          {count ? (
            <span className="grid h-6 min-w-6 place-items-center rounded-full bg-teal/10 px-2 text-xs font-bold text-teal">
              {count}
            </span>
          ) : (
            <Icon className="h-4 w-4 text-teal" />
          )}
          <span className="truncate text-sm font-bold text-ink">{title}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 text-ink-soft transition ${open ? "" : locale === "ar" ? "rotate-90" : "-rotate-90"}`}
        />
      </button>
      {open ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}

function LegalContextControls({
  copy,
  contextEntries,
  contextSource,
  sourceQuery,
  selectedDocSlug,
  selectedDoc,
  selectedSources,
  filteredDocuments,
  documentsLoading,
  facts,
  onContextSourceChange,
  onSourceQueryChange,
  onSelectedDocSlugChange,
  onAddDocumentSource,
  onRemoveSource,
  onFactsChange,
}: {
  copy: WorkCopy;
  contextEntries: Array<[WorkAssistantContext, string]>;
  contextSource: WorkAssistantContext;
  sourceQuery: string;
  selectedDocSlug: string;
  selectedDoc: LegalDocument | null;
  selectedSources: SelectedWorkSource[];
  filteredDocuments: LegalDocument[];
  documentsLoading: boolean;
  facts: string;
  onContextSourceChange: (context: WorkAssistantContext) => void;
  onSourceQueryChange: (value: string) => void;
  onSelectedDocSlugChange: (slug: string) => void;
  onAddDocumentSource: (doc: LegalDocument) => void;
  onRemoveSource: (key: string) => void;
  onFactsChange: (value: string) => void;
}) {
  return (
    <div className="space-y-4">
      <label className="block text-xs font-semibold text-ink-soft">
        {copy.sourceScope}
        <select
          value={contextSource}
          onChange={(event) => onContextSourceChange(event.target.value as WorkAssistantContext)}
          className="mt-2 h-10 w-full rounded-[8px] border border-line bg-white px-3 text-sm font-normal text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15"
        >
          {contextEntries.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <label className="block text-xs font-semibold text-ink-soft">
        {copy.documentsLabel}
        <span className="relative mt-2 block">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft/70" />
          <input
            value={sourceQuery}
            onChange={(event) => onSourceQueryChange(event.target.value)}
            placeholder={copy.documentSearch}
            className="h-10 w-full rounded-[8px] border border-line bg-white ps-9 pe-3 text-sm font-normal text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-teal focus:ring-2 focus:ring-teal/15"
          />
        </span>
      </label>

      <label className="block text-xs font-semibold text-ink-soft">
        {copy.chooseDocument}
        <select
          value={selectedDocSlug}
          onChange={(event) => onSelectedDocSlugChange(event.target.value)}
          className="mt-2 h-10 w-full rounded-[8px] border border-line bg-white px-3 text-sm font-normal text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15"
        >
          <option value="">{documentsLoading ? copy.loadingSources : copy.chooseDocument}</option>
          {filteredDocuments.map((doc) => (
            <option key={doc.id} value={doc.slug}>
              {doc.title}
            </option>
          ))}
        </select>
      </label>

      {selectedDoc ? (
        <button
          type="button"
          onClick={() => onAddDocumentSource(selectedDoc)}
          className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-[8px] border border-teal/40 bg-teal/5 px-3 text-xs font-bold text-teal transition hover:bg-teal/10"
        >
          <Plus className="h-3.5 w-3.5" />
          {copy.addDocument}
        </button>
      ) : (
        <p className="text-xs leading-5 text-ink-soft">
          {documentsLoading ? copy.loadingSources : copy.noDocuments}
        </p>
      )}

      <div>
        <p className="flex items-center justify-between gap-3 text-xs font-semibold text-ink-soft">
          <span>{copy.selectedSources}</span>
          {selectedSources.length ? (
            <span className="text-teal">{selectedSources.length}</span>
          ) : null}
        </p>
        <div className="mt-2 max-h-28 space-y-2 overflow-y-auto pe-1">
          {selectedSources.length ? (
            selectedSources.map((source) => (
              <div
                key={source.key}
                className="flex items-center justify-between gap-2 rounded-[8px] border border-line bg-white px-2.5 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">{source.label}</p>
                  {source.detail ? (
                    <p className="truncate text-[11px] text-ink-soft">{source.detail}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveSource(source.key)}
                  className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-ink-soft transition hover:bg-line hover:text-ink"
                  aria-label="Remove source"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          ) : (
            <p className="text-xs leading-5 text-ink-soft">{copy.noSources}</p>
          )}
        </div>
      </div>

      <label className="block text-xs font-semibold text-ink-soft">
        {copy.factsLabel}
        <textarea
          value={facts}
          onChange={(event) => onFactsChange(event.target.value)}
          maxLength={WORK_REQUEST_FACTS_LIMIT}
          placeholder={copy.factsPlaceholder}
          className="mt-2 min-h-[64px] w-full resize-none rounded-[8px] border border-line bg-white px-3 py-2 text-sm font-normal leading-6 text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-teal focus:ring-2 focus:ring-teal/15"
        />
      </label>
    </div>
  );
}

function WorkHistoryList({
  copy,
  locale,
  sessions,
  activeSession,
  onSelectSession,
  onArchiveSession,
}: {
  copy: WorkCopy;
  locale: Locale;
  sessions: WorkSession[];
  activeSession: string;
  onSelectSession: (sessionId: string) => void;
  onArchiveSession: (sessionId: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="max-h-[26vh] space-y-1 overflow-y-auto pe-1">
        {sessions.length ? (
          sessions.map((session) => {
            const active = activeSession === session.id;
            return (
              <div
                key={session.id}
                className={`group flex items-center rounded-[8px] transition ${
                  active ? "bg-teal/5 text-ink" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSession(session.id)}
                  className="grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-2 px-2.5 py-2 text-start"
                >
                  <span className="min-w-0 truncate text-xs font-semibold">
                    {session.title[locale]}
                  </span>
                  <span className="text-[11px] text-ink-soft">{session.updatedAt}</span>
                  <span className="col-span-2 flex items-center gap-2">
                    <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-teal" : "bg-line"}`} />
                    <span className="min-w-0 truncate text-[11px] text-ink-soft">
                      {session.summary[locale]}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onArchiveSession(session.id)}
                  className="me-1 grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink-soft opacity-0 transition hover:bg-white hover:text-teal group-hover:opacity-100 focus:opacity-100"
                  aria-label={copy.archiveSession}
                  title={copy.archiveSession}
                >
                  <Archive className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        ) : (
          <p className="rounded-[8px] border border-dashed border-line bg-white px-3 py-3 text-xs leading-5 text-ink-soft">
            {copy.noHistory}
          </p>
        )}
      </div>
      {sessions.length ? (
        <button type="button" className="text-xs font-bold text-teal transition hover:text-petrol">
          {copy.allHistory}
        </button>
      ) : null}
    </div>
  );
}

function SidebarAccount({
  copy,
  collapsed,
  userLabel,
  userRole,
}: {
  copy: WorkCopy;
  collapsed: boolean;
  userLabel: string;
  userRole: string;
}) {
  return (
    <div className="border-t border-line px-5 py-4">
      <div className={`flex items-center gap-3 ${collapsed ? "justify-center" : ""}`}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-teal/25 text-xs font-bold text-petrol">
          {userLabel.slice(0, 2).toUpperCase()}
        </span>
        {!collapsed ? (
          <>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink">{userLabel}</p>
              <p className="truncate text-xs text-ink-soft">{userRole}</p>
            </div>
            <button
              type="button"
              className="grid h-8 w-8 place-items-center rounded-[8px] text-ink-soft transition hover:bg-surface-2 hover:text-ink"
              aria-label={copy.settings}
            >
              <Settings2 className="h-4 w-4" />
            </button>
          </>
        ) : null}
      </div>

      {!collapsed ? <div className="mt-3 h-px bg-line/70" /> : null}
    </div>
  );
}

function CollapsedSidebarButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="grid h-11 w-12 place-items-center rounded-[10px] border border-line bg-white text-ink-soft transition hover:border-teal hover:text-teal"
      aria-label={label}
      title={label}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

function WorkHeader({
  copy,
  locale,
  title,
  subtitle,
  sidebarCollapsed,
  onToggleSidebar,
  onOpenMobileSidebar,
}: {
  copy: WorkCopy;
  locale: Locale;
  title: string;
  subtitle: string;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onOpenMobileSidebar: () => void;
}) {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-line bg-white/90 px-4 backdrop-blur-xl sm:h-20 sm:px-8 lg:h-[92px] lg:px-10">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="grid h-9 w-9 place-items-center rounded-[10px] border border-line bg-white text-ink-soft shadow-sm lg:hidden"
          aria-label={copy.openSidebar}
        >
          <Menu className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onToggleSidebar}
          className="hidden h-9 w-9 place-items-center rounded-[10px] border border-line bg-white text-ink-soft shadow-sm transition hover:border-teal hover:text-teal lg:grid"
          aria-label={sidebarCollapsed ? copy.expandSidebar : copy.collapseSidebar}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate font-display text-lg font-extrabold text-ink sm:text-xl">
              {title}
            </h1>
            <Scale className="h-4 w-4 shrink-0 text-teal" />
          </div>
          <p className="mt-1 flex min-w-0 items-center gap-1 text-xs font-medium text-ink-soft">
            <ChevronDown className={`h-3.5 w-3.5 ${locale === "fr" ? "-rotate-90" : ""}`} />
            <span className="truncate">{subtitle}</span>
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <BrandMark className="[&>img]:h-9 [&>img]:w-9 [&>span]:hidden sm:[&>span]:inline" />
      </div>
    </header>
  );
}

function ChatEmptyState({ copy }: { copy: WorkCopy }) {
  return (
    <div className="flex h-full min-h-[340px] items-center justify-center">
      <div className="mx-auto max-w-2xl text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-teal/10 text-teal">
          <Bot className="h-8 w-8" />
        </div>
        <h2 className="mt-7 font-display text-2xl font-extrabold text-ink sm:text-3xl">
          {copy.welcomeTitle}
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-ink-soft">{copy.welcomeText}</p>
      </div>
    </div>
  );
}

function ChatMessage({
  message,
  locale,
  typing = false,
  onTypingDone,
}: {
  message: Message;
  locale: Locale;
  typing?: boolean;
  onTypingDone?: () => void;
}) {
  const isUser = message.role === "user";
  const isSystem = message.role === "system";
  const text = message.body[locale];

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[86%] rounded-[18px] px-4 py-3 text-sm leading-7 shadow-sm ${
          isUser
            ? "bg-petrol text-white"
            : isSystem
              ? "border border-teal/20 bg-teal/10 text-teal"
              : "border border-line bg-white text-ink"
        }`}
      >
        {message.status === "thinking" ? (
          <TypingIndicator label={text} />
        ) : message.role === "assistant" ? (
          <div>
            <AssistantReply text={text} typing={typing} onDone={onTypingDone} />
            {!typing && message.response ? (
              <StructuredWorkResult response={message.response} locale={locale} />
            ) : null}
          </div>
        ) : (
          <div className="whitespace-pre-line">{text}</div>
        )}
      </div>
    </div>
  );
}

function StructuredWorkResult({
  response,
  locale,
}: {
  response: WorkAssistantResponse;
  locale: Locale;
}) {
  const [showAllCitations, setShowAllCitations] = useState(false);
  const [selectedLegalCitation, setSelectedLegalCitation] =
    useState<WorkAssistantLegalCitation | null>(null);
  const citationDocumentQuery = useQuery({
    queryKey: ["work-citation-document", selectedLegalCitation?.documentSlug, locale],
    queryFn: () => api.legalDocument(selectedLegalCitation!.documentSlug!, locale),
    enabled: Boolean(selectedLegalCitation?.documentSlug),
  });
  const fullCitationArticle = citationDocumentQuery.data?.articles.find(
    (article) => article.id === selectedLegalCitation?.articleId,
  );

  useEffect(() => {
    if (!selectedLegalCitation) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setSelectedLegalCitation(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedLegalCitation]);
  const labels =
    locale === "fr"
      ? {
          intent: "Intention détectée",
          citations: "Sources vérifiées",
          missing: "Informations manquantes",
          calculation: "Résultat de l'outil",
          coverage: "Couverture de la recherche",
          coverageMode: "Mode",
          scanned: "Articles analysés",
          matches: "Articles correspondants",
          complete: "Couverture complète",
          incomplete: "Couverture limitée",
          warnings: "Points de vigilance",
          next: "Étapes proposées",
          article: "Article",
          showAllSources: (count: number) => `Afficher toutes les sources (${count})`,
          hideSources: "Réduire les sources",
          sourcePreview: "Aperçu de la source juridique",
          fullArticle: "Texte intégral de l'article",
          closePreview: "Fermer l'aperçu",
          loadingArticle: "Chargement du texte intégral...",
        }
      : {
          intent: "نوع الطلب المكتشف",
          citations: "المصادر الموثقة",
          missing: "المعطيات الناقصة",
          calculation: "نتيجة الأداة",
          coverage: "تغطية البحث القانوني",
          coverageMode: "النمط",
          scanned: "الفصول التي شملها البحث",
          matches: "الفصول المطابقة",
          complete: "تغطية كاملة",
          incomplete: "تغطية محدودة",
          warnings: "تنبيهات التحقق",
          next: "الخطوات المقترحة",
          article: "الفصل",
          showAllSources: (count: number) => `عرض جميع المصادر (${count})`,
          hideSources: "إخفاء المصادر الإضافية",
          sourcePreview: "معاينة المصدر القانوني",
          fullArticle: "النص الكامل للفصل",
          closePreview: "إغلاق المعاينة",
          loadingArticle: "جاري تحميل النص الكامل...",
        };
  const visibleCitations = showAllCitations
    ? response.citations
    : response.citations.slice(0, 2);
  const payroll = response.toolResults.find(
    (result) => result.tool === "payroll.calculate" && result.success && result.data,
  );
  const payrollFields = payroll?.data
    ? [
        [locale === "fr" ? "Brut" : "الأجر الخام", payroll.data.gross],
        [locale === "fr" ? "CNSS salarié" : "مساهمة الأجير CNSS", payroll.data.employeeCnss],
        [locale === "fr" ? "IRPP mensuel" : "الضريبة الشهرية IRPP", payroll.data.irppMonthly],
        [locale === "fr" ? "CSS mensuelle" : "المساهمة الشهرية CSS", payroll.data.cssMonthly],
        [locale === "fr" ? "Net à payer" : "صافي المبلغ المستحق", payroll.data.netPayable],
      ].filter(([, value]) => typeof value === "number")
    : [];
  const wageSource = payroll?.data?.wageSource as Record<string, unknown> | undefined;
  const wageBreakdown = payroll?.data?.wageBreakdown as Record<string, unknown> | undefined;

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-3 text-xs leading-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-ink-soft">{labels.intent}</span>
        <span className="rounded-full bg-teal/10 px-2.5 py-1 font-bold text-teal">
          {humanizeWorkIntent(response.intent, locale)}
        </span>
        <span
          className={`rounded-full px-2.5 py-1 font-bold ${
            response.status === "completed"
              ? "bg-emerald-50 text-emerald-700"
              : "bg-amber-50 text-amber-700"
          }`}
        >
          {humanizeWorkStatus(response.status, locale)}
        </span>
      </div>

      {response.coverage ? (
        <section className="rounded-xl border border-teal/20 bg-teal/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-extrabold text-ink">{labels.coverage}</h3>
            <span
              className={`rounded-full px-2.5 py-1 font-bold ${
                response.coverage.scanComplete
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {response.coverage.scanComplete ? labels.complete : labels.incomplete}
            </span>
          </div>
          <dl className="mt-2 grid gap-2 sm:grid-cols-3">
            <div className="rounded-lg bg-white px-3 py-2">
              <dt className="text-ink-soft">{labels.coverageMode}</dt>
              <dd className="font-bold text-ink">
                {response.coverage.mode === "exhaustive"
                  ? locale === "fr"
                    ? "Exhaustif"
                    : "شامل"
                  : locale === "fr"
                    ? "Rapide"
                    : "سريع"}
              </dd>
            </div>
            <div className="rounded-lg bg-white px-3 py-2">
              <dt className="text-ink-soft">{labels.scanned}</dt>
              <dd className="font-bold text-ink">
                {response.coverage.articlesScanned ?? "—"}
                {response.coverage.totalArticles !== null
                  ? ` / ${response.coverage.totalArticles}`
                  : ""}
              </dd>
            </div>
            <div className="rounded-lg bg-white px-3 py-2">
              <dt className="text-ink-soft">{labels.matches}</dt>
              <dd className="font-bold text-ink">
                {response.coverage.matchingArticles ?? "—"}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      {payrollFields.length ? (
        <section className="rounded-xl border border-teal/20 bg-teal/5 p-3">
          <h3 className="font-extrabold text-ink">{labels.calculation}</h3>
          <dl className="mt-2 grid gap-2 sm:grid-cols-2">
            {payrollFields.map(([label, value]) => (
              <div key={String(label)} className="flex justify-between gap-3 rounded-lg bg-white px-3 py-2">
                <dt className="text-ink-soft">{String(label)}</dt>
                <dd className="font-bold text-ink">{Number(value).toFixed(3)}</dd>
              </div>
            ))}
          </dl>
          {wageSource && wageBreakdown ? (
            <div className="mt-3 rounded-lg border border-teal/15 bg-white px-3 py-2 text-ink-soft">
              <p className="font-bold text-ink">
                {locale === "fr" ? "Grille salariale appliquée" : "جدول الأجور المعتمد"}
              </p>
              <p className="mt-1">
                {String(wageSource.agreementTitle || "")}
                {wageSource.workerGroup ? ` — ${String(wageSource.workerGroup)}` : ""}
              </p>
              <p className="mt-1">
                {locale === "fr" ? "Classe" : "الصنف"}: {String(wageSource.classLabel || "—")}
                {wageSource.degree ? ` — ${locale === "fr" ? "degré" : "الدرجة"} ${String(wageSource.degree)}` : ""}
              </p>
              <p className="mt-1">
                {locale === "fr" ? "Minimum de la grille" : "الحد الأدنى حسب الجدول"}: {Number(wageBreakdown.tableMinimumBase || 0).toFixed(3)}
                {wageBreakdown.payUnit === "hourly" && wageBreakdown.weeklyHours
                  ? ` (${String(wageBreakdown.weeklyHours)} ${locale === "fr" ? "h/semaine" : "ساعة أسبوعيًا"})`
                  : ""}
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {response.missingInputs.length ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <h3 className="font-extrabold text-amber-900">{labels.missing}</h3>
          <ul className="mt-2 space-y-1 text-amber-900">
            {response.missingInputs.map((item) => (
              <li key={item.field}>
                <strong>{item.label}:</strong> {item.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {response.citations.length ? (
        <section>
          <h3 className="font-extrabold text-ink">{labels.citations}</h3>
          <div className="mt-2 space-y-2">
            {visibleCitations.map((citation) => {
              if (citation.type === "file") {
                return (
                  <div
                    key={citation.id}
                    className="rounded-xl border border-teal/20 bg-teal/5 p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2 font-bold text-teal">
                      <span>[{citation.id}]</span>
                      <FileText className="h-3.5 w-3.5" />
                      <span>{citation.fileName}</span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-ink-soft">
                        {formatFileLocator(citation.locator, locale)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-3 text-ink-soft">{citation.excerpt}</p>
                  </div>
                );
              }
              const content = (
                <>
                  <div className="flex flex-wrap items-center gap-2 font-bold text-teal">
                    <span>[{citation.id}]</span>
                    <span>{citation.documentTitle}</span>
                    <span>
                      {labels.article} {citation.articleNumber}
                    </span>
                  </div>
                  {citation.sectionTitle ? (
                    <p className="mt-1 font-semibold text-ink-soft">{citation.sectionTitle}</p>
                  ) : null}
                  <p className="mt-1 line-clamp-3 text-ink-soft">{citation.excerpt}</p>
                </>
              );
              return (
                <button
                  key={citation.id}
                  type="button"
                  onClick={() => setSelectedLegalCitation(citation)}
                  className="block w-full rounded-xl border border-line bg-surface-2 p-3 text-start transition hover:border-teal/30 hover:bg-teal/5 focus:outline-none focus:ring-2 focus:ring-teal/20"
                >
                  {content}
                </button>
              );
            })}
          </div>
          {response.citations.length > 2 ? (
            <button
              type="button"
              aria-expanded={showAllCitations}
              onClick={() => setShowAllCitations((value) => !value)}
              className="mt-2 rounded-lg border border-line bg-white px-3 py-1.5 font-bold text-teal transition hover:border-teal/30 hover:bg-teal/5"
            >
              {showAllCitations
                ? labels.hideSources
                : labels.showAllSources(response.citations.length)}
            </button>
          ) : null}
        </section>
      ) : null}

      {response.warnings.length ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <h3 className="font-extrabold text-amber-900">{labels.warnings}</h3>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-amber-900">
            {response.warnings.map((warning) => (
              <li key={warning}>{humanizeWorkWarning(warning, locale)}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {response.nextSteps.length ? (
        <section>
          <h3 className="font-extrabold text-ink">{labels.next}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {response.nextSteps.map((step, index) => (
              <span
                key={`${step.type}-${index}`}
                className="rounded-full border border-line bg-white px-3 py-1.5 font-semibold text-ink"
              >
                {step.label}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {selectedLegalCitation ? (
        <div
          className="fixed inset-0 z-[90] grid place-items-center bg-ink/40 px-4 py-6 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedLegalCitation(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={`citation-preview-${selectedLegalCitation.id}`}
            dir={locale === "ar" ? "rtl" : "ltr"}
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-[22px] border border-line bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-line bg-teal/5 px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="text-xs font-bold text-teal">{labels.sourcePreview}</p>
                <h2
                  id={`citation-preview-${selectedLegalCitation.id}`}
                  className="mt-1 font-display text-lg font-extrabold text-ink"
                >
                  {selectedLegalCitation.documentTitle}
                </h2>
                <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold text-ink-soft">
                  <span className="rounded-full bg-white px-2.5 py-1 text-teal">
                    [{selectedLegalCitation.id}]
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-1">
                    {labels.article} {selectedLegalCitation.articleNumber}
                  </span>
                  {selectedLegalCitation.sectionTitle ? (
                    <span className="rounded-full bg-white px-2.5 py-1">
                      {selectedLegalCitation.sectionTitle}
                    </span>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLegalCitation(null)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-white text-ink-soft transition hover:border-teal hover:text-teal"
                aria-label={labels.closePreview}
                title={labels.closePreview}
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              <h3 className="font-extrabold text-ink">{labels.fullArticle}</h3>
              {citationDocumentQuery.isLoading ? (
                <div className="mt-4 flex items-center gap-3 text-ink-soft">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal/30 border-t-teal" />
                  <span>{labels.loadingArticle}</span>
                </div>
              ) : (
                <div className="mt-3 whitespace-pre-wrap rounded-xl border border-line bg-surface-2 p-4 text-sm leading-7 text-ink">
                  {fullCitationArticle?.content || selectedLegalCitation.excerpt}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function formatFileLocator(locator: Record<string, unknown>, locale: Locale) {
  if (locator.kind === "page") {
    return `${locale === "fr" ? "Page" : "الصفحة"} ${locator.pageNumber}`;
  }
  if (locator.kind === "paragraph") {
    return `${locale === "fr" ? "Paragraphe" : "الفقرة"} ${locator.paragraphNumber}`;
  }
  if (locator.kind === "sheet_range") {
    return `${String(locator.sheetName || "")}!${String(locator.range || "")}`;
  }
  if (locator.kind === "line_range") {
    return `${locale === "fr" ? "Lignes" : "الأسطر"} ${locator.startLine}-${locator.endLine}`;
  }
  return locale === "fr" ? "Emplacement dans le fichier" : "موضع داخل الملف";
}

function humanizeWorkIntent(intent: WorkAssistantResponse["intent"], locale: Locale) {
  const labels: Record<WorkAssistantResponse["intent"], { ar: string; fr: string }> = {
    context_recall: { ar: "استرجاع معلومات", fr: "Rappel du contexte" },
    context_update: { ar: "حفظ معطيات", fr: "Mise à jour du contexte" },
    legal_question: { ar: "سؤال قانوني", fr: "Question juridique" },
    calculation: { ar: "حساب", fr: "Calcul" },
    draft: { ar: "صياغة", fr: "Rédaction" },
    review: { ar: "مراجعة", fr: "Révision" },
    research: { ar: "بحث قانوني", fr: "Recherche juridique" },
    case_analysis: { ar: "تحليل قضية", fr: "Analyse de dossier" },
  };
  return labels[intent][locale];
}

function humanizeWorkStatus(status: WorkAssistantResponse["status"], locale: Locale) {
  const labels: Record<WorkAssistantResponse["status"], { ar: string; fr: string }> = {
    completed: { ar: "مكتمل", fr: "Terminé" },
    needs_input: { ar: "ينتظر معطيات", fr: "Informations requises" },
    blocked: { ar: "متوقف", fr: "Bloqué" },
  };
  return labels[status][locale];
}

function humanizeWorkWarning(warning: string, locale: Locale) {
  const warningCode = warning.split(":", 1)[0];
  const messages: Record<string, { ar: string; fr: string }> = {
    attachment_needs_ocr: {
      ar: "الملف المرفق لا يحتوي على نص قابل للاستخراج ويحتاج إلى OCR قبل مراجعته.",
      fr: "Le fichier joint ne contient pas de texte extractible et nécessite un OCR.",
    },
    attachment_not_ready: {
      ar: "تعذر استخدام أحد الملفات المرفقة لأن معالجته لم تكتمل.",
      fr: "Un fichier joint n'a pas pu être utilisé car son traitement n'est pas terminé.",
    },
    attachment_context_truncated: {
      ar: "تم اختيار الأجزاء الأكثر صلة من الملف ضمن حد السياق؛ قد لا تشمل الإجابة كامل الملف.",
      fr: "Les passages les plus pertinents ont été sélectionnés dans la limite du contexte; la réponse peut ne pas couvrir tout le fichier.",
    },
    prompt_legal_context_truncated: {
      ar: "تم اختصار جزء من السياق القانوني بسبب طول النص؛ لذلك قد لا تكون الإجابة شاملة.",
      fr: "Une partie du contexte juridique a été tronquée en raison de sa longueur; la réponse peut donc être incomplète.",
    },
    no_legal_sources_found: {
      ar: "لم يتم العثور على مصدر قانوني مرتبط بما يكفي بهذا السؤال.",
      fr: "Aucune source juridique suffisamment pertinente n'a été trouvée pour cette question.",
    },
    legal_corpus_gap: {
      ar: "اكتمل البحث التلقائي، لكن قاعدة النصوص أو فهرستها لا تحتوي حاليًا على حكم موثوق يكفي للإجابة.",
      fr: "La recherche automatique est terminée, mais le corpus ou son index ne contient pas encore de disposition suffisamment fiable.",
    },
    automatic_search_expanded: {
      ar: "وسّع النظام مصطلحات البحث القانونية تلقائيًا بعد عدم كفاية البحث الأول.",
      fr: "Le système a automatiquement élargi les termes juridiques après l'échec de la première recherche.",
    },
    automatic_document_catalog_truncated: {
      ar: "تجاوز عدد الوثائق حد الفحص الآمن؛ يلزم توسيع الفهرسة قبل اعتبار البحث شاملاً.",
      fr: "Le nombre de documents dépasse la limite d'analyse sûre; l'index doit être étendu avant de considérer la recherche comme exhaustive.",
    },
    model_failed_to_cite_retrieved_sources: {
      ar: "عثر النظام على مصادر، لكن النموذج لم يستشهد بها بصورة صحيحة، لذلك تم حجب الإجابة.",
      fr: "Le système a trouvé des sources, mais le modèle ne les a pas citées correctement; la réponse a été bloquée.",
    },
    no_general_legal_documents_found: {
      ar: "لا توجد وثيقة قانونية عامة منشورة ومفهرسة تطابق اللغة والسياق الحاليين.",
      fr: "Aucun texte juridique général publié et indexé ne correspond à la langue et au contexte actuels.",
    },
    no_matching_legal_articles_found: {
      ar: "تم العثور على الوثائق القانونية، لكن لم يُعثر داخلها على فصل يطابق مصطلحات السؤال.",
      fr: "Des textes juridiques sont disponibles, mais aucun article ne correspond aux termes de la question.",
    },
    all_candidates_below_relevance_threshold: {
      ar: "الفصول المرشحة كانت ضعيفة الصلة، لذلك لم يعتمدها النظام كمصادر.",
      fr: "Les articles candidats étaient trop peu pertinents pour être retenus comme sources.",
    },
    selected_document_query_too_broad: {
      ar: "الطلب عام جدًا بالنسبة إلى الوثيقة المختارة؛ أضف موضوعًا أو رقم فصل.",
      fr: "La demande est trop générale pour le document sélectionné; ajoutez un thème ou un numéro d'article.",
    },
    selected_document_no_matching_articles: {
      ar: "لم يُعثر داخل الوثيقة المختارة على فصل مرتبط بالسؤال.",
      fr: "Aucun article lié à la question n'a été trouvé dans le document sélectionné.",
    },
    legal_answer_missing_verified_citations: {
      ar: "تم إيقاف الإجابة القانونية لأنها لا تستند إلى إحالات تم التحقق منها.",
      fr: "La réponse juridique a été bloquée car elle ne repose sur aucune citation vérifiée.",
    },
    legal_coverage_incomplete: {
      ar: "المصادر الحالية لا تكفي لتقديم حصر نهائي أو شامل لكل الحالات.",
      fr: "Les sources actuelles ne suffisent pas pour fournir une liste définitive ou exhaustive.",
    },
    retrieval_matches_truncated: {
      ar: "اكتمل فحص نطاق الوثائق، لكن عدد الفصول المطابقة تجاوز حد الأمان ولم تُجمع كل النتائج؛ لا تعتبر الإجابة شاملة.",
      fr: "Le périmètre documentaire a été analysé, mais le nombre de correspondances a dépassé la limite de sécurité; la réponse ne doit pas être considérée comme exhaustive.",
    },
    collective_agreement_scope_required: {
      ar: "حدّد القطاع أو الاتفاقية المشتركة المعنية حتى لا تختلط أحكام قطاعات مختلفة.",
      fr: "Précisez le secteur ou la convention collective applicable afin d'éviter de mélanger plusieurs secteurs.",
    },
    out_of_scope_collective_agreements_removed: {
      ar: "تم استبعاد اتفاقيات قطاعية لأن القطاع غير محدد أو لأنها لا تطابق قطاع مساحة العمل.",
      fr: "Des conventions sectorielles ont été exclues car le secteur n'est pas défini ou ne correspond pas à l'espace de travail.",
    },
    low_relevance_sources_removed: {
      ar: "تم استبعاد مصادر ضعيفة الصلة بالسؤال قبل إعداد الإجابة.",
      fr: "Les sources faiblement liées à la question ont été exclues avant la réponse.",
    },
    model_calculation_conflict_replaced: {
      ar: "تم تصحيح أرقام الرد لتطابق نتيجة أداة الحساب الموثوقة.",
      fr: "Les chiffres de la réponse ont été corrigés pour correspondre au résultat de l'outil de calcul.",
    },
    unexecuted_action_claim_corrected: {
      ar: "تم تصحيح ادعاء بتنفيذ إجراء لم يُنفذ فعليًا.",
      fr: "Une affirmation d'action exécutée a été corrigée, car aucune action n'a réellement été lancée.",
    },
    invalid_citation_removed: {
      ar: "تم حذف إحالة غير صالحة من الرد.",
      fr: "Une citation non valide a été retirée de la réponse.",
    },
  };
  const translated = messages[warningCode]?.[locale];
  if (translated) return translated;
  if (/^[a-z0-9_:-]+$/i.test(warning)) {
    return locale === "fr"
      ? "Une partie de la réponse n'a pas pu être entièrement vérifiée."
      : "تعذر التحقق الكامل من جزء من الإجابة.";
  }
  return warning;
}

function TypingIndicator({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 text-ink-soft">
      <span className="flex h-6 items-center gap-1.5">
        {[0, 1, 2].map((item) => (
          <span
            key={item}
            className="h-2 w-2 animate-bounce rounded-full bg-teal"
            style={{ animationDelay: `${item * 140}ms` }}
          />
        ))}
      </span>
      <span className="text-sm font-semibold">{label}</span>
    </div>
  );
}

function AssistantReply({
  text,
  typing,
  onDone,
}: {
  text: string;
  typing: boolean;
  onDone?: () => void;
}) {
  const [visibleLength, setVisibleLength] = useState(() => (typing ? 0 : text.length));

  useEffect(() => {
    if (!typing) {
      setVisibleLength(text.length);
      return;
    }

    setVisibleLength(0);
    let current = 0;
    const step = Math.max(8, Math.ceil(text.length / 120));
    const timer = window.setInterval(() => {
      current = Math.min(text.length, current + step);
      setVisibleLength(current);
      if (current >= text.length) {
        window.clearInterval(timer);
        onDone?.();
      }
    }, 18);

    return () => window.clearInterval(timer);
  }, [onDone, text, typing]);

  const visibleText = typing ? text.slice(0, visibleLength) : text;

  return (
    <div>
      <MarkdownMessage text={visibleText} />
      {typing && visibleLength < text.length ? (
        <span className="ms-1 inline-block h-4 w-1.5 translate-y-0.5 animate-pulse rounded-full bg-teal" />
      ) : null}
    </div>
  );
}

function ChatComposer({
  copy,
  locale,
  draft,
  mode,
  modes,
  modeMenuOpen,
  loading,
  uploading,
  attachments,
  onDraftChange,
  onSubmit,
  onKeyDown,
  onToggleModeMenu,
  onSelectMode,
  onAttachFile,
  onRemoveAttachment,
}: {
  copy: WorkCopy;
  locale: Locale;
  draft: string;
  mode: WorkAssistantMode;
  modes: Array<[WorkAssistantMode, { title: string; text: string }]>;
  modeMenuOpen: boolean;
  loading: boolean;
  uploading: boolean;
  attachments: WorkAiAttachment[];
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onToggleModeMenu: () => void;
  onSelectMode: (mode: WorkAssistantMode) => void;
  onAttachFile: (file: File) => void;
  onRemoveAttachment: (attachmentId: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 px-3 pb-3 sm:px-8 sm:pb-5 lg:px-10">
      <div className="pointer-events-auto mx-auto w-full max-w-[960px]">
        <div className="relative rounded-[18px] border border-line bg-white p-3 shadow-[0_12px_34px_rgba(15,43,62,0.10)]">
          {modeMenuOpen ? (
            <div className="absolute bottom-[calc(100%+0.5rem)] start-3 z-20 w-[min(24rem,calc(100vw-2rem))] rounded-[16px] border border-line bg-white p-2 shadow-xl">
              <p className="px-2 py-1 text-xs font-bold text-ink-soft">{copy.modeLabel}</p>
              <div className="grid gap-1">
                {modes.map(([id, item]) => {
                  const Icon = modeIcon[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectMode(id)}
                      className={`flex items-start gap-2 rounded-[10px] px-2.5 py-2 text-start transition ${
                        mode === id ? "bg-teal/10 text-ink" : "hover:bg-surface-2"
                      }`}
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-ink">{item.title}</span>
                        <span className="mt-0.5 line-clamp-1 text-[11px] text-ink-soft">
                          {item.text}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {attachments.length ? (
            <div className="mb-2 flex flex-wrap gap-2 px-1">
              {attachments.slice(0, 5).map((attachment) => (
                <span
                  key={attachment.id}
                  className="inline-flex max-w-full items-center gap-2 rounded-full border border-teal/20 bg-teal/5 px-2.5 py-1 text-xs text-ink"
                  title={attachment.errorMessage || attachment.fileName}
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-teal" />
                  <span className="max-w-48 truncate font-semibold">{attachment.fileName}</span>
                  <span
                    className={
                      attachment.parseStatus === "completed"
                        ? "text-emerald-700"
                        : attachment.parseStatus === "failed"
                          ? "text-red-700"
                          : "text-amber-700"
                    }
                  >
                    {attachment.parseStatus === "completed"
                      ? attachment.ocr
                        ? `OCR${attachment.ocr.confidence != null ? ` ${Math.round(attachment.ocr.confidence * 100)}%` : ""}`
                        : locale === "fr"
                          ? "lu"
                          : "تمت القراءة"
                      : attachment.parseStatus === "needs_ocr"
                        ? "OCR"
                        : attachment.parseStatus}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(attachment.id)}
                    className="rounded-full p-0.5 text-ink-soft transition hover:bg-white hover:text-red-600"
                    aria-label={locale === "fr" ? "Retirer le fichier" : "إزالة الملف"}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <div className="flex items-end gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.xlsx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onAttachFile(file);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || attachments.length >= 5}
              className="grid h-12 w-12 shrink-0 place-items-center rounded-[12px] border border-line bg-surface-2 text-ink-soft transition hover:border-teal hover:text-teal"
              aria-label={copy.attach}
            >
              {uploading ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal/30 border-t-teal" />
              ) : (
                <Paperclip className="h-5 w-5" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleModeMenu}
              className="grid h-12 w-12 shrink-0 place-items-center rounded-[12px] border border-line bg-surface-2 text-ink-soft transition hover:border-teal hover:text-teal"
              aria-label={copy.workSettings}
            >
              <SlidersHorizontal className="h-5 w-5" />
            </button>
            <textarea
              value={draft}
              onChange={(event) => onDraftChange(event.target.value)}
              onKeyDown={onKeyDown}
              maxLength={WORK_REQUEST_MESSAGE_LIMIT}
              placeholder={copy.inputPlaceholder}
              rows={1}
              dir={locale === "ar" ? "rtl" : "ltr"}
              className="max-h-36 min-h-12 flex-1 resize-none rounded-[12px] border border-line bg-white px-4 py-3 text-sm leading-6 text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-teal focus:ring-2 focus:ring-teal/15"
            />
            <ChatSendButton
              draft={draft}
              loading={loading}
              label={copy.send}
              locale={locale}
              onSubmit={onSubmit}
            />
          </div>
        </div>
        <p className="mt-3 text-center text-xs text-ink-soft">{copy.disclaimer}</p>
      </div>
    </div>
  );
}

function MarkdownMessage({ text }: { text: string }) {
  const blocks = parseMarkdownBlocks(text);

  return (
    <div className="space-y-3">
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          const Heading = block.level === 1 ? "h3" : block.level === 2 ? "h4" : "h5";
          return (
            <Heading key={index} className="font-display text-base font-bold leading-7 text-ink">
              {renderInlineMarkdown(block.text)}
            </Heading>
          );
        }

        if (block.type === "list") {
          const List = block.ordered ? "ol" : "ul";
          return (
            <List
              key={index}
              className={`space-y-1 ps-5 ${block.ordered ? "list-decimal" : "list-disc"}`}
            >
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInlineMarkdown(item)}</li>
              ))}
            </List>
          );
        }

        if (block.type === "table") {
          return (
            <div
              key={index}
              className="overflow-x-auto rounded-[10px] border border-line bg-surface"
            >
              <table className="min-w-full border-collapse text-xs">
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr
                      key={rowIndex}
                      className={rowIndex === 0 ? "bg-teal/5 font-semibold text-ink" : ""}
                    >
                      {row.map((cell, cellIndex) => {
                        const Cell = rowIndex === 0 ? "th" : "td";
                        return (
                          <Cell
                            key={cellIndex}
                            className="border-b border-line px-3 py-2 text-start align-top last:border-b"
                          >
                            {renderInlineMarkdown(cell)}
                          </Cell>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === "divider") {
          return <div key={index} className="my-3 h-px bg-line" />;
        }

        return (
          <p key={index} className="whitespace-pre-line">
            {renderInlineMarkdown(block.text)}
          </p>
        );
      })}
    </div>
  );
}

type MarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "table"; rows: string[][] }
  | { type: "divider" };

function parseMarkdownBlocks(text: string): MarkdownBlock[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];

  function flushParagraph() {
    if (!paragraph.length) return;
    blocks.push({ type: "paragraph", text: paragraph.join("\n").trim() });
    paragraph = [];
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ type: "divider" });
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      blocks.push({
        type: "heading",
        level: Math.min(heading[1].length, 3) as 1 | 2 | 3,
        text: heading[2],
      });
      continue;
    }

    const tableRows: string[][] = [];
    while (index < lines.length && /^\|.+\|$/.test(lines[index].trim())) {
      const row = lines[index]
        .trim()
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim());
      const isSeparator = row.every((cell) => /^:?-{3,}:?$/.test(cell));
      if (!isSeparator) tableRows.push(row);
      index += 1;
    }
    if (tableRows.length) {
      flushParagraph();
      blocks.push({ type: "table", rows: tableRows });
      index -= 1;
      continue;
    }

    const unordered = trimmed.match(/^[-*]\s+(.+)$/);
    const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      const items: string[] = [];
      const orderedList = Boolean(ordered);
      while (index < lines.length) {
        const current = lines[index].trim();
        const itemMatch = orderedList
          ? current.match(/^\d+[.)]\s+(.+)$/)
          : current.match(/^[-*]\s+(.+)$/);
        if (!itemMatch) break;
        items.push(itemMatch[1]);
        index += 1;
      }
      blocks.push({ type: "list", ordered: orderedList, items });
      index -= 1;
      continue;
    }

    paragraph.push(line);
  }

  flushParagraph();
  return blocks;
}

function renderInlineMarkdown(text: string) {
  const cleanText = text
    .replace(/^\s{0,3}#{1,6}\s+/, "")
    .replace(/\s{2,}/g, " ");
  const parts = cleanText.split(/(\*\*[^*]+\*\*|(?<!\*)\*[^*\n]+\*(?!\*))/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={index} className="font-bold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return (
        <em key={index} className="italic text-ink-soft">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}
