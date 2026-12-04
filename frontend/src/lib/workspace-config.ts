import type { WorkAssistantMode } from "@/lib/api";

export const professionValues = [
  "comptable",
  "avocat",
  "business_owner",
  "hr_admin",
  "other",
] as const;

export type Profession = (typeof professionValues)[number];
export type WorkspaceLocale = "ar" | "fr";
export type LocalizedText = Record<WorkspaceLocale, string>;

export type WorkspaceMetric =
  | "open_tasks"
  | "upcoming_deadlines"
  | "client_count"
  | "document_count"
  | "missing_client_info"
  | "recent_uploads"
  | "active_cases"
  | "contracts_review";

export type WorkspaceWidgetConfig = {
  id: string;
  metric: WorkspaceMetric;
  label: LocalizedText;
  detail: LocalizedText;
  href: "/clients" | "/tasks" | "/documents";
};

export type WorkspaceActionConfig = {
  id: string;
  label: LocalizedText;
  detail: LocalizedText;
  href: "/clients" | "/tasks" | "/documents" | "/work";
  mode?: WorkAssistantMode;
  prompt?: LocalizedText;
};

export type TaskTemplateConfig = {
  id: string;
  title: LocalizedText;
  category: string;
  defaultDays: number;
};

export type DocumentTypeConfig = {
  id: string;
  label: LocalizedText;
};

export type WorkspaceConfig = {
  id: Profession;
  label: LocalizedText;
  shortLabel: LocalizedText;
  description: LocalizedText;
  dashboardTitle: LocalizedText;
  dashboardSubtitle: LocalizedText;
  widgets: WorkspaceWidgetConfig[];
  quickActions: WorkspaceActionConfig[];
  taskTemplates: TaskTemplateConfig[];
  documentTypes: DocumentTypeConfig[];
  assistantPrompts: Array<{
    id: string;
    mode: WorkAssistantMode;
    label: LocalizedText;
  }>;
};

const commonWidgets: WorkspaceWidgetConfig[] = [
  {
    id: "clients",
    metric: "client_count",
    label: { ar: "الحرفاء والمؤسسات", fr: "Clients et entreprises" },
    detail: { ar: "إجمالي الملفات المهنية النشطة", fr: "Dossiers professionnels actifs" },
    href: "/clients",
  },
  {
    id: "deadlines",
    metric: "upcoming_deadlines",
    label: { ar: "الآجال القادمة", fr: "Échéances à venir" },
    detail: { ar: "المهام المستحقة خلال 7 أيام", fr: "Tâches dues dans les 7 jours" },
    href: "/tasks",
  },
];

export const workspaceConfigs: Record<Profession, WorkspaceConfig> = {
  comptable: {
    id: "comptable",
    label: { ar: "فضاء المحاسب", fr: "Espace comptable" },
    shortLabel: { ar: "محاسب", fr: "Comptable" },
    description: {
      ar: "متابعة الأجور والموظفين والتصاريح والوثائق المحاسبية من فضاء واحد.",
      fr: "Pilotez la paie, les salariés, les déclarations et les pièces comptables.",
    },
    dashboardTitle: { ar: "لوحة عمل المحاسب", fr: "Tableau de bord comptable" },
    dashboardSubtitle: {
      ar: "الأولويات الشهرية والملفات الناقصة والآجال في نظرة واحدة.",
      fr: "Vos priorités mensuelles, pièces manquantes et échéances en un coup d'œil.",
    },
    widgets: [
      {
        id: "payroll",
        metric: "open_tasks",
        label: { ar: "أجور هذا الشهر", fr: "Paie de ce mois" },
        detail: { ar: "مهام الأجور المفتوحة", fr: "Tâches de paie ouvertes" },
        href: "/tasks",
      },
      {
        id: "missing-info",
        metric: "missing_client_info",
        label: { ar: "بيانات ناقصة", fr: "Informations manquantes" },
        detail: { ar: "ملفات حرفاء تحتاج إلى استكمال", fr: "Dossiers clients à compléter" },
        href: "/clients",
      },
      ...commonWidgets,
      {
        id: "uploads",
        metric: "recent_uploads",
        label: { ar: "وثائق حديثة", fr: "Dépôts récents" },
        detail: { ar: "وثائق أضيفت خلال 30 يوما", fr: "Documents ajoutés sur 30 jours" },
        href: "/documents",
      },
    ],
    quickActions: [
      {
        id: "create-pay-slip",
        label: { ar: "إنشاء بطاقة خلاص", fr: "Créer une fiche de paie" },
        detail: { ar: "ابدأ مهمة أجور جديدة", fr: "Démarrer une nouvelle tâche de paie" },
        href: "/tasks",
      },
      {
        id: "calculate-salary",
        label: { ar: "حساب الأجر", fr: "Calculer un salaire" },
        detail: { ar: "حساب الخام والصافي والفوارق", fr: "Calcul brut, net et écarts" },
        href: "/work",
        mode: "calculation",
        prompt: {
          ar: "احسب الأجر الصافي انطلاقا من الأجر الخام والمعطيات التي سأقدمها.",
          fr: "Calculez le salaire net à partir du brut et des informations que je vais fournir.",
        },
      },
      {
        id: "register-employee",
        label: { ar: "تسجيل موظف", fr: "Enregistrer un salarié" },
        detail: { ar: "أضف ملف موظف أو مؤسسة", fr: "Ajouter un dossier salarié ou entreprise" },
        href: "/clients",
      },
      {
        id: "review-invoice",
        label: { ar: "مراجعة فاتورة", fr: "Contrôler une facture" },
        detail: { ar: "حضّر مراجعة محاسبية منظمة", fr: "Préparer une revue comptable structurée" },
        href: "/work",
        mode: "review",
        prompt: {
          ar: "راجع هذه الفاتورة وحدد البيانات الناقصة أو غير المتناسقة.",
          fr: "Analysez cette facture et relevez les informations manquantes ou incohérentes.",
        },
      },
    ],
    taskTemplates: [
      {
        id: "create-pay-slip",
        title: { ar: "إنشاء بطاقة خلاص", fr: "Créer une fiche de paie" },
        category: "payroll",
        defaultDays: 3,
      },
      {
        id: "calculate-salary",
        title: { ar: "حساب الأجر", fr: "Calculer le salaire" },
        category: "payroll",
        defaultDays: 1,
      },
      {
        id: "tax-declaration",
        title: { ar: "إعداد تصريح جبائي", fr: "Préparer une déclaration fiscale" },
        category: "tax",
        defaultDays: 7,
      },
      {
        id: "review-invoice",
        title: { ar: "مراجعة فاتورة", fr: "Contrôler une facture" },
        category: "accounting",
        defaultDays: 2,
      },
      {
        id: "monthly-report",
        title: { ar: "إعداد التقرير المحاسبي الشهري", fr: "Préparer le rapport comptable mensuel" },
        category: "reporting",
        defaultDays: 5,
      },
      {
        id: "register-employee",
        title: { ar: "تسجيل موظف", fr: "Enregistrer un salarié" },
        category: "employee",
        defaultDays: 2,
      },
    ],
    documentTypes: [
      { id: "pay-slip", label: { ar: "بطاقة خلاص", fr: "Fiche de paie" } },
      { id: "invoice", label: { ar: "فاتورة", fr: "Facture" } },
      { id: "tax-declaration", label: { ar: "تصريح جبائي", fr: "Déclaration fiscale" } },
      { id: "employment-contract", label: { ar: "عقد شغل", fr: "Contrat de travail" } },
      { id: "employee-file", label: { ar: "ملف موظف", fr: "Dossier salarié" } },
      { id: "monthly-report", label: { ar: "تقرير شهري", fr: "Rapport mensuel" } },
    ],
    assistantPrompts: [
      {
        id: "net-salary",
        mode: "calculation",
        label: {
          ar: "احسب الأجر الصافي انطلاقا من الأجر الخام.",
          fr: "Calculez le salaire net à partir du salaire brut.",
        },
      },
      {
        id: "pay-slip",
        mode: "draft",
        label: { ar: "أنشئ مسودة بطاقة خلاص.", fr: "Générez un brouillon de fiche de paie." },
      },
      {
        id: "missing-payroll",
        mode: "review",
        label: {
          ar: "تحقق من وثائق الأجور الناقصة.",
          fr: "Vérifiez les pièces de paie manquantes.",
        },
      },
      {
        id: "accounting-summary",
        mode: "review",
        label: { ar: "لخص هذه الوثيقة المحاسبية.", fr: "Résumez ce document comptable." },
      },
      {
        id: "tax-obligation",
        mode: "question",
        label: {
          ar: "اشرح الالتزام الجبائي أو المحاسبي المطبق.",
          fr: "Expliquez l'obligation fiscale ou comptable applicable.",
        },
      },
    ],
  },
  avocat: {
    id: "avocat",
    label: { ar: "فضاء المحامي", fr: "Espace avocat" },
    shortLabel: { ar: "محام", fr: "Avocat" },
    description: {
      ar: "نظّم القضايا والعقود والآجال والاستشارات والوثائق القانونية.",
      fr: "Organisez dossiers, contrats, échéances, consultations et pièces juridiques.",
    },
    dashboardTitle: { ar: "لوحة عمل المحامي", fr: "Tableau de bord avocat" },
    dashboardSubtitle: {
      ar: "القضايا النشطة والآجال والوثائق قيد المراجعة في مساحة مهنية واحدة.",
      fr: "Affaires actives, échéances et documents en révision dans un même espace.",
    },
    widgets: [
      {
        id: "active-cases",
        metric: "active_cases",
        label: { ar: "القضايا النشطة", fr: "Dossiers actifs" },
        detail: { ar: "مهام القضايا المفتوحة", fr: "Tâches de dossiers ouvertes" },
        href: "/tasks",
      },
      {
        id: "legal-deadlines",
        metric: "upcoming_deadlines",
        label: { ar: "الآجال القانونية", fr: "Échéances juridiques" },
        detail: { ar: "آجال خلال 7 أيام", fr: "Échéances dans les 7 jours" },
        href: "/tasks",
      },
      {
        id: "contracts",
        metric: "contracts_review",
        label: { ar: "عقود قيد المراجعة", fr: "Contrats en révision" },
        detail: { ar: "وثائق تنتظر المراجعة", fr: "Documents à contrôler" },
        href: "/documents",
      },
      ...commonWidgets.slice(0, 1),
      {
        id: "requests",
        metric: "open_tasks",
        label: { ar: "طلبات الحرفاء", fr: "Demandes clients" },
        detail: { ar: "المهام المفتوحة حاليا", fr: "Demandes encore ouvertes" },
        href: "/tasks",
      },
    ],
    quickActions: [
      {
        id: "draft-contract",
        label: { ar: "صياغة عقد", fr: "Créer un contrat" },
        detail: { ar: "ابدأ مسودة قانونية منظمة", fr: "Démarrer un projet structuré" },
        href: "/work",
        mode: "draft",
        prompt: {
          ar: "أعد مسودة عقد اعتمادا على المعطيات التي سأقدمها.",
          fr: "Préparez un projet de contrat à partir des informations que je vais fournir.",
        },
      },
      {
        id: "review-document",
        label: { ar: "مراجعة وثيقة قانونية", fr: "Réviser un document juridique" },
        detail: {
          ar: "حدد المخاطر والبنود الناقصة",
          fr: "Identifier risques et clauses manquantes",
        },
        href: "/work",
        mode: "review",
        prompt: {
          ar: "راجع هذه الوثيقة القانونية وحدد المخاطر والبنود الناقصة.",
          fr: "Révisez ce document juridique et identifiez les risques et clauses manquantes.",
        },
      },
      {
        id: "formal-notice",
        label: { ar: "إنشاء إنذار بالدفع", fr: "Créer une mise en demeure" },
        detail: {
          ar: "حضّر مراسلة رسمية قابلة للتعديل",
          fr: "Préparer un courrier formel modifiable",
        },
        href: "/work",
        mode: "draft",
        prompt: {
          ar: "اكتب مسودة إنذار رسمي قابلة للتعديل.",
          fr: "Rédigez un projet de mise en demeure modifiable.",
        },
      },
      {
        id: "new-case",
        label: { ar: "فتح ملف قضية", fr: "Ouvrir un dossier" },
        detail: { ar: "أنشئ مهمة مرتبطة بالحريف", fr: "Créer une tâche liée au client" },
        href: "/tasks",
      },
    ],
    taskTemplates: [
      {
        id: "draft-contract",
        title: { ar: "صياغة عقد", fr: "Rédiger un contrat" },
        category: "contract",
        defaultDays: 5,
      },
      {
        id: "review-contract",
        title: { ar: "مراجعة عقد أو بند", fr: "Réviser un contrat ou une clause" },
        category: "contract",
        defaultDays: 3,
      },
      {
        id: "case-file",
        title: { ar: "إعداد ملف قضية", fr: "Préparer un dossier juridique" },
        category: "case",
        defaultDays: 7,
      },
      {
        id: "legal-deadline",
        title: { ar: "متابعة أجل قضائي", fr: "Suivre une échéance juridique" },
        category: "deadline",
        defaultDays: 2,
      },
      {
        id: "formal-notice",
        title: { ar: "كتابة إنذار رسمي", fr: "Rédiger une mise en demeure" },
        category: "formal-letter",
        defaultDays: 3,
      },
      {
        id: "consultation-summary",
        title: { ar: "تلخيص استشارة حريف", fr: "Résumer une consultation client" },
        category: "consultation",
        defaultDays: 1,
      },
    ],
    documentTypes: [
      { id: "contract", label: { ar: "عقد", fr: "Contrat" } },
      { id: "formal-notice", label: { ar: "إنذار رسمي", fr: "Mise en demeure" } },
      { id: "complaint", label: { ar: "شكاية", fr: "Plainte" } },
      { id: "legal-case", label: { ar: "ملف قانوني", fr: "Dossier juridique" } },
      { id: "judgment", label: { ar: "حكم", fr: "Jugement" } },
      { id: "evidence", label: { ar: "وثيقة إثبات", fr: "Pièce à conviction" } },
      { id: "legal-memo", label: { ar: "مذكرة قانونية", fr: "Note juridique" } },
    ],
    assistantPrompts: [
      {
        id: "draft-contract",
        mode: "draft",
        label: {
          ar: "اكتب مسودة عقد شغل أو عقد تجاري.",
          fr: "Rédigez un projet de contrat de travail ou commercial.",
        },
      },
      {
        id: "risky-clauses",
        mode: "review",
        label: {
          ar: "راجع البنود وحدد المخاطر القانونية.",
          fr: "Révisez les clauses et identifiez les risques juridiques.",
        },
      },
      {
        id: "formal-notice",
        mode: "draft",
        label: { ar: "أنشئ مسودة إنذار رسمي.", fr: "Générez un projet de mise en demeure." },
      },
      {
        id: "case-summary",
        mode: "case",
        label: {
          ar: "لخص ملف القضية ونقاط النزاع.",
          fr: "Résumez le dossier et les points litigieux.",
        },
      },
      {
        id: "consultation",
        mode: "case",
        label: {
          ar: "حضّر ملخص استشارة الحريف.",
          fr: "Préparez le résumé d'une consultation client.",
        },
      },
    ],
  },
  business_owner: createGeneralConfig(
    "business_owner",
    { ar: "فضاء صاحب المؤسسة", fr: "Espace dirigeant" },
    { ar: "صاحب مؤسسة", fr: "Dirigeant" },
    {
      ar: "تابع ملفات المؤسسة والوثائق والمهام المهنية.",
      fr: "Suivez les dossiers, documents et tâches de votre entreprise.",
    },
  ),
  hr_admin: createGeneralConfig(
    "hr_admin",
    { ar: "فضاء الموارد البشرية", fr: "Espace RH" },
    { ar: "موارد بشرية", fr: "RH" },
    {
      ar: "نظم ملفات الموظفين والعقود والآجال الاجتماعية.",
      fr: "Organisez salariés, contrats et échéances sociales.",
    },
  ),
  other: createGeneralConfig(
    "other",
    { ar: "فضاء مهني", fr: "Espace professionnel" },
    { ar: "مستخدم مهني", fr: "Professionnel" },
    {
      ar: "مساحة مرنة لتنظيم الحرفاء والوثائق والمهام.",
      fr: "Un espace flexible pour vos clients, documents et tâches.",
    },
  ),
};

function createGeneralConfig(
  id: Profession,
  label: LocalizedText,
  shortLabel: LocalizedText,
  description: LocalizedText,
): WorkspaceConfig {
  return {
    id,
    label,
    shortLabel,
    description,
    dashboardTitle: label,
    dashboardSubtitle: description,
    widgets: [
      ...commonWidgets,
      {
        id: "tasks",
        metric: "open_tasks",
        label: { ar: "المهام المفتوحة", fr: "Tâches ouvertes" },
        detail: { ar: "الأعمال التي تتطلب المتابعة", fr: "Travaux qui demandent un suivi" },
        href: "/tasks",
      },
      {
        id: "documents",
        metric: "document_count",
        label: { ar: "الوثائق", fr: "Documents" },
        detail: { ar: "الوثائق المهنية المحفوظة", fr: "Documents professionnels enregistrés" },
        href: "/documents",
      },
    ],
    quickActions: [
      {
        id: "add-client",
        label: { ar: "إضافة حريف أو مؤسسة", fr: "Ajouter un client" },
        detail: { ar: "أنشئ ملفا مهنيا جديدا", fr: "Créer un nouveau dossier" },
        href: "/clients",
      },
      {
        id: "new-task",
        label: { ar: "إنشاء مهمة", fr: "Créer une tâche" },
        detail: { ar: "حدد المسؤول والأجل", fr: "Définir responsable et délai" },
        href: "/tasks",
      },
      {
        id: "add-document",
        label: { ar: "إضافة وثيقة", fr: "Ajouter un document" },
        detail: { ar: "اربط الوثيقة بملف", fr: "Lier une pièce à un dossier" },
        href: "/documents",
      },
      {
        id: "ask-assistant",
        label: { ar: "فتح المساعد", fr: "Ouvrir l'assistant" },
        detail: { ar: "ابدأ عملا مهنيا منظما", fr: "Démarrer un travail structuré" },
        href: "/work",
        mode: "question",
      },
    ],
    taskTemplates: [
      {
        id: "follow-up",
        title: { ar: "متابعة ملف", fr: "Suivre un dossier" },
        category: "follow-up",
        defaultDays: 3,
      },
      {
        id: "review-document",
        title: { ar: "مراجعة وثيقة", fr: "Réviser un document" },
        category: "review",
        defaultDays: 2,
      },
      {
        id: "client-request",
        title: { ar: "معالجة طلب حريف", fr: "Traiter une demande client" },
        category: "client",
        defaultDays: 2,
      },
    ],
    documentTypes: [
      { id: "professional-document", label: { ar: "وثيقة مهنية", fr: "Document professionnel" } },
      { id: "contract", label: { ar: "عقد", fr: "Contrat" } },
      { id: "correspondence", label: { ar: "مراسلة", fr: "Correspondance" } },
      { id: "report", label: { ar: "تقرير", fr: "Rapport" } },
    ],
    assistantPrompts: [
      {
        id: "summarize",
        mode: "review",
        label: { ar: "لخص هذه الوثيقة المهنية.", fr: "Résumez ce document professionnel." },
      },
      {
        id: "plan",
        mode: "case",
        label: {
          ar: "حوّل هذه الحالة إلى خطة عمل.",
          fr: "Transformez cette situation en plan d'action.",
        },
      },
      {
        id: "draft",
        mode: "draft",
        label: {
          ar: "اكتب مسودة مهنية قابلة للتعديل.",
          fr: "Rédigez un projet professionnel modifiable.",
        },
      },
    ],
  };
}

export function getWorkspaceConfig(profession?: string | null): WorkspaceConfig {
  if (profession && professionValues.includes(profession as Profession)) {
    return workspaceConfigs[profession as Profession];
  }
  return workspaceConfigs.other;
}

export function getWorkspaceText(text: LocalizedText, locale: WorkspaceLocale) {
  return text[locale] || text.ar;
}
