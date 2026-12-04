import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LocalizedDateInput } from "@/components/ui/localized-date-input";
import type { CompanyPortalEmployeeDetail } from "@/lib/api";
import { formatPortalContractType, PORTAL_CONTRACT_TYPES } from "@/lib/portal-format";
import { cn, sanitizeDecimal, sanitizeDigits } from "@/lib/utils";

export type PortalEmployeeFormState = {
  firstName: string;
  lastName: string;
  employeeNumber: string;
  cin: string;
  birthDate: string;
  birthPlace: string;
  nationality: string;
  address: string;
  phone: string;
  email: string;
  position: string;
  category: string;
  department: string;
  workLocation: string;
  managerName: string;
  contractType: string;
  startDate: string;
  endDate: string;
  leaveReason: string;
  payUnit: "monthly" | "hourly" | "daily";
  baseSalary: string;
  allowancesTotal: string;
  advances: string;
  workDaysPerMonth: string;
  hoursPerMonth: string;
  weeklyHours: string;
  paymentMethod: string;
  bankName: string;
  rib: string;
  iban: string;
  cnssNumber: string;
  taxIdentifier: string;
  maritalStatus: "" | "single" | "married" | "divorced" | "widowed" | "family_head";
  isHeadOfFamily: boolean;
  childrenCount: string;
  dependentChildrenCount: string;
  studentChildrenCount: string;
  disabledChildrenCount: string;
  dependentParentsCount: string;
  disabledPerson: boolean;
  sectorRegime: string;
  collectiveAgreementTitle: string;
  wageTableId: string;
  classLabel: string;
  degree: string;
  seniorityYears: string;
  accidentRate: string;
  status: "active" | "suspended" | "left";
  notes: string;
};

export function emptyPortalEmployeeForm(): PortalEmployeeFormState {
  return {
    firstName: "",
    lastName: "",
    employeeNumber: "",
    cin: "",
    birthDate: "",
    birthPlace: "",
    nationality: "",
    address: "",
    phone: "",
    email: "",
    position: "",
    category: "",
    department: "",
    workLocation: "",
    managerName: "",
    contractType: "CDI",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    leaveReason: "",
    payUnit: "monthly",
    baseSalary: "",
    allowancesTotal: "",
    advances: "",
    workDaysPerMonth: "",
    hoursPerMonth: "",
    weeklyHours: "",
    paymentMethod: "",
    bankName: "",
    rib: "",
    iban: "",
    cnssNumber: "",
    taxIdentifier: "",
    maritalStatus: "",
    isHeadOfFamily: false,
    childrenCount: "0",
    dependentChildrenCount: "0",
    studentChildrenCount: "0",
    disabledChildrenCount: "0",
    dependentParentsCount: "0",
    disabledPerson: false,
    sectorRegime: "",
    collectiveAgreementTitle: "",
    wageTableId: "",
    classLabel: "",
    degree: "",
    seniorityYears: "",
    accidentRate: "",
    status: "active",
    notes: "",
  };
}

function numberOrNull(value: string) {
  return value.trim() ? Number(value) : null;
}

export function portalEmployeeFormToPayload(form: PortalEmployeeFormState) {
  return {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    employeeNumber: form.employeeNumber.trim() || null,
    cin: sanitizeDigits(String(form.cin ?? ""), 8),
    phone: form.phone.trim() || null,
    email: form.email.trim() || null,
    birthDate: form.birthDate || null,
    birthPlace: form.birthPlace.trim() || null,
    nationality: form.nationality.trim() || null,
    address: form.address.trim() || null,
    position: form.position.trim() || null,
    category: form.category.trim() || null,
    department: form.department.trim() || null,
    workLocation: form.workLocation.trim() || null,
    managerName: form.managerName.trim() || null,
    contractType: form.contractType.trim() || null,
    startDate: form.startDate || null,
    endDate: form.endDate || null,
    leaveReason: form.leaveReason.trim() || null,
    payUnit: form.payUnit,
    baseSalary: numberOrNull(form.baseSalary),
    allowancesTotal: numberOrNull(form.allowancesTotal),
    advances: numberOrNull(form.advances),
    workDaysPerMonth: numberOrNull(form.workDaysPerMonth),
    hoursPerMonth: numberOrNull(form.hoursPerMonth),
    weeklyHours: numberOrNull(form.weeklyHours),
    paymentMethod: form.paymentMethod.trim() || null,
    bankName: form.bankName.trim() || null,
    rib: form.rib.trim() || null,
    iban: form.iban.trim() || null,
    cnssNumber: form.cnssNumber.trim() || null,
    taxIdentifier: form.taxIdentifier.trim() || null,
    maritalStatus: form.maritalStatus || null,
    isHeadOfFamily: form.isHeadOfFamily,
    childrenCount: numberOrNull(form.childrenCount) ?? 0,
    dependentChildrenCount: numberOrNull(form.dependentChildrenCount) ?? 0,
    studentChildrenCount: numberOrNull(form.studentChildrenCount) ?? 0,
    disabledChildrenCount: numberOrNull(form.disabledChildrenCount) ?? 0,
    dependentParentsCount: numberOrNull(form.dependentParentsCount) ?? 0,
    disabledPerson: form.disabledPerson,
    sectorRegime: form.sectorRegime.trim() || null,
    collectiveAgreementTitle: form.collectiveAgreementTitle.trim() || null,
    wageTableId: form.wageTableId.trim() || null,
    classLabel: form.classLabel.trim() || null,
    degree: form.degree.trim() || null,
    seniorityYears: numberOrNull(form.seniorityYears),
    accidentRate: numberOrNull(form.accidentRate),
    status: form.status,
    notes: form.notes.trim() || null,
  };
}

function toInputDate(value: string | null | undefined) {
  if (!value) return "";
  return String(value).includes("T") ? String(value).slice(0, 10) : String(value).slice(0, 10);
}

export function portalEmployeeFormFromDetail(
  employee: CompanyPortalEmployeeDetail,
): PortalEmployeeFormState {
  const marital =
    employee.maritalStatus === "single" ||
    employee.maritalStatus === "married" ||
    employee.maritalStatus === "divorced" ||
    employee.maritalStatus === "widowed" ||
    employee.maritalStatus === "family_head"
      ? employee.maritalStatus
      : "";
  const status =
    employee.status === "suspended" || employee.status === "left" ? employee.status : "active";
  const payUnit =
    employee.payUnit === "hourly" || employee.payUnit === "daily" ? employee.payUnit : "monthly";

  return {
    firstName: employee.firstName || "",
    lastName: employee.lastName || "",
    employeeNumber: employee.employeeNumber || "",
    cin: sanitizeDigits(String(employee.cin ?? ""), 8),
    birthDate: toInputDate(employee.birthDate),
    birthPlace: employee.birthPlace || "",
    nationality: employee.nationality || "",
    address: employee.address || "",
    phone: sanitizeDigits(String(employee.phone ?? ""), 8),
    email: employee.email || "",
    position: employee.position || "",
    category: employee.category || "",
    department: employee.department || "",
    workLocation: employee.workLocation || "",
    managerName: employee.managerName || "",
    contractType: employee.contractType || "CDI",
    startDate: toInputDate(employee.startDate),
    endDate: toInputDate(employee.endDate),
    leaveReason: employee.leaveReason || "",
    payUnit,
    baseSalary: employee.baseSalary != null ? String(employee.baseSalary) : "",
    allowancesTotal: employee.allowancesTotal != null ? String(employee.allowancesTotal) : "",
    advances: employee.advances != null ? String(employee.advances) : "",
    workDaysPerMonth: employee.workDaysPerMonth != null ? String(employee.workDaysPerMonth) : "",
    hoursPerMonth: employee.hoursPerMonth != null ? String(employee.hoursPerMonth) : "",
    weeklyHours: employee.weeklyHours != null ? String(employee.weeklyHours) : "",
    paymentMethod: employee.paymentMethod || "",
    bankName: employee.bankName || "",
    rib: employee.rib || "",
    iban: employee.iban || "",
    cnssNumber: employee.cnssNumber || "",
    taxIdentifier: employee.taxIdentifier || "",
    maritalStatus: marital,
    isHeadOfFamily: Boolean(employee.isHeadOfFamily),
    childrenCount: sanitizeDigits(String(employee.childrenCount ?? 0), 2),
    dependentChildrenCount: sanitizeDigits(String(employee.dependentChildrenCount ?? 0), 2),
    studentChildrenCount: sanitizeDigits(String(employee.studentChildrenCount ?? 0), 2),
    disabledChildrenCount: sanitizeDigits(String(employee.disabledChildrenCount ?? 0), 2),
    dependentParentsCount: sanitizeDigits(String(employee.dependentParentsCount ?? 0), 1),
    disabledPerson: Boolean(employee.disabledPerson),
    sectorRegime: employee.sectorRegime || "",
    collectiveAgreementTitle: employee.collectiveAgreementTitle || "",
    wageTableId: employee.wageTableId || "",
    classLabel: employee.classLabel || "",
    degree: employee.degree || "",
    seniorityYears: employee.seniorityYears != null ? String(employee.seniorityYears) : "",
    accidentRate: employee.accidentRate != null ? String(employee.accidentRate) : "",
    status,
    notes: employee.notes || "",
  };
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: "ar" | "fr";
  pending?: boolean;
  mode?: "create" | "edit";
  initial?: PortalEmployeeFormState | null;
  onSubmit: (payload: ReturnType<typeof portalEmployeeFormToPayload>) => void;
};

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs outline-none focus:border-teal";

function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("text-xs", className)}>
      <span className="mb-0.5 block text-[11px] font-bold text-ink-soft">{label}</span>
      {children}
      {hint ? <span className="mt-0.5 block text-[10px] text-slate-500">{hint}</span> : null}
    </label>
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
    <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 accent-teal"
      />
      {label}
    </label>
  );
}

export function PortalEmployeeFormDialog({
  open,
  onOpenChange,
  locale,
  pending = false,
  mode = "create",
  initial = null,
  onSubmit,
}: Props) {
  const fr = locale === "fr";
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(emptyPortalEmployeeForm);
  const isEdit = mode === "edit";

  const steps = fr
    ? [
        "Informations personnelles",
        "Informations professionnelles",
        "Salaire et paiements",
        "IRPP & bulletin (art. 40 / 143)",
        "Convention et grille",
        "Notes administratives",
      ]
    : [
        "المعلومات الشخصية",
        "المعلومات المهنية",
        "الأجر والحسابات",
        "الضريبة والخصم العائلي (فصل 40)",
        "الاتفاقية وجدول الأجور",
        "ملاحظات إدارية",
      ];

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setForm(initial ? { ...initial } : emptyPortalEmployeeForm());
    // Reset only when the dialog opens so typing is not wiped by a new `initial` object.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [open]);

  function setField<K extends keyof PortalEmployeeFormState>(
    key: K,
    value: PortalEmployeeFormState[K],
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function canAdvance(current: number) {
    if (current !== 0) return true;
    return (
      form.firstName.trim().length > 0 &&
      form.lastName.trim().length > 0 &&
      form.cin.trim().length > 0
    );
  }

  function validateAndSubmit() {
    if (!form.firstName.trim() || !form.lastName.trim()) {
      toast.error(fr ? "Nom et prénom requis." : "الاسم واللقب مطلوبان.");
      setStep(0);
      return;
    }
    if (!form.cin.trim() || !/^\d{1,8}$/.test(form.cin.trim())) {
      toast.error(
        fr ? "CIN : chiffres uniquement (8 max)." : "بطاقة التعريف: أرقام فقط (8 كحد أقصى).",
      );
      setStep(0);
      return;
    }
    if (form.phone.trim() && !/^\d{1,8}$/.test(form.phone.trim())) {
      toast.error(
        fr
          ? "Téléphone : chiffres uniquement (8 max)."
          : "الهاتف: أرقام فقط (8 كحد أقصى).",
      );
      setStep(0);
      return;
    }
    if (!form.position.trim() || !form.category.trim() || !form.contractType.trim()) {
      toast.error(
        fr
          ? "Poste, catégorie et type de contrat requis."
          : "المنصب والصنف ونوع العقد مطلوبة.",
      );
      setStep(1);
      return;
    }
    if (!form.startDate) {
      toast.error(fr ? "Date d'entrée requise." : "تاريخ الانضمام مطلوب.");
      setStep(1);
      return;
    }
    if (!form.baseSalary.trim() || Number(form.baseSalary) < 0) {
      toast.error(fr ? "Salaire de base requis." : "الأجر الأساسي مطلوب.");
      setStep(2);
      return;
    }
    if (!form.cnssNumber.trim()) {
      toast.error(
        fr
          ? "N° CNSS requis pour le bulletin de paie (art. 143)."
          : "رقم CNSS مطلوب لورقة الخلاص (فصل 143).",
      );
      setStep(3);
      return;
    }
    onSubmit(portalEmployeeFormToPayload(form));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(92dvh,900px)] gap-2 overflow-y-auto overflow-x-hidden rounded-[18px] border-line p-4 sm:max-w-3xl">
        <DialogHeader className="space-y-0.5 pe-6">
          <DialogTitle className="font-display text-lg font-extrabold">
            {isEdit
              ? fr
                ? "Modifier l'employé"
                : "تعديل الموظف"
              : fr
                ? "Ajouter un employé"
                : "إضافة موظف"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {isEdit
              ? fr
                ? "Mettez à jour toutes les informations de l'employé."
                : "حدّثوا جميع معلومات الموظف."
              : fr
                ? "Mêmes informations que dans l'espace comptable, en plusieurs étapes."
                : "نفس معلومات مساحة المحاسب، على عدة خطوات."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-extrabold text-petrol">
            <span className="me-2 text-[11px] font-semibold text-slate-500">
              {fr
                ? `Étape ${step + 1}/${steps.length}`
                : `${step + 1}/${steps.length}`}
            </span>
            {steps[step]}
          </p>
          <div className="flex flex-wrap gap-1">
            {steps.map((title, index) => (
              <button
                key={title}
                type="button"
                onClick={() => {
                  if (index <= step || canAdvance(step)) setStep(index);
                }}
                className={cn(
                  "grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold",
                  index === step
                    ? "bg-petrol text-white"
                    : index < step
                      ? "bg-teal/15 text-teal"
                      : "border border-line bg-white text-slate-400",
                )}
                aria-label={title}
              >
                {index + 1}
              </button>
            ))}
          </div>
        </div>

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (step < steps.length - 1) {
              if (!canAdvance(step)) {
                toast.error(
                  fr
                    ? "Complétez prénom, nom et CIN pour continuer."
                    : "أكملوا الاسم واللقب ورقم بطاقة التعريف للمتابعة.",
                );
                return;
              }
              setStep((s) => s + 1);
              return;
            }
            validateAndSubmit();
          }}
        >
          <div className={cn("grid gap-2 sm:grid-cols-2 lg:grid-cols-3", step === 0 ? undefined : "hidden")}>
            <Field label={fr ? "Prénom *" : "الاسم *"}>
              <input
                required={step === 0}
                value={form.firstName}
                onChange={(e) => setField("firstName", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Nom *" : "اللقب *"}>
              <input
                required={step === 0}
                value={form.lastName}
                onChange={(e) => setField("lastName", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Matricule" : "الرقم الوظيفي"}>
              <input
                value={form.employeeNumber}
                onChange={(e) => setField("employeeNumber", e.target.value)}
                className={inputClass}
                dir="ltr"
                placeholder={fr ? "N° interne bulletin" : "الرقم الداخلي بورقة الخلاص"}
              />
            </Field>
            <Field label={fr ? "N° CIN *" : "رقم بطاقة التعريف *"}>
              <input
                required={step === 0}
                inputMode="numeric"
                maxLength={8}
                value={form.cin}
                onChange={(e) => setField("cin", sanitizeDigits(e.target.value, 8))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "Date de naissance" : "تاريخ الولادة"}>
              <LocalizedDateInput
                locale={locale}
                value={form.birthDate}
                onChange={(e) => setField("birthDate", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Lieu de naissance" : "مكان الولادة"}>
              <input
                value={form.birthPlace}
                onChange={(e) => setField("birthPlace", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Nationalité" : "الجنسية"}>
              <input
                value={form.nationality}
                onChange={(e) => setField("nationality", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Téléphone" : "الهاتف"}>
              <input
                inputMode="numeric"
                maxLength={8}
                value={form.phone}
                onChange={(e) => setField("phone", sanitizeDigits(e.target.value, 8))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "E-mail" : "البريد الإلكتروني"}>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setField("email", e.target.value)}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "Adresse" : "العنوان"} className="sm:col-span-2 lg:col-span-3">
              <input
                value={form.address}
                onChange={(e) => setField("address", e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className={cn("grid gap-2 sm:grid-cols-2 lg:grid-cols-3", step === 1 ? undefined : "hidden")}>
            <Field label={fr ? "Poste *" : "المنصب *"}>
              <input
                required={step === 1}
                value={form.position}
                onChange={(e) => setField("position", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Catégorie *" : "الصنف *"}>
              <input
                required={step === 1}
                value={form.category}
                onChange={(e) => setField("category", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Département" : "القسم"}>
              <input
                value={form.department}
                onChange={(e) => setField("department", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Lieu de travail" : "مكان العمل"}>
              <input
                value={form.workLocation}
                onChange={(e) => setField("workLocation", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Responsable" : "المسؤول المباشر"}>
              <input
                value={form.managerName}
                onChange={(e) => setField("managerName", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Type de contrat *" : "نوع العقد *"}>
              <select
                required={step === 1}
                value={form.contractType}
                onChange={(e) => setField("contractType", e.target.value)}
                className={inputClass}
              >
                {PORTAL_CONTRACT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {formatPortalContractType(type, locale)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={fr ? "Date d'entrée *" : "تاريخ المباشرة *"}>
              <LocalizedDateInput
                locale={locale}
                required={step === 1}
                value={form.startDate}
                onChange={(e) => setField("startDate", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Date de fin" : "تاريخ نهاية العقد"}>
              <LocalizedDateInput
                locale={locale}
                value={form.endDate}
                onChange={(e) => setField("endDate", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Statut" : "الحالة"}>
              <select
                value={form.status}
                onChange={(e) =>
                  setField("status", e.target.value as PortalEmployeeFormState["status"])
                }
                className={inputClass}
              >
                <option value="active">{fr ? "Actif" : "نشط"}</option>
                <option value="suspended">{fr ? "Suspendu" : "معلق"}</option>
                <option value="left">{fr ? "Parti" : "مغادر"}</option>
              </select>
            </Field>
            <Field label={fr ? "Motif de départ" : "سبب المغادرة"} className="sm:col-span-2 lg:col-span-3">
              <input
                value={form.leaveReason}
                onChange={(e) => setField("leaveReason", e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className={cn("grid gap-2 sm:grid-cols-2 lg:grid-cols-3", step === 2 ? undefined : "hidden")}>
            <Field label={fr ? "Type de paie" : "نوع الأجر"}>
              <select
                value={form.payUnit}
                onChange={(e) =>
                  setField("payUnit", e.target.value as PortalEmployeeFormState["payUnit"])
                }
                className={inputClass}
              >
                <option value="monthly">{fr ? "Mensuel" : "شهري"}</option>
                <option value="hourly">{fr ? "Horaire" : "بالساعة"}</option>
                <option value="daily">{fr ? "Journalier" : "يومي"}</option>
              </select>
            </Field>
            <Field label={fr ? "Salaire de base (DT) *" : "الأجر الأساسي (د.ت) *"}>
              <input
                required={step === 2}
                inputMode="decimal"
                value={form.baseSalary}
                onChange={(e) => setField("baseSalary", sanitizeDecimal(e.target.value, 3))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field
              label={fr ? "Total indemnités (indicatif)" : "مجموع المنح (إرشادي)"}
              hint={
                fr
                  ? "Les primes du mois se saisissent dans l’onglet Primes."
                  : "تُسجَّل منح الشهر من تبويب المنح."
              }
            >
              <input
                inputMode="decimal"
                value={form.allowancesTotal}
                onChange={(e) => setField("allowancesTotal", sanitizeDecimal(e.target.value, 3))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field
              label={fr ? "Avances / prêts (indicatif)" : "تسبقات / قروض (إرشادي)"}
              hint={
                fr
                  ? "Les échéances du mois viennent de l’onglet Avances."
                  : "أقساط الشهر تأتي من تبويب التسبيقات."
              }
            >
              <input
                inputMode="decimal"
                value={form.advances}
                onChange={(e) => setField("advances", sanitizeDecimal(e.target.value, 3))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "Jours / mois" : "أيام العمل في الشهر"}>
              <input
                inputMode="decimal"
                value={form.workDaysPerMonth}
                onChange={(e) => setField("workDaysPerMonth", sanitizeDecimal(e.target.value, 1))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "Heures / mois" : "ساعات العمل في الشهر"}>
              <input
                inputMode="decimal"
                value={form.hoursPerMonth}
                onChange={(e) => setField("hoursPerMonth", sanitizeDecimal(e.target.value, 1))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "Heures / semaine" : "ساعات العمل الأسبوعية"}>
              <input
                inputMode="decimal"
                value={form.weeklyHours}
                onChange={(e) => setField("weeklyHours", sanitizeDecimal(e.target.value, 1))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "Mode de paiement" : "طريقة الدفع"}>
              <select
                value={form.paymentMethod}
                onChange={(e) => setField("paymentMethod", e.target.value)}
                className={inputClass}
              >
                <option value="">{fr ? "Choisir…" : "اختيار..."}</option>
                <option value="bank_transfer">{fr ? "Virement" : "تحويل بنكي"}</option>
                <option value="cash">{fr ? "Espèces" : "نقداً"}</option>
                <option value="cheque">{fr ? "Chèque" : "شيك"}</option>
              </select>
            </Field>
            <Field label={fr ? "Banque" : "البنك"}>
              <input
                value={form.bankName}
                onChange={(e) => setField("bankName", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="RIB">
              <input
                value={form.rib}
                onChange={(e) => setField("rib", e.target.value)}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label="IBAN">
              <input
                value={form.iban}
                onChange={(e) => setField("iban", e.target.value)}
                className={inputClass}
                dir="ltr"
              />
            </Field>
          </div>

          <div className={cn("grid gap-2 sm:grid-cols-2 lg:grid-cols-3", step === 3 ? undefined : "hidden")}>
            <p className="sm:col-span-2 lg:col-span-3 text-xs leading-relaxed text-slate-600">
              {fr
                ? "Données pour le bulletin (art. 143) et les déductions IRPP (art. 40 CIRPPIS). Le statut « marié » ne suffit pas : cochez Chef de famille si applicable."
                : "بيانات ورقة الخلاص (فصل 143) والخصم من الضريبة (فصل 40). صفة « متزوج » لا تكفي: فعّلوا رب عائلة عند الاقتضاء."}
            </p>
            <Field label={fr ? "N° CNSS *" : "رقم CNSS *"}>
              <input
                required={step === 3}
                value={form.cnssNumber}
                onChange={(e) => setField("cnssNumber", e.target.value)}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "Identifiant fiscal" : "المعرف الجبائي"}>
              <input
                value={form.taxIdentifier}
                onChange={(e) => setField("taxIdentifier", e.target.value)}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "Situation familiale" : "الحالة العائلية"}>
              <select
                value={form.maritalStatus}
                onChange={(e) =>
                  setField(
                    "maritalStatus",
                    e.target.value as PortalEmployeeFormState["maritalStatus"],
                  )
                }
                className={inputClass}
              >
                <option value="">{fr ? "Choisir…" : "اختيار..."}</option>
                <option value="single">{fr ? "Célibataire" : "أعزب"}</option>
                <option value="married">{fr ? "Marié(e)" : "متزوج"}</option>
                <option value="divorced">{fr ? "Divorcé(e)" : "مطلق"}</option>
                <option value="widowed">{fr ? "Veuf(ve)" : "أرمل"}</option>
                <option value="family_head">{fr ? "Chef de famille" : "رب عائلة"}</option>
              </select>
            </Field>
            <Field label={fr ? "Enfants (total)" : "عدد الأطفال"}>
              <input
                inputMode="numeric"
                value={form.childrenCount}
                onChange={(e) => setField("childrenCount", sanitizeDigits(e.target.value, 2))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field
              label={fr ? "Enfants à charge < 20 ans" : "أطفال في الكفالة < 20 سنة"}
              hint={fr ? "100 DT / an, max 4 (IRPP)" : "100 د/سنة، أقصى 4"}
            >
              <input
                inputMode="numeric"
                value={form.dependentChildrenCount}
                onChange={(e) =>
                  setField("dependentChildrenCount", sanitizeDigits(e.target.value, 2))
                }
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field
              label={fr ? "Étudiants sans bourse < 25 ans" : "طلبة دون منحة < 25 سنة"}
              hint={fr ? "1 000 DT / an chacun" : "1 000 د/سنة لكل طفل"}
            >
              <input
                inputMode="numeric"
                value={form.studentChildrenCount}
                onChange={(e) =>
                  setField("studentChildrenCount", sanitizeDigits(e.target.value, 2))
                }
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field
              label={fr ? "Enfants infirmes" : "أطفال ذوو إعاقة"}
              hint={fr ? "2 000 DT / an chacun" : "2 000 د/سنة لكل طفل"}
            >
              <input
                inputMode="numeric"
                value={form.disabledChildrenCount}
                onChange={(e) =>
                  setField("disabledChildrenCount", sanitizeDigits(e.target.value, 2))
                }
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field
              label={fr ? "Parents à charge" : "أولياء في الكفالة"}
              hint={fr ? "0–2 ; max 450 DT / parent" : "0–2 ؛ أقصى 450 د لكل ولي"}
            >
              <input
                inputMode="numeric"
                maxLength={1}
                value={form.dependentParentsCount}
                onChange={(e) =>
                  setField("dependentParentsCount", sanitizeDigits(e.target.value, 1))
                }
                className={inputClass}
                dir="ltr"
              />
            </Field>
            <Field label={fr ? "Taux accidents" : "نسبة حوادث الشغل"}>
              <input
                inputMode="decimal"
                value={form.accidentRate}
                onChange={(e) => setField("accidentRate", sanitizeDecimal(e.target.value, 3))}
                className={inputClass}
                dir="ltr"
                placeholder="0.021"
              />
            </Field>
            <CheckField
              label={
                fr
                  ? "Chef de famille (art. 5) — 300 DT/an"
                  : "رب عائلة (فصل 5) — 300 د/سنة"
              }
              checked={form.isHeadOfFamily}
              onChange={(checked) => setField("isHeadOfFamily", checked)}
            />
            <CheckField
              label={fr ? "Salarié en situation de handicap" : "الموظف ذو إعاقة"}
              checked={form.disabledPerson}
              onChange={(checked) => setField("disabledPerson", checked)}
            />
          </div>

          <div className={cn("grid gap-2 sm:grid-cols-2 lg:grid-cols-3", step === 4 ? undefined : "hidden")}>
            <Field label={fr ? "Régime sectoriel" : "النظام القطاعي"}>
              <select
                value={form.sectorRegime}
                onChange={(e) => setField("sectorRegime", e.target.value)}
                className={inputClass}
              >
                <option value="">{fr ? "Choisir…" : "اختيار..."}</option>
                <option value="non_agricultural">
                  {fr ? "Non agricole" : "غير فلاحي"}
                </option>
                <option value="agricultural">{fr ? "Agricole" : "فلاحي"}</option>
                <option value="other">{fr ? "Autre" : "أخرى"}</option>
              </select>
            </Field>
            <Field label={fr ? "Convention collective" : "الاتفاقية الجماعية"}>
              <input
                value={form.collectiveAgreementTitle}
                onChange={(e) => setField("collectiveAgreementTitle", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "ID grille salariale" : "معرّف جدول الأجور"}>
              <input
                value={form.wageTableId}
                onChange={(e) => setField("wageTableId", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Classe" : "الصنف في الجدول"}>
              <input
                value={form.classLabel}
                onChange={(e) => setField("classLabel", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Échelon" : "الدرجة"}>
              <input
                value={form.degree}
                onChange={(e) => setField("degree", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={fr ? "Ancienneté (années)" : "الأقدمية (سنوات)"}>
              <input
                inputMode="decimal"
                value={form.seniorityYears}
                onChange={(e) => setField("seniorityYears", sanitizeDecimal(e.target.value, 1))}
                className={inputClass}
                dir="ltr"
              />
            </Field>
          </div>

          <div className={cn("grid gap-2", step === 5 ? undefined : "hidden")}>
            <Field label={fr ? "Notes" : "ملاحظات"}>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setField("notes", e.target.value)}
                className={cn(inputClass, "h-auto min-h-[4.5rem] py-2")}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold disabled:opacity-40"
            >
              {fr ? "Précédent" : "السابق"}
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold"
              >
                {fr ? "Annuler" : "إلغاء"}
              </button>
              <button
                type="submit"
                disabled={pending}
                className="rounded-lg bg-petrol px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
              >
                {step < steps.length - 1
                  ? fr
                    ? "Suivant"
                    : "التالي"
                  : pending
                    ? fr
                      ? "Enregistrement…"
                      : "جار الحفظ…"
                    : fr
                      ? isEdit
                        ? "Enregistrer"
                        : "Enregistrer"
                      : isEdit
                        ? "حفظ"
                        : "حفظ"}
              </button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
