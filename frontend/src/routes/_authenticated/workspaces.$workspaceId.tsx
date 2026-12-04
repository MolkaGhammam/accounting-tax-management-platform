import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpLeft,
  Bot,
  BriefcaseBusiness,
  Building2,
  FileText,
  FolderOpen,
  Gavel,
  Home,
  Inbox,
  Info,
  MessageCircle,
  MoreHorizontal,
  PencilLine,
  Plus,
  Scale,
  ScrollText,
  Search,
  Settings,
  FileSpreadsheet,
  Sparkles,
  Trash2,
  UserRound,
  UserPlus,
  UsersRound,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Receipt,
  HandCoins,
  GraduationCap,
  Layers,
  ShoppingCart,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n";
import { CompanyFiscalSteps } from "@/components/workspace/CompanyFiscalSteps";
import { CompanyVatPanel } from "@/components/workspace/CompanyVatPanel";
import { CompanyRsPanel } from "@/components/workspace/CompanyRsPanel";
import { CompanyTfpPanel } from "@/components/workspace/CompanyTfpPanel";
import { CompanyMonthlyDeclarationPanel } from "@/components/workspace/CompanyMonthlyDeclarationPanel";
import { FiscalDocumentsPanel } from "@/components/workspace/FiscalDocumentsPanel";
import { CompanyDeclarationPaperPanel } from "@/components/workspace/CompanyDeclarationPaperPanel";
import { PortalSubmissionsPanel } from "@/components/workspace/PortalSubmissionsPanel";
import { PortalAuditLogPanel } from "@/components/workspace/PortalAuditLogPanel";
import { CompanyAccessCard } from "@/components/workspace/CompanyAccessCard";
import { FiscalCombobox } from "@/components/ui/fiscal-combobox";
import { LocalizedDateInput } from "@/components/ui/localized-date-input";
import {
  formatPortalContractType,
  formatPortalPosition,
  PORTAL_CONTRACT_TYPES,
} from "@/lib/portal-format";
import { getFiscalCopy } from "@/lib/fiscal-i18n";
import { getMissingCompanyDetails, type FiscalEditStep } from "@/lib/dashboard-metrics";
import {
  formatAgreementLabel,
  restDayLabel,
  weeklyHoursLabel,
} from "@/lib/tunisia-locations";
import {
  api,
  type WorkspaceClient,
  type WorkspaceDocument,
  type WorkspaceEmployee,
  type WorkspaceFolder,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { localizeDocumentTitle } from "@/lib/document-i18n";

type TabId =
  | "overview"
  | "info"
  | "vat"
  | "rs"
  | "tfp"
  | "sales"
  | "purchases"
  | "declaration"
  | "employees"
  | "submissions"
  | "audit"
  | "documents"
  | "ai"
  | "generated"
  | "declaration_paper"
  | "settings";

const VALID_TABS: TabId[] = [
  "overview",
  "info",
  "vat",
  "rs",
  "tfp",
  "sales",
  "purchases",
  "declaration",
  "employees",
  "submissions",
  "audit",
  "documents",
  "ai",
  "generated",
  "declaration_paper",
  "settings",
];

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId")({
  validateSearch: (search: Record<string, unknown>) => ({
    tab:
      typeof search.tab === "string" && VALID_TABS.includes(search.tab as TabId)
        ? (search.tab as TabId)
        : undefined,
    edit: search.edit === "1" || search.edit === true || search.edit === 1 ? "1" : undefined,
    step:
      search.step === "2" || search.step === "3" || search.step === "4" || search.step === "5"
        ? (Number(search.step) as 2 | 3 | 4 | 5)
        : undefined,
    focus: typeof search.focus === "string" && search.focus.trim() ? search.focus.trim() : undefined,
  }),
  component: ClientWorkspacePage,
});

const kindIcons: Record<WorkspaceClient["kind"], LucideIcon> = {
  company: Building2,
  individual: UserRound,
  case: Gavel,
  office: BriefcaseBusiness,
  other: FolderOpen,
};

const tabIcons: Record<TabId, LucideIcon> = {
  overview: Home,
  info: FileText,
  vat: Receipt,
  rs: HandCoins,
  tfp: GraduationCap,
  sales: Receipt,
  purchases: ShoppingCart,
  declaration: Layers,
  employees: UsersRound,
  submissions: Inbox,
  audit: ScrollText,
  documents: FolderOpen,
  ai: MessageCircle,
  generated: FileText,
  declaration_paper: FileSpreadsheet,
  settings: Settings,
};

const copy = {
  ar: {
    back: "مساحات العمل",
    breadcrumbRoot: "مساحات العمل",
    folderType: {
      company: "شركة",
      individual: "عميل فردي",
      case: "قضية",
      office: "مكتب",
      other: "مشروع آخر",
    },
    folderLabel: {
      company: "ملف شركة",
      individual: "ملف عميل",
      case: "ملف قضية",
      office: "ملف مكتب",
      other: "ملف مشروع",
    },
    assistant: "العمل مع المساعد الذكي",
    edit: "تعديل المعلومات",
    more: "المزيد",
    loading: "جاري تحميل المساحة...",
    notFound: "تعذر تحميل مساحة العمل.",
    tabs: {
      overview: "نظرة عامة",
      info: "ملف الشركة",
      vat: "أ.ق.م",
      rs: "الخصم من المورد",
      tfp: "أ.ت.م",
      sales: "المبيعات",
      purchases: "المشتريات",
      declaration: "التصريح الشهري",
      employees: "الموظفون",
      submissions: "الإرسالات",
      audit: "سجل التدقيق",
      documents: "المستندات",
      ai: "جلسات الذكاء الاصطناعي",
      generated: "الملفات المنشأة",
      declaration_paper: "المطبوعة الشهرية",
      settings: "الإعدادات",
    },
    summaryTitle: "ملخص عام",
    importantInfo: "بيانات الشركة",
    companyProfileTitle: "الملف الجبائي للشركة",
    manageCompany: "تعديل وإدارة الشركة",
    missingTitle: "بيانات ناقصة",
    missingHint: "اضغط على حقل للانتقال مباشرة إلى مكان تعبئته.",
    completeField: "إكمال",
    fieldLabels: {
      name: "الاسم",
      legal_form: "الشكل القانوني",
      matricule_fiscal: "المعرّف الجبائي",
      vat_code: "رمز أ.ق.م",
      category_code: "رمز الصنف",
      fiscal_regime: "النظام",
      fiscal_status: "الوضع الجبائي (تفعيل)",
      vat_status: "وضعية أ.ق.م",
      cnss_employer_number: "ضمان اجتماعي",
      legal_representative_name: "الممثل القانوني",
      accounting: "شهر الافتتاح / المحاسبة",
      employee_count: "عدد الموظفين",
      sector: "النشاط",
      location: "المقر",
    } as Record<string, string>,
    stepLabels: {
      2: "الهوية",
      3: "النظام",
      4: "الافتتاح",
      5: "التفعيل",
    } as Record<number, string>,
    companyAccess: {
      title: "الوصول الخاص بالشركة",
      new: "جديد",
      description: "امنح الشركة وصولاً محدوداً وآمناً لرفع ومشاركة المعلومات (الغيابات، السلف، المنح، الوثائق...).",
      create: "إنشاء وصول للشركة",
      learnMore: "معرفة المزيد حول الوصول المحدود",
    },
    legalContext: "السياق القانوني",
    recentSessions: "آخر جلسات الذكاء الاصطناعي",
    recentDocs: "المستندات الأخيرة",
    noSessions: "لا توجد جلسات محفوظة بعد داخل هذه المساحة.",
    noDocs: "لا توجد مستندات مرتبطة بهذه المساحة بعد.",
    emptyEmployees: "لم تتم إضافة سجلات موظفين بعد. سيظهر هذا التبويب لمساحات الشركات.",
    emptyGenerated: "الملفات التي ينشئها المساعد ستظهر هنا عندما يتم ربط الحفظ.",
    emptySettings: "إعدادات المشاركة والصلاحيات ستضاف في المرحلة التالية.",
    openAllInfo: "عرض كل المعلومات",
    completeInfo: "إكمال المعلومات",
    counts: {
      employees: "الموظفون",
      documents: "المستندات",
      sessions: "جلسات الذكاء الاصطناعي",
      generated: "الملفات المنشأة",
    },
    countUnits: {
      employee: "موظف",
      file: "ملف",
      session: "جلسة",
    },
    fieldFallback: "غير محدد",
    fields: {
      activity: "النشاط",
      location: "الموقع",
      address: "العنوان",
      country: "البلد",
      identifier: "المعرّف",
      commercialName: "الاسم التجاري",
      matriculeFiscal: "المعرّف الجبائي",
      fiscalRegime: "النظام الجبائي",
      vatStatus: "وضعية الأداء على القيمة المضافة",
      vatStatuses: { subject: "خاضع للأداء", not_subject: "غير خاضع", partial: "خضوع جزئي", unknown: "غير محدد" },
      bankAccounts: "RIB والحسابات البنكية",
      accountingExercise: "السنة المحاسبية الحالية",
      accountingYearStart: "بداية السنة المالية",
      accountingYearEnd: "نهاية السنة المالية",
      shareCapital: "رأس المال الاجتماعي",
      cnssEmployer: "رقم CNSS المؤجر",
      legalRepresentative: "الممثل القانوني",
      legalRepresentativeRole: "صفة الممثل القانوني",
      legalRepresentativeId: "معرّف الممثل القانوني",
      legalRepresentativePhone: "هاتف الممثل القانوني",
      legalRepresentativeEmail: "بريد الممثل القانوني",
      accountantName: "اسم المحاسب",
      accountantFirm: "مكتب المحاسبة",
      accountantPhone: "هاتف المحاسب",
      accountantEmail: "بريد المحاسب",
      fiscalYearArchive: "أرشيف السنوات المالية",
      fileStatus: "حالة ملف الشركة",
      fileStatuses: { active: "نشط", suspended: "موقوف", closed: "مغلق" },
      legalForm: "الشكل القانوني",
      agreement: "الاتفاقية المشتركة",
      legalField: "المجال القانوني",
      weeklyHours: "ساعات العمل",
      restDay: "يوم الراحة",
      contact: "جهة الاتصال",
      phone: "الهاتف",
      email: "البريد الإلكتروني",
      caseType: "نوع القضية",
      court: "المحكمة",
      status: "الوضعية",
      notes: "ملاحظات",
      createdAt: "تاريخ الإنشاء",
      updatedAt: "آخر تعديل",
    },
  },
  fr: {
    back: "Espaces de travail",
    breadcrumbRoot: "Espaces",
    folderType: {
      company: "Entreprise",
      individual: "Client individuel",
      case: "Dossier",
      office: "Cabinet",
      other: "Projet",
    },
    folderLabel: {
      company: "Dossier entreprise",
      individual: "Dossier client",
      case: "Dossier juridique",
      office: "Dossier cabinet",
      other: "Dossier projet",
    },
    assistant: "Travailler avec l'assistant",
    edit: "Modifier les informations",
    more: "Plus",
    loading: "Chargement de l'espace...",
    notFound: "Impossible de charger cet espace.",
    tabs: {
      overview: "Aperçu",
      info: "Fiche société",
      vat: "TVA",
      rs: "Retenue à la source",
      tfp: "TFP",
      sales: "Ventes",
      purchases: "Achats",
      declaration: "Déclaration",
      employees: "Employés",
      submissions: "Soumissions",
      audit: "Journal d'audit",
      documents: "Documents",
      ai: "Sessions IA",
      generated: "Fichiers générés",
      declaration_paper: "Imprimé mensuel",
      settings: "Paramètres",
    },
    summaryTitle: "Résumé général",
    importantInfo: "Données de la société",
    companyProfileTitle: "Fiche fiscale de la société",
    manageCompany: "Modifier et gérer la société",
    missingTitle: "Données manquantes",
    missingHint: "Cliquez un champ pour ouvrir directement l'étape à compléter.",
    completeField: "Compléter",
    fieldLabels: {
      name: "Nom",
      legal_form: "Forme juridique",
      matricule_fiscal: "Matricule fiscal",
      vat_code: "Code TVA",
      category_code: "Code catégorie",
      fiscal_regime: "Régime",
      fiscal_status: "Statut fiscal (activation)",
      vat_status: "Statut TVA",
      cnss_employer_number: "CNSS",
      legal_representative_name: "Représentant légal",
      accounting: "Mois d'ouverture / compta",
      employee_count: "Effectif",
      sector: "Activité",
      location: "Siège",
    } as Record<string, string>,
    stepLabels: {
      2: "Identité",
      3: "Régime",
      4: "Reprise",
      5: "Activation",
    } as Record<number, string>,
    companyAccess: {
      title: "Accès entreprise",
      new: "Nouveau",
      description: "Donnez à l'entreprise un accès limité et sécurisé pour transmettre ses informations (absences, avances, primes, documents...).",
      create: "Créer un accès entreprise",
      learnMore: "En savoir plus sur l'accès limité",
    },
    legalContext: "Contexte juridique",
    recentSessions: "Dernières sessions IA",
    recentDocs: "Documents récents",
    noSessions: "Aucune session IA enregistrée dans cet espace.",
    noDocs: "Aucun document rattaché à cet espace.",
    emptyEmployees: "Aucun employé ajouté. Cet onglet concerne surtout les entreprises.",
    emptyGenerated:
      "Les fichiers produits par l'assistant apparaîtront ici lorsque le stockage sera relié.",
    emptySettings: "Les réglages de partage et permissions seront ajoutés ensuite.",
    openAllInfo: "Voir toutes les informations",
    completeInfo: "Compléter les informations",
    counts: {
      employees: "Employés",
      documents: "Documents",
      sessions: "Sessions IA",
      generated: "Fichiers générés",
    },
    countUnits: {
      employee: "employé",
      file: "fichier",
      session: "session",
    },
    fieldFallback: "Non renseigne",
    fields: {
      activity: "Activite",
      location: "Lieu",
      address: "Adresse",
      country: "Pays",
      identifier: "Identifiant",
      commercialName: "Nom commercial",
      matriculeFiscal: "Matricule fiscal",
      fiscalRegime: "Regime fiscal",
      vatStatus: "TVA",
      vatStatuses: { subject: "Assujetti TVA", not_subject: "Non-assujetti", partial: "Assujetti partiel", unknown: "Non renseigne" },
      bankAccounts: "RIB et comptes bancaires",
      accountingExercise: "Exercice comptable courant",
      accountingYearStart: "Debut exercice",
      accountingYearEnd: "Fin exercice",
      shareCapital: "Capital social",
      cnssEmployer: "CNSS employeur",
      legalRepresentative: "Representant legal",
      legalRepresentativeRole: "Qualite du representant",
      legalRepresentativeId: "Identifiant du representant",
      legalRepresentativePhone: "Telephone representant",
      legalRepresentativeEmail: "E-mail representant",
      accountantName: "Nom du comptable",
      accountantFirm: "Cabinet comptable",
      accountantPhone: "Telephone comptable",
      accountantEmail: "E-mail comptable",
      fiscalYearArchive: "Archive des exercices",
      fileStatus: "Statut du dossier",
      fileStatuses: { active: "Actif", suspended: "Suspendu", closed: "Clôturé" },
      legalForm: "Forme juridique",
      agreement: "Convention collective",
      legalField: "Domaine juridique",
      weeklyHours: "Heures",
      restDay: "Jour de repos",
      contact: "Contact",
      phone: "Telephone",
      email: "E-mail",
      caseType: "Type de dossier",
      court: "Tribunal",
      status: "Statut",
      notes: "Notes",
      createdAt: "Creation",
      updatedAt: "Derniere modification",
    },
  },
};

function ClientWorkspacePage() {
  const { workspaceId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { locale } = useI18n();
  const c = copy[locale];
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<TabId>(search.tab || "overview");
  const [editInfoOpen, setEditInfoOpen] = useState(search.edit === "1");
  const [editStep, setEditStep] = useState<2 | 3 | 4 | 5>(search.step || 2);
  const [editFocus, setEditFocus] = useState<string | undefined>(search.focus);

  const clientQuery = useQuery({
    queryKey: ["workspace-client", workspaceId],
    queryFn: () => api.workspaceClient(workspaceId),
  });

  useEffect(() => {
    if (search.tab) {
      setActiveTab(search.tab);
      return;
    }
    if (clientQuery.data?.kind === "company") {
      setActiveTab("info");
    }
  }, [search.tab, clientQuery.data?.kind]);

  useEffect(() => {
    if (search.edit === "1") {
      setEditInfoOpen(true);
      if (search.step) setEditStep(search.step);
      setEditFocus(search.focus);
    }
  }, [search.edit, search.step, search.focus]);

  function selectTab(tab: TabId) {
    setActiveTab(tab);
    setEditInfoOpen(false);
    void navigate({
      to: "/workspaces/$workspaceId",
      params: { workspaceId },
      search: { tab },
      replace: true,
    });
  }

  function openCompanyEdit(options?: { step?: 2 | 3 | 4 | 5; focus?: string }) {
    const step = options?.step || 2;
    const focus = options?.focus;
    setActiveTab("info");
    setEditInfoOpen(true);
    setEditStep(step);
    setEditFocus(focus);
    void navigate({
      to: "/workspaces/$workspaceId",
      params: { workspaceId },
      search: {
        tab: "info",
        edit: "1",
        step,
        focus,
      },
      replace: true,
    });
  }

  function closeCompanyEdit() {
    setEditInfoOpen(false);
    setEditFocus(undefined);
    void navigate({
      to: "/workspaces/$workspaceId",
      params: { workspaceId },
      search: { tab: "info" },
      replace: true,
    });
  }
  const employeesQuery = useQuery({
    queryKey: ["workspace-employees", workspaceId],
    queryFn: () => api.workspaceEmployees(workspaceId),
    enabled: clientQuery.data?.kind === "company",
  });
  const foldersQuery = useQuery({
    queryKey: ["workspace-folders", workspaceId],
    queryFn: () => api.workspaceFolders(workspaceId),
  });
  const documentsQuery = useQuery({
    queryKey: ["workspace-documents", workspaceId],
    queryFn: () => api.workspaceDocuments(workspaceId),
  });
  const updateWorkspace = useMutation({
    mutationFn: (body: Partial<WorkspaceClient>) => api.updateWorkspaceClient(workspaceId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-client", workspaceId] });
      toast.success(locale === "ar" ? "تم تحديث معلومات المساحة." : "Espace mis a jour.");
      setEditInfoOpen(false);
    },
    onError: (error) =>
      toast.error(
        error instanceof Error
          ? error.message
          : locale === "ar"
            ? "تعذر تحديث المعلومات."
            : "Impossible de modifier les informations.",
      ),
  });

  const workspace = clientQuery.data;
  const documents = useMemo(() => documentsQuery.data || [], [documentsQuery.data]);
  const employees = useMemo(() => employeesQuery.data || [], [employeesQuery.data]);
  const folders = useMemo(() => foldersQuery.data || [], [foldersQuery.data]);

  if (clientQuery.isLoading) {
    return <div className="h-72 animate-pulse rounded-[18px] bg-surface-2" />;
  }

  if (!workspace) {
    return (
      <div className="rounded-[18px] border border-line bg-surface px-5 py-12 text-center text-sm text-ink-soft">
        {c.notFound}
      </div>
    );
  }

  const Icon = kindIcons[workspace.kind];
  const tabs = buildTabs(workspace.kind, c.tabs);
  const employeeCount = workspace.kind === "company" ? employees.length : 0;
  const sessionCount = 0;
  const generatedCount = 0;
  const mainInfo = buildMainInfo(workspace, c, locale);
  const legalInfo = buildLegalInfo(workspace, c, locale);

  const fiscalTabs = new Set<TabId>(["vat", "rs", "tfp", "sales", "purchases", "declaration"]);
  const compactChrome = fiscalTabs.has(activeTab);

  return (
    <div className="space-y-4">
      <WorkspaceHero
        workspace={workspace}
        icon={Icon}
        copy={c}
        locale={locale}
        compact={compactChrome}
        onEdit={() => {
          selectTab("info");
          setEditInfoOpen(true);
        }}
      />

      <WorkspaceTabBar
        tabs={tabs}
        activeTab={activeTab}
        onSelect={selectTab}
        moreLabel={c.more}
      />

      <main className="min-w-0 space-y-4">
          {activeTab === "overview" ? (
            <OverviewPanel
              workspace={workspace}
              documents={documents}
              copy={c}
              locale={locale}
              mainInfo={mainInfo}
              legalInfo={legalInfo}
              employeeCount={employeeCount}
              sessionCount={sessionCount}
              generatedCount={generatedCount}
              onInfo={() => selectTab("info")}
            />
          ) : null}
          {activeTab === "info" ? (
            <InfoPanel
              copy={c}
              locale={locale}
              mainInfo={mainInfo}
              legalInfo={legalInfo}
              workspace={workspace}
              editing={editInfoOpen}
              editStep={editStep}
              editFocus={editFocus}
              saving={updateWorkspace.isPending}
              onEdit={() => openCompanyEdit()}
              onEditField={(step, focus) => openCompanyEdit({ step, focus })}
              onCancel={closeCompanyEdit}
              onStepChange={setEditStep}
              onSave={(body) => updateWorkspace.mutate(body)}
            />
          ) : null}
          {activeTab === "vat" && workspace.kind === "company" ? (
            <CompanyVatPanel
              workspaceId={workspaceId}
              vatStatus={workspace.vat_status}
              vatCode={workspace.vat_code}
            />
          ) : null}
          {activeTab === "rs" && workspace.kind === "company" ? (
            <CompanyRsPanel
              workspaceId={workspaceId}
              withholdingCollector={workspace.withholding_collector}
              withholdingCodes={workspace.withholding_codes}
            />
          ) : null}
          {activeTab === "tfp" && workspace.kind === "company" ? (
            <CompanyTfpPanel
              workspaceId={workspaceId}
              tfpApplicable={workspace.tfp_applicable}
            />
          ) : null}
          {activeTab === "sales" && workspace.kind === "company" ? (
            <FiscalDocumentsPanel workspaceId={workspaceId} kind="sale" showCreation={false} />
          ) : null}
          {activeTab === "purchases" && workspace.kind === "company" ? (
            <FiscalDocumentsPanel workspaceId={workspaceId} kind="purchase" showCreation={false} />
          ) : null}
          {activeTab === "declaration" && workspace.kind === "company" ? (
            <CompanyMonthlyDeclarationPanel workspaceId={workspaceId} />
          ) : null}
          {activeTab === "employees" ? (
            <EmployeesPanel
              workspaceId={workspaceId}
              employees={employees}
              locale={locale}
              loading={employeesQuery.isLoading}
              defaultAgreementSlug={workspace.collective_agreement_slug || ""}
              defaultAgreementTitle={workspace.collective_agreement || ""}
            />
          ) : null}
          {activeTab === "submissions" && workspace.kind === "company" ? (
            <PortalSubmissionsPanel workspaceId={workspaceId} locale={locale} />
          ) : null}
          {activeTab === "audit" && workspace.kind === "company" ? (
            <PortalAuditLogPanel workspaceId={workspaceId} locale={locale} />
          ) : null}
          {activeTab === "documents" ? (
            <DocumentsPanel
              workspaceId={workspaceId}
              copy={c}
              documents={documents}
              folders={folders}
              employees={employees}
              locale={locale}
              loading={documentsQuery.isLoading || foldersQuery.isLoading}
            />
          ) : null}
          {activeTab === "ai" ? (
            <EmptyPanel icon={Bot} title={c.tabs.ai} text={c.noSessions} />
          ) : null}
          {activeTab === "generated" ? (
            <EmptyPanel icon={FolderOpen} title={c.tabs.generated} text={c.emptyGenerated} />
          ) : null}
          {activeTab === "declaration_paper" && workspace.kind === "company" ? (
            <CompanyDeclarationPaperPanel workspaceId={workspaceId} workspace={workspace} />
          ) : null}
          {activeTab === "settings" ? (
            <EmptyPanel icon={Settings} title={c.tabs.settings} text={c.emptySettings} />
          ) : null}
      </main>
    </div>
  );
}

function WorkspaceHero({
  workspace,
  icon: Icon,
  copy: c,
  locale,
  compact = false,
  onEdit,
}: {
  workspace: WorkspaceClient;
  icon: LucideIcon;
  copy: (typeof copy)["ar"];
  locale: "ar" | "fr";
  compact?: boolean;
  onEdit: () => void;
}) {
  const address =
    [workspace.address_street, workspace.postal_code, workspace.city].filter(Boolean).join(", ") ||
    workspace.location;
  const fiscal = getFiscalCopy(locale);
  const subtitle =
    workspace.kind === "company"
      ? workspace.matricule_fiscal ||
        workspace.commercial_name ||
        workspace.activity_label ||
        c.folderLabel.company
      : workspace.notes ||
        workspace.sector ||
        workspace.legal_field ||
        workspace.location ||
        c.folderLabel[workspace.kind];

  if (compact) {
    return (
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-surface px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/dashboard"
            className="shrink-0 text-ink-soft transition hover:text-teal"
            aria-label={c.breadcrumbRoot}
          >
            <ArrowUpLeft className="h-4 w-4" />
          </Link>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-teal/10 text-teal">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate font-display text-lg font-extrabold text-ink">{workspace.name}</h1>
            <p className="truncate text-xs text-ink-soft" dir="ltr">
              {subtitle}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-line px-3 text-xs font-bold text-ink-soft hover:border-teal hover:text-petrol"
        >
          <PencilLine className="h-3.5 w-3.5" />
          {workspace.kind === "company" ? c.manageCompany : c.edit}
        </button>
      </header>
    );
  }

  const essentials =
    workspace.kind === "company"
      ? [
          [c.fields.matriculeFiscal, workspace.matricule_fiscal],
          [c.fields.legalForm, workspace.legal_form],
          [c.fields.location, address],
          [
            fiscal.fiscalStatus,
            workspace.fiscal_status === "active"
              ? fiscal.fiscalActive
              : workspace.fiscal_status === "draft"
                ? fiscal.fiscalDraft
                : null,
          ],
        ].filter(([, value]) => value)
      : [
          [c.fields.identifier, workspace.identifier],
          [c.fields.location, [workspace.country, workspace.location].filter(Boolean).join(" - ")],
          [c.fields.agreement, workspace.collective_agreement],
          [c.fields.createdAt, formatDate(workspace.created_at, locale, c.fieldFallback)],
        ].filter(([, value]) => value);

  return (
    <header className="modern-card overflow-hidden rounded-[18px] px-5 py-5 sm:px-7">
      <div className="grid gap-5 xl:grid-cols-[1fr_auto] xl:items-start">
        <div className="min-w-0">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 text-xs font-bold text-ink-soft transition hover:text-teal"
          >
            {c.breadcrumbRoot}
            <ArrowUpLeft className="h-3.5 w-3.5" />
          </Link>

          <div className="mt-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-teal/10 text-teal ring-1 ring-teal/15">
              <Icon className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate font-display text-2xl font-extrabold text-ink sm:text-3xl">
                  {workspace.name}
                </h1>
                <span className="rounded-full bg-teal/10 px-2.5 py-0.5 text-xs font-bold text-teal">
                  {c.folderType[workspace.kind]}
                </span>
              </div>
              <p className="mt-1 max-w-3xl text-sm text-ink-soft">{subtitle}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {essentials.map(([label, value]) => (
              <div
                key={label}
                className="flex min-h-10 items-center justify-between gap-3 rounded-[8px] border border-line bg-surface px-3 text-xs text-ink-soft"
              >
                <span className="font-bold text-ink-soft">{label}</span>
                <span className="truncate font-semibold text-ink">{value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid w-full gap-2 sm:flex sm:flex-wrap sm:items-center xl:w-auto xl:justify-end">
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] border border-line bg-surface px-4 text-sm font-bold text-ink-soft transition hover:bg-surface-2 hover:text-petrol sm:w-auto"
          >
            <PencilLine className="h-4 w-4" />
            {workspace.kind === "company" ? c.manageCompany : c.edit}
          </button>
          <Link
            to="/work"
            search={{ workspaceId: workspace.id, workspaceName: workspace.name }}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] bg-petrol px-5 text-sm font-bold text-white transition hover:bg-teal sm:w-auto"
          >
            <Sparkles className="h-4 w-4" />
            {c.assistant}
          </Link>
        </div>
      </div>
    </header>
  );
}

const PRIMARY_TAB_IDS = new Set<TabId>([
  "overview",
  "info",
  "vat",
  "rs",
  "tfp",
  "sales",
  "purchases",
  "declaration",
  "documents",
]);

function WorkspaceTabBar({
  tabs,
  activeTab,
  onSelect,
  moreLabel,
}: {
  tabs: Array<{ id: TabId; label: string }>;
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
  moreLabel: string;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const primary = tabs.filter((tab) => PRIMARY_TAB_IDS.has(tab.id));
  const secondary = tabs.filter((tab) => !PRIMARY_TAB_IDS.has(tab.id));
  const activeSecondary = secondary.find((tab) => tab.id === activeTab);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  const tabButton = (tab: { id: TabId; label: string }, active: boolean) => {
    const Icon = tabIcons[tab.id];
    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => {
          onSelect(tab.id);
          setMoreOpen(false);
        }}
        className={`inline-flex h-10 items-center gap-2 rounded-[10px] px-3 text-sm font-bold transition ${
          active
            ? "bg-petrol text-white"
            : "text-ink-soft hover:bg-surface-2 hover:text-petrol"
        }`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span>{tab.label}</span>
      </button>
    );
  };

  return (
    <nav className="rounded-[14px] border border-line bg-surface p-1.5">
      <div className="flex flex-wrap items-center gap-1">
        {primary.map((tab) => tabButton(tab, activeTab === tab.id))}
        {secondary.length > 0 ? (
          <div className="relative" ref={moreRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              className={`inline-flex h-10 items-center gap-2 rounded-[10px] px-3 text-sm font-bold transition ${
                activeSecondary
                  ? "bg-petrol text-white"
                  : "text-ink-soft hover:bg-surface-2 hover:text-petrol"
              }`}
              aria-expanded={moreOpen}
            >
              <MoreHorizontal className="h-3.5 w-3.5 shrink-0 opacity-80" />
              <span>{activeSecondary?.label || moreLabel}</span>
            </button>
            {moreOpen ? (
              <div className="absolute end-0 z-20 mt-1 min-w-[12rem] rounded-[12px] border border-line bg-surface p-1.5 shadow-lg">
                {secondary.map((tab) => {
                  const Icon = tabIcons[tab.id];
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        onSelect(tab.id);
                        setMoreOpen(false);
                      }}
                      className={`flex w-full items-center gap-2 rounded-[8px] px-3 py-2.5 text-start text-sm font-bold transition ${
                        active
                          ? "bg-petrol text-white"
                          : "text-ink-soft hover:bg-surface-2 hover:text-petrol"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </nav>
  );
}

function OverviewPanel({
  workspace,
  documents,
  copy: c,
  locale,
  mainInfo,
  legalInfo,
  employeeCount,
  sessionCount,
  generatedCount,
  onInfo,
}: {
  workspace: WorkspaceClient;
  documents: WorkspaceDocument[];
  copy: (typeof copy)["ar"];
  locale: "ar" | "fr";
  mainInfo: InfoRow[];
  legalInfo: InfoRow[];
  employeeCount: number;
  sessionCount: number;
  generatedCount: number;
  onInfo: () => void;
}) {
  const counts = [
    { label: c.counts.documents, value: documents.length, unit: c.countUnits.file, icon: FileText },
    ...(workspace.kind === "company"
      ? [
          {
            label: c.counts.employees,
            value: employeeCount,
            unit: c.countUnits.employee,
            icon: UsersRound,
          },
        ]
      : []),
    { label: c.counts.sessions, value: sessionCount, unit: c.countUnits.session, icon: Bot },
    { label: c.counts.generated, value: generatedCount, unit: c.countUnits.file, icon: FolderOpen },
  ];

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
        <SectionTitle icon={Scale} title={c.summaryTitle} />
        <div
          className={`mt-5 grid gap-3 sm:grid-cols-2 ${
            workspace.kind === "company" ? "xl:grid-cols-4" : "xl:grid-cols-3"
          }`}
        >
          {counts.map(({ label, value, unit, icon: Icon }) => (
            <div key={label} className="rounded-[12px] border border-line bg-surface-2/70 p-4">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-teal/10 text-teal">
                <Icon className="h-5 w-5" />
              </span>
              <p className="mt-5 text-xs font-bold text-ink-soft">{label}</p>
              <p className="mt-1 text-3xl font-extrabold text-ink">{value}</p>
              <p className="text-xs text-ink-soft">{unit}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 rounded-[12px] border border-line bg-surface px-4 py-4">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-bold text-ink">{c.completeInfo}</p>
            <button
              type="button"
              onClick={onInfo}
              className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-line bg-surface-2 px-3 text-xs font-bold text-petrol hover:border-teal hover:text-teal"
            >
              {c.openAllInfo}
              <ArrowUpLeft className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-4 h-2 rounded-full bg-line">
            <div
              className="h-full rounded-full bg-teal"
              style={{ width: `${completionScore(workspace)}%` }}
            />
          </div>
        </div>
      </section>

      <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
        <SectionTitle icon={Info} title={c.importantInfo} />
        <InfoList rows={mainInfo.slice(0, 5)} fallback={c.fieldFallback} />
      </section>

      {workspace.kind === "company" ? (
        <div className="xl:col-start-2 xl:row-start-2">
          <CompanyAccessCard
            workspaceId={workspace.id}
            companyName={workspace.name}
            locale={locale}
            copy={c.companyAccess}
          />
        </div>
      ) : null}

      <section
        className={
          "rounded-[18px] border border-line bg-surface p-5 shadow-sm " +
          (workspace.kind === "company"
            ? "xl:col-start-1 xl:row-start-2"
            : "xl:col-span-2")
        }
      >
        <SectionTitle icon={FolderOpen} title={c.recentDocs} />
        <DocumentList documents={documents.slice(0, 4)} copy={c} locale={locale} layout="compact" />
      </section>

      <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm xl:col-span-2">
        <SectionTitle icon={Bot} title={c.recentSessions} />
        <EmptyInline text={c.noSessions} />
      </section>
    </div>
  );
}

function InfoPanel({
  copy: c,
  locale,
  mainInfo,
  legalInfo,
  workspace,
  editing,
  editStep = 2,
  editFocus,
  saving,
  onEdit,
  onEditField,
  onCancel,
  onStepChange,
  onSave,
}: {
  copy: (typeof copy)["ar"];
  locale: "ar" | "fr";
  mainInfo: InfoRow[];
  legalInfo: InfoRow[];
  workspace: WorkspaceClient;
  editing: boolean;
  editStep?: FiscalEditStep;
  editFocus?: string;
  saving: boolean;
  onEdit: () => void;
  onEditField?: (step: FiscalEditStep, focus: string) => void;
  onCancel: () => void;
  onStepChange?: (step: FiscalEditStep) => void;
  onSave: (body: Partial<WorkspaceClient>) => void;
}) {
  const [form, setForm] = useState(() => workspaceInfoForm(workspace));
  const fiscalStep = editStep || 2;
  const missing = useMemo(
    () => (workspace.kind === "company" ? getMissingCompanyDetails(workspace) : []),
    [workspace],
  );

  useEffect(() => {
    setForm(workspaceInfoForm(workspace));
  }, [workspace]);

  useEffect(() => {
    if (!editing || !editFocus) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`fiscal-field-${editFocus}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-teal", "ring-offset-2", "rounded-[8px]", "bg-teal/5");
      const input = el.querySelector("input, select, textarea") as HTMLElement | null;
      input?.focus?.();
      window.setTimeout(() => {
        el.classList.remove("ring-2", "ring-teal", "ring-offset-2", "rounded-[8px]", "bg-teal/5");
      }, 2200);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [editing, editFocus, fiscalStep]);

  if (editing) {
    const fiscal = getFiscalCopy(locale);
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const addressLabel = [form.address_street, form.postal_code, form.city]
            .filter(Boolean)
            .join(", ");
          onSave({
            name: form.name.trim(),
            legal_form: nullable(form.legal_form),
            sector: nullable(form.activity_label) || nullable(form.sector),
            country: nullable(form.country) || "Tunisie",
            location: nullable(addressLabel) || nullable(form.location),
            identifier: nullable(form.identifier),
            commercial_name: nullable(form.commercial_name),
            matricule_fiscal: nullable(form.matricule_fiscal),
            fiscal_regime: form.fiscal_regime || null,
            taxpayer_kind: form.taxpayer_kind || null,
            vat_code: nullable(form.vat_code),
            category_code: nullable(form.category_code),
            activity_label: nullable(form.activity_label),
            activity_start_date: nullable(form.activity_start_date),
            activity_end_date: nullable(form.activity_end_date),
            rne_number: nullable(form.rne_number),
            address_street: nullable(form.address_street),
            postal_code: nullable(form.postal_code),
            city: nullable(form.city),
            governorate: nullable(form.governorate),
            prorata_current: nullable(form.prorata_current),
            prorata_previous: nullable(form.prorata_previous),
            withholding_collector: form.withholding_collector,
            withholding_codes: form.withholding_codes,
            tfp_applicable: form.tfp_applicable,
            tfp_activity_category: nullable(form.tfp_activity_category),
            tfp_exemption_ref: nullable(form.tfp_exemption_ref),
            foprolos_applicable: form.foprolos_applicable,
            tcl_method: form.tcl_method ? (form.tcl_method as NonNullable<WorkspaceClient["tcl_method"]>) : null,
            hotel_applicable: form.hotel_applicable,
            license_applicable: form.license_applicable,
            stamp_applicable: form.stamp_applicable,
            consumption_applicable: form.consumption_applicable,
            vat_status: form.vat_status as WorkspaceClient["vat_status"],
            establishments:
              workspace.kind === "company"
                ? [
                    {
                      code: 0,
                      name: form.name.trim() || "Siège",
                      street: nullable(form.address_street),
                      postal_code: nullable(form.postal_code),
                      city: nullable(form.city),
                      governorate: nullable(form.governorate),
                      municipality: nullable(form.municipality),
                      built_surface: nullable(form.built_surface),
                    },
                  ]
                : undefined,
            opening_balance:
              workspace.kind === "company"
                ? {
                    period: nullable(form.opening_period),
                    reference: nullable(form.opening_reference),
                    vat_credit: form.vat_credit || "0.000",
                    vat_credit_confirmed_zero: form.vat_credit_confirmed_zero,
                    tfp_balance: form.tfp_balance || "0.000",
                    tfp_confirmed_zero: form.tfp_confirmed_zero,
                    tcl_cumulative: form.tcl_cumulative || "0.000",
                    tcl_confirmed_zero: form.tcl_confirmed_zero,
                    proof_note: nullable(form.proof_note),
                  }
                : undefined,
            cnss_employer_number: nullable(form.cnss_employer_number),
            legal_representative_name: nullable(form.legal_representative_name),
            file_status: form.file_status as WorkspaceClient["file_status"],
            contact_name: nullable(form.contact_name),
            phone: nullable(form.phone),
            email: nullable(form.email),
            collective_agreement: nullable(form.collective_agreement),
            collective_agreement_slug: nullable(form.collective_agreement_slug),
            weekly_hours: nullable(form.weekly_hours),
            rest_day: nullable(form.rest_day),
            case_type: nullable(form.case_type),
            case_status: nullable(form.case_status),
            court: nullable(form.court),
            notes: nullable(form.notes),
          });
        }}
        className="rounded-[18px] border border-line bg-surface p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle
            icon={PencilLine}
            title={workspace.kind === "company" ? c.manageCompany : c.edit}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="h-10 rounded-[8px] border border-line bg-surface-2 px-4 text-sm font-bold text-ink-soft hover:text-ink"
            >
              {locale === "ar" ? "إلغاء" : "Annuler"}
            </button>
            <button
              type="submit"
              disabled={saving || !form.name.trim()}
              className="h-10 rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-petrol disabled:opacity-50"
            >
              {saving
                ? locale === "ar"
                  ? "جاري الحفظ..."
                  : "Enregistrement..."
                : locale === "ar"
                  ? "حفظ"
                  : "Enregistrer"}
            </button>
          </div>
        </div>

        {workspace.kind === "company" ? (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap gap-2">
              {([2, 3, 4, 5] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => onStepChange?.(item)}
                  className={`h-8 rounded-full px-3 text-xs font-bold ${fiscalStep === item ? "bg-petrol text-white" : "border border-line text-ink-soft"}`}
                >
                  {item === 2
                    ? fiscal.steps.identity
                    : item === 3
                      ? fiscal.steps.regime
                      : item === 4
                        ? fiscal.steps.opening
                        : fiscal.steps.activation}
                </button>
              ))}
            </div>
            <CompanyFiscalSteps step={fiscalStep} form={form} onChange={setForm} />
            <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
              <EditField label={c.fields.fileStatus}>
                <select
                  value={form.file_status}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      file_status: event.target.value as NonNullable<WorkspaceClient["file_status"]>,
                    })
                  }
                  className={inputClass}
                >
                  <option value="active">{c.fields.fileStatuses.active}</option>
                  <option value="suspended">{c.fields.fileStatuses.suspended}</option>
                  <option value="closed">{c.fields.fileStatuses.closed}</option>
                </select>
              </EditField>
              <EditField label={c.fields.notes}>
                <input
                  value={form.notes}
                  onChange={(event) => setForm({ ...form, notes: event.target.value })}
                  className={inputClass}
                />
              </EditField>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <EditField label={locale === "ar" ? "اسم المساحة" : "Nom de l'espace"}>
              <input
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.activity}>
              <input
                value={form.sector}
                onChange={(event) => setForm({ ...form, sector: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.legalForm}>
              <input
                value={form.legal_form}
                onChange={(event) => setForm({ ...form, legal_form: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.country}>
              <input
                value={form.country}
                onChange={(event) => setForm({ ...form, country: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.location}>
              <input
                value={form.location}
                onChange={(event) => setForm({ ...form, location: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.identifier}>
              <input
                value={form.identifier}
                onChange={(event) => setForm({ ...form, identifier: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.contact}>
              <input
                value={form.contact_name}
                onChange={(event) => setForm({ ...form, contact_name: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.phone}>
              <input
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.email}>
              <input
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.caseType}>
              <input
                value={form.case_type}
                onChange={(event) => setForm({ ...form, case_type: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.court}>
              <input
                value={form.court}
                onChange={(event) => setForm({ ...form, court: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.status}>
              <input
                value={form.case_status}
                onChange={(event) => setForm({ ...form, case_status: event.target.value })}
                className={inputClass}
              />
            </EditField>
            <EditField label={c.fields.notes} className="md:col-span-2 xl:col-span-3">
              <textarea
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                className={`${inputClass} min-h-24 resize-none py-3`}
              />
            </EditField>
          </div>
        )}
      </form>
    );
  }

  if (workspace.kind === "company") {
    return (
      <div className="space-y-4">
        {missing.length > 0 ? (
          <section className="rounded-[18px] border border-amber-200/80 bg-amber-50/40 p-4 shadow-sm">
            <div className="flex items-start gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-800">
                <AlertTriangle className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-ink">{c.missingTitle}</h3>
                <p className="mt-0.5 text-xs text-ink-soft">{c.missingHint}</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {missing.map((item) => (
                    <li key={item.key}>
                      <button
                        type="button"
                        onClick={() => onEditField?.(item.step, item.focus)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition",
                          item.critical
                            ? "border-amber-300 bg-white text-amber-900 hover:border-teal hover:text-teal"
                            : "border-line bg-white text-ink-soft hover:border-teal hover:text-teal",
                        )}
                      >
                        <span>{c.fieldLabels[item.key] || item.key}</span>
                        <span className="text-[10px] font-medium opacity-70">
                          {c.stepLabels[item.step]}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ) : null}

        <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <SectionTitle icon={Info} title={c.companyProfileTitle} />
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-line bg-surface-2 px-3 text-xs font-bold text-petrol hover:border-teal hover:text-teal"
            >
              <PencilLine className="h-3.5 w-3.5" />
              {c.manageCompany}
            </button>
          </div>
          <div className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...mainInfo, ...legalInfo].map((row) => (
              <div key={row.label}>
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">{row.label}</p>
                <p className="mt-1 text-sm font-semibold text-ink">{row.value || c.fieldFallback}</p>
              </div>
            ))}
          </div>
          {workspace.notes ? (
            <p className="mt-4 border-t border-line pt-3 text-sm leading-7 text-ink-soft">{workspace.notes}</p>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <SectionTitle icon={Info} title={c.importantInfo} />
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-line bg-surface-2 px-3 text-xs font-bold text-petrol hover:border-teal hover:text-teal"
          >
            <PencilLine className="h-3.5 w-3.5" />
            {c.edit}
          </button>
        </div>
        <InfoList rows={mainInfo} fallback={c.fieldFallback} />
      </section>
      <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
        <SectionTitle icon={Scale} title={c.legalContext} />
        <InfoList rows={legalInfo} fallback={c.fieldFallback} />
      </section>
      {workspace.notes ? (
        <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm xl:col-span-2">
          <SectionTitle icon={FileText} title={c.fields.notes} />
          <p className="mt-4 text-sm leading-8 text-ink-soft">{workspace.notes}</p>
        </section>
      ) : null}
    </div>
  );
}

function DocumentsPanel({
  workspaceId,
  copy: c,
  documents,
  folders,
  employees,
  locale,
  loading,
}: {
  workspaceId: string;
  copy: (typeof copy)["ar"];
  documents: WorkspaceDocument[];
  folders: WorkspaceFolder[];
  employees: WorkspaceEmployee[];
  locale: "ar" | "fr";
  loading: boolean;
}) {
  const queryClient = useQueryClient();
  const [panelOpen, setPanelOpen] = useState(true);
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [folderFormOpen, setFolderFormOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderLetter, setFolderLetter] = useState<string | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<string | "all" | "none">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    title: "",
    document_type: "professional-document",
    status: "draft" as WorkspaceDocument["status"],
    folder_id: "",
    employee_id: "",
    notes: "",
  });
  const labels = documentLabels(locale);
  const fr = locale === "fr";
  const normalizedSearch = searchQuery.trim().toLowerCase();

  const folderDocCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const doc of documents) {
      if (!doc.folder_id) continue;
      counts.set(doc.folder_id, (counts.get(doc.folder_id) || 0) + 1);
    }
    return counts;
  }, [documents]);

  const filteredFolders = useMemo(() => {
    const sorted = [...folders].sort((a, b) =>
      a.name.localeCompare(b.name, locale === "ar" ? "ar" : "fr", { sensitivity: "base" }),
    );
    if (!normalizedSearch) return sorted;
    return sorted.filter((folder) => folder.name.toLowerCase().includes(normalizedSearch));
  }, [folders, locale, normalizedSearch]);

  const folderGroups = useMemo(() => {
    const groups = new Map<string, WorkspaceFolder[]>();
    for (const folder of filteredFolders) {
      const letter = (folder.name.trim().charAt(0) || "#").toUpperCase();
      const key = /[A-ZÀ-Ÿ]|[\u0600-\u06FF]/.test(letter) ? letter : "#";
      const list = groups.get(key) || [];
      list.push(folder);
      groups.set(key, list);
    }
    return [...groups.entries()].sort(([a], [b]) =>
      a.localeCompare(b, locale === "ar" ? "ar" : "fr"),
    );
  }, [filteredFolders, locale]);

  const folderLetters = useMemo(
    () => folderGroups.map(([letter]) => letter),
    [folderGroups],
  );

  const visibleFolderGroups = useMemo(() => {
    if (folderLetter === "all") return folderGroups;
    return folderGroups.filter(([letter]) => letter === folderLetter);
  }, [folderGroups, folderLetter]);

  const sortedFoldersForSelect = useMemo(
    () =>
      [...folders].sort((a, b) =>
        a.name.localeCompare(b.name, locale === "ar" ? "ar" : "fr", { sensitivity: "base" }),
      ),
    [folders, locale],
  );

  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      if (selectedFolderId === "none" && doc.folder_id) return false;
      if (selectedFolderId !== "all" && selectedFolderId !== "none" && doc.folder_id !== selectedFolderId) {
        return false;
      }
      if (!normalizedSearch) return true;
      const haystack = [
        doc.title,
        doc.file_name,
        doc.document_type,
        doc.document_category,
        doc.notes,
        folders.find((folder) => folder.id === doc.folder_id)?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [documents, folders, normalizedSearch, selectedFolderId]);
  const createFolder = useMutation({
    mutationFn: () => api.createWorkspaceFolder(workspaceId, { name: folderName.trim() }),
    onSuccess: () => {
      setFolderName("");
      setFolderFormOpen(false);
      queryClient.invalidateQueries({ queryKey: ["workspace-folders", workspaceId] });
      toast.success(labels.folderAdded);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.error),
  });
  const deleteFolder = useMutation({
    mutationFn: api.deleteWorkspaceFolder,
    onSuccess: (_data, folderId) => {
      if (selectedFolderId === folderId) setSelectedFolderId("all");
      queryClient.invalidateQueries({ queryKey: ["workspace-folders", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-documents", workspaceId] });
      toast.success(labels.folderDeleted);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.error),
  });
  const createDocument = useMutation({
    mutationFn: async () => {
      if (file && file.size > 2 * 1024 * 1024) throw new Error(labels.fileTooLarge);
      return api.createWorkspaceDocument({
        workspace_id: workspaceId,
        title: form.title.trim(),
        document_type: form.document_type,
        status: form.status,
        folder_id: form.folder_id || null,
        employee_id: form.employee_id || null,
        notes: nullable(form.notes),
        file_name: file?.name || null,
        file_mime: file?.type || null,
        file_size: file?.size || 0,
        file_data_base64: file ? await fileToBase64(file) : undefined,
      });
    },
    onSuccess: () => {
      setForm({
        title: "",
        document_type: "professional-document",
        status: "draft",
        folder_id: "",
        employee_id: "",
        notes: "",
      });
      setFile(null);
      setFormOpen(false);
      queryClient.invalidateQueries({ queryKey: ["workspace-documents", workspaceId] });
      toast.success(labels.documentAdded);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.error),
  });
  const deleteDocument = useMutation({
    mutationFn: api.deleteWorkspaceDocument,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-documents", workspaceId] });
      toast.success(labels.documentDeleted);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.error),
  });
  const reviewPortalDocument = useMutation({
    mutationFn: ({
      id,
      decision,
    }: {
      id: string;
      decision: "approve" | "reject";
    }) => api.reviewPortalSubmission(workspaceId, "document", id, { decision }),
    onSuccess: (_data, vars) => {
      toast.success(
        vars.decision === "approve"
          ? locale === "ar"
            ? "تم اعتماد المستند"
            : "Document approuvé"
          : locale === "ar"
            ? "تم رفض المستند"
            : "Document rejeté",
      );
      queryClient.invalidateQueries({ queryKey: ["workspace-documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["portal-submissions", workspaceId] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.error),
  });

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-[18px] border border-line bg-surface shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <button
            type="button"
            onClick={() => setPanelOpen((value) => !value)}
            className="flex min-w-0 flex-1 items-center gap-3 text-start"
            aria-expanded={panelOpen}
          >
            <SectionTitle icon={FolderOpen} title={c.tabs.documents} />
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
              {documents.length}
            </span>
            {panelOpen ? (
              <ChevronLeft className="ms-auto h-4 w-4 shrink-0 rotate-90 text-ink-soft rtl:-rotate-90" />
            ) : (
              <ChevronRight className="ms-auto h-4 w-4 shrink-0 rotate-90 text-ink-soft rtl:-rotate-90" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setPanelOpen(true);
              setFormOpen((value) => !value);
            }}
            className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white hover:bg-teal"
          >
            {formOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {formOpen ? labels.close : labels.addDocument}
          </button>
        </div>

        {panelOpen ? (
          <div className="space-y-4 border-t border-line px-5 pb-5 pt-4">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="relative block">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={labels.searchPlaceholder}
                  className={`${inputClass} ps-10`}
                />
              </label>
              <select
                value={selectedFolderId}
                onChange={(event) =>
                  setSelectedFolderId(event.target.value as string | "all" | "none")
                }
                className={inputClass}
              >
                <option value="all">
                  {labels.allFolders} ({documents.length})
                </option>
                <option value="none">
                  {labels.noFolder} ({documents.filter((doc) => !doc.folder_id).length})
                </option>
                {sortedFoldersForSelect.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name} ({folderDocCounts.get(folder.id) || 0})
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-[14px] border border-line bg-surface-2/40">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => setFoldersOpen((value) => !value)}
                  className="inline-flex items-center gap-2 text-sm font-bold text-ink"
                  aria-expanded={foldersOpen}
                >
                  <FolderOpen className="h-4 w-4 text-teal" />
                  {labels.foldersTitle}
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    {folders.length}
                  </span>
                  {foldersOpen ? (
                    <ChevronLeft className="h-3.5 w-3.5 rotate-90 text-ink-soft rtl:-rotate-90" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 rotate-90 text-ink-soft rtl:-rotate-90" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFoldersOpen(true);
                    setFolderFormOpen((value) => !value);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-teal/30 bg-teal/5 px-2.5 text-xs font-bold text-teal hover:bg-teal/10"
                >
                  {folderFormOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  {labels.addFolder}
                </button>
              </div>

              {foldersOpen ? (
                <div className="space-y-3 border-t border-line px-3 py-3">
                  {folderFormOpen ? (
                    <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                      <input
                        value={folderName}
                        onChange={(event) => setFolderName(event.target.value)}
                        placeholder={labels.folderPlaceholder}
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => createFolder.mutate()}
                        disabled={!folderName.trim() || createFolder.isPending}
                        className="h-11 rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-petrol disabled:opacity-50"
                      >
                        {labels.addFolder}
                      </button>
                    </div>
                  ) : null}

                  {!folders.length ? (
                    <p className="rounded-[10px] border border-dashed border-line bg-white px-3 py-4 text-center text-xs text-slate-500">
                      {labels.noFolders}
                    </p>
                  ) : (
                    <>
                      {folderLetters.length > 1 ? (
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => setFolderLetter("all")}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              folderLetter === "all"
                                ? "bg-petrol text-white"
                                : "border border-line bg-white text-slate-500"
                            }`}
                          >
                            {labels.allFolders}
                          </button>
                          {folderLetters.map((letter) => (
                            <button
                              key={letter}
                              type="button"
                              onClick={() => setFolderLetter(letter)}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                folderLetter === letter
                                  ? "bg-petrol text-white"
                                  : "border border-line bg-white text-slate-500"
                              }`}
                            >
                              {letter}
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {!filteredFolders.length ? (
                        <p className="rounded-[10px] border border-dashed border-line bg-white px-3 py-4 text-center text-xs text-slate-500">
                          {labels.noFolderSearch}
                        </p>
                      ) : (
                        <div className="max-h-56 space-y-2 overflow-y-auto pe-1">
                          {visibleFolderGroups.map(([letter, items]) => (
                            <div key={letter}>
                              <p className="mb-1 sticky top-0 z-[1] bg-surface-2/95 px-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                                {letter}
                              </p>
                              <div className="space-y-1">
                                {items.map((folder) => {
                                  const count = folderDocCounts.get(folder.id) || 0;
                                  const active = selectedFolderId === folder.id;
                                  return (
                                    <div
                                      key={folder.id}
                                      className={`flex items-center gap-2 rounded-[10px] border px-2.5 py-2 ${
                                        active
                                          ? "border-teal bg-teal/10"
                                          : "border-line bg-white"
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedFolderId(active ? "all" : folder.id)
                                        }
                                        className="min-w-0 flex-1 text-start"
                                      >
                                        <p className="truncate text-sm font-bold text-ink">
                                          {folder.name}
                                        </p>
                                        <p className="text-[11px] font-semibold text-slate-500">
                                          {count}{" "}
                                          {fr
                                            ? count > 1
                                              ? "documents"
                                              : "document"
                                            : count > 1
                                              ? "مستندات"
                                              : "مستند"}
                                        </p>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteFolder.mutate(folder.id)}
                                        className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                        aria-label={labels.delete}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : null}
            </div>

            {formOpen ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  createDocument.mutate();
                }}
                className="rounded-[12px] border border-line bg-surface-2 p-4"
              >
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <EditField label={labels.title} className="md:col-span-2">
                    <input
                      required
                      value={form.title}
                      onChange={(event) => setForm({ ...form, title: event.target.value })}
                      className={inputClass}
                    />
                  </EditField>
                  <EditField label={labels.type}>
                    <input
                      value={form.document_type}
                      onChange={(event) => setForm({ ...form, document_type: event.target.value })}
                      className={inputClass}
                    />
                  </EditField>
                  <EditField label={labels.folder}>
                    <select
                      value={form.folder_id}
                      onChange={(event) => setForm({ ...form, folder_id: event.target.value })}
                      className={inputClass}
                    >
                      <option value="">{labels.noFolder}</option>
                      {folders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  </EditField>
                  <EditField label={labels.employee}>
                    <select
                      value={form.employee_id}
                      onChange={(event) => setForm({ ...form, employee_id: event.target.value })}
                      className={inputClass}
                    >
                      <option value="">{labels.noEmployee}</option>
                      {employees.map((employee) => (
                        <option key={employee.id} value={employee.id}>
                          {employee.first_name} {employee.last_name}
                        </option>
                      ))}
                    </select>
                  </EditField>
                  <EditField label={labels.status}>
                    <select
                      value={form.status}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          status: event.target.value as WorkspaceDocument["status"],
                        })
                      }
                      className={inputClass}
                    >
                      <option value="draft">{labels.draft}</option>
                      <option value="review">{labels.review}</option>
                      <option value="final">{labels.final}</option>
                    </select>
                  </EditField>
                  <EditField label={labels.file}>
                    <label className="flex h-11 cursor-pointer items-center gap-2 rounded-[8px] border border-dashed border-line bg-surface px-3 text-xs font-bold text-ink-soft hover:border-teal">
                      <FileText className="h-4 w-4 text-teal" />
                      <span className="truncate">{file?.name || labels.chooseFile}</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(event) => setFile(event.target.files?.[0] || null)}
                      />
                    </label>
                  </EditField>
                  <EditField label={labels.notes} className="md:col-span-2">
                    <input
                      value={form.notes}
                      onChange={(event) => setForm({ ...form, notes: event.target.value })}
                      className={inputClass}
                    />
                  </EditField>
                </div>
                <button
                  type="submit"
                  disabled={!form.title.trim() || createDocument.isPending}
                  className="mt-4 h-10 rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-petrol disabled:opacity-50"
                >
                  {createDocument.isPending ? labels.saving : labels.saveDocument}
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-500">
            {labels.results(filteredDocuments.length, documents.length)}
          </p>
          {(normalizedSearch || selectedFolderId !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedFolderId("all");
              }}
              className="text-xs font-bold text-teal hover:underline"
            >
              {labels.clearFilters}
            </button>
          )}
        </div>
        {loading ? (
          <div className="h-32 animate-pulse rounded-[12px] bg-surface-2" />
        ) : (
          <DocumentList
            documents={filteredDocuments}
            folders={folders}
            copy={c}
            locale={locale}
            layout="grouped"
            onDownload={(document) =>
              api
                .downloadWorkspaceDocument(document.id, document.file_name || document.title)
                .catch((error) =>
                  toast.error(error instanceof Error ? error.message : labels.error),
                )
            }
            onOpen={(document) => {
              const preview = window.open("about:blank", "_blank");
              if (!preview) {
                toast.error(
                  locale === "fr"
                    ? "Impossible d'ouvrir le document. Autorisez les pop-ups."
                    : "تعذر فتح المستند. اسمحوا بالنوافذ المنبثقة.",
                );
                return;
              }
              preview.opener = null;
              api
                .fetchWorkspaceDocumentBlob(document.id)
                .then((blob) => {
                  const url = URL.createObjectURL(blob);
                  preview.location.replace(url);
                  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
                })
                .catch((error) => {
                  preview.close();
                  toast.error(error instanceof Error ? error.message : labels.error);
                });
            }}
            onDelete={(document) => deleteDocument.mutate(document.id)}
            onReview={(document, decision) =>
              reviewPortalDocument.mutate({ id: document.id, decision })
            }
            reviewPending={reviewPortalDocument.isPending}
          />
        )}
      </section>
    </div>
  );
}

function EmployeesPanel({
  workspaceId,
  employees,
  locale,
  loading,
  defaultAgreementSlug = "",
  defaultAgreementTitle = "",
}: {
  workspaceId: string;
  employees: WorkspaceEmployee[];
  locale: "ar" | "fr";
  loading: boolean;
  defaultAgreementSlug?: string;
  defaultAgreementTitle?: string;
}) {
  const queryClient = useQueryClient();
  const labels = employeeLabels(locale);
  const fiscal = getFiscalCopy(locale);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [employeeQuery, setEmployeeQuery] = useState("");
  const [formStep, setFormStep] = useState(0);
  const [form, setForm] = useState(() =>
    employeeFormDefaults({
      collective_agreement_slug: defaultAgreementSlug,
      collective_agreement_title: defaultAgreementTitle,
    }),
  );

  const agreementsQuery = useQuery({
    queryKey: ["collective-agreements"],
    queryFn: () => api.collectiveAgreements({ limit: 300 }),
    staleTime: 5 * 60_000,
    enabled: formOpen,
  });

  const agreementOptions = useMemo(() => {
    const options = (agreementsQuery.data || []).map((item) => ({
      value: item.slug,
      label: formatAgreementLabel(item.title),
      hint: formatAgreementLabel(item.agreement_type) || undefined,
      keywords: `${item.slug} ${item.title} ${item.original_title || ""}`,
    }));
    if (
      form.collective_agreement_slug &&
      !options.some((item) => item.value === form.collective_agreement_slug)
    ) {
      options.unshift({
        value: form.collective_agreement_slug,
        label: formatAgreementLabel(form.collective_agreement_title || form.collective_agreement_slug),
        hint: undefined,
        keywords: form.collective_agreement_slug,
      });
    }
    return options;
  }, [
    agreementsQuery.data,
    form.collective_agreement_slug,
    form.collective_agreement_title,
  ]);
  const formSteps = [
    labels.identitySection,
    labels.workSection,
    labels.payrollSection,
    labels.taxSection,
    labels.agreementSection,
    labels.adminSection,
  ];
  const lastFormStep = formSteps.length - 1;
  const filteredEmployees = useMemo(() => {
    const normalized = employeeQuery.trim().toLowerCase();
    if (!normalized) return employees;
    return employees.filter((employee) =>
      [
        employee.first_name,
        employee.last_name,
        `${employee.first_name || ""} ${employee.last_name || ""}`,
        employee.employee_number,
        employee.cin,
        employee.cnss_number,
        employee.job_title,
        employee.category,
        employee.department,
        employee.contract_type,
        employee.status ? labels.statuses[employee.status] : null,
        employee.phone,
        employee.email,
        employee.collective_agreement_title,
        employee.class_label,
        employee.degree,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalized)),
    );
  }, [employeeQuery, employees, labels]);
  const createEmployee = useMutation({
    mutationFn: () =>
      api.createWorkspaceEmployee(workspaceId, {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        ...employeeFormPayload(form),
      }),
    onSuccess: () => {
      setForm(
        employeeFormDefaults({
          collective_agreement_slug: defaultAgreementSlug,
          collective_agreement_title: defaultAgreementTitle,
        }),
      );
      setFormStep(0);
      setFormOpen(false);
      queryClient.invalidateQueries({ queryKey: ["workspace-employees", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-client", workspaceId] });
      toast.success(labels.added);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.error),
  });
  const updateEmployee = useMutation({
    mutationFn: () =>
      api.updateWorkspaceEmployee(editingId || "", {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        ...employeeFormPayload(form),
      }),
    onSuccess: () => {
      setForm(
        employeeFormDefaults({
          collective_agreement_slug: defaultAgreementSlug,
          collective_agreement_title: defaultAgreementTitle,
        }),
      );
      setEditingId(null);
      setFormStep(0);
      setFormOpen(false);
      queryClient.invalidateQueries({ queryKey: ["workspace-employees", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-client", workspaceId] });
      toast.success(labels.updated);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.error),
  });
  const deleteEmployee = useMutation({
    mutationFn: api.deleteWorkspaceEmployee,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-employees", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-client", workspaceId] });
      toast.success(labels.deleted);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.error),
  });

  function openEmployeeForm() {
    setEditingId(null);
    setForm(
      employeeFormDefaults({
        collective_agreement_slug: defaultAgreementSlug,
        collective_agreement_title: defaultAgreementTitle,
      }),
    );
    setFormStep(0);
    setFormOpen((value) => !value);
  }

  function closeEmployeeForm() {
    setEditingId(null);
    setForm(
      employeeFormDefaults({
        collective_agreement_slug: defaultAgreementSlug,
        collective_agreement_title: defaultAgreementTitle,
      }),
    );
    setFormStep(0);
    setFormOpen(false);
  }

  function canAdvanceFormStep(step: number) {
    if (step !== 0) return true;
    return (
      form.first_name.trim().length > 0 &&
      form.last_name.trim().length > 0 &&
      form.cin.trim().length > 0
    );
  }

  function editEmployee(employee: WorkspaceEmployee) {
    setEditingId(employee.id);
    setFormStep(0);
    setForm({
      first_name: employee.first_name || "",
      last_name: employee.last_name || "",
      employee_number: employee.employee_number || "",
      cin: employee.cin || "",
      birth_date: employee.birth_date || "",
      birth_place: employee.birth_place || "",
      nationality: employee.nationality || "",
      address: employee.address || "",
      phone: employee.phone || "",
      email: employee.email || "",
      job_title: employee.job_title || "",
      category: employee.category || "",
      department: employee.department || "",
      work_location: employee.work_location || "",
      manager_name: employee.manager_name || "",
      contract_type: employee.contract_type || "",
      start_date: employee.start_date || "",
      end_date: employee.end_date || "",
      leave_reason: employee.leave_reason || "",
      pay_unit: employee.pay_unit || "monthly",
      base_salary: employee.base_salary != null ? String(employee.base_salary) : "",
      allowances_total:
        employee.allowances_total != null ? String(employee.allowances_total) : "",
      advances: employee.advances != null ? String(employee.advances) : "",
      work_days_per_month:
        employee.work_days_per_month != null ? String(employee.work_days_per_month) : "",
      hours_per_month: employee.hours_per_month != null ? String(employee.hours_per_month) : "",
      weekly_hours: employee.weekly_hours != null ? String(employee.weekly_hours) : "",
      payment_method: employee.payment_method || "",
      bank_name: employee.bank_name || "",
      rib: employee.rib || "",
      iban: employee.iban || "",
      cnss_number: employee.cnss_number || "",
      tax_identifier: employee.tax_identifier || "",
      marital_status: employee.marital_status || "",
      is_head_of_family: Boolean(employee.is_head_of_family),
      children_count: String(employee.children_count ?? 0),
      dependent_children_count: String(employee.dependent_children_count ?? 0),
      student_children_count: String(employee.student_children_count ?? 0),
      disabled_children_count: String(employee.disabled_children_count ?? 0),
      dependent_parents_count: String(employee.dependent_parents_count ?? 0),
      disabled_person: Boolean(employee.disabled_person),
      sector_regime: employee.sector_regime || "",
      collective_agreement_slug:
        employee.collective_agreement_slug || defaultAgreementSlug || "",
      collective_agreement_title:
        employee.collective_agreement_title || defaultAgreementTitle || "",
      wage_table_id: employee.wage_table_id || "",
      class_label: employee.class_label || "",
      degree: employee.degree || "",
      seniority_years: employee.seniority_years != null ? String(employee.seniority_years) : "",
      accident_rate: employee.accident_rate != null ? String(employee.accident_rate) : "",
      status: employee.status,
      notes: employee.notes || "",
    });
    setFormOpen(true);
  }

  return (
    <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle icon={UsersRound} title={labels.title} />
        <button
          type="button"
          onClick={() => (formOpen ? closeEmployeeForm() : openEmployeeForm())}
          className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white hover:bg-teal"
        >
          {formOpen ? <X className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
          {formOpen ? labels.close : labels.add}
        </button>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <label className="relative block">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input
            value={employeeQuery}
            onChange={(event) => setEmployeeQuery(event.target.value)}
            placeholder={labels.searchPlaceholder}
            className={`${inputClass} ps-10`}
          />
        </label>
        <p className="rounded-full border border-line bg-surface-2 px-3 py-2 text-center text-xs font-bold text-ink-soft">
          {labels.results(filteredEmployees.length, employees.length)}
        </p>
      </div>

      {formOpen ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (editingId) updateEmployee.mutate();
            else createEmployee.mutate();
          }}
          className="mt-5 rounded-[12px] border border-line bg-surface-2 p-4"
        >
          <div className="space-y-4 lg:hidden">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-bold text-ink-soft">
                {labels.formStep(formStep + 1, formSteps.length)}
              </p>
              <p className="truncate text-sm font-extrabold text-petrol">{formSteps[formStep]}</p>
            </div>
            <div className="mobile-nav-scroll flex gap-2 pb-1">
              {formSteps.map((title, index) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => {
                    if (index <= formStep || canAdvanceFormStep(formStep)) setFormStep(index);
                  }}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    index === formStep
                      ? "bg-teal text-white"
                      : index < formStep
                        ? "border border-teal/30 bg-teal/10 text-teal"
                        : "border border-line bg-surface text-ink-soft"
                  }`}
                >
                  {index + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 space-y-5 lg:mt-0">
            <FormSection
              title={labels.identitySection}
              className={formStep === 0 ? undefined : "hidden lg:block"}
            >
              <EditField label={labels.firstName}>
                <input
                  required
                  value={form.first_name}
                  onChange={(event) => setForm({ ...form, first_name: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.lastName}>
                <input
                  required
                  value={form.last_name}
                  onChange={(event) => setForm({ ...form, last_name: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.employeeNumber}>
                <input
                  value={form.employee_number}
                  onChange={(event) => setForm({ ...form, employee_number: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.cin}>
                <input
                  required
                  value={form.cin}
                  onChange={(event) => setForm({ ...form, cin: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.birthDate}>
                <LocalizedDateInput
                  locale={locale}
                  value={form.birth_date}
                  onChange={(event) => setForm({ ...form, birth_date: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.birthPlace}>
                <input
                  value={form.birth_place}
                  onChange={(event) => setForm({ ...form, birth_place: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.nationality}>
                <input
                  value={form.nationality}
                  onChange={(event) => setForm({ ...form, nationality: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.phone}>
                <input
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.email}>
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.address} className="md:col-span-2">
                <input
                  value={form.address}
                  onChange={(event) => setForm({ ...form, address: event.target.value })}
                  className={inputClass}
                />
              </EditField>
            </FormSection>

            <FormSection
              title={labels.workSection}
              className={formStep === 1 ? undefined : "hidden lg:block"}
            >
              <EditField label={labels.job}>
                <input
                  required
                  value={form.job_title}
                  onChange={(event) => setForm({ ...form, job_title: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.category}>
                <input
                  required
                  value={form.category}
                  onChange={(event) => setForm({ ...form, category: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.department}>
                <input
                  value={form.department}
                  onChange={(event) => setForm({ ...form, department: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.workLocation}>
                <input
                  value={form.work_location}
                  onChange={(event) => setForm({ ...form, work_location: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.manager}>
                <input
                  value={form.manager_name}
                  onChange={(event) => setForm({ ...form, manager_name: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.contract}>
                <select
                  required
                  value={form.contract_type}
                  onChange={(event) => setForm({ ...form, contract_type: event.target.value })}
                  className={inputClass}
                >
                  <option value="">{labels.choose}</option>
                  {PORTAL_CONTRACT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {formatPortalContractType(type, locale)}
                    </option>
                  ))}
                </select>
              </EditField>
              <EditField label={labels.startDate}>
                <LocalizedDateInput
                  locale={locale}
                  required
                  value={form.start_date}
                  onChange={(event) => setForm({ ...form, start_date: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.endDate}>
                <LocalizedDateInput
                  locale={locale}
                  value={form.end_date}
                  onChange={(event) => setForm({ ...form, end_date: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.status}>
                <select
                  value={form.status}
                  onChange={(event) =>
                    setForm({ ...form, status: event.target.value as WorkspaceEmployee["status"] })
                  }
                  className={inputClass}
                >
                  <option value="active">{labels.active}</option>
                  <option value="suspended">{labels.suspended}</option>
                  <option value="left">{labels.left}</option>
                </select>
              </EditField>
              <EditField label={labels.leaveReason} className="md:col-span-2">
                <input
                  value={form.leave_reason}
                  onChange={(event) => setForm({ ...form, leave_reason: event.target.value })}
                  className={inputClass}
                />
              </EditField>
            </FormSection>

            <FormSection
              title={labels.payrollSection}
              className={formStep === 2 ? undefined : "hidden lg:block"}
            >
              <EditField label={labels.payUnit}>
                <select
                  value={form.pay_unit}
                  onChange={(event) =>
                    setForm({ ...form, pay_unit: event.target.value as WorkspaceEmployee["pay_unit"] })
                  }
                  className={inputClass}
                >
                  <option value="monthly">{labels.monthly}</option>
                  <option value="hourly">{labels.hourly}</option>
                  <option value="daily">{labels.daily}</option>
                </select>
              </EditField>
              <EditField label={labels.salary}>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.001"
                  value={form.base_salary}
                  onChange={(event) => setForm({ ...form, base_salary: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.allowances}>
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  value={form.allowances_total}
                  onChange={(event) => setForm({ ...form, allowances_total: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.advances}>
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  value={form.advances}
                  onChange={(event) => setForm({ ...form, advances: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.workDays}>
                <input
                  type="number"
                  min="0"
                  max="31"
                  step="0.5"
                  value={form.work_days_per_month}
                  onChange={(event) => setForm({ ...form, work_days_per_month: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.hoursMonth}>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={form.hours_per_month}
                  onChange={(event) => setForm({ ...form, hours_per_month: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.weeklyHours}>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={form.weekly_hours}
                  onChange={(event) => setForm({ ...form, weekly_hours: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.paymentMethod}>
                <select
                  value={form.payment_method}
                  onChange={(event) => setForm({ ...form, payment_method: event.target.value })}
                  className={inputClass}
                >
                  <option value="">{labels.choose}</option>
                  <option value="bank_transfer">{labels.bankTransfer}</option>
                  <option value="cash">{labels.cash}</option>
                  <option value="cheque">{labels.cheque}</option>
                </select>
              </EditField>
              <EditField label={labels.bank}>
                <input
                  value={form.bank_name}
                  onChange={(event) => setForm({ ...form, bank_name: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label="RIB">
                <input
                  value={form.rib}
                  onChange={(event) => setForm({ ...form, rib: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label="IBAN">
                <input
                  value={form.iban}
                  onChange={(event) => setForm({ ...form, iban: event.target.value })}
                  className={inputClass}
                />
              </EditField>
            </FormSection>

            <FormSection
              title={labels.taxSection}
              className={formStep === 3 ? undefined : "hidden lg:block"}
            >
              <p className="col-span-full text-xs leading-relaxed text-ink-soft">
                {labels.taxSectionHint}
              </p>
              <EditField label={labels.cnss}>
                <input
                  required
                  value={form.cnss_number}
                  onChange={(event) => setForm({ ...form, cnss_number: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.taxId}>
                <input
                  value={form.tax_identifier}
                  onChange={(event) => setForm({ ...form, tax_identifier: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.maritalStatus}>
                <select
                  value={form.marital_status}
                  onChange={(event) => setForm({ ...form, marital_status: event.target.value })}
                  className={inputClass}
                >
                  <option value="">{labels.choose}</option>
                  <option value="single">{labels.single}</option>
                  <option value="married">{labels.married}</option>
                  <option value="divorced">{labels.divorced}</option>
                  <option value="widowed">{labels.widowed}</option>
                </select>
              </EditField>
              <EditField label={labels.children}>
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={form.children_count}
                  onChange={(event) => setForm({ ...form, children_count: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.dependentChildren}>
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={form.dependent_children_count}
                  onChange={(event) =>
                    setForm({ ...form, dependent_children_count: event.target.value })
                  }
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.studentChildren}>
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={form.student_children_count}
                  onChange={(event) =>
                    setForm({ ...form, student_children_count: event.target.value })
                  }
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.disabledChildren}>
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={form.disabled_children_count}
                  onChange={(event) =>
                    setForm({ ...form, disabled_children_count: event.target.value })
                  }
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.dependentParents}>
                <input
                  type="number"
                  min="0"
                  max="2"
                  value={form.dependent_parents_count}
                  onChange={(event) =>
                    setForm({ ...form, dependent_parents_count: event.target.value })
                  }
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.accidentRate}>
                <input
                  type="number"
                  min="0"
                  max="1"
                  step="0.001"
                  value={form.accident_rate}
                  onChange={(event) => setForm({ ...form, accident_rate: event.target.value })}
                  className={inputClass}
                  placeholder="0.021"
                />
              </EditField>
              <CheckField
                label={labels.familyHead}
                checked={form.is_head_of_family}
                onChange={(checked) => setForm({ ...form, is_head_of_family: checked })}
              />
              <CheckField
                label={labels.disabled}
                checked={form.disabled_person}
                onChange={(checked) => setForm({ ...form, disabled_person: checked })}
              />
            </FormSection>

            <FormSection
              title={labels.agreementSection}
              className={formStep === 4 ? undefined : "hidden lg:block"}
            >
              <EditField label={labels.sectorRegime}>
                <select
                  value={form.sector_regime}
                  onChange={(event) => setForm({ ...form, sector_regime: event.target.value })}
                  className={inputClass}
                >
                  <option value="">{labels.choose}</option>
                  <option value="non_agricultural">{labels.nonAgricultural}</option>
                  <option value="agricultural">{labels.agricultural}</option>
                  <option value="other">{labels.otherRegime}</option>
                </select>
              </EditField>
              <EditField label={labels.collectiveAgreement}>
                <FiscalCombobox
                  value={form.collective_agreement_slug}
                  placeholder={fiscal.choose}
                  searchPlaceholder={fiscal.searchAgreement}
                  emptyLabel={fiscal.emptyOptions}
                  options={agreementOptions}
                  onChange={(slug) => {
                    const selected = (agreementsQuery.data || []).find((item) => item.slug === slug);
                    setForm({
                      ...form,
                      collective_agreement_slug: slug,
                      collective_agreement_title: formatAgreementLabel(
                        selected?.title || form.collective_agreement_title || "",
                      ),
                    });
                  }}
                />
              </EditField>
              <EditField label={labels.wageTableId}>
                <input
                  value={form.wage_table_id}
                  onChange={(event) => setForm({ ...form, wage_table_id: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.classLabel}>
                <input
                  value={form.class_label}
                  onChange={(event) => setForm({ ...form, class_label: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.degree}>
                <input
                  value={form.degree}
                  onChange={(event) => setForm({ ...form, degree: event.target.value })}
                  className={inputClass}
                />
              </EditField>
              <EditField label={labels.seniority}>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={form.seniority_years}
                  onChange={(event) => setForm({ ...form, seniority_years: event.target.value })}
                  className={inputClass}
                />
              </EditField>
            </FormSection>

            <FormSection
              title={labels.adminSection}
              className={formStep === 5 ? undefined : "hidden lg:block"}
            >
              <EditField label={labels.notes} className="md:col-span-2 xl:col-span-4">
                <textarea
                  value={form.notes}
                  onChange={(event) => setForm({ ...form, notes: event.target.value })}
                  className={`${inputClass} min-h-24 resize-y py-3`}
                />
              </EditField>
            </FormSection>
          </div>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-2 lg:hidden">
              <button
                type="button"
                disabled={formStep === 0}
                onClick={() => setFormStep((step) => Math.max(0, step - 1))}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[8px] border border-line bg-surface px-4 text-sm font-bold text-petrol disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                {labels.prevStep}
              </button>
              {formStep < lastFormStep ? (
                <button
                  type="button"
                  disabled={!canAdvanceFormStep(formStep)}
                  onClick={() =>
                    setFormStep((step) => Math.min(lastFormStep, step + 1))
                  }
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[8px] bg-teal px-4 text-sm font-bold text-white disabled:opacity-50"
                >
                  {labels.nextStep}
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            <button
              type="submit"
              disabled={
                !form.first_name.trim() ||
                !form.last_name.trim() ||
                createEmployee.isPending ||
                updateEmployee.isPending
              }
              className={`h-10 rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-petrol disabled:opacity-50 ${
                formStep < lastFormStep ? "hidden lg:inline-flex" : "w-full sm:w-auto"
              }`}
            >
              {createEmployee.isPending || updateEmployee.isPending
                ? labels.saving
                : editingId
                  ? labels.update
                  : labels.save}
            </button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <div className="mt-5 h-40 animate-pulse rounded-[12px] bg-surface-2" />
      ) : employees.length ? (
        filteredEmployees.length ? (
        <>
        <div className="mt-5 space-y-3 lg:hidden">
          {filteredEmployees.map((employee) => (
            <article
              key={employee.id}
              className="rounded-[12px] border border-line bg-surface-2 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    to="/employees/$employeeId"
                    params={{ employeeId: employee.id }}
                    className="block truncate font-bold text-petrol hover:text-teal"
                  >
                    {employee.first_name} {employee.last_name}
                  </Link>
                  <p className="mt-1 text-xs text-ink-soft">
                    {formatPortalPosition(employee.job_title, locale)} ·{" "}
                    {formatPortalContractType(employee.contract_type, locale)}
                  </p>
                  <p className="mt-1 text-xs text-ink-soft">{employee.cin || labels.noCin}</p>
                </div>
                <span className="shrink-0 rounded-full bg-teal/10 px-2 py-1 text-[10px] font-bold text-teal">
                  {labels.statuses[employee.status]}
                </span>
              </div>
              <p className="mt-3 text-sm font-extrabold text-ink">
                {employee.base_salary != null ? `${employee.base_salary} DT` : "-"}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => editEmployee(employee)}
                  className="h-10 rounded-[8px] border border-line bg-surface text-xs font-bold text-petrol hover:border-teal hover:text-teal"
                >
                  {labels.edit}
                </button>
                <button
                  type="button"
                  onClick={() => deleteEmployee.mutate(employee.id)}
                  className="h-10 rounded-[8px] border border-red-200 bg-surface text-xs font-bold text-red-700 hover:bg-red-50"
                >
                  {labels.delete}
                </button>
              </div>
            </article>
          ))}
        </div>
        <div className="mt-5 hidden overflow-x-auto rounded-[12px] border border-line lg:block">
          <table className="min-w-full divide-y divide-line text-sm">
            <thead className="bg-surface-2 text-xs font-bold text-ink-soft">
              <tr>
                <th className="px-4 py-3 text-start">{labels.employee}</th>
                <th className="px-4 py-3 text-start">{labels.job}</th>
                <th className="px-4 py-3 text-start">{labels.contract}</th>
                <th className="px-4 py-3 text-start">{labels.salary}</th>
                <th className="px-4 py-3 text-start">{labels.status}</th>
                <th className="px-4 py-3 text-start">{labels.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-surface">
              {filteredEmployees.map((employee) => (
                <tr key={employee.id}>
                  <td className="px-4 py-3">
                    <Link
                      to="/employees/$employeeId"
                      params={{ employeeId: employee.id }}
                      className="font-bold text-petrol hover:text-teal"
                    >
                      {employee.first_name} {employee.last_name}
                    </Link>
                    <p className="text-xs text-ink-soft">{employee.cin || labels.noCin}</p>
                  </td>
                  <td className="px-4 py-3 text-ink-soft">
                    {formatPortalPosition(employee.job_title, locale)}
                  </td>
                  <td className="px-4 py-3 text-ink-soft">
                    {formatPortalContractType(employee.contract_type, locale)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-ink">
                    {employee.base_salary != null ? `${employee.base_salary} DT` : "-"}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-teal/10 px-2 py-1 text-xs font-bold text-teal">
                      {labels.statuses[employee.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => editEmployee(employee)}
                        className="rounded-[8px] border border-line px-3 py-1.5 text-xs font-bold text-petrol hover:border-teal hover:text-teal"
                      >
                        {labels.edit}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteEmployee.mutate(employee.id)}
                        className="rounded-[8px] border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                      >
                        {labels.delete}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
        ) : (
          <EmptyInline text={labels.noSearchResults} />
        )
      ) : (
        <EmptyInline text={labels.empty} />
      )}
    </section>
  );
}

function SectionTitle({ icon: Icon, title }: { icon: LucideIcon; title: string }) {
  return (
    <h2 className="flex items-center justify-between gap-3 font-display text-xl font-extrabold text-ink">
      <span>{title}</span>
      <span className="grid h-9 w-9 place-items-center rounded-full bg-teal/10 text-teal">
        <Icon className="h-4 w-4" />
      </span>
    </h2>
  );
}

function InfoList({ rows, fallback }: { rows: InfoRow[]; fallback: string }) {
  return (
    <div className="mt-4 divide-y divide-line">
      {rows.map((row) => (
        <div key={row.label} className="grid gap-2 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <p className="text-xs font-bold text-ink-soft">{row.label}</p>
          <p className="text-sm font-semibold text-ink">{row.value || fallback}</p>
        </div>
      ))}
    </div>
  );
}

type DocumentBrowseTab = "pending" | "invoice" | "other";

const DOCUMENT_PAGE_SIZE = 20;

function documentDisplayType(document: WorkspaceDocument): "invoice" | "other" {
  return document.document_category === "invoice" ? "invoice" : "other";
}

function formatDocumentPeriod(year?: number | null, month?: number | null) {
  if (!year && !month) return "—";
  if (year && month) return `${String(month).padStart(2, "0")}/${year}`;
  return String(year || month);
}

function isPendingPortalDocument(document: WorkspaceDocument) {
  return (
    document.uploaded_by_type === "external_portal" &&
    document.processing_status === "pending_review"
  );
}

function sortWorkspaceDocuments(items: WorkspaceDocument[]) {
  return [...items].sort((a, b) => {
    const aPending = isPendingPortalDocument(a);
    const bPending = isPendingPortalDocument(b);
    if (aPending !== bPending) return aPending ? -1 : 1;
    return String(b.created_at || "").localeCompare(String(a.created_at || ""));
  });
}

function documentStatusMeta(document: WorkspaceDocument, fr: boolean) {
  if (isPendingPortalDocument(document)) {
    return {
      label: fr ? "En attente" : "قيد المراجعة",
      className: "bg-amber-50 text-amber-800",
    };
  }
  if (document.processing_status === "approved") {
    return { label: fr ? "Approuvé" : "معتمد", className: "bg-emerald-50 text-emerald-700" };
  }
  if (document.processing_status === "rejected") {
    return { label: fr ? "Rejeté" : "مرفوض", className: "bg-rose-50 text-rose-700" };
  }
  if (document.status === "final") {
    return { label: fr ? "Final" : "نهائي", className: "bg-emerald-50 text-emerald-700" };
  }
  if (document.status === "draft") {
    return { label: fr ? "Brouillon" : "مسودة", className: "bg-slate-100 text-slate-600" };
  }
  return { label: fr ? "Revue" : "مراجعة", className: "bg-slate-100 text-slate-600" };
}

function DocumentList({
  documents,
  folders = [],
  copy: c,
  locale,
  layout = "compact",
  onDownload,
  onOpen,
  onDelete,
  onReview,
  reviewPending,
}: {
  documents: WorkspaceDocument[];
  folders?: WorkspaceFolder[];
  copy: (typeof copy)["ar"];
  locale: "ar" | "fr";
  layout?: "compact" | "grouped";
  onDownload?: (document: WorkspaceDocument) => void;
  onOpen?: (document: WorkspaceDocument) => void;
  onDelete?: (document: WorkspaceDocument) => void;
  onReview?: (document: WorkspaceDocument, decision: "approve" | "reject") => void;
  reviewPending?: boolean;
}) {
  const fr = locale === "fr";
  const folderById = new Map(folders.map((folder) => [folder.id, folder.name]));
  const sorted = useMemo(() => sortWorkspaceDocuments(documents), [documents]);

  const pendingCount = useMemo(
    () => sorted.filter(isPendingPortalDocument).length,
    [sorted],
  );
  const invoiceCount = useMemo(
    () => sorted.filter((row) => documentDisplayType(row) === "invoice").length,
    [sorted],
  );
  const otherCount = useMemo(
    () => sorted.filter((row) => documentDisplayType(row) === "other").length,
    [sorted],
  );

  const [tab, setTab] = useState<DocumentBrowseTab>(() =>
    pendingCount > 0 ? "pending" : "invoice",
  );
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [tab, documents]);

  useEffect(() => {
    if (tab === "pending" && pendingCount === 0) {
      setTab(invoiceCount > 0 ? "invoice" : "other");
    }
  }, [tab, pendingCount, invoiceCount]);

  if (!documents.length) return <EmptyInline text={c.noDocs} />;

  if (layout === "compact") {
    return (
      <div className="mt-4 divide-y divide-line overflow-hidden rounded-[12px] border border-line">
        {sorted.slice(0, 4).map((document) => {
          const status = documentStatusMeta(document, fr);
          return (
            <div key={document.id} className="flex items-center gap-3 bg-white px-3 py-2.5">
              <FileText className="h-4 w-4 shrink-0 text-teal" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink">
                  {localizeWorkspaceDocumentTitle(document, locale)}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {formatDate(document.created_at, locale, c.fieldFallback)}
                </p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${status.className}`}>
                {status.label}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  const scoped = sorted.filter((row) => {
    if (tab === "pending") return isPendingPortalDocument(row);
    return documentDisplayType(row) === tab;
  });
  const totalPages = Math.max(1, Math.ceil(scoped.length / DOCUMENT_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = scoped.slice(
    (safePage - 1) * DOCUMENT_PAGE_SIZE,
    safePage * DOCUMENT_PAGE_SIZE,
  );

  const tabs: { id: DocumentBrowseTab; fr: string; ar: string; count: number; icon: LucideIcon }[] =
    [
      { id: "pending", fr: "En attente", ar: "قيد المراجعة", count: pendingCount, icon: Inbox },
      { id: "invoice", fr: "Factures", ar: "الفواتير", count: invoiceCount, icon: Receipt },
      { id: "other", fr: "Autres", ar: "أخرى", count: otherCount, icon: FolderOpen },
    ];

  function renderActions(document: WorkspaceDocument) {
    const pending = isPendingPortalDocument(document);
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {pending && onReview ? (
          <>
            <button
              type="button"
              disabled={reviewPending}
              onClick={() => onReview(document, "approve")}
              className="inline-flex items-center gap-1 rounded-[8px] bg-emerald-600 px-2 py-1.5 text-[11px] font-bold text-white disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" />
              {fr ? "Approuver" : "اعتماد"}
            </button>
            <button
              type="button"
              disabled={reviewPending}
              onClick={() => onReview(document, "reject")}
              className="inline-flex items-center gap-1 rounded-[8px] border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-bold text-rose-700 disabled:opacity-60"
            >
              <X className="h-3.5 w-3.5" />
              {fr ? "Rejeter" : "رفض"}
            </button>
          </>
        ) : null}
        {onOpen && document.file_name ? (
          <button
            type="button"
            onClick={() => onOpen(document)}
            className="grid h-8 w-8 place-items-center rounded-[8px] border border-line text-ink hover:border-teal hover:text-teal"
            aria-label={fr ? "Ouvrir" : "فتح"}
            title={fr ? "Ouvrir" : "فتح"}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        ) : null}
        {onDownload && document.file_name ? (
          <button
            type="button"
            onClick={() => onDownload(document)}
            className="grid h-8 w-8 place-items-center rounded-[8px] border border-line text-ink hover:border-teal hover:text-teal"
            aria-label={fr ? "Télécharger" : "تحميل"}
            title={fr ? "Télécharger" : "تحميل"}
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        ) : null}
        {onDelete ? (
          <button
            type="button"
            onClick={() => onDelete(document)}
            className="grid h-8 w-8 place-items-center rounded-[8px] border border-rose-200 text-rose-700 hover:bg-rose-50"
            aria-label={fr ? "Supprimer" : "حذف"}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          if (item.id === "pending" && item.count === 0) return null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                active
                  ? "bg-petrol text-white"
                  : "border border-line bg-white text-ink-soft hover:border-teal hover:text-teal"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {fr ? item.fr : item.ar}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {!scoped.length ? (
        <p className="rounded-[12px] border border-dashed border-line bg-surface-2/50 px-4 py-8 text-center text-sm text-slate-500">
          {fr ? "Aucun document dans cette vue." : "لا توجد مستندات في هذا العرض."}
        </p>
      ) : (
        <>
          <div className="space-y-2 lg:hidden">
            {pageItems.map((document) => {
              const status = documentStatusMeta(document, fr);
              const folderName = document.folder_id
                ? folderById.get(document.folder_id)
                : null;
              return (
                <article
                  key={document.id}
                  className="rounded-[12px] border border-line bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-ink">
                        {localizeWorkspaceDocumentTitle(document, locale)}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {document.file_name || "—"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${status.className}`}
                    >
                      {status.label}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span>{formatDate(document.created_at, locale, c.fieldFallback)}</span>
                    <span>{formatDocumentPeriod(document.period_year, document.period_month)}</span>
                    {folderName ? <span className="truncate">{folderName}</span> : null}
                    {document.uploaded_by_type === "external_portal" ? (
                      <span className="font-semibold text-teal">
                        {fr ? "Portail" : "البوابة"}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3">{renderActions(document)}</div>
                </article>
              );
            })}
          </div>

          <div className="hidden overflow-hidden rounded-[14px] border border-line lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-xs">
                <thead>
                  <tr className="border-b border-line bg-slate-50 text-slate-500">
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {fr ? "Document" : "المستند"}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {fr ? "Période" : "الفترة"}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {fr ? "Dossier" : "المجلد"}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {fr ? "Date" : "التاريخ"}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {fr ? "Statut" : "الحالة"}
                    </th>
                    <th className="px-3 py-2.5 text-end font-semibold">
                      {fr ? "Actions" : "إجراءات"}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((document) => {
                    const status = documentStatusMeta(document, fr);
                    const folderName = document.folder_id
                      ? folderById.get(document.folder_id) || "—"
                      : "—";
                    return (
                      <tr
                        key={document.id}
                        className="border-b border-line/70 last:border-0 hover:bg-slate-50/70"
                      >
                        <td className="px-3 py-2.5">
                          <div className="flex min-w-0 items-start gap-2">
                            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                            <div className="min-w-0">
                              <p className="truncate font-bold text-ink">
                                {localizeWorkspaceDocumentTitle(document, locale)}
                              </p>
                              <p className="truncate text-[11px] text-slate-500">
                                {document.file_name || "—"}
                                {document.uploaded_by_type === "external_portal"
                                  ? fr
                                    ? " · Portail"
                                    : " · البوابة"
                                  : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-ink">
                          {formatDocumentPeriod(document.period_year, document.period_month)}
                        </td>
                        <td className="max-w-[10rem] truncate px-3 py-2.5 text-ink-soft">
                          {folderName}
                        </td>
                        <td className="px-3 py-2.5 text-ink-soft">
                          {formatDate(document.created_at, locale, c.fieldFallback)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${status.className}`}
                          >
                            {status.label}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">{renderActions(document)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
            <p className="font-semibold">
              {fr
                ? `${pageItems.length} sur ${scoped.length} · page ${safePage}/${totalPages}`
                : `${pageItems.length} من ${scoped.length} · صفحة ${safePage}/${totalPages}`}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
              >
                {locale === "ar" ? (
                  <ChevronRight className="h-3.5 w-3.5" />
                ) : (
                  <ChevronLeft className="h-3.5 w-3.5" />
                )}
              </button>
              <span className="grid h-7 min-w-7 place-items-center rounded-full bg-petrol px-2 text-[11px] font-bold text-white">
                {safePage}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
              >
                {locale === "ar" ? (
                  <ChevronLeft className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function EmptyPanel({
  icon: Icon,
  title,
  text,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-[18px] border border-dashed border-teal/30 bg-teal/5 px-5 py-16 text-center">
      <Icon className="mx-auto h-10 w-10 text-teal" />
      <h2 className="mt-4 font-display text-xl font-extrabold text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-xl text-sm leading-7 text-ink-soft">{text}</p>
    </div>
  );
}

function EmptyInline({ text }: { text: string }) {
  return (
    <p className="mt-4 rounded-[12px] border border-dashed border-line bg-surface-2/70 px-4 py-8 text-center text-sm leading-7 text-ink-soft">
      {text}
    </p>
  );
}

type InfoRow = { label: string; value: string | number | null | undefined };

const inputClass =
  "h-11 w-full rounded-[8px] border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15";

function nullable(value: string) {
  const trimmed = value.trim();
  return trimmed || null;
}

function workspaceInfoForm(workspace: WorkspaceClient) {
  return {
    name: workspace.name || "",
    legal_form: workspace.legal_form || "",
    sector: workspace.sector || "",
    country: workspace.country || "Tunisie",
    location: workspace.location || "",
    identifier: workspace.identifier || "",
    commercial_name: workspace.commercial_name || "",
    matricule_fiscal: workspace.matricule_fiscal || "",
    fiscal_regime: (workspace.fiscal_regime === "reel" || workspace.fiscal_regime === "forfaitaire" ? workspace.fiscal_regime : "") as "" | "reel" | "forfaitaire",
    taxpayer_kind: (workspace.taxpayer_kind || "") as "" | "moral" | "physical",
    vat_code: workspace.vat_code || "",
    category_code: workspace.category_code || "",
    activity_label: workspace.activity_label || "",
    activity_start_date: workspace.activity_start_date || "",
    activity_end_date: workspace.activity_end_date || "",
    rne_number: workspace.rne_number || "",
    address_street: workspace.address_street || "",
    postal_code: workspace.postal_code || "",
    city: workspace.city || "",
    governorate: workspace.governorate || "",
    prorata_current: workspace.prorata_current || "",
    prorata_previous: workspace.prorata_previous || "",
    withholding_collector: Boolean(workspace.withholding_collector),
    withholding_codes: workspace.withholding_codes || [],
    tfp_applicable: Boolean(workspace.tfp_applicable),
    tfp_activity_category: workspace.tfp_activity_category || "",
    tfp_exemption_ref: workspace.tfp_exemption_ref || "",
    foprolos_applicable: Boolean(workspace.foprolos_applicable),
    tcl_method: workspace.tcl_method || "",
    hotel_applicable: Boolean(workspace.hotel_applicable),
    license_applicable: Boolean(workspace.license_applicable),
    stamp_applicable: Boolean(workspace.stamp_applicable),
    consumption_applicable: Boolean(workspace.consumption_applicable),
    municipality: workspace.establishments?.[0]?.municipality || "",
    built_surface: workspace.establishments?.[0]?.built_surface || "",
    opening_period: workspace.opening_balance?.period || "",
    opening_reference: workspace.opening_balance?.reference || "",
    vat_credit: workspace.opening_balance?.vat_credit || "0.000",
    vat_credit_confirmed_zero: Boolean(workspace.opening_balance?.vat_credit_confirmed_zero),
    tfp_balance: workspace.opening_balance?.tfp_balance || "0.000",
    tfp_confirmed_zero: Boolean(workspace.opening_balance?.tfp_confirmed_zero),
    tcl_cumulative: workspace.opening_balance?.tcl_cumulative || "0.000",
    tcl_confirmed_zero: Boolean(workspace.opening_balance?.tcl_confirmed_zero),
    proof_note: workspace.opening_balance?.proof_note || "",
    vat_status: (workspace.vat_status || "unknown") as NonNullable<WorkspaceClient["vat_status"]>,
    bank_accounts: workspace.bank_accounts || "",
    accounting_exercise: workspace.accounting_exercise || "",
    accounting_year_start: workspace.accounting_year_start || "",
    accounting_year_end: workspace.accounting_year_end || "",
    share_capital: workspace.share_capital != null ? String(workspace.share_capital) : "",
    cnss_employer_number: workspace.cnss_employer_number || "",
    legal_representative_name: workspace.legal_representative_name || "",
    legal_representative_role: workspace.legal_representative_role || "",
    legal_representative_identifier: workspace.legal_representative_identifier || "",
    legal_representative_phone: workspace.legal_representative_phone || "",
    legal_representative_email: workspace.legal_representative_email || "",
    accountant_name: workspace.accountant_name || "",
    accountant_firm: workspace.accountant_firm || "",
    accountant_phone: workspace.accountant_phone || "",
    accountant_email: workspace.accountant_email || "",
    fiscal_year_archive: workspace.fiscal_year_archive || "",
    file_status: (workspace.file_status || "active") as NonNullable<WorkspaceClient["file_status"]>,
    contact_name: workspace.contact_name || "",
    phone: workspace.phone || "",
    email: workspace.email || "",
    legal_field: workspace.legal_field || "",
    collective_agreement: workspace.collective_agreement || "",
    collective_agreement_slug: workspace.collective_agreement_slug || "",
    weekly_hours: workspace.weekly_hours || "",
    rest_day: workspace.rest_day || "",
    case_type: workspace.case_type || "",
    case_status: workspace.case_status || "",
    court: workspace.court || "",
    notes: workspace.notes || "",
  };
}

function employeeFormDefaults(
  overrides: Partial<{
    collective_agreement_slug: string;
    collective_agreement_title: string;
  }> = {},
) {
  return {
    first_name: "",
    last_name: "",
    employee_number: "",
    cin: "",
    birth_date: "",
    birth_place: "",
    nationality: "",
    address: "",
    phone: "",
    email: "",
    job_title: "",
    category: "",
    department: "",
    work_location: "",
    manager_name: "",
    contract_type: "",
    start_date: "",
    end_date: "",
    leave_reason: "",
    pay_unit: "monthly" as WorkspaceEmployee["pay_unit"],
    base_salary: "",
    allowances_total: "",
    advances: "",
    work_days_per_month: "",
    hours_per_month: "",
    weekly_hours: "",
    payment_method: "",
    bank_name: "",
    rib: "",
    iban: "",
    cnss_number: "",
    tax_identifier: "",
    marital_status: "",
    is_head_of_family: false,
    children_count: "0",
    dependent_children_count: "0",
    student_children_count: "0",
    disabled_children_count: "0",
    dependent_parents_count: "0",
    disabled_person: false,
    sector_regime: "",
    collective_agreement_slug: overrides.collective_agreement_slug || "",
    collective_agreement_title: overrides.collective_agreement_title || "",
    wage_table_id: "",
    class_label: "",
    degree: "",
    seniority_years: "",
    accident_rate: "",
    status: "active" as WorkspaceEmployee["status"],
    notes: "",
  };
}

type EmployeeFormState = ReturnType<typeof employeeFormDefaults>;

function numberOrNull(value: string) {
  return value.trim() ? Number(value) : null;
}

function employeeFormPayload(form: EmployeeFormState) {
  return {
    employee_number: nullable(form.employee_number),
    cin: nullable(form.cin),
    birth_date: nullable(form.birth_date),
    birth_place: nullable(form.birth_place),
    nationality: nullable(form.nationality),
    address: nullable(form.address),
    phone: nullable(form.phone),
    email: nullable(form.email),
    job_title: nullable(form.job_title),
    category: nullable(form.category),
    department: nullable(form.department),
    work_location: nullable(form.work_location),
    manager_name: nullable(form.manager_name),
    contract_type: nullable(form.contract_type),
    start_date: nullable(form.start_date),
    end_date: nullable(form.end_date),
    leave_reason: nullable(form.leave_reason),
    pay_unit: form.pay_unit,
    base_salary: numberOrNull(form.base_salary),
    allowances_total: numberOrNull(form.allowances_total),
    advances: numberOrNull(form.advances),
    work_days_per_month: numberOrNull(form.work_days_per_month),
    hours_per_month: numberOrNull(form.hours_per_month),
    weekly_hours: numberOrNull(form.weekly_hours),
    payment_method: nullable(form.payment_method),
    bank_name: nullable(form.bank_name),
    rib: nullable(form.rib),
    iban: nullable(form.iban),
    cnss_number: nullable(form.cnss_number),
    tax_identifier: nullable(form.tax_identifier),
    marital_status: nullable(form.marital_status),
    is_head_of_family: form.is_head_of_family,
    children_count: numberOrNull(form.children_count) ?? 0,
    dependent_children_count: numberOrNull(form.dependent_children_count) ?? 0,
    student_children_count: numberOrNull(form.student_children_count) ?? 0,
    disabled_children_count: numberOrNull(form.disabled_children_count) ?? 0,
    dependent_parents_count: numberOrNull(form.dependent_parents_count) ?? 0,
    disabled_person: form.disabled_person,
    sector_regime: nullable(form.sector_regime),
    collective_agreement_slug: nullable(form.collective_agreement_slug),
    collective_agreement_title: nullable(form.collective_agreement_title),
    wage_table_id: nullable(form.wage_table_id),
    class_label: nullable(form.class_label),
    degree: nullable(form.degree),
    seniority_years: numberOrNull(form.seniority_years),
    accident_rate: numberOrNull(form.accident_rate),
    status: form.status,
    notes: nullable(form.notes),
  };
}

function employeeLabels(locale: "ar" | "fr") {
  return locale === "ar"
    ? {
        title: "الموظفون",
        add: "إضافة موظف",
        close: "إغلاق",
        save: "حفظ الموظف",
        update: "تحديث الموظف",
        saving: "جاري الحفظ...",
        added: "تمت إضافة الموظف.",
        updated: "تم تحديث الموظف.",
        deleted: "تم حذف الموظف.",
        error: "تعذر إتمام العملية.",
        firstName: "الاسم",
        lastName: "اللقب",
        employee: "الموظف",
        identitySection: "المعلومات الشخصية",
        workSection: "المعلومات المهنية",
        payrollSection: "الأجر والحسابات",
        taxSection: "الضريبة والخصم العائلي (فصل 40)",
        taxSectionHint:
          "بيانات ورقة الخلاص (فصل 143) والخصم IRPP. صفة « متزوج » لا تكفي: فعّلوا رب عائلة عند الاقتضاء.",
        agreementSection: "الاتفاقية وجدول الأجور",
        adminSection: "ملاحظات إدارية",
        formStep: (current: number, total: number) => `الخطوة ${current} من ${total}`,
        prevStep: "السابق",
        nextStep: "التالي",
        employeeNumber: "الرقم الوظيفي",
        cin: "رقم بطاقة التعريف",
        noCin: "دون رقم تعريف",
        birthDate: "تاريخ الولادة",
        birthPlace: "مكان الولادة",
        nationality: "الجنسية",
        address: "العنوان",
        phone: "الهاتف",
        email: "البريد الإلكتروني",
        job: "الخطة المهنية",
        category: "الصنف المهني",
        department: "القسم / المصلحة",
        workLocation: "مكان العمل",
        manager: "المسؤول المباشر",
        contract: "نوع العقد",
        startDate: "تاريخ المباشرة",
        endDate: "تاريخ نهاية العقد",
        leaveReason: "سبب المغادرة",
        payUnit: "نوع الأجر",
        monthly: "شهري",
        hourly: "بالساعة",
        daily: "يومي",
        salary: "الأجر الأساسي",
        allowances: "مجموع المنح الخاضعة",
        advances: "تسبقات / قروض",
        workDays: "أيام العمل في الشهر",
        hoursMonth: "ساعات العمل في الشهر",
        weeklyHours: "ساعات العمل الأسبوعية",
        paymentMethod: "طريقة الدفع",
        bankTransfer: "تحويل بنكي",
        cash: "نقداً",
        cheque: "صك",
        bank: "البنك",
        cnss: "رقم CNSS",
        taxId: "المعرف الجبائي",
        maritalStatus: "الحالة العائلية",
        single: "أعزب",
        married: "متزوج",
        divorced: "مطلق",
        widowed: "أرمل",
        familyHead: "رب عائلة (فصل 5) — 300 د/سنة",
        children: "عدد الأطفال",
        dependentChildren: "أطفال في الكفالة < 20 (100 د، أقصى 4)",
        studentChildren: "طلبة دون منحة < 25 (1 000 د)",
        disabledChildren: "أطفال ذوو إعاقة (2 000 د)",
        dependentParents: "أولياء في الكفالة (0–2، أقصى 450 د)",
        disabled: "الموظف ذو إعاقة",
        accidentRate: "نسبة حوادث الشغل",
        sectorRegime: "النظام / القطاع",
        nonAgricultural: "غير فلاحي",
        agricultural: "فلاحي",
        otherRegime: "نظام آخر",
        collectiveAgreement: "الاتفاقية المشتركة",
        wageTableId: "معرّف جدول الأجور",
        classLabel: "الصنف داخل جدول الأجور",
        degree: "الدرجة",
        seniority: "الأقدمية بالسنوات",
        choose: "اختر...",
        status: "الوضعية",
        active: "نشط",
        suspended: "معلّق",
        left: "غادر",
        statuses: { active: "نشط", suspended: "معلّق", left: "غادر" },
        notes: "ملاحظات",
        searchPlaceholder: "ابحث عن موظف بالاسم، رقم التعريف، الخطة أو العقد...",
        results: (shown: number, total: number) => `${shown} من ${total} موظف`,
        noSearchResults: "لا يوجد موظفون مطابقون لهذا البحث.",
        actions: "إجراءات",
        edit: "تعديل",
        delete: "حذف",
        empty:
          "لا توجد سجلات موظفين بعد. أضف أول موظف حتى تصبح بيانات الشركة قابلة للاستعمال في الحسابات المهنية لاحقاً.",
      }
    : {
        title: "Employes",
        add: "Ajouter un employe",
        close: "Fermer",
        save: "Enregistrer",
        update: "Mettre a jour",
        saving: "Enregistrement...",
        added: "Employe ajoute.",
        updated: "Employe mis a jour.",
        deleted: "Employe supprime.",
        error: "Impossible de terminer l'operation.",
        firstName: "Prenom",
        lastName: "Nom",
        employee: "Employe",
        identitySection: "Identite",
        workSection: "Informations professionnelles",
        payrollSection: "Paie et calculs",
        taxSection: "IRPP & bulletin (art. 40 / 143)",
        taxSectionHint:
          "Donnees bulletin (art. 143) et deductions IRPP. « Marie » ne suffit pas : cochez Chef de famille si applicable.",
        agreementSection: "Convention et grille salariale",
        adminSection: "Notes administratives",
        formStep: (current: number, total: number) => `Etape ${current} sur ${total}`,
        prevStep: "Precedent",
        nextStep: "Suivant",
        employeeNumber: "Matricule",
        cin: "CIN",
        noCin: "Sans CIN",
        birthDate: "Date de naissance",
        birthPlace: "Lieu de naissance",
        nationality: "Nationalite",
        address: "Adresse",
        phone: "Telephone",
        email: "E-mail",
        job: "Poste",
        category: "Categorie",
        department: "Departement",
        workLocation: "Lieu de travail",
        manager: "Responsable direct",
        contract: "Contrat",
        startDate: "Date d'entree",
        endDate: "Date de fin",
        leaveReason: "Motif de sortie",
        payUnit: "Type de paie",
        monthly: "Mensuelle",
        hourly: "Horaire",
        daily: "Journaliere",
        salary: "Salaire de base",
        allowances: "Total primes soumises",
        advances: "Avances / prets",
        workDays: "Jours travailles/mois",
        hoursMonth: "Heures/mois",
        weeklyHours: "Heures/semaine",
        paymentMethod: "Mode de paiement",
        bankTransfer: "Virement",
        cash: "Especes",
        cheque: "Cheque",
        bank: "Banque",
        cnss: "Numero CNSS",
        taxId: "Identifiant fiscal",
        maritalStatus: "Situation familiale",
        single: "Celibataire",
        married: "Marie",
        divorced: "Divorce",
        widowed: "Veuf/veuve",
        familyHead: "Chef de famille (art. 5) — 300 DT/an",
        children: "Nombre d'enfants",
        dependentChildren: "Enfants a charge < 20 (100 DT, max 4)",
        studentChildren: "Etudiants sans bourse < 25 (1 000 DT)",
        disabledChildren: "Enfants infirmes (2 000 DT)",
        dependentParents: "Parents a charge (0–2, max 450 DT)",
        disabled: "Salarie en situation de handicap",
        accidentRate: "Taux accident du travail",
        sectorRegime: "Regime / secteur",
        nonAgricultural: "Non agricole",
        agricultural: "Agricole",
        otherRegime: "Autre regime",
        collectiveAgreement: "Convention collective",
        wageTableId: "ID grille salariale",
        classLabel: "Classe dans la grille",
        degree: "Echelon",
        seniority: "Anciennete en annees",
        choose: "Choisir...",
        status: "Statut",
        active: "Actif",
        suspended: "Suspendu",
        left: "Sorti",
        statuses: { active: "Actif", suspended: "Suspendu", left: "Sorti" },
        notes: "Notes",
        searchPlaceholder: "Rechercher par nom, CIN, poste ou contrat...",
        results: (shown: number, total: number) => `${shown} sur ${total} employe${total > 1 ? "s" : ""}`,
        noSearchResults: "Aucun employe ne correspond a cette recherche.",
        actions: "Actions",
        edit: "Modifier",
        delete: "Supprimer",
        empty:
          "Aucun employe pour le moment. Ajoutez les salaries pour preparer les calculs metier.",
      };
}

function documentLabels(locale: "ar" | "fr") {
  return locale === "ar"
    ? {
        addDocument: "إضافة مستند",
        close: "إغلاق",
        addFolder: "إضافة مجلد",
        foldersTitle: "المجلدات",
        allFolders: "الكل",
        noFolders: "لا توجد مجلدات بعد.",
        noFolderSearch: "لا يوجد مجلد يطابق البحث.",
        searchPlaceholder: "ابحث عن مستند أو مجلد...",
        results: (shown: number, total: number) =>
          `عرض ${shown} من ${total} مستند${total > 1 ? "ات" : ""}`,
        clearFilters: "مسح عوامل التصفية",
        folderPlaceholder: "اسم مجلد جديد مثل: عقود، أجور، مراسلات...",
        folderAdded: "تمت إضافة المجلد.",
        folderDeleted: "تم حذف المجلد.",
        documentAdded: "تمت إضافة المستند.",
        documentDeleted: "تم حذف المستند.",
        error: "تعذر إتمام العملية.",
        fileTooLarge: "حجم الملف يتجاوز 2 م.ب.",
        title: "عنوان المستند",
        type: "نوع المستند",
        folder: "المجلد",
        noFolder: "دون مجلد",
        employee: "موظف مرتبط",
        noEmployee: "دون موظف",
        status: "الحالة",
        draft: "مسودة",
        review: "قيد المراجعة",
        final: "نهائي",
        file: "الملف",
        chooseFile: "اختيار ملف حتى 2 م.ب",
        notes: "ملاحظات",
        saveDocument: "حفظ المستند",
        saving: "جاري الحفظ...",
        delete: "حذف",
      }
    : {
        addDocument: "Ajouter un document",
        close: "Fermer",
        addFolder: "Ajouter un dossier",
        foldersTitle: "Dossiers",
        allFolders: "Tous",
        noFolders: "Aucun dossier pour le moment.",
        noFolderSearch: "Aucun dossier ne correspond a cette recherche.",
        searchPlaceholder: "Rechercher un document ou un dossier...",
        results: (shown: number, total: number) =>
          `${shown} sur ${total} document${total > 1 ? "s" : ""}`,
        clearFilters: "Effacer les filtres",
        folderPlaceholder: "Nom du dossier : contrats, paie, courriers...",
        folderAdded: "Dossier ajoute.",
        folderDeleted: "Dossier supprime.",
        documentAdded: "Document ajoute.",
        documentDeleted: "Document supprime.",
        error: "Impossible de terminer l'operation.",
        fileTooLarge: "Le fichier depasse 2 Mo.",
        title: "Titre",
        type: "Type",
        folder: "Dossier",
        noFolder: "Sans dossier",
        employee: "Employe lie",
        noEmployee: "Sans employe",
        status: "Statut",
        draft: "Brouillon",
        review: "Revision",
        final: "Final",
        file: "Fichier",
        chooseFile: "Choisir un fichier jusqu'a 2 Mo",
        notes: "Notes",
        saveDocument: "Enregistrer",
        saving: "Enregistrement...",
        delete: "Supprimer",
      };
}

function EditField({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block text-xs font-bold text-ink-soft ${className}`}>
      {label}
      <div className="mt-2">{children}</div>
    </label>
  );
}

function FormSection({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <fieldset
      className={`rounded-[12px] border border-line bg-surface/70 p-4${className ? ` ${className}` : ""}`}
    >
      <legend className="px-2 text-sm font-extrabold text-petrol">{title}</legend>
      <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-4">{children}</div>
    </fieldset>
  );
}

function CheckField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-[42px] items-center gap-3 rounded-[10px] border border-line bg-surface px-3 text-xs font-bold text-ink-soft">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-teal"
      />
      <span>{label}</span>
    </label>
  );
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function localizeWorkspaceDocumentTitle(
  document: WorkspaceDocument,
  locale: "ar" | "fr",
) {
  const payslipPeriod = document.payslip_meta?.period;

  return localizeDocumentTitle(
    {
      title: document.title,
      document_type: document.document_type,
      file_name: document.file_name,
      period_year: document.period_year,
      period_month: document.period_month,
      payslip_meta: payslipPeriod
        ? {
            period: `${payslipPeriod.year}-${String(payslipPeriod.month).padStart(2, "0")}`,
          }
        : null,
    },
    locale,
  );
}

function buildMainInfo(
  workspace: WorkspaceClient,
  c: (typeof copy)["ar"],
  locale: "ar" | "fr",
): InfoRow[] {
  const f = getFiscalCopy(locale);
  if (workspace.kind === "company") {
    const address =
      [workspace.address_street, workspace.postal_code, workspace.city].filter(Boolean).join(", ") ||
      workspace.location;
    const taxes = [
      workspace.vat_status && workspace.vat_status !== "unknown" ? f.taxLabels.tva : null,
      workspace.withholding_collector ? f.taxLabels.rs : null,
      workspace.tfp_applicable ? f.taxLabels.tfp : null,
      workspace.foprolos_applicable ? f.taxLabels.foprolos : null,
      workspace.tcl_method ? f.taxLabels.tcl : null,
      workspace.stamp_applicable ? f.taxLabels.stamp : null,
      workspace.hotel_applicable ? f.taxLabels.hotel : null,
      workspace.license_applicable ? f.taxLabels.license : null,
      workspace.consumption_applicable ? f.taxLabels.consumption : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return [
      { label: c.fields.matriculeFiscal, value: workspace.matricule_fiscal },
      { label: f.cardCodes, value: [workspace.vat_code, workspace.category_code].filter(Boolean).join(" / ") },
      { label: c.fields.legalForm, value: workspace.legal_form },
      {
        label: c.fields.fiscalRegime,
        value: [
          workspace.taxpayer_kind === "moral"
            ? f.moral
            : workspace.taxpayer_kind === "physical"
              ? f.physical
              : null,
          workspace.fiscal_regime === "reel"
            ? f.reel
            : workspace.fiscal_regime === "forfaitaire"
              ? f.forfaitaire
              : null,
        ]
          .filter(Boolean)
          .join(" · "),
      },
      { label: c.fields.activity, value: workspace.activity_label || workspace.sector },
      { label: c.fields.address, value: address },
      { label: c.fields.vatStatus, value: vatStatusLabel(workspace.vat_status, c) },
      { label: f.activeTaxes, value: taxes || null },
      { label: c.fields.legalRepresentative, value: workspace.legal_representative_name },
      { label: c.fields.cnssEmployer, value: workspace.cnss_employer_number },
      { label: c.fields.accountantName, value: workspace.accountant_name },
      {
        label: f.fiscalStatus,
        value:
          workspace.fiscal_status === "active"
            ? f.fiscalActive
            : workspace.fiscal_status === "draft"
              ? f.fiscalDraft
              : null,
      },
      { label: f.openingPeriod, value: workspace.opening_balance?.period || null },
      { label: c.fields.fileStatus, value: companyFileStatusLabel(workspace.file_status, c) },
    ].filter((row) => row.value);
  }

  return [
    { label: c.fields.activity, value: workspace.sector },
    { label: c.fields.legalForm, value: workspace.legal_form },
    { label: c.fields.country, value: workspace.country },
    { label: c.fields.location, value: workspace.location },
    { label: c.fields.identifier, value: workspace.identifier },
    { label: c.fields.contact, value: workspace.contact_name },
    { label: c.fields.phone, value: workspace.phone },
    { label: c.fields.email, value: workspace.email },
    { label: c.fields.caseType, value: workspace.case_type },
    { label: c.fields.court, value: workspace.court },
    { label: c.fields.status, value: workspace.case_status || workspace.status },
    { label: c.fields.createdAt, value: formatDate(workspace.created_at, locale, c.fieldFallback) },
    { label: c.fields.updatedAt, value: formatDate(workspace.updated_at, locale, c.fieldFallback) },
  ].filter((row) => row.value);
}

function vatStatusLabel(status: WorkspaceClient["vat_status"], c: (typeof copy)["ar"]) {
  if (!status) return null;
  return c.fields.vatStatuses[status] || null;
}

function companyFileStatusLabel(status: WorkspaceClient["file_status"], c: (typeof copy)["ar"]) {
  if (!status) return null;
  return c.fields.fileStatuses[status] || null;
}
function buildLegalInfo(
  workspace: WorkspaceClient,
  c: (typeof copy)["ar"],
  locale: "ar" | "fr",
): InfoRow[] {
  return [
    {
      label: c.fields.agreement,
      value: workspace.collective_agreement
        ? formatAgreementLabel(workspace.collective_agreement)
        : null,
    },
    {
      label: c.fields.weeklyHours,
      value: workspace.weekly_hours
        ? weeklyHoursLabel(String(workspace.weekly_hours), locale)
        : null,
    },
    {
      label: c.fields.restDay,
      value: workspace.rest_day ? restDayLabel(String(workspace.rest_day), locale) : null,
    },
  ].filter((row) => row.value);
}

function buildTabs(
  kind: WorkspaceClient["kind"],
  labels: (typeof copy)["ar"]["tabs"],
): Array<{ id: TabId; label: string }> {
  const base: Array<{ id: TabId; label: string }> = [
    { id: "overview", label: labels.overview },
    { id: "info", label: labels.info },
  ];
  if (kind === "company") {
    base.push({ id: "vat", label: labels.vat });
    base.push({ id: "rs", label: labels.rs });
    base.push({ id: "tfp", label: labels.tfp });
    base.push({ id: "sales", label: labels.sales });
    base.push({ id: "purchases", label: labels.purchases });
    base.push({ id: "declaration", label: labels.declaration });
    base.push({ id: "employees", label: labels.employees });
    base.push({ id: "submissions", label: labels.submissions });
    base.push({ id: "audit", label: labels.audit });
  }
  const trailing: Array<{ id: TabId; label: string }> = [
    { id: "documents", label: labels.documents },
    { id: "ai", label: labels.ai },
    { id: "generated", label: labels.generated },
  ];
  if (kind === "company") {
    trailing.push({ id: "declaration_paper", label: labels.declaration_paper });
  }
  trailing.push({ id: "settings", label: labels.settings });
  return [...base, ...trailing];
}

function completionScore(workspace: WorkspaceClient) {
  const fields = [
    workspace.name,
    workspace.kind,
    workspace.sector || workspace.legal_field,
    workspace.location,
    workspace.identifier,
    workspace.collective_agreement,
    workspace.phone || workspace.email || workspace.contact_name,
    workspace.notes,
  ];
  return Math.max(20, Math.round((fields.filter(Boolean).length / fields.length) * 100));
}

function formatDate(value: string | undefined, locale: "ar" | "fr", fallback: string) {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-TN", {
    dateStyle: "short",
  }).format(date);
}











