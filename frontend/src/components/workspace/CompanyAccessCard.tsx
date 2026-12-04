import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  FolderOpen,
  Info,
  LockKeyhole,
  PencilLine,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  UsersRound,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { LocalizedDateInput } from "@/components/ui/localized-date-input";
import {
  api,
  ApiError,
  type CompanyAccess,
  type CompanyAccessGrantPermission,
  type CompanyAccessInput,
  type CompanyPermission,
} from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { cn } from "@/lib/utils";

type CardCopy = {
  title: string;
  new: string;
  description: string;
  create: string;
  learnMore: string;
};

type PermissionUiKey = "view_employees" | "documents" | "sales" | "purchases";

/** RH modules under Employés — granted automatically when view_employees is set (backend expand). */
const EMPLOYEE_PERMISSIONS: CompanyAccessGrantPermission[] = ["view_employees"];

const DOCUMENT_PERMISSIONS: CompanyAccessGrantPermission[] = [
  "upload_documents",
  "upload_invoices",
  "view_uploaded_documents",
];

const SALES_PERMISSIONS: CompanyAccessGrantPermission[] = ["manage_sales"];
const PURCHASES_PERMISSIONS: CompanyAccessGrantPermission[] = ["manage_purchases"];

const permissionOptions: {
  key: PermissionUiKey;
  icon: typeof UsersRound;
  fr: { title: string; description: string };
  ar: { title: string; description: string };
  apiKeys: CompanyAccessGrantPermission[];
}[] = [
  {
    key: "view_employees",
    icon: UsersRound,
    fr: {
      title: "Employés",
      description: "Liste des employés, profil, absences, avances, primes et salaire.",
    },
    ar: {
      title: "الموظفون",
      description: "قائمة الموظفين والملف والغيابات والسلف والمنح والراتب.",
    },
    apiKeys: EMPLOYEE_PERMISSIONS,
  },
  {
    key: "documents",
    icon: FolderOpen,
    fr: { title: "Documents", description: "Déposer documents, factures, reçus et contrats." },
    ar: { title: "الوثائق", description: "رفع الوثائق (فواتير، إيصالات، عقود...)." },
    apiKeys: DOCUMENT_PERMISSIONS,
  },
  {
    key: "sales",
    icon: ShoppingCart,
    fr: { title: "Vente", description: "Créer des factures clients en brouillon pour validation comptable." },
    ar: { title: "المبيعات", description: "إنشاء فواتير العملاء كمسودات للتحقق المحاسبي." },
    apiKeys: SALES_PERMISSIONS,
  },
  {
    key: "purchases",
    icon: ShoppingBag,
    fr: { title: "Achat", description: "Créer des factures fournisseurs en brouillon pour validation comptable." },
    ar: { title: "المشتريات", description: "إنشاء فواتير الموردين كمسودات للتحقق المحاسبي." },
    apiKeys: PURCHASES_PERMISSIONS,
  },
];

const text = {
  fr: {
    active: "Actif",
    expired: "Expiré",
    disabled: "Désactivé",
    revoked: "Révoqué",
    permissions: "Droits",
    expiry: "Expiration",
    noExpiry: "Sans expiration",
    lastAccess: "Dernière connexion",
    never: "Pas encore",
    createdOn: "Créé le",
    byAdmin: "par : administrateur",
    status: "Statut",
    edit: "Modifier les droits",
    revoke: "Annuler l'accès",
    revokeConfirm: "Révoquer définitivement cet accès entreprise ? L'entreprise ne pourra plus se connecter.",
    linkCreated: "Accès entreprise créé avec succès",
    linkCreatedHint: (name: string) =>
      `Un e-mail a été envoyé à la société (${name}) avec le lien de connexion, l'e-mail et le mot de passe.`,
    created: "Accès créé et e-mail envoyé",
    updated: "Accès modifié",
    revokedToast: "Accès révoqué",
    error: "Impossible de modifier l'accès.",
    wizardCreate: "Créer un accès entreprise",
    wizardEdit: "Modifier les droits",
    wizardDescription:
      "Choisissez les données et services à partager avec l'entreprise via un accès sécurisé et limité.",
    choosePermissions: "Choisissez les droits autorisés",
    stepPermissions: "Droits",
    stepExpiry: "Expiration",
    stepSettings: "Paramètres",
    stepReview: "Vérification",
    stepCreate: "Créer l'accès",
    selectOne: "Choisissez au moins un droit.",
    expiryLabel: "Date d'expiration",
    expiryHelp: "(facultatif — laissez vide pour un accès permanent)",
    expiryTitle: "Date d'expiration (optionnelle)",
    expiryStepHelp:
      "Définissez une date limite pour cet accès, ou laissez vide pour un accès permanent.",
    settingsTitle: "Paramètres de connexion",
    settingsHelp:
      "Saisissez uniquement l'e-mail de l'entreprise. Un mot de passe sera généré et envoyé automatiquement par e-mail.",
    loginEmailLabel: "E-mail de connexion",
    loginEmailHelp: "L'entreprise recevra un e-mail avec le lien de connexion, cet e-mail et le mot de passe.",
    passwordLabel: "Mot de passe",
    passwordHelpCreate: "Généré automatiquement et envoyé par e-mail.",
    passwordHelpEdit: "Cochez pour générer un nouveau mot de passe et le renvoyer par e-mail.",
    resendCredentials: "Générer un nouveau mot de passe et l'envoyer par e-mail",
    passwordRequired: "Mot de passe requis (6 caractères minimum).",
    emailRequired: "E-mail de connexion requis.",
    reviewTitle: "Vérifiez les droits et la date avant de confirmer.",
    reviewLogin: "Connexion",
    passwordSet: "Défini",
    passwordUnchanged: "Inchangé",
    passwordAutoEmail: "Généré + envoyé par e-mail",
    passwordWillResend: "Nouveau mot de passe sera envoyé par e-mail",
    grantedPermissions: "Droits accordés",
    cancel: "Annuler",
    back: "Retour",
    next: "Suivant",
    confirmCreate: "Créer l'accès",
    confirmEdit: "Enregistrer",
    finish: "Terminer",
    scope:
      "Cet accès donne uniquement accès aux services sélectionnés ci-dessus. Il ne donne pas accès au reste de la plateforme.",
    manage: "Gérer l'accès",
    replaceLink: "Nouvel accès",
    conflictTitle: "Un accès actif existe déjà",
    conflictText:
      "Une seule connexion active est autorisée par entreprise. Vous pouvez gérer l'accès actuel ou le remplacer définitivement.",
    conflictManage: "Gérer l'accès existant",
    conflictReplace: "Remplacer l'accès",
    conflictCancel: "Annuler",
    replacing: "Remplacement...",
    replaced: "Ancien accès révoqué. Configurez le nouvel accès.",
  },
  ar: {
    active: "نشط",
    expired: "منتهي",
    disabled: "معطّل",
    revoked: "ملغى",
    permissions: "الصلاحيات",
    expiry: "انتهاء الصلاحية",
    noExpiry: "دائم",
    lastAccess: "آخر دخول",
    never: "لم يتم بعد",
    createdOn: "تاريخ الإنشاء",
    byAdmin: "بواسطة: مدير النظام",
    status: "الحالة",
    edit: "تعديل الصلاحيات",
    revoke: "إلغاء الوصول",
    revokeConfirm: "هل تريد إلغاء وصول الشركة نهائياً؟ لن تتمكن الشركة من تسجيل الدخول بعد ذلك.",
    linkCreated: "تم إنشاء وصول الشركة بنجاح",
    linkCreatedHint: (name: string) =>
      `تم إرسال بريد إلكتروني إلى الشركة (${name}) يتضمن رابط الدخول والبريد وكلمة المرور.`,
    created: "تم إنشاء الوصول وإرسال البريد",
    updated: "تم تعديل الوصول",
    revokedToast: "تم إلغاء الوصول",
    error: "تعذر تعديل الوصول.",
    wizardCreate: "إنشاء وصول للشركة",
    wizardEdit: "تعديل الصلاحيات",
    wizardDescription:
      "اختر البيانات والخدمات التي تريد مشاركتها مع الشركة عبر وصول آمن ومحدود الصلاحيات.",
    choosePermissions: "اختر الصلاحيات المسموح بها",
    stepPermissions: "الصلاحيات",
    stepExpiry: "الانتهاء",
    stepSettings: "الإعدادات",
    stepReview: "مراجعة",
    stepCreate: "إنشاء الوصول",
    selectOne: "اختر صلاحية واحدة على الأقل.",
    expiryLabel: "تاريخ انتهاء الصلاحية",
    expiryHelp: "(اختياري - اتركه فارغاً ليكون الوصول دائماً)",
    expiryTitle: "تاريخ انتهاء الصلاحية (اختياري)",
    expiryStepHelp: "حدد تاريخاً نهائياً لهذا الوصول، أو اتركه فارغاً ليكون دائماً.",
    settingsTitle: "إعدادات الدخول",
    settingsHelp:
      "أدخلوا بريد الشركة فقط. سيتم إنشاء كلمة مرور وإرسالها تلقائياً عبر البريد الإلكتروني.",
    loginEmailLabel: "بريد الدخول",
    loginEmailHelp: "ستتلقى الشركة بريداً يتضمن رابط الدخول وهذا البريد وكلمة المرور.",
    passwordLabel: "كلمة المرور",
    passwordHelpCreate: "تُنشأ تلقائياً وتُرسل بالبريد.",
    passwordHelpEdit: "فعّلوا الخيار لإنشاء كلمة مرور جديدة وإرسالها بالبريد.",
    resendCredentials: "إنشاء كلمة مرور جديدة وإرسالها بالبريد",
    passwordRequired: "كلمة المرور مطلوبة (6 أحرف على الأقل).",
    emailRequired: "بريد الدخول مطلوب.",
    reviewTitle: "راجع الصلاحيات وتاريخ الانتهاء قبل التأكيد.",
    reviewLogin: "تسجيل الدخول",
    passwordSet: "محدّدة",
    passwordUnchanged: "بدون تغيير",
    passwordAutoEmail: "تُنشأ + تُرسل بالبريد",
    passwordWillResend: "ستُرسل كلمة مرور جديدة بالبريد",
    grantedPermissions: "الصلاحيات الممنوحة",
    cancel: "إلغاء",
    back: "رجوع",
    next: "التالي",
    confirmCreate: "إنشاء الوصول",
    confirmEdit: "حفظ",
    finish: "إنهاء",
    scope:
      "يمنح هذا الوصول فقط إلى الخدمات المحددة أعلاه. ولا يمنح صلاحية الدخول إلى بقية المنصة.",
    manage: "إدارة الوصول",
    replaceLink: "وصول جديد",
    conflictTitle: "يوجد وصول نشط بالفعل",
    conflictText:
      "يُسمح بوصول نشط واحد فقط لكل شركة. يمكنكم إدارة الوصول الحالي أو استبداله نهائياً.",
    conflictManage: "إدارة الوصول الحالي",
    conflictReplace: "استبدال الوصول",
    conflictCancel: "إلغاء",
    replacing: "جارٍ الاستبدال...",
    replaced: "تم إلغاء الوصول السابق. اضبطوا الوصول الجديد.",
  },
};

function dateLabel(value: string | null | undefined, locale: "ar" | "fr", fallback: string) {
  if (!value) return fallback;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-TN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

function optionGranted(permissions: CompanyPermission[], option: (typeof permissionOptions)[number]) {
  if (option.key === "view_employees") return permissions.includes("view_employees");
  return option.apiKeys.some((key) => permissions.includes(key));
}

function uiKeysFromApi(permissions: CompanyPermission[]): PermissionUiKey[] {
  return permissionOptions.filter((option) => optionGranted(permissions, option)).map((option) => option.key);
}

function apiKeysFromUi(keys: PermissionUiKey[]): CompanyAccessGrantPermission[] {
  return [...new Set(keys.flatMap((key) => permissionOptions.find((item) => item.key === key)?.apiKeys || []))];
}

function Stepper({
  steps,
  current,
  locale,
}: {
  steps: string[];
  current: number;
  locale: "ar" | "fr";
}) {
  return (
    <ol className="flex items-center gap-1 sm:gap-2" dir={locale === "ar" ? "rtl" : "ltr"}>
      {steps.map((label, index) => {
        const active = index === current;
        const done = index < current;
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
            <div className="flex min-w-0 flex-col items-center gap-1">
              <span
                className={cn(
                  "grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold sm:h-8 sm:w-8 sm:text-xs",
                  active || done ? "bg-petrol text-white" : "bg-surface-2 text-ink-soft",
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}
              </span>
              <span
                className={cn(
                  "max-w-[5.5rem] whitespace-normal text-center text-[10px] font-bold leading-tight sm:max-w-none sm:text-xs",
                  active ? "text-petrol" : "text-ink-soft",
                )}
              >
                {label}
              </span>
            </div>
            {index < steps.length - 1 ? (
              <span
                className={cn("mb-4 h-px flex-1", done ? "bg-petrol" : "bg-line")}
                aria-hidden="true"
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function PermissionToggleRow({
  option,
  locale,
  checked,
  onCheckedChange,
}: {
  option: (typeof permissionOptions)[number];
  locale: "ar" | "fr";
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const Icon = option.icon;
  const copy = option[locale];
  return (
    <div className="flex items-center gap-2 rounded-[8px] border border-line bg-surface px-2 py-1">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-teal/10 text-teal">
        <Icon className="h-3 w-3" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold leading-4 text-ink">{copy.title}</p>
        <p className="line-clamp-2 text-[10px] leading-3 text-ink-soft">{copy.description}</p>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="ms-auto scale-90 data-[state=checked]:bg-teal"
        aria-label={copy.title}
      />
    </div>
  );
}

export function CompanyAccessCard({
  workspaceId,
  companyName,
  locale,
  copy: cardCopy,
}: {
  workspaceId: string;
  companyName: string;
  locale: "ar" | "fr";
  copy: CardCopy;
}) {
  const c = text[locale];
  const queryClient = useQueryClient();
  const accessQuery = useQuery({
    queryKey: ["company-access", workspaceId],
    queryFn: () => api.companyAccess(workspaceId),
  });
  const access = accessQuery.data;
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [step, setStep] = useState(0);
  const [uiPermissions, setUiPermissions] = useState<PermissionUiKey[]>(
    permissionOptions.map((item) => item.key),
  );
  const [expiryDate, setExpiryDate] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [resendCredentials, setResendCredentials] = useState(false);
  const [createdAccess, setCreatedAccess] = useState<CompanyAccess | null>(null);
  const [conflictOpen, setConflictOpen] = useState(false);

  const steps = useMemo(
    () => [c.stepPermissions, c.stepExpiry, c.stepSettings, c.stepReview, c.stepCreate],
    [c.stepCreate, c.stepExpiry, c.stepPermissions, c.stepReview, c.stepSettings],
  );

  const displayAccess = createdAccess || access || null;

  const save = useMutation({
    mutationFn: async (body: CompanyAccessInput | Partial<CompanyAccessInput>) => {
      if (editing && access) {
        return {
          access: await api.updateCompanyAccess(workspaceId, access.id, body),
        };
      }
      return api.createCompanyAccess(workspaceId, body as CompanyAccessInput);
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["company-access", workspaceId] });
      if (!editing) {
        setCreatedAccess(result.access);
        setStep(4);
        toast.success(c.created);
        return;
      }
      setWizardOpen(false);
      setCreatedAccess(null);
      toast.success(c.updated);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "COMPANY_ACCESS_EXISTS") {
        setWizardOpen(false);
        setConflictOpen(true);
        return;
      }
      toast.error(translatePortalApiError(error, locale));
    },
  });

  const revoke = useMutation({
    mutationFn: (current: CompanyAccess) => api.revokeCompanyAccess(workspaceId, current.id),
    onSuccess: () => {
      setCreatedAccess(null);
      setWizardOpen(false);
      queryClient.invalidateQueries({ queryKey: ["company-access", workspaceId] });
      toast.success(c.revokedToast);
    },
    onError: (error) => toast.error(translatePortalApiError(error, locale)),
  });

  const replaceAccess = useMutation({
    mutationFn: async () => {
      if (!access || access.status !== "active") {
        throw new Error(c.error);
      }
      await api.revokeCompanyAccess(workspaceId, access.id);
    },
    onSuccess: async () => {
      setConflictOpen(false);
      setCreatedAccess(null);
      setWizardOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["company-access", workspaceId] });
      toast.success(c.replaced);
      openWizard(false);
    },
    onError: (error) => toast.error(translatePortalApiError(error, locale)),
  });

  function openWizard(isEditing: boolean, showSuccess = false) {
    setEditing(isEditing);
    const source = access;
    setUiPermissions(
      isEditing && source
        ? uiKeysFromApi(source.permissions)
        : permissionOptions.map((item) => item.key),
    );
    setExpiryDate(isEditing && source?.expiresAt ? source.expiresAt.slice(0, 10) : "");
    setLoginEmail(isEditing && source?.loginEmail ? source.loginEmail : "");
    setResendCredentials(false);
    if (showSuccess && source) {
      setCreatedAccess(source);
      setStep(4);
    } else {
      setCreatedAccess(null);
      setStep(0);
    }
    setWizardOpen(true);
  }

  function requestCreate() {
    if (access?.status === "active") {
      setConflictOpen(true);
      return;
    }
    openWizard(false);
  }

  function handleConflictManage() {
    setConflictOpen(false);
    openWizard(false, true);
  }

  function togglePermission(key: PermissionUiKey, enabled: boolean) {
    setUiPermissions((current) =>
      enabled ? [...new Set([...current, key])] : current.filter((item) => item !== key),
    );
  }

  function submit() {
    const permissions = apiKeysFromUi(uiPermissions);
    if (!permissions.length) {
      toast.error(c.selectOne);
      return;
    }
    const email = loginEmail.trim().toLowerCase();
    if (!email) {
      toast.error(c.emailRequired);
      setStep(2);
      return;
    }
    const expiresAt = expiryDate ? new Date(`${expiryDate}T23:59:59.999`).toISOString() : null;
    if (editing) {
      const body: Partial<CompanyAccessInput> = { permissions, expiresAt, loginEmail: email };
      if (resendCredentials) body.resendCredentials = true;
      save.mutate(body as CompanyAccessInput);
      return;
    }
    save.mutate({ permissions, expiresAt, loginEmail: email });
  }

  const isActive = access?.status === "active";
  const selectedOptions = permissionOptions.filter((option) => uiPermissions.includes(option.key));

  return (
    <>
      <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="font-display text-xl font-extrabold text-ink">{cardCopy.title}</h2>
            <span className="rounded-full bg-teal/10 px-2.5 py-1 text-xs font-bold text-teal">
              {isActive && access ? c[access.status] : cardCopy.new}
            </span>
          </div>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-teal/10 text-teal">
            <LockKeyhole className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-4 text-sm leading-7 text-ink-soft">{cardCopy.description}</p>

        {isActive && access ? (
          <div className="mt-4 space-y-1 text-xs text-ink-soft">
            <p>
              {c.permissions}: {access.permissions.length}
            </p>
            <p>
              {c.expiry}: {dateLabel(access.expiresAt, locale, c.noExpiry)}
            </p>
            <p>
              {c.lastAccess}: {dateLabel(access.lastLoginAt || access.lastAccessAt, locale, c.never)}
            </p>
            {access.loginEmail ? (
              <p dir="ltr">
                {c.loginEmailLabel}: {access.loginEmail}
              </p>
            ) : null}
          </div>
        ) : null}

        {!isActive ? (
          <button
            type="button"
            onClick={requestCreate}
            disabled={accessQuery.isLoading}
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white hover:bg-teal disabled:opacity-50"
          >
            <PencilLine className="h-4 w-4" aria-hidden="true" />
            {cardCopy.create}
          </button>
        ) : (
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => openWizard(false, true)}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white hover:bg-teal"
            >
              {c.manage}
            </button>
            <button
              type="button"
              onClick={() => setConflictOpen(true)}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[8px] border border-line px-4 text-sm font-bold text-ink hover:border-teal"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {c.replaceLink}
            </button>
          </div>
        )}

        <details className="mt-4 text-xs text-ink-soft">
          <summary className="flex cursor-pointer items-center justify-center gap-2 font-bold">
            <Info className="h-4 w-4" aria-hidden="true" />
            {cardCopy.learnMore}
          </summary>
          <p className="mt-2 leading-5">{c.scope}</p>
        </details>
      </section>

      <Dialog
        open={wizardOpen}
        onOpenChange={(open) => {
          setWizardOpen(open);
          if (!open && step !== 4) {
            setCreatedAccess(null);
          }
        }}
      >
        <DialogContent
          className={cn(
            "max-w-2xl gap-2.5 overflow-hidden border-line bg-surface p-4 sm:gap-3 sm:p-5",
            locale === "ar" && "[&>button]:left-4 [&>button]:right-auto",
          )}
          dir={locale === "ar" ? "rtl" : "ltr"}
        >
          {step < 4 ? (
            <>
              <DialogHeader className={cn("space-y-1", locale === "ar" ? "sm:text-right" : "sm:text-left")}>
                <DialogTitle className="font-display text-lg font-extrabold text-ink sm:text-xl">
                  {editing ? c.wizardEdit : c.wizardCreate}
                </DialogTitle>
                <DialogDescription className="text-xs leading-5 text-ink-soft sm:text-sm sm:leading-6">
                  {c.wizardDescription}
                </DialogDescription>
              </DialogHeader>

              <Stepper steps={steps} current={step} locale={locale} />

              {step === 0 ? (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-ink">{c.choosePermissions}</h3>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {permissionOptions.map((option) => (
                      <PermissionToggleRow
                        key={option.key}
                        option={option}
                        locale={locale}
                        checked={uiPermissions.includes(option.key)}
                        onCheckedChange={(checked) => togglePermission(option.key, checked)}
                      />
                    ))}
                  </div>
                  {!uiPermissions.length ? <p className="text-xs text-red-700">{c.selectOne}</p> : null}
                </div>
              ) : null}

              {step === 1 ? (
                <div className="space-y-2 rounded-[12px] border border-line bg-surface-2/30 p-3">
                  <h3 className="text-sm font-bold text-ink">{c.expiryTitle}</h3>
                  <p className="text-xs leading-5 text-ink-soft">{c.expiryStepHelp}</p>
                  <label htmlFor="company-access-expiry" className="block text-sm font-bold text-ink">
                    {c.expiryLabel}{" "}
                    <span className="font-normal text-ink-soft">{c.expiryHelp}</span>
                  </label>
                  <LocalizedDateInput
                    id="company-access-expiry"
                    locale={locale}
                    value={expiryDate}
                    min={new Date().toISOString().slice(0, 10)}
                    onChange={(event) => setExpiryDate(event.target.value)}
                    className="min-h-10 w-full rounded-[8px] border border-line bg-surface px-3 text-sm text-ink sm:max-w-[16rem]"
                  />
                </div>
              ) : null}

              {step === 2 ? (
                <div className="space-y-2 rounded-[12px] border border-line bg-surface-2/30 p-3">
                  <h3 className="text-sm font-bold text-ink">{c.settingsTitle}</h3>
                  <p className="text-xs leading-5 text-ink-soft">{c.settingsHelp}</p>
                  <label htmlFor="company-access-login-email" className="block text-sm font-bold text-ink">
                    {c.loginEmailLabel}
                  </label>
                  <input
                    id="company-access-login-email"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(event) => setLoginEmail(event.target.value)}
                    placeholder={locale === "fr" ? "entreprise@example.com" : "company@example.com"}
                    className="min-h-10 w-full rounded-[8px] border border-line bg-surface px-3 text-sm text-ink"
                    dir="ltr"
                  />
                  <p className="text-xs text-ink-soft">{c.loginEmailHelp}</p>
                  {editing ? (
                    <label className="flex items-start gap-2 text-sm text-ink">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={resendCredentials}
                        onChange={(event) => setResendCredentials(event.target.checked)}
                      />
                      <span>
                        <span className="font-bold">{c.resendCredentials}</span>
                        <span className="mt-0.5 block text-xs text-ink-soft">{c.passwordHelpEdit}</span>
                      </span>
                    </label>
                  ) : (
                    <p className="rounded-[8px] border border-teal/30 bg-teal/5 px-3 py-2 text-xs text-ink-soft">
                      {c.passwordHelpCreate}
                    </p>
                  )}
                </div>
              ) : null}

              {step === 3 ? (
                <div className="space-y-2.5">
                  <p className="text-sm text-ink">{c.reviewTitle}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedOptions.map((option) => {
                      const copy = option[locale];
                      return (
                        <span
                          key={option.key}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-bold text-ink"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          {copy.title}
                        </span>
                      );
                    })}
                  </div>
                  <p className="text-sm text-ink">
                    {c.expiry}: {expiryDate || c.noExpiry}
                  </p>
                  <p className="text-sm text-ink">
                    {c.reviewLogin}: {loginEmail.trim() || "—"} ·{" "}
                    {editing
                      ? resendCredentials
                        ? c.passwordWillResend
                        : c.passwordUnchanged
                      : c.passwordAutoEmail}
                  </p>
                  <div className="flex gap-2 rounded-[10px] border border-sky-200 bg-sky-50 px-3 py-2 text-xs leading-5 text-sky-900">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>{c.scope}</p>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => (step === 0 ? setWizardOpen(false) : setStep((current) => current - 1))}
                  disabled={save.isPending}
                  className="min-h-10 rounded-[8px] border border-line px-4 text-sm font-bold text-ink disabled:opacity-40"
                >
                  {step === 0 ? c.cancel : c.back}
                </button>
                {step < 3 ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (step === 2) {
                        if (!loginEmail.trim()) {
                          toast.error(c.emailRequired);
                          return;
                        }
                      }
                      setStep((current) => current + 1);
                    }}
                    disabled={step === 0 && !uiPermissions.length}
                    className="inline-flex min-h-10 items-center gap-2 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    {c.next}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={submit}
                    disabled={save.isPending || !uiPermissions.length}
                    className="min-h-10 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white disabled:opacity-40"
                  >
                    {editing ? c.confirmEdit : c.confirmCreate}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <DialogHeader className="items-center space-y-1 text-center sm:text-center">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 text-emerald-600">
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                </span>
                <DialogTitle className="font-display text-lg font-extrabold text-ink">
                  {c.linkCreated}
                </DialogTitle>
                <DialogDescription className="text-xs leading-5 text-ink-soft sm:text-sm">
                  {c.linkCreatedHint(companyName || "—")}
                </DialogDescription>
              </DialogHeader>

              {displayAccess ? (
                <div className="rounded-[10px] border border-line bg-surface-2/40 px-3 py-2 text-xs text-ink-soft">
                  <p>
                    <span className="font-bold text-ink">{c.status}:</span> {c[displayAccess.status]}
                    {" · "}
                    <span className="font-bold text-ink">{c.expiry}:</span>{" "}
                    {dateLabel(displayAccess.expiresAt, locale, c.noExpiry)}
                  </p>
                  {displayAccess.loginEmail ? (
                    <p className="mt-1" dir="ltr">
                      <span className="font-bold text-ink">{c.loginEmailLabel}:</span>{" "}
                      {displayAccess.loginEmail}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <h3 className="text-xs font-bold text-ink">{c.grantedPermissions}</h3>
                <div className="flex flex-wrap gap-1.5">
                  {(displayAccess
                    ? permissionOptions.filter((option) =>
                        optionGranted(displayAccess.permissions, option),
                      )
                    : selectedOptions
                  ).map((option) => {
                    const copy = option[locale];
                    return (
                      <span
                        key={option.key}
                        className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-bold text-ink"
                      >
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        {copy.title}
                      </span>
                    );
                  })}
                </div>
              </div>

              <p className="text-[11px] leading-4 text-ink-soft">{c.scope}</p>

              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={!displayAccess || revoke.isPending || replaceAccess.isPending}
                  onClick={() => {
                    if (displayAccess && window.confirm(c.revokeConfirm)) revoke.mutate(displayAccess);
                  }}
                  className="inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-[8px] border border-red-200 px-3 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {c.revoke}
                </button>
                <button
                  type="button"
                  onClick={() => openWizard(true)}
                  className="inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-[8px] border border-line px-3 text-sm font-bold text-ink hover:border-teal"
                >
                  <PencilLine className="h-4 w-4" aria-hidden="true" />
                  {c.edit}
                </button>
                <button
                  type="button"
                  onClick={() => setWizardOpen(false)}
                  className="inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-[8px] bg-petrol px-3 text-sm font-bold text-white hover:bg-teal"
                >
                  {c.finish}
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={conflictOpen} onOpenChange={setConflictOpen}>
        <DialogContent
          className={cn(
            "max-w-md gap-4 overflow-hidden border-line bg-surface p-5",
            locale === "ar" && "[&>button]:left-4 [&>button]:right-auto",
          )}
          dir={locale === "ar" ? "rtl" : "ltr"}
        >
          <DialogHeader className={cn(locale === "ar" ? "sm:text-right" : "sm:text-left")}>
            <DialogTitle className="font-display text-lg font-extrabold text-ink">
              {c.conflictTitle}
            </DialogTitle>
            <DialogDescription className="text-sm leading-6 text-ink-soft">
              {c.conflictText}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleConflictManage}
              disabled={replaceAccess.isPending}
              className="inline-flex min-h-11 items-center justify-center rounded-[8px] bg-petrol px-4 text-sm font-bold text-white hover:bg-teal disabled:opacity-50"
            >
              {c.conflictManage}
            </button>
            <button
              type="button"
              onClick={() => replaceAccess.mutate()}
              disabled={replaceAccess.isPending || !access || access.status !== "active"}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-red-200 px-4 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {replaceAccess.isPending ? c.replacing : c.conflictReplace}
            </button>
            <button
              type="button"
              onClick={() => setConflictOpen(false)}
              disabled={replaceAccess.isPending}
              className="inline-flex min-h-11 items-center justify-center rounded-[8px] border border-line px-4 text-sm font-bold text-ink disabled:opacity-50"
            >
              {c.conflictCancel}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
