import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BriefcaseBusiness,
  Building2,
  Check,
  ChevronDown,
  FileText,
  FolderOpen,
  Gavel,
  MoreVertical,
  Plus,
  Search,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useAccess } from "@/hooks/use-access";
import { useI18n } from "@/i18n";
import { LocalizedDateInput } from "@/components/ui/localized-date-input";
import {
  AccountantDashboardOverview,
  type DashboardKpiFilter,
} from "@/components/workspace/AccountantDashboardOverview";
import { FiscalCombobox } from "@/components/ui/fiscal-combobox";
import { api, ApiError, type WorkspaceClient } from "@/lib/api";
import { CompanyFiscalSteps } from "@/components/workspace/CompanyFiscalSteps";
import {
  companyCompletionScore,
  computeDashboardMetrics,
  getAttentionItems,
  isIncompleteCompany,
} from "@/lib/dashboard-metrics";
import { getFiscalCopy } from "@/lib/fiscal-i18n";
import {
  REST_DAY_OPTIONS,
  WEEKLY_HOURS_OPTIONS,
  formatAgreementLabel,
  normalizeRestDay,
  normalizeWeeklyHours,
} from "@/lib/tunisia-locations";
import { getWorkspaceConfig, getWorkspaceText } from "@/lib/workspace-config";
import { cn } from "@/lib/utils";

type WorkspaceKind = WorkspaceClient["kind"];
type WorkspaceFilter = DashboardKpiFilter;
type SortKey = "updated" | "created" | "name";
type CreateStep = 1 | 2 | 3 | 4 | 5;

const kindIcons: Record<WorkspaceKind, LucideIcon> = {
  company: Building2,
  individual: UserRound,
  case: Gavel,
  office: BriefcaseBusiness,
  other: FolderOpen,
};

const kindTones: Record<WorkspaceKind, string> = {
  company: "bg-teal/10 text-teal ring-1 ring-teal/15",
  individual: "bg-petrol/10 text-petrol ring-1 ring-petrol/10",
  case: "bg-teal/10 text-petrol ring-1 ring-teal/15",
  office: "bg-surface-2 text-petrol ring-1 ring-line",
  other: "bg-surface-2 text-ink-soft ring-1 ring-line",
};

const copy = {
  ar: {
    hello: "مرحباً",
    fallbackName: "صلاح",
    heading: "ماذا تريد أن تعمل اليوم؟",
    subtitle: "أنشئ مساحة عمل جديدة أو افتح مساحة موجودة لمتابعة أعمالك.",
    create: "إنشاء مساحة عمل جديدة",
    createShort: "مساحة عمل جديدة",
    search: "ابحث عن شركة، عميل أو قضية...",
    sectionTitle: "مساحات العمل الخاصة بك",
    showAll: "عرض الكل",
    grid: "عرض شبكي",
    list: "عرض قائمة",
    sortLabel: "الترتيب",
    sorts: { updated: "آخر تعديل", created: "تاريخ الإنشاء", name: "الاسم" },
    filters: {
      all: "الكل",
      company: "الشركات",
      incomplete: "ملفات ناقصة",
      individual: "العملاء الأفراد",
      case: "القضايا",
    },
    kinds: {
      company: "شركة",
      individual: "عميل فردي",
      case: "قضية",
      office: "مكتب",
      other: "مشروع آخر",
    },
    folderLabels: {
      company: "ملف شركة",
      individual: "ملف عميل",
      case: "ملف قضية",
      office: "ملف مكتب",
      other: "ملف مشروع",
    },
    employees: (n: number) => `${n} موظف`,
    noEmployees: "عدد الموظفين غير محدد",
    agreementFallback: "السياق القانوني غير مكتمل",
    lastUpdate: "آخر تعديل",
    createdAt: "تاريخ الإنشاء",
    notUpdated: "غير محدد",
    open: "فتح المساحة",
    actions: "إجراءات المساحة",
    archive: "أرشفة",
    activate: "إعادة التفعيل",
    delete: "حذف",
    emptyTitle: "أنشئ أول مساحة عمل",
    emptyText: "نظّم معلومات عملائك وشركاتك وابدأ العمل مع المساعد الذكي داخل سياق واضح.",
    noResults: "لا توجد مساحات عمل مطابقة لهذا البحث.",
    tip: "نصيحة: اضغط على صف لفتح ملف العميل أو الشركة.",
    completion: (n: number) => `${n}%`,
    shortcutEmployees: "الموظفون",
    shortcutDocuments: "الوثائق",
    shortcutInfo: "المعلومات",
    fileStatuses: { active: "نشط", suspended: "موقوف", closed: "مغلق" },
    table: {
      name: "الاسم",
      type: "النوع",
      identifier: "المعرّف",
      details: "التفاصيل",
      status: "الحالة",
      completion: "الاكتمال",
      updated: "آخر تعديل",
      actions: "إجراءات",
    },
    statusActive: "نشط",
    statusArchived: "مؤرشف",
    modalTitle: "إنشاء مساحة عمل",
    close: "إغلاق",
    back: "رجوع",
    next: "التالي",
    createWorkspace: "إنشاء المساحة",
    creating: "جاري الإنشاء...",
    step1: "ما نوع مساحة العمل التي تريد إنشاءها؟",
    step2: "المعلومات الأساسية",
    step3: "السياق القانوني والمهني",
    step4: "استيراد المعلومات والملفات",
    step5: "مراجعة وإنشاء",
    skipFiles: "يمكنك تخطي هذه الخطوة وإضافة المستندات من داخل المساحة.",
    noFakeUpload: "رفع الملفات سيستعمل تبويب المستندات داخل المساحة عند ربط التخزين النهائي.",
    name: "اسم المساحة",
    legalForm: "الشكل القانوني",
    sector: "النشاط أو القطاع",
    country: "البلد",
    location: "الولاية أو الموقع",
    email: "البريد الإلكتروني",
    phone: "الهاتف",
    identifier: "المعرّف أو مرجع الملف",
    commercialName: "الاسم التجاري",
    matriculeFiscal: "المعرّف الجبائي",
    fiscalRegime: "النظام الجبائي",
    vatStatus: "وضعية الأداء على القيمة المضافة",
    vatStatuses: { subject: "خاضع للأداء", not_subject: "غير خاضع", partial: "خضوع جزئي", unknown: "غير محدد" },
    address: "العنوان",
    bankAccounts: "RIB والحسابات البنكية",
    accountingExercise: "السنة المحاسبية الحالية",
    accountingYearStart: "بداية السنة المالية",
    accountingYearEnd: "نهاية السنة المالية",
    shareCapital: "رأس المال الاجتماعي",
    cnssEmployer: "رقم CNSS المؤجر",
    legalRepresentative: "اسم الممثل القانوني",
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
    employeesField: "عدد الموظفين",
    contactName: "جهة الاتصال",
    caseType: "نوع القضية",
    court: "المحكمة",
    caseStatus: "وضعية القضية",
    legalField: "المجال القانوني",
    agreement: "الاتفاقية المشتركة",
    weeklyHours: "ساعات العمل الأسبوعية",
    restDay: "يوم الراحة الأسبوعية",
    notes: "ملاحظات",
    kind: "نوع المساحة",
    optional: "اختياري",
    saved: "تم إنشاء مساحة العمل.",
    updated: "تم تحديث المساحة.",
    deleted: "تم حذف المساحة.",
    error: "تعذر إتمام العملية.",
  },
  fr: {
    hello: "Bonjour",
    fallbackName: "Salah",
    heading: "Que souhaitez-vous faire aujourd'hui ?",
    subtitle: "Créez un espace de travail ou ouvrez un dossier existant pour continuer.",
    create: "Créer un nouvel espace",
    createShort: "Nouvel espace",
    search: "Rechercher une entreprise, un client ou un dossier...",
    sectionTitle: "Vos espaces de travail",
    showAll: "Tout afficher",
    grid: "Vue grille",
    list: "Vue liste",
    sortLabel: "Tri",
    sorts: { updated: "Dernière modification", created: "Date de création", name: "Nom" },
    filters: {
      all: "Tous",
      company: "Entreprises",
      incomplete: "Dossiers incomplets",
      individual: "Clients individuels",
      case: "Dossiers",
    },
    kinds: {
      company: "Entreprise",
      individual: "Client individuel",
      case: "Dossier",
      office: "Cabinet",
      other: "Autre projet",
    },
    folderLabels: {
      company: "Dossier entreprise",
      individual: "Dossier client",
      case: "Dossier juridique",
      office: "Dossier cabinet",
      other: "Dossier projet",
    },
    employees: (n: number) => `${n} employe${n > 1 ? "s" : ""}`,
    noEmployees: "Effectif non renseigne",
    agreementFallback: "Contexte juridique incomplet",
    lastUpdate: "Derniere activite",
    createdAt: "Date de creation",
    notUpdated: "Non renseigne",
    open: "Ouvrir l'espace",
    actions: "Actions",
    archive: "Archiver",
    activate: "Reactiver",
    delete: "Supprimer",
    emptyTitle: "Creez votre premier espace",
    emptyText:
      "Organisez les informations de vos clients et entreprises avant de travailler avec l'assistant.",
    noResults: "Aucun espace ne correspond a cette recherche.",
    tip: "Astuce : cliquez sur une ligne pour ouvrir le dossier.",
    completion: (n: number) => `${n}%`,
    shortcutEmployees: "Employés",
    shortcutDocuments: "Documents",
    shortcutInfo: "Infos",
    fileStatuses: { active: "Actif", suspended: "Suspendu", closed: "Clôturé" },
    table: {
      name: "Nom",
      type: "Type",
      identifier: "Identifiant",
      details: "Détails",
      status: "Statut",
      completion: "Complétion",
      updated: "Dernière activité",
      actions: "Actions",
    },
    statusActive: "Actif",
    statusArchived: "Archivé",
    modalTitle: "Creer un espace",
    close: "Fermer",
    back: "Retour",
    next: "Suivant",
    createWorkspace: "Creer l'espace",
    creating: "Creation...",
    step1: "Quel type d'espace souhaitez-vous creer ?",
    step2: "Informations principales",
    step3: "Contexte juridique et professionnel",
    step4: "Importer informations et fichiers",
    step5: "Verifier et creer",
    skipFiles: "Vous pouvez ignorer cette etape et ajouter les documents depuis l'espace.",
    noFakeUpload:
      "Le depot de fichiers utilisera l'onglet Documents lorsque le stockage final sera branche.",
    name: "Nom de l'espace",
    legalForm: "Forme juridique",
    sector: "Activite ou secteur",
    country: "Pays",
    location: "Gouvernorat ou lieu",
    email: "E-mail",
    phone: "Telephone",
    identifier: "Identifiant ou reference",
    commercialName: "Nom commercial",
    matriculeFiscal: "Matricule fiscal",
    fiscalRegime: "Regime fiscal",
    vatStatus: "TVA",
    vatStatuses: { subject: "Assujetti TVA", not_subject: "Non-assujetti", partial: "Assujetti partiel", unknown: "Non renseigne" },
    address: "Adresse",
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
    employeesField: "Nombre d'employes",
    contactName: "Contact principal",
    caseType: "Type de dossier",
    court: "Tribunal",
    caseStatus: "Statut du dossier",
    legalField: "Domaine juridique",
    agreement: "Convention collective",
    weeklyHours: "Heures hebdomadaires",
    restDay: "Jour de repos",
    notes: "Notes",
    kind: "Type d'espace",
    optional: "Optionnel",
    saved: "Espace de travail cree.",
    updated: "Espace mis a jour.",
    deleted: "Espace supprime.",
    error: "Impossible de terminer l'operation.",
  },
};

const initialForm = {
  kind: "company" as WorkspaceKind,
  name: "",
  legal_form: "",
  sector: "",
  country: "Tunisie",
  location: "",
  email: "",
  phone: "",
  identifier: "",
  commercial_name: "",
  matricule_fiscal: "",
  fiscal_regime: "" as "" | "reel" | "forfaitaire",
  taxpayer_kind: "" as "" | "moral" | "physical",
  vat_code: "",
  category_code: "",
  activity_label: "",
  activity_start_date: "",
  activity_end_date: "",
  rne_number: "",
  address_street: "",
  postal_code: "",
  city: "",
  governorate: "",
  prorata_current: "",
  prorata_previous: "",
  withholding_collector: false,
  withholding_codes: [] as string[],
  tfp_applicable: false,
  tfp_activity_category: "",
  tfp_exemption_ref: "",
  foprolos_applicable: false,
  tcl_method: "",
  hotel_applicable: false,
  license_applicable: false,
  stamp_applicable: false,
  consumption_applicable: false,
  municipality: "",
  built_surface: "",
  opening_period: "",
  opening_reference: "",
  vat_credit: "0.000",
  vat_credit_confirmed_zero: false,
  tfp_balance: "0.000",
  tfp_confirmed_zero: false,
  tcl_cumulative: "0.000",
  tcl_confirmed_zero: false,
  proof_note: "",
  vat_status: "unknown" as NonNullable<WorkspaceClient["vat_status"]>,
  bank_accounts: "",
  accounting_exercise: "",
  accounting_year_start: "",
  accounting_year_end: "",
  share_capital: "",
  cnss_employer_number: "",
  legal_representative_name: "",
  legal_representative_role: "",
  legal_representative_identifier: "",
  legal_representative_phone: "",
  legal_representative_email: "",
  accountant_name: "",
  accountant_firm: "",
  accountant_phone: "",
  accountant_email: "",
  fiscal_year_archive: "",
  file_status: "active" as NonNullable<WorkspaceClient["file_status"]>,
  employee_count: "",
  contact_name: "",
  case_type: "",
  court: "",
  case_status: "",
  legal_field: "",
  collective_agreement: "",
  collective_agreement_slug: "",
  weekly_hours: "",
  working_hours_per_day: "",
  rest_day: "",
  notes: "",
};

export function WorkspaceListingPage() {
  const { locale } = useI18n();
  const { data: access } = useAccess();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const c = copy[locale];
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<WorkspaceFilter>("all");
  const [sort, setSort] = useState<SortKey>("updated");
  const [createOpen, setCreateOpen] = useState(false);
  const [step, setStep] = useState<CreateStep>(1);
  const [form, setForm] = useState(initialForm);
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const clientsQuery = useQuery({ queryKey: ["workspace-clients"], queryFn: api.workspaceClients });

  const updateClient = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "active" | "archived" }) =>
      api.updateWorkspaceClient(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-clients"] });
      setOpenMenu(null);
      toast.success(c.updated);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const deleteClient = useMutation({
    mutationFn: api.deleteWorkspaceClient,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-clients"] });
      setOpenMenu(null);
      toast.success(c.deleted);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const createClient = useMutation({
    mutationFn: async () => {
      const client = await api.createWorkspaceClient({
        kind: form.kind,
        name: form.name.trim(),
        legal_form: nullable(form.legal_form),
        sector: nullable(form.activity_label) || nullable(form.sector),
        country: nullable(form.country) || "Tunisie",
        email: nullable(form.email),
        phone: nullable(form.phone),
        identifier: nullable(form.identifier),
        commercial_name: nullable(form.commercial_name),
        matricule_fiscal: nullable(form.matricule_fiscal),
        fiscal_regime: form.kind === "company" ? form.fiscal_regime || null : nullable(form.fiscal_regime),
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
        location:
          nullable([form.address_street, form.postal_code, form.city].filter(Boolean).join(", ")) ||
          nullable(form.location),
        prorata_current: nullable(form.prorata_current),
        prorata_previous: nullable(form.prorata_previous),
        withholding_collector: form.withholding_collector,
        withholding_codes: form.withholding_codes,
        tfp_applicable: form.tfp_applicable,
        tfp_activity_category: nullable(form.tfp_activity_category),
        tfp_exemption_ref: nullable(form.tfp_exemption_ref),
        foprolos_applicable: form.foprolos_applicable,
        tcl_method: form.tcl_method ? (form.tcl_method as "turnover" | "admin_price" | "income_tax") : null,
        hotel_applicable: form.hotel_applicable,
        license_applicable: form.license_applicable,
        stamp_applicable: form.stamp_applicable,
        consumption_applicable: form.consumption_applicable,
        vat_status: form.vat_status,
        establishments:
          form.kind === "company"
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
          form.kind === "company"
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
        tax_profile: form.kind === "company" ? { valid_from: form.activity_start_date || undefined } : undefined,
        bank_accounts: nullable(form.bank_accounts),
        accounting_exercise: nullable(form.accounting_exercise),
        accounting_year_start: nullable(form.accounting_year_start),
        accounting_year_end: nullable(form.accounting_year_end),
        share_capital: form.share_capital ? Number(form.share_capital) : null,
        cnss_employer_number: nullable(form.cnss_employer_number),
        legal_representative_name: nullable(form.legal_representative_name),
        legal_representative_role: nullable(form.legal_representative_role),
        legal_representative_identifier: nullable(form.legal_representative_identifier),
        legal_representative_phone: nullable(form.legal_representative_phone),
        legal_representative_email: nullable(form.legal_representative_email),
        accountant_name: nullable(form.accountant_name),
        accountant_firm: nullable(form.accountant_firm),
        accountant_phone: nullable(form.accountant_phone),
        accountant_email: nullable(form.accountant_email),
        fiscal_year_archive: nullable(form.fiscal_year_archive),
        file_status: form.file_status,
        employee_count: form.employee_count ? Number(form.employee_count) : null,
        contact_name: nullable(form.contact_name),
        case_type: nullable(form.case_type),
        court: nullable(form.court),
        case_status: nullable(form.case_status),
        legal_field: nullable(form.legal_field),
        collective_agreement: nullable(form.collective_agreement),
        collective_agreement_slug: nullable(form.collective_agreement_slug),
        weekly_hours: nullable(form.weekly_hours),
        working_hours_per_day: (() => {
          const raw = form.working_hours_per_day;
          if (raw != null && String(raw).trim() !== "") {
            const n = Number(raw);
            return Number.isFinite(n) ? n : null;
          }
          const weekly = Number(normalizeWeeklyHours(form.weekly_hours));
          return Number.isFinite(weekly) && weekly > 0 ? Math.round((weekly / 5) * 1000) / 1000 : null;
        })(),
        rest_day: nullable(form.rest_day),
        notes: nullable(form.notes),
      });
      if (form.kind !== "company") return { client, blockers: [] as string[] };
      try {
        const activated = await api.activateWorkspaceFiscal(client.id);
        return { client: activated, blockers: [] as string[] };
      } catch (error) {
        const blockers = error instanceof ApiError && Array.isArray(error.details) ? error.details.map(String) : [];
        return { client, blockers };
      }
    },
    onSuccess: ({ client, blockers }) => {
      queryClient.invalidateQueries({ queryKey: ["workspace-clients"] });
      setCreateOpen(false);
      setStep(1);
      setForm(initialForm);
      toast.success(
        blockers.length ? getFiscalCopy(locale).draftSaved(blockers.join(", ")) : c.saved,
      );
      navigate({
        to: "/workspaces/$workspaceId",
        params: { workspaceId: client.id },
        search: client.kind === "company" ? { tab: "info" } : undefined,
      });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const displayName = access?.email?.split("@")[0] || c.fallbackName;
  const workspaceConfig = getWorkspaceConfig(access?.profession);
  const dashboardTitle = getWorkspaceText(workspaceConfig.dashboardTitle, locale);
  const dashboardSubtitle = getWorkspaceText(workspaceConfig.dashboardSubtitle, locale);
  const allClients = useMemo(() => clientsQuery.data || [], [clientsQuery.data]);
  const metrics = useMemo(() => computeDashboardMetrics(allClients), [allClients]);
  const attention = useMemo(() => getAttentionItems(allClients, 50), [allClients]);

  const workspaces = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const filtered = allClients.filter((item) => {
      let matchesFilter = true;
      if (filter === "incomplete") {
        matchesFilter = isIncompleteCompany(item);
      } else if (filter !== "all") {
        matchesFilter = item.kind === filter;
      }
      if (!matchesFilter) return false;
      if (!normalized) return true;
      return [
        item.name,
        item.kind,
        c.kinds[item.kind],
        c.folderLabels[item.kind],
        item.email,
        item.phone,
        item.identifier,
        item.sector,
        item.collective_agreement,
        item.legal_form,
        item.location,
        ...(item.tags || []),
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalized));
    });

    return [...filtered].sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, locale === "ar" ? "ar" : "fr");
      const field = sort === "created" ? "created_at" : "updated_at";
      return dateValue(b[field]) - dateValue(a[field]);
    });
  }, [allClients, c.folderLabels, c.kinds, filter, locale, query, sort]);

  const hasAnyWorkspaces = allClients.length > 0;

  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <div>
          <p className="text-sm font-medium text-ink-soft">
            {c.hello} {displayName}
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            {dashboardTitle}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-ink-soft">{dashboardSubtitle}</p>
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <label className="relative block min-w-0 flex-1">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={c.search}
              className="h-11 w-full rounded-xl border border-line bg-white px-3.5 ps-10 text-sm text-ink outline-none transition placeholder:text-ink-soft/70 focus:border-teal focus:ring-2 focus:ring-teal/10"
            />
          </label>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-petrol px-4 text-sm font-bold text-white transition hover:bg-teal"
          >
            <Plus className="h-4 w-4" />
            <span className="sm:hidden">{c.createShort}</span>
            <span className="hidden sm:inline">{c.create}</span>
          </button>
        </div>
      </header>

      <AccountantDashboardOverview
        locale={locale}
        metrics={metrics}
        attention={attention}
        activeFilter={filter}
        loading={clientsQuery.isLoading}
        onFilterChange={setFilter}
      />

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-bold text-ink">{c.sectionTitle}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink-soft outline-none focus:border-teal"
              aria-label={c.sortLabel}
            >
              <option value="updated">{c.sorts.updated}</option>
              <option value="created">{c.sorts.created}</option>
              <option value="name">{c.sorts.name}</option>
            </select>
            {(Object.keys(c.filters) as WorkspaceFilter[])
              .filter((item) => item !== "incomplete")
              .map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setFilter(item)}
                  className={cn(
                    "h-9 rounded-lg px-3 text-xs font-semibold transition",
                    filter === item
                      ? "bg-petrol text-white"
                      : "bg-white text-ink-soft ring-1 ring-line hover:text-petrol",
                  )}
                >
                  {c.filters[item]}
                </button>
              ))}
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-petrol px-3 text-xs font-bold text-white hover:bg-teal"
            >
              <Plus className="h-3.5 w-3.5" />
              {c.createShort}
            </button>
          </div>
        </div>

        {!clientsQuery.isLoading && !hasAnyWorkspaces ? (
          <EmptyState copy={c} onCreate={() => setCreateOpen(true)} />
        ) : null}

        {!clientsQuery.isLoading && hasAnyWorkspaces && !workspaces.length ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-sm text-ink-soft">
            {c.noResults}
          </p>
        ) : null}

        {clientsQuery.isLoading ? (
          <div className="overflow-hidden rounded-xl border border-line bg-white">
            <div className="h-12 animate-pulse bg-surface-2" />
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-14 animate-pulse border-t border-line bg-white" />
            ))}
          </div>
        ) : null}

        {!clientsQuery.isLoading && workspaces.length > 0 ? (
          <WorkspacesTable
            workspaces={workspaces}
            copy={c}
            locale={locale}
            openMenu={openMenu}
            onToggleMenu={(id) => setOpenMenu((value) => (value === id ? null : id))}
            onOpen={(workspace) =>
              navigate({
                to: "/workspaces/$workspaceId",
                params: { workspaceId: workspace.id },
                search: workspace.kind === "company" ? { tab: "info" } : undefined,
              })
            }
            onArchive={(workspace) =>
              updateClient.mutate({
                id: workspace.id,
                status: workspace.status === "active" ? "archived" : "active",
              })
            }
            onDelete={(workspace) => deleteClient.mutate(workspace.id)}
          />
        ) : null}
      </section>

      {createOpen ? (
        <CreateWorkspaceModal
          copy={c}
          locale={locale}
          step={step}
          form={form}
          creating={createClient.isPending}
          onClose={() => setCreateOpen(false)}
          onStep={setStep}
          onFormChange={setForm}
          onSubmit={() => createClient.mutate()}
        />
      ) : null}
    </div>
  );
}

function workspaceDetails(workspace: WorkspaceClient, c: (typeof copy)["ar"]) {
  if (workspace.kind === "company") {
    const parts = [
      workspace.employee_count != null ? c.employees(workspace.employee_count) : null,
      workspace.activity_label || workspace.sector || workspace.location,
      workspace.legal_form,
    ].filter(Boolean);
    return parts.join(" · ") || "—";
  }
  if (workspace.kind === "case") {
    return workspace.case_type || workspace.court || "—";
  }
  return workspace.identifier || workspace.sector || workspace.contact_name || "—";
}

function workspaceIdentifier(workspace: WorkspaceClient) {
  if (workspace.kind === "company") return workspace.matricule_fiscal || "—";
  return workspace.identifier || "—";
}

function WorkspacesTable({
  workspaces,
  copy: c,
  locale,
  openMenu,
  onToggleMenu,
  onOpen,
  onArchive,
  onDelete,
}: {
  workspaces: WorkspaceClient[];
  copy: (typeof copy)["ar"];
  locale: "ar" | "fr";
  openMenu: string | null;
  onToggleMenu: (id: string) => void;
  onOpen: (workspace: WorkspaceClient) => void;
  onArchive: (workspace: WorkspaceClient) => void;
  onDelete: (workspace: WorkspaceClient) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-sm">
          <thead>
            <tr className="bg-surface-2/70 text-start text-xs font-bold uppercase tracking-wide text-ink-soft">
              <th className="px-4 py-2.5 font-bold">{c.table.name}</th>
              <th className="px-3 py-2.5 font-bold">{c.table.type}</th>
              <th className="px-3 py-2.5 font-bold">{c.table.identifier}</th>
              <th className="px-3 py-2.5 font-bold">{c.table.details}</th>
              <th className="px-3 py-2.5 font-bold">{c.table.status}</th>
              <th className="px-3 py-2.5 font-bold">{c.table.completion}</th>
              <th className="px-3 py-2.5 font-bold">{c.table.updated}</th>
              <th className="px-3 py-2.5 text-end font-bold">{c.table.actions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {workspaces.map((workspace) => {
              const Icon = kindIcons[workspace.kind];
              const completion = companyCompletionScore(workspace);
              const lastUpdate = formatDate(
                workspace.updated_at || workspace.created_at,
                locale,
                c.notUpdated,
              );
              return (
                <tr
                  key={workspace.id}
                  role="link"
                  tabIndex={0}
                  className="cursor-pointer transition hover:bg-teal/5 focus-visible:bg-teal/5 focus-visible:outline-none"
                  onClick={() => onOpen(workspace)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onOpen(workspace);
                    }
                  }}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                          kindTones[workspace.kind],
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">
                          {workspace.name}
                        </span>
                        {workspace.commercial_name ? (
                          <span className="block truncate text-xs text-ink-soft">
                            {workspace.commercial_name}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-ink-soft">{c.kinds[workspace.kind]}</td>
                  <td className="px-3 py-3 font-mono text-xs text-ink-soft" dir="ltr">
                    {workspaceIdentifier(workspace)}
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-3 text-xs text-ink-soft">
                    {workspaceDetails(workspace, c)}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-md px-2 py-0.5 text-xs font-semibold",
                        workspace.status === "active"
                          ? "bg-teal/10 text-teal"
                          : "bg-surface-2 text-ink-soft",
                      )}
                    >
                      {workspace.status === "active" ? c.statusActive : c.statusArchived}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    {workspace.kind === "company" ? (
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-surface-2">
                          <span
                            className={cn(
                              "block h-full rounded-full",
                              completion < 50 ? "bg-amber-500" : "bg-teal",
                            )}
                            style={{ width: `${Math.max(8, completion)}%` }}
                          />
                        </span>
                        <span className="text-xs font-semibold text-ink-soft">
                          {c.completion(completion)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-ink-soft">—</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-xs text-ink-soft">{lastUpdate}</td>
                  <td className="relative px-3 py-3 text-end" onClick={(event) => event.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onToggleMenu(workspace.id)}
                      className="inline-grid h-8 w-8 place-items-center rounded-lg text-ink-soft transition hover:bg-surface-2 hover:text-petrol"
                      aria-label={c.actions}
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                    {openMenu === workspace.id ? (
                      <div className="absolute end-3 top-11 z-20 w-36 rounded-lg border border-line bg-white p-1 shadow-lg">
                        <button
                          type="button"
                          onClick={() => onArchive(workspace)}
                          className="block w-full rounded-md px-3 py-2 text-start text-xs font-semibold text-ink-soft hover:bg-surface-2 hover:text-ink"
                        >
                          {workspace.status === "active" ? c.archive : c.activate}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(workspace)}
                          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-start text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {c.delete}
                        </button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EmptyState({ copy: c, onCreate }: { copy: (typeof copy)["ar"]; onCreate: () => void }) {
  return (
    <div className="mt-6 rounded-[14px] border border-dashed border-teal/35 bg-teal/5 px-5 py-12 text-center">
      <FolderOpen className="mx-auto h-10 w-10 text-teal" />
      <h3 className="mt-4 font-display text-xl font-extrabold text-ink">{c.emptyTitle}</h3>
      <p className="mx-auto mt-2 max-w-xl text-sm leading-7 text-ink-soft">{c.emptyText}</p>
      <button
        type="button"
        onClick={onCreate}
        className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-[8px] bg-petrol px-5 text-sm font-bold text-white hover:bg-teal"
      >
        <Plus className="h-4 w-4" />
        {c.create}
      </button>
    </div>
  );
}

function CreateWorkspaceModal({
  copy: c,
  locale,
  step,
  form,
  creating,
  onClose,
  onStep,
  onFormChange,
  onSubmit,
}: {
  copy: (typeof copy)["ar"];
  locale: "ar" | "fr";
  step: CreateStep;
  form: typeof initialForm;
  creating: boolean;
  onClose: () => void;
  onStep: (step: CreateStep) => void;
  onFormChange: (form: typeof initialForm) => void;
  onSubmit: () => void;
}) {
  const canContinue = form.kind === "company" ? step === 1 || form.name.trim().length > 0 : step !== 2 || form.name.trim();
  const steps: CreateStep[] = [1, 2, 3, 4, 5];

  function next() {
    if (step < 5) onStep((step + 1) as CreateStep);
    else onSubmit();
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/35 px-4 py-6 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-[18px] border border-line bg-surface shadow-2xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-extrabold text-ink">{c.modalTitle}</h2>
            <div className="mt-3 flex items-center gap-1">
              {steps.map((item) => (
                <span
                  key={item}
                  className={`h-1.5 w-10 rounded-full ${item <= step ? "bg-petrol" : "bg-line"}`}
                />
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-line text-ink-soft hover:bg-surface-2"
            aria-label={c.close}
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {step === 1 ? <StepKind copy={c} form={form} onFormChange={onFormChange} /> : null}
          {step === 2 && form.kind === "company" ? (
            <CompanyFiscalSteps step={2} form={form} onChange={onFormChange} />
          ) : null}
          {step === 2 && form.kind !== "company" ? <StepBasics copy={c} form={form} onFormChange={onFormChange} /> : null}
          {step === 3 && form.kind === "company" ? (
            <CompanyFiscalSteps step={3} form={form} onChange={onFormChange} />
          ) : null}
          {step === 3 && form.kind !== "company" ? (
            <StepContext locale={locale} copy={c} form={form} onFormChange={onFormChange} />
          ) : null}
          {step === 4 && form.kind === "company" ? (
            <CompanyFiscalSteps step={4} form={form} onChange={onFormChange} />
          ) : null}
          {step === 4 && form.kind !== "company" ? <StepImport copy={c} /> : null}
          {step === 5 && form.kind === "company" ? (
            <CompanyFiscalSteps step={5} form={form} onChange={onFormChange} />
          ) : null}
          {step === 5 && form.kind !== "company" ? <StepReview copy={c} form={form} /> : null}
        </div>

        <footer className="flex items-center justify-between border-t border-line px-5 py-4">
          <button
            type="button"
            onClick={() => (step === 1 ? onClose() : onStep((step - 1) as CreateStep))}
            className="h-10 rounded-[8px] border border-line bg-surface px-4 text-sm font-bold text-ink-soft hover:bg-surface-2"
          >
            {step === 1 ? c.close : c.back}
          </button>
          <button
            type="button"
            onClick={next}
            disabled={!canContinue || creating}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[8px] bg-petrol px-5 text-sm font-bold text-white hover:bg-teal disabled:opacity-50"
          >
            {step === 5 ? (creating ? c.creating : c.createWorkspace) : c.next}
            {step === 5 ? (
              <Check className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4 rotate-90" />
            )}
          </button>
        </footer>
      </div>
    </div>
  );
}

function StepKind({
  copy: c,
  form,
  onFormChange,
}: {
  copy: (typeof copy)["ar"];
  form: typeof initialForm;
  onFormChange: (form: typeof initialForm) => void;
}) {
  const options: WorkspaceKind[] = ["company", "individual", "case"];
  return (
    <div>
      <h3 className="font-display text-2xl font-extrabold text-ink">{c.step1}</h3>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {options.map((kind) => {
          const Icon = kindIcons[kind];
          const active = form.kind === kind;
          return (
            <button
              key={kind}
              type="button"
              onClick={() => onFormChange({ ...form, kind })}
              className={`flex min-h-24 items-center gap-4 rounded-[12px] border p-4 text-start transition ${
                active ? "border-petrol bg-teal/5" : "border-line bg-surface hover:border-teal"
              }`}
            >
              <span
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${kindTones[kind]}`}
              >
                <Icon className="h-6 w-6" />
              </span>
              <span>
                <strong className="block text-sm text-ink">{c.folderLabels[kind]}</strong>
                <span className="mt-1 block text-xs text-ink-soft">{c.kinds[kind]}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StepBasics({
  copy: c,
  form,
  onFormChange,
}: {
  copy: (typeof copy)["ar"];
  form: typeof initialForm;
  onFormChange: (form: typeof initialForm) => void;
}) {
  const { locale } = useI18n();
  const fiscal = getFiscalCopy(locale);
  return (
    <div>
      <h3 className="font-display text-2xl font-extrabold text-ink">{c.step2}</h3>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label={form.kind === "company" ? fiscal.legalName : c.name}>
          <input
            required
            value={form.name}
            onChange={(event) => onFormChange({ ...form, name: event.target.value })}
            className={inputClass}
          />
        </Field>

        {form.kind === "company" ? (
          <>
            <Field label={c.commercialName}>
              <input
                value={form.commercial_name}
                onChange={(event) => onFormChange({ ...form, commercial_name: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.matriculeFiscal}>
              <input
                value={form.matricule_fiscal}
                onChange={(event) => onFormChange({ ...form, matricule_fiscal: event.target.value })}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={c.legalForm}>
              <input
                value={form.legal_form}
                onChange={(event) => onFormChange({ ...form, legal_form: event.target.value })}
                className={inputClass}
                placeholder="SARL, SUARL, SA..."
              />
            </Field>
            <Field label={c.fiscalRegime}>
              <select
                value={form.fiscal_regime}
                onChange={(event) =>
                  onFormChange({
                    ...form,
                    fiscal_regime: event.target.value as typeof form.fiscal_regime,
                  })
                }
                className={inputClass}
              >
                <option value="">{fiscal.choose}</option>
                <option value="reel">{fiscal.reel}</option>
                <option value="forfaitaire">{fiscal.forfaitaire}</option>
              </select>
            </Field>
            <Field label={c.vatStatus}>
              <select
                value={form.vat_status}
                onChange={(event) =>
                  onFormChange({
                    ...form,
                    vat_status: event.target.value as NonNullable<WorkspaceClient["vat_status"]>,
                  })
                }
                className={inputClass}
              >
                <option value="unknown">{c.vatStatuses.unknown}</option>
                <option value="subject">{c.vatStatuses.subject}</option>
                <option value="not_subject">{c.vatStatuses.not_subject}</option>
                <option value="partial">{c.vatStatuses.partial}</option>
              </select>
            </Field>
            <Field label={c.sector}>
              <input
                value={form.sector}
                onChange={(event) => onFormChange({ ...form, sector: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.employeesField}>
              <input
                type="number"
                min={0}
                value={form.employee_count}
                onChange={(event) => onFormChange({ ...form, employee_count: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.shareCapital}>
              <input
                type="number"
                min={0}
                value={form.share_capital}
                onChange={(event) => onFormChange({ ...form, share_capital: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.cnssEmployer}>
              <input
                value={form.cnss_employer_number}
                onChange={(event) => onFormChange({ ...form, cnss_employer_number: event.target.value })}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={c.fileStatus}>
              <select
                value={form.file_status}
                onChange={(event) =>
                  onFormChange({
                    ...form,
                    file_status: event.target.value as NonNullable<WorkspaceClient["file_status"]>,
                  })
                }
                className={inputClass}
              >
                <option value="active">{c.fileStatuses.active}</option>
                <option value="suspended">{c.fileStatuses.suspended}</option>
                <option value="closed">{c.fileStatuses.closed}</option>
              </select>
            </Field>
          </>
        ) : null}

        {form.kind === "case" ? (
          <>
            <Field label={c.contactName}>
              <input
                value={form.contact_name}
                onChange={(event) => onFormChange({ ...form, contact_name: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.caseType}>
              <input
                value={form.case_type}
                onChange={(event) => onFormChange({ ...form, case_type: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.court}>
              <input
                value={form.court}
                onChange={(event) => onFormChange({ ...form, court: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.caseStatus}>
              <input
                value={form.case_status}
                onChange={(event) => onFormChange({ ...form, case_status: event.target.value })}
                className={inputClass}
              />
            </Field>
          </>
        ) : null}

        <Field label={c.country}>
          <input
            value={form.country}
            onChange={(event) => onFormChange({ ...form, country: event.target.value })}
            className={inputClass}
          />
        </Field>
        <Field label={form.kind === "company" ? c.address : c.location}>
          <input
            value={form.location}
            onChange={(event) => onFormChange({ ...form, location: event.target.value })}
            className={inputClass}
          />
        </Field>
        <Field label={c.email}>
          <input
            type="email"
            value={form.email}
            onChange={(event) => onFormChange({ ...form, email: event.target.value })}
            className={inputClass}
            dir="ltr"
          />
        </Field>
        <Field label={c.phone}>
          <input
            value={form.phone}
            onChange={(event) => onFormChange({ ...form, phone: event.target.value })}
            className={inputClass}
            dir="ltr"
          />
        </Field>
        <Field label={c.identifier}>
          <input
            value={form.identifier}
            onChange={(event) => onFormChange({ ...form, identifier: event.target.value })}
            className={inputClass}
          />
        </Field>
      </div>
    </div>
  );
}
function StepContext({
  copy: c,
  locale,
  form,
  onFormChange,
}: {
  copy: (typeof copy)["ar"];
  locale: "ar" | "fr";
  form: typeof initialForm;
  onFormChange: (form: typeof initialForm) => void;
}) {
  return (
    <div>
      <h3 className="font-display text-2xl font-extrabold text-ink">{c.step3}</h3>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {form.kind === "company" ? (
          <>
            <Field label={c.accountingExercise}>
              <input
                value={form.accounting_exercise}
                onChange={(event) => onFormChange({ ...form, accounting_exercise: event.target.value })}
                className={inputClass}
                placeholder="2026"
              />
            </Field>
            <Field label={c.accountingYearStart}>
              <LocalizedDateInput
                locale={locale}
                value={form.accounting_year_start}
                onChange={(event) => onFormChange({ ...form, accounting_year_start: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.accountingYearEnd}>
              <LocalizedDateInput
                locale={locale}
                value={form.accounting_year_end}
                onChange={(event) => onFormChange({ ...form, accounting_year_end: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.legalRepresentative}>
              <input
                value={form.legal_representative_name}
                onChange={(event) => onFormChange({ ...form, legal_representative_name: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.legalRepresentativeRole}>
              <input
                value={form.legal_representative_role}
                onChange={(event) => onFormChange({ ...form, legal_representative_role: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.legalRepresentativeId}>
              <input
                value={form.legal_representative_identifier}
                onChange={(event) => onFormChange({ ...form, legal_representative_identifier: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.legalRepresentativePhone}>
              <input
                value={form.legal_representative_phone}
                onChange={(event) => onFormChange({ ...form, legal_representative_phone: event.target.value })}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={c.legalRepresentativeEmail}>
              <input
                type="email"
                value={form.legal_representative_email}
                onChange={(event) => onFormChange({ ...form, legal_representative_email: event.target.value })}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={c.accountantName}>
              <input
                value={form.accountant_name}
                onChange={(event) => onFormChange({ ...form, accountant_name: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.accountantFirm}>
              <input
                value={form.accountant_firm}
                onChange={(event) => onFormChange({ ...form, accountant_firm: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.accountantPhone}>
              <input
                value={form.accountant_phone}
                onChange={(event) => onFormChange({ ...form, accountant_phone: event.target.value })}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={c.accountantEmail}>
              <input
                type="email"
                value={form.accountant_email}
                onChange={(event) => onFormChange({ ...form, accountant_email: event.target.value })}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={c.bankAccounts} className="sm:col-span-2">
              <textarea
                value={form.bank_accounts}
                onChange={(event) => onFormChange({ ...form, bank_accounts: event.target.value })}
                className={`${inputClass} min-h-20 py-3`}
              />
            </Field>
            <Field label={c.fiscalYearArchive} className="sm:col-span-2">
              <textarea
                value={form.fiscal_year_archive}
                onChange={(event) => onFormChange({ ...form, fiscal_year_archive: event.target.value })}
                className={`${inputClass} min-h-20 py-3`}
                placeholder="2024: clôturé, 2025: en cours..."
              />
            </Field>
          </>
        ) : null}

        <Field label={c.legalField}>
          <input
            value={form.legal_field}
            onChange={(event) => onFormChange({ ...form, legal_field: event.target.value })}
            className={inputClass}
          />
        </Field>
        <AgreementHoursRestFields
          locale={locale}
          copy={c}
          form={form}
          onFormChange={onFormChange}
        />
        <Field label={c.notes} className="sm:col-span-2">
          <textarea
            value={form.notes}
            onChange={(event) => onFormChange({ ...form, notes: event.target.value })}
            className={`${inputClass} min-h-24 py-3`}
          />
        </Field>
      </div>
    </div>
  );
}
function AgreementHoursRestFields({
  locale,
  copy: c,
  form,
  onFormChange,
}: {
  locale: "ar" | "fr";
  copy: (typeof copy)["ar"];
  form: typeof initialForm;
  onFormChange: (form: typeof initialForm) => void;
}) {
  const fiscal = getFiscalCopy(locale);
  const agreementsQuery = useQuery({
    queryKey: ["collective-agreements"],
    queryFn: () => api.collectiveAgreements({ limit: 300 }),
    staleTime: 5 * 60_000,
  });

  const agreementOptions = (agreementsQuery.data || []).map((item) => {
    const title = formatAgreementLabel(item.title);
    return {
      value: item.slug,
      label: title,
      hint: formatAgreementLabel(item.agreement_type) || undefined,
      keywords: `${item.slug} ${title}`,
    };
  });

  const weeklyHoursOptions = WEEKLY_HOURS_OPTIONS.map((item) => ({
    value: item.value,
    label: locale === "ar" ? item.labelAr : item.labelFr,
  }));

  const restDayOptions = REST_DAY_OPTIONS.map((item) => ({
    value: item.value,
    label: locale === "ar" ? item.labelAr : item.labelFr,
  }));

  return (
    <>
      <Field label={c.agreement}>
        <FiscalCombobox
          value={form.collective_agreement_slug}
          placeholder={fiscal.choose}
          searchPlaceholder={fiscal.searchAgreement}
          emptyLabel={fiscal.emptyOptions}
          options={agreementOptions}
          onChange={(slug) => {
            const selected = (agreementsQuery.data || []).find((item) => item.slug === slug);
            onFormChange({
              ...form,
              collective_agreement_slug: slug,
              collective_agreement: formatAgreementLabel(selected?.title || ""),
            });
          }}
        />
      </Field>
      <Field label={c.weeklyHours}>
        <FiscalCombobox
          value={normalizeWeeklyHours(form.weekly_hours)}
          placeholder={fiscal.choose}
          searchPlaceholder={fiscal.searchHours}
          emptyLabel={fiscal.emptyOptions}
          options={weeklyHoursOptions}
          onChange={(weekly_hours) => {
            const next = normalizeWeeklyHours(weekly_hours);
            const weekly = Number(next);
            onFormChange({
              ...form,
              weekly_hours: next,
              working_hours_per_day:
                Number.isFinite(weekly) && weekly > 0
                  ? String(Math.round((weekly / 5) * 1000) / 1000)
                  : form.working_hours_per_day,
            });
          }}
        />
      </Field>
      <Field label={c.restDay}>
        <FiscalCombobox
          value={normalizeRestDay(form.rest_day)}
          placeholder={fiscal.choose}
          searchPlaceholder={fiscal.searchRestDay}
          emptyLabel={fiscal.emptyOptions}
          options={restDayOptions}
          onChange={(rest_day) =>
            onFormChange({ ...form, rest_day: normalizeRestDay(rest_day) })
          }
        />
      </Field>
    </>
  );
}

function StepImport({ copy: c }: { copy: (typeof copy)["ar"] }) {
  return (
    <div>
      <h3 className="font-display text-2xl font-extrabold text-ink">{c.step4}</h3>
      <div className="mt-5 rounded-[14px] border border-dashed border-teal/35 bg-teal/5 px-5 py-10 text-center">
        <FileText className="mx-auto h-10 w-10 text-teal" />
        <p className="mt-4 text-sm font-bold text-ink">{c.skipFiles}</p>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-7 text-ink-soft">{c.noFakeUpload}</p>
      </div>
    </div>
  );
}

function StepReview({ copy: c, form }: { copy: (typeof copy)["ar"]; form: typeof initialForm }) {
  const companyRows =
    form.kind === "company"
      ? [
          [c.commercialName, form.commercial_name],
          [c.matriculeFiscal, form.matricule_fiscal],
          [c.legalForm, form.legal_form],
          [c.fiscalRegime, form.fiscal_regime],
          [c.vatStatus, c.vatStatuses[form.vat_status]],
          [c.shareCapital, form.share_capital],
          [c.cnssEmployer, form.cnss_employer_number],
          [c.accountingExercise, form.accounting_exercise],
          [c.fileStatus, c.fileStatuses[form.file_status]],
          [c.legalRepresentative, form.legal_representative_name],
          [c.accountantFirm, form.accountant_firm],
        ]
      : [];
  const rows = [
    [c.name, form.name],
    [c.kind, c.folderLabels[form.kind]],
    [c.sector, form.sector],
    ...companyRows,
    [form.kind === "company" ? c.address : c.location, form.location],
    [c.agreement, form.collective_agreement],
    [c.notes, form.notes],
  ].filter(([, value]) => value);
  return (
    <div>
      <h3 className="font-display text-2xl font-extrabold text-ink">{c.step5}</h3>
      <div className="mt-5 divide-y divide-line rounded-[14px] border border-line bg-surface-2/70">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 px-4 py-3 sm:grid-cols-[180px_1fr]">
            <span className="text-xs font-bold text-ink-soft">{label}</span>
            <span className="text-sm font-semibold text-ink">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`text-xs font-bold text-ink-soft ${className}`}>
      {label}
      <span className="mt-2 block">{children}</span>
    </label>
  );
}

function nullable(value: string) {
  const trimmed = value.trim();
  return trimmed || null;
}

function dateValue(value?: string) {
  return value ? new Date(value).getTime() || 0 : 0;
}

function formatDate(value: string | undefined, locale: "ar" | "fr", fallback: string) {
  if (!value) return fallback;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-TN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

const inputClass =
  "min-h-11 w-full rounded-[8px] border border-line bg-surface px-3 text-sm font-normal text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-teal focus:ring-2 focus:ring-teal/10";




