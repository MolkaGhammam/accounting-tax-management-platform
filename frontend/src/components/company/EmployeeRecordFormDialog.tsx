import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/lib/api";
import {
  BONUS_TYPE_KEYS,
  BONUS_TYPE_META,
  estimateOvertimeAmount,
  isOvertimePayrollType,
  OVERTIME_PREMIUM,
} from "@/components/company/EmployeeBonusesPanel";
import { FileDropZone } from "@/components/company/portal-ui";
import { LocalizedDateInput } from "@/components/ui/localized-date-input";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { formatPortalSalary } from "@/lib/portal-format";
import { sanitizeDecimal, sanitizeDigits } from "@/lib/utils";

export type RecordFormKind = "absence" | "advance" | "bonus";

export type RecordEditSeed = {
  id: string;
  date?: string;
  notes?: string | null;
  startDate?: string;
  endDate?: string;
  absenceType?: string;
  justified?: boolean;
  amount?: number;
  quantity?: number | null;
  installments?: number;
  advanceKind?: "advance" | "loan";
  payrollType?: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: RecordFormKind;
  employeeId: string;
  token: string;
  locale: "ar" | "fr";
  editing?: RecordEditSeed | null;
  /** YYYY-MM-DD start dates already used by other absences for this employee. */
  existingAbsenceStartDates?: string[];
  /** Used to estimate overtime amount from hours. */
  baseSalary?: number | null;
  workDaysPerMonth?: number | null;
  hoursPerDay?: number | null;
};

async function fileToBase64(file: File) {
  const buffer = await file.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

const titles: Record<RecordFormKind, { fr: string; ar: string }> = {
  absence: { fr: "Ajouter une absence", ar: "إضافة غياب" },
  advance: { fr: "Ajouter une avance / un prêt", ar: "إضافة سلفة / قرض جديد" },
  bonus: { fr: "Ajouter une prime", ar: "إضافة منحة جديدة" },
};

const editTitles: Record<RecordFormKind, { fr: string; ar: string }> = {
  absence: { fr: "Modifier l'absence", ar: "تعديل الغياب" },
  advance: { fr: "Modifier l'avance / le prêt", ar: "تعديل السلفة / القرض" },
  bonus: { fr: "Modifier la prime", ar: "تعديل المنحة" },
};

export function EmployeeRecordFormDialog({
  open,
  onOpenChange,
  kind,
  employeeId,
  token,
  locale,
  editing = null,
  existingAbsenceStartDates = [],
  baseSalary = null,
  workDaysPerMonth = null,
  hoursPerDay = null,
}: Props) {
  const fr = locale === "fr";
  const qc = useQueryClient();
  const isEditing = Boolean(editing?.id);
  const today = () => new Date().toISOString().slice(0, 10);

  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [absenceType, setAbsenceType] = useState("sick");
  const [justified, setJustified] = useState(true);
  const [amount, setAmount] = useState("");
  const [quantity, setQuantity] = useState("");
  const [installments, setInstallments] = useState("1");
  const [advanceKind, setAdvanceKind] = useState<"advance" | "loan">("advance");
  const [payrollType, setPayrollType] = useState("transport");
  const [justificationFile, setJustificationFile] = useState<File | null>(null);

  const overtimeMode = kind === "bonus" && isOvertimePayrollType(payrollType);
  const overtimeEstimate =
    overtimeMode && quantity
      ? estimateOvertimeAmount(
          Number(quantity),
          Number(baseSalary) || 0,
          OVERTIME_PREMIUM[payrollType] ?? 0.25,
          Number(workDaysPerMonth) || 22,
          Number(hoursPerDay) || 8,
        )
      : 0;

  function reset() {
    setDate(today());
    setNotes("");
    setStartDate(today());
    setEndDate(today());
    setAbsenceType("sick");
    setJustified(true);
    setAmount("");
    setQuantity("");
    setInstallments("1");
    setAdvanceKind("advance");
    setPayrollType("transport");
    setJustificationFile(null);
  }

  useEffect(() => {
    if (!open) return;
    if (!editing) {
      reset();
      return;
    }
    setDate(editing.date || today());
    setNotes(editing.notes || "");
    setStartDate(editing.startDate || today());
    setEndDate(editing.endDate || today());
    setAbsenceType(editing.absenceType || "sick");
    setJustified(editing.justified ?? true);
    setAmount(editing.amount != null ? String(editing.amount) : "");
    setQuantity(editing.quantity != null ? String(editing.quantity) : "");
    setInstallments(String(editing.installments ?? 1));
    setAdvanceKind(editing.advanceKind || "advance");
    setPayrollType(editing.payrollType || "transport");
    setJustificationFile(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id, kind]);

  const save = useMutation({
    mutationFn: async () => {
      if (kind === "absence") {
        const body: Parameters<typeof api.createCompanyPortalAbsence>[1] = {
          employeeId,
          startDate,
          endDate,
          absenceType,
          justified,
          reason: notes || null,
        };
        if (justificationFile) {
          if (justificationFile.size > 10 * 1024 * 1024) {
            throw new Error(fr ? "Fichier trop volumineux (10 Mo max)" : "الملف كبير جداً");
          }
          body.fileName = justificationFile.name;
          body.fileMime = justificationFile.type || "application/octet-stream";
          body.fileDataBase64 = await fileToBase64(justificationFile);
          if (!justified) body.justified = true;
        }
        if (isEditing && editing) {
          const { employeeId: _omit, ...patch } = body;
          return api.updateCompanyPortalAbsence(token, editing.id, patch);
        }
        return api.createCompanyPortalAbsence(token, body);
      }
      if (kind === "advance") {
        const amt = Number(amount);
        const inst = Number(installments) || 1;
        const body = {
          kind: advanceKind,
          amount: amt,
          date,
          installments: inst,
          monthlyInstallment: inst > 0 ? Math.round((amt / inst) * 1000) / 1000 : amt,
          reason: notes || null,
        };
        if (isEditing && editing) {
          return api.updateCompanyPortalAdvance(token, editing.id, body);
        }
        return api.createCompanyPortalAdvance(token, { employeeId, ...body });
      }
      if (kind === "bonus") {
        const hours = overtimeMode ? Number(quantity) || 0 : null;
        const computedAmount =
          overtimeMode && hours != null && hours > 0
            ? overtimeEstimate > 0
              ? overtimeEstimate
              : Number(amount) || 0
            : Number(amount);
        const body = {
          type: payrollType || "prime",
          amount: computedAmount,
          quantity: hours,
          date,
          description: notes || null,
        };
        if (isEditing && editing) {
          return api.updateCompanyPortalPayrollVariable(token, editing.id, body);
        }
        return api.createCompanyPortalPayrollVariable(token, { employeeId, ...body });
      }
      throw new Error(fr ? "Type d'enregistrement inconnu." : "نوع السجل غير معروف.");
    },
    onSuccess: () => {
      toast.success(
        isEditing
          ? fr
            ? "Enregistrement modifié"
            : "تم تعديل السجل"
          : fr
            ? "Enregistrement ajouté"
            : "تم إضافة السجل",
      );
      reset();
      onOpenChange(false);
      qc.invalidateQueries({ queryKey: ["portal-employee", token, employeeId] });
      qc.invalidateQueries({ queryKey: ["portal-payroll", token, employeeId] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  const heading = isEditing ? editTitles[kind] : titles[kind];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[18px] border-line sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-extrabold">
            {fr ? heading.fr : heading.ar}
          </DialogTitle>
          <DialogDescription className="text-ink-soft">
            {isEditing
              ? fr
                ? "Les modifications seront enregistrées immédiatement."
                : "سيتم حفظ التعديلات مباشرة."
              : fr
                ? "Les données seront envoyées pour revue par votre comptable."
                : "ستُرسل البيانات لمراجعة محاسبكم."}
          </DialogDescription>
        </DialogHeader>

        <form
          className="mt-2 grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              kind === "absence" &&
              existingAbsenceStartDates.includes(startDate.slice(0, 10))
            ) {
              toast.error(
                fr
                  ? "Une absence existe déjà pour cette date."
                  : "يوجد غياب مسجل في هذا التاريخ.",
              );
              return;
            }
            save.mutate();
          }}
        >
          {kind === "absence" ? (
            <>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Début" : "من"}
                </span>
                <LocalizedDateInput
                  locale={locale}
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Fin" : "إلى"}
                </span>
                <LocalizedDateInput
                  locale={locale}
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Type" : "النوع"}
                </span>
                <select
                  value={absenceType}
                  onChange={(e) => setAbsenceType(e.target.value)}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                >
                  <option value="sick">{fr ? "Maladie" : "مرض"}</option>
                  <option value="authorized">{fr ? "Autorisée" : "مبرّر"}</option>
                  <option value="unjustified">{fr ? "Non justifiée" : "غير مبرّر"}</option>
                  <option value="other">{fr ? "Autre" : "أخرى"}</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm pt-6">
                <input
                  type="checkbox"
                  checked={justified}
                  onChange={(e) => setJustified(e.target.checked)}
                />
                {fr ? "Marquer comme justifiée" : "تعيين كمبرّرة"}
              </label>
              <FileDropZone
                file={justificationFile}
                onFile={(next) => {
                  setJustificationFile(next);
                  if (next) setJustified(true);
                }}
                locale={locale}
                label={
                  fr
                    ? "Joindre un justificatif (fichier, optionnel)"
                    : "إرفاق مبرر (ملف، اختياري)"
                }
              />
              <span className="sm:col-span-2 text-[11px] text-ink-soft">
                {fr
                  ? "La case « justifiée » n'est pas un document. Pour voir un fichier dans la colonne Documents, joignez un PDF/JPG/PNG ici (10 Mo max)."
                  : "خانة « مبرّرة » ليست ملفاً. لظهور مستند في عمود الوثائق، أرفق PDF/JPG/PNG هنا (10 ميغابايت كحد أقصى)."}
              </span>
            </>
          ) : null}

          {kind === "advance" ? (
            <>
              <label className="text-sm sm:col-span-2">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Type d'opération" : "نوع العملية"}
                </span>
                <select
                  value={advanceKind}
                  onChange={(e) => setAdvanceKind(e.target.value as "advance" | "loan")}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                >
                  <option value="advance">{fr ? "Avance" : "سلفة"}</option>
                  <option value="loan">{fr ? "Prêt" : "قرض"}</option>
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Montant (DT)" : "المبلغ (د.ت)"}
                </span>
                <input
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(sanitizeDecimal(e.target.value, 3))}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                  dir="ltr"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Date de début" : "تاريخ البداية"}
                </span>
                <LocalizedDateInput
                  locale={locale}
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Nombre d'échéances" : "عدد الأقساط"}
                </span>
                <input
                  inputMode="numeric"
                  pattern="\d*"
                  maxLength={2}
                  value={installments}
                  onChange={(e) => setInstallments(sanitizeDigits(e.target.value, 2))}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                  dir="ltr"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Mensualité estimée" : "القسط الشهري"}
                </span>
                <input
                  type="text"
                  readOnly
                  value={
                    amount && Number(installments) > 0
                      ? formatPortalSalary(
                          Math.round((Number(amount) / Number(installments)) * 1000) / 1000,
                          locale,
                        )
                      : "—"
                  }
                  className="w-full rounded-[10px] border border-line bg-slate-50 px-3 py-2 text-ink-soft"
                />
              </label>
            </>
          ) : null}

          {kind === "bonus" ? (
            <>
              <label className="text-sm sm:col-span-2">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Type" : "النوع"}
                </span>
                <select
                  value={payrollType}
                  onChange={(e) => setPayrollType(e.target.value)}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                >
                  {BONUS_TYPE_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {fr ? BONUS_TYPE_META[key].fr : BONUS_TYPE_META[key].ar}
                    </option>
                  ))}
                </select>
              </label>
              {overtimeMode ? (
                <>
                  <label className="text-sm">
                    <span className="mb-1 block text-xs font-bold text-ink-soft">
                      {fr ? "Heures" : "الساعات"}
                    </span>
                    <input
                      inputMode="decimal"
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(sanitizeDecimal(e.target.value, 2))}
                      className="w-full rounded-[10px] border border-line px-3 py-2"
                      dir="ltr"
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-xs font-bold text-ink-soft">
                      {fr ? "Montant estimé (DT)" : "المبلغ التقديري (د.ت)"}
                    </span>
                    <input
                      type="text"
                      readOnly
                      value={
                        overtimeEstimate > 0
                          ? formatPortalSalary(overtimeEstimate, locale)
                          : fr
                            ? "Saisir les heures"
                            : "أدخل الساعات"
                      }
                      className="w-full rounded-[10px] border border-line bg-slate-50 px-3 py-2 text-ink-soft"
                      dir="ltr"
                    />
                  </label>
                </>
              ) : (
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-bold text-ink-soft">
                    {fr ? "Montant (DT)" : "المبلغ (د.ت)"}
                  </span>
                  <input
                    inputMode="decimal"
                    required
                    value={amount}
                    onChange={(e) => setAmount(sanitizeDecimal(e.target.value, 3))}
                    className="w-full rounded-[10px] border border-line px-3 py-2"
                    dir="ltr"
                  />
                </label>
              )}
              <label className="text-sm">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Date d'attribution" : "تاريخ المنح"}
                </span>
                <LocalizedDateInput
                  locale={locale}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                  required
                />
              </label>
            </>
          ) : null}

          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block text-xs font-bold text-ink-soft">
              {fr ? "Notes" : "ملاحظات"}
            </span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="w-full rounded-[10px] border border-line px-3 py-2"
              placeholder={
                fr
                  ? "Description / motif (affiché dans Notes)"
                  : "الوصف / السبب (يظهر في الملاحظات)"
              }
            />
          </label>

          <div className="mt-1 flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-[10px] border border-line px-4 py-2 text-sm font-bold"
            >
              {fr ? "Annuler" : "إلغاء"}
            </button>
            <button
              type="submit"
              disabled={save.isPending}
              className="rounded-[10px] bg-petrol px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {save.isPending
                ? fr
                  ? "Envoi…"
                  : "جار الإرسال…"
                : fr
                  ? "Enregistrer"
                  : "حفظ"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
