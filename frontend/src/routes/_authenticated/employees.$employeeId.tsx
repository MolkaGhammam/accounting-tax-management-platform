import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpLeft,
  BriefcaseBusiness,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Loader2,
  Upload,
  UserRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { EmployeeConventionAllowancesPanel } from "@/components/company/EmployeeConventionAllowancesPanel";
import { useI18n } from "@/i18n";
import { api, type WorkspaceDocument, type WorkspaceEmployee } from "@/lib/api";
import {
  isPayslipDocumentLike,
  localizeDocumentTitle,
  localizeDocumentType,
} from "@/lib/document-i18n";

export const Route = createFileRoute("/_authenticated/employees/$employeeId")({
  component: EmployeeFilePage,
});

type InfoRow = { label: string; value: string | number | null | undefined };

const inputClass =
  "min-h-11 w-full rounded-[8px] border border-line bg-surface px-3 text-sm font-normal text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-teal focus:ring-2 focus:ring-teal/10";

const PAYSLIP_MONTHS_FR = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];

const PAYSLIP_MONTHS_AR = [
  "جانفي",
  "فيفري",
  "مارس",
  "أفريل",
  "ماي",
  "جوان",
  "جويلية",
  "أوت",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

function EmployeeFilePage() {
  const { employeeId } = Route.useParams();
  const { locale } = useI18n();
  const queryClient = useQueryClient();
  const labels = employeePageLabels(locale);
  const now = new Date();
  const [payslipYear, setPayslipYear] = useState(now.getFullYear());
  const [payslipMonth, setPayslipMonth] = useState(now.getMonth() + 1);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadForm, setUploadForm] = useState({
    title: "",
    document_type: "employee-document",
    notes: "",
  });
  const employeeQuery = useQuery({
    queryKey: ["workspace-employee", employeeId],
    queryFn: () => api.workspaceEmployee(employeeId),
  });
  const employee = employeeQuery.data;
  const documentsQuery = useQuery({
    queryKey: ["workspace-documents", employee?.workspace_id],
    queryFn: () => api.workspaceDocuments(employee?.workspace_id),
    enabled: Boolean(employee?.workspace_id),
  });
  const documents = useMemo(
    () => (documentsQuery.data || []).filter((document) => document.employee_id === employeeId),
    [documentsQuery.data, employeeId],
  );
  const payslipDocuments = useMemo(() => documents.filter(isPayslipDocument), [documents]);
  const otherDocuments = useMemo(
    () => documents.filter((document) => !isPayslipDocument(document)),
    [documents],
  );
  const payslipYearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years = new Set<number>([currentYear, currentYear - 1, payslipYear, 2026]);
    return [...years].sort((a, b) => b - a);
  }, [payslipYear]);
  const periodQuery = useQuery({
    queryKey: ["payroll-period", employee?.workspace_id, payslipYear, payslipMonth],
    queryFn: () => api.workspacePayrollPeriod(employee!.workspace_id, payslipYear, payslipMonth),
    enabled: Boolean(employee?.workspace_id),
  });
  const periodStatus = periodQuery.data?.status || "open";
  const periodLocked = periodStatus === "locked";
  const periodClosed = periodStatus === "closed";
  const generatePayslip = useMutation({
    mutationFn: () =>
      api.generateEmployeePayslip(employeeId, {
        year: payslipYear,
        month: payslipMonth,
      }),
    onSuccess: () => {
      toast.success(labels.payslipGenerated);
      queryClient.invalidateQueries({ queryKey: ["workspace-documents", employee?.workspace_id] });
      queryClient.invalidateQueries({
        queryKey: ["payroll-period", employee?.workspace_id, payslipYear, payslipMonth],
      });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : labels.error);
    },
  });
  const setPeriodStatus = useMutation({
    mutationFn: (status: "open" | "closed" | "locked") =>
      api.setWorkspacePayrollPeriodStatus(employee!.workspace_id, payslipYear, payslipMonth, status),
    onSuccess: (period) => {
      toast.success(
        period.status === "open"
          ? labels.periodReopened
          : period.status === "locked"
            ? labels.periodLocked
            : labels.periodClosed,
      );
      queryClient.invalidateQueries({
        queryKey: ["payroll-period", employee?.workspace_id, payslipYear, payslipMonth],
      });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : labels.error);
    },
  });
  const regeneratePayslip = useMutation({
    mutationFn: (document: WorkspaceDocument) => {
      const period = document.payslip_meta?.period;
      if (!period?.year || !period?.month) {
        throw new Error(labels.payslipRegenerateMissingPeriod);
      }
      return api.generateEmployeePayslip(employeeId, {
        year: period.year,
        month: period.month,
        paymentDate: period.paymentDate,
      });
    },
    onSuccess: () => {
      toast.success(labels.payslipRegenerated);
      queryClient.invalidateQueries({ queryKey: ["workspace-documents", employee?.workspace_id] });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : labels.error);
    },
  });
  const uploadDocument = useMutation({
    mutationFn: async () => {
      if (!employee) throw new Error(labels.notFound);
      if (!uploadFile) throw new Error(labels.fileRequired);
      if (uploadFile.size > 2 * 1024 * 1024) throw new Error(labels.fileTooLarge);
      return api.createWorkspaceDocument({
        workspace_id: employee.workspace_id,
        employee_id: employee.id,
        title: uploadForm.title.trim() || uploadFile.name,
        document_type: uploadForm.document_type.trim() || "employee-document",
        status: "final",
        notes: uploadForm.notes.trim() || null,
        file_name: uploadFile.name,
        file_mime: uploadFile.type || null,
        file_size: uploadFile.size,
        file_data_base64: await fileToBase64(uploadFile),
      });
    },
    onSuccess: () => {
      toast.success(labels.documentUploaded);
      setUploadFile(null);
      setUploadForm({ title: "", document_type: "employee-document", notes: "" });
      setUploadOpen(false);
      queryClient.invalidateQueries({ queryKey: ["workspace-documents", employee?.workspace_id] });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : labels.error);
    },
  });

  function downloadDocument(document: WorkspaceDocument) {
    api
      .downloadWorkspaceDocument(document.id, document.file_name || document.title)
      .catch((error) => toast.error(error instanceof Error ? error.message : labels.error));
  }

  if (employeeQuery.isLoading) {
    return <div className="h-72 animate-pulse rounded-[18px] bg-surface-2" />;
  }

  if (!employee) {
    return (
      <div className="rounded-[18px] border border-line bg-surface px-5 py-12 text-center text-sm text-ink-soft">
        {labels.notFound}
      </div>
    );
  }

  const identityRows = employeeIdentityRows(employee, labels);
  const professionalRows = employeeProfessionalRows(employee, labels);
  const payrollRows = employeePayrollRows(employee, labels);
  const fiscalRows = employeeFiscalRows(employee, labels);
  const agreementRows = employeeAgreementRows(employee, labels);
  const summaryItems = employeeSummaryItems(employee, labels);

  return (
    <div className="space-y-5">
      <header className="modern-card rounded-[18px] p-5 sm:p-6">
        <Link
          to="/workspaces/$workspaceId"
          params={{ workspaceId: employee.workspace_id }}
          className="inline-flex items-center gap-2 text-xs font-bold text-ink-soft transition hover:text-teal"
        >
          {labels.back}
          <ArrowUpLeft className="h-3.5 w-3.5" />
        </Link>
        <div className="mt-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-teal/10 text-teal ring-1 ring-teal/15">
              <UserRound className="h-8 w-8" />
            </span>
            <div>
              <p className="text-xs font-bold text-teal">{labels.eyebrow}</p>
              <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
                {employee.first_name} {employee.last_name}
              </h1>
              <p className="mt-2 text-sm text-ink-soft">
                {employee.job_title || labels.noJob}
                {employee.workspace?.name ? ` · ${employee.workspace.name}` : ""}
              </p>
            </div>
          </div>
          <span className="w-fit rounded-full bg-teal/10 px-3 py-1.5 text-xs font-extrabold text-teal">
            {labels.statuses[employee.status]}
          </span>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {summaryItems.map((item) => (
            <SummaryTile key={item.label} label={item.label} value={item.value} />
          ))}
        </div>
      </header>

      <div className="space-y-5">
        <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
          <InfoCard icon={UserRound} title={labels.identitySection} rows={identityRows} empty={labels.empty} />
          <InfoCard
            icon={BriefcaseBusiness}
            title={labels.professionalSection}
            rows={professionalRows}
            empty={labels.empty}
          />
          <InfoCard
            icon={FileSpreadsheet}
            title={labels.payrollSection}
            rows={payrollRows}
            empty={labels.empty}
          />
          <InfoCard icon={Info} title={labels.fiscalSection} rows={fiscalRows} empty={labels.empty} />
          <InfoCard
            icon={BriefcaseBusiness}
            title={labels.agreementSection}
            rows={agreementRows}
            empty={labels.empty}
            className="lg:col-span-2"
          />
        </div>

        <EmployeeConventionAllowancesPanel employeeId={employeeId} locale={locale} />

        <section className="rounded-[18px] border border-line bg-surface p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 max-w-2xl">
              <SectionTitle icon={FileSpreadsheet} title={labels.payslips} />
              <p className="mt-2 text-sm leading-7 text-ink-soft">{labels.payslipHint}</p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:min-w-64 lg:w-auto">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-bold text-ink-soft">
                  <span className="mb-1 block">{labels.payslipMonth}</span>
                  <select
                    value={payslipMonth}
                    onChange={(e) => setPayslipMonth(Number(e.target.value))}
                    className={inputClass}
                  >
                    {(locale === "ar" ? PAYSLIP_MONTHS_AR : PAYSLIP_MONTHS_FR).map((label, index) => (
                      <option key={label} value={index + 1}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-bold text-ink-soft">
                  <span className="mb-1 block">{labels.payslipYear}</span>
                  <select
                    value={payslipYear}
                    onChange={(e) => setPayslipYear(Number(e.target.value))}
                    className={inputClass}
                  >
                    {payslipYearOptions.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    periodLocked
                      ? "bg-rose-50 text-rose-700"
                      : periodClosed
                        ? "bg-amber-50 text-amber-800"
                        : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {periodLocked
                    ? labels.periodStatusLocked
                    : periodClosed
                      ? labels.periodStatusClosed
                      : labels.periodStatusOpen}
                </span>
                {periodStatus === "open" ? (
                  <button
                    type="button"
                    onClick={() => setPeriodStatus.mutate("closed")}
                    disabled={setPeriodStatus.isPending}
                    className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-bold text-ink disabled:opacity-60"
                  >
                    {labels.closePeriod}
                  </button>
                ) : null}
                {periodStatus === "closed" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setPeriodStatus.mutate("open")}
                      disabled={setPeriodStatus.isPending}
                      className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-bold text-ink disabled:opacity-60"
                    >
                      {labels.reopenPeriod}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeriodStatus.mutate("locked")}
                      disabled={setPeriodStatus.isPending}
                      className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-700 disabled:opacity-60"
                    >
                      {labels.lockPeriod}
                    </button>
                  </>
                ) : null}
                {periodStatus === "locked" ? (
                  <button
                    type="button"
                    onClick={() => setPeriodStatus.mutate("open")}
                    disabled={setPeriodStatus.isPending}
                    className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-bold text-ink disabled:opacity-60"
                  >
                    {labels.reopenPeriod}
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => generatePayslip.mutate()}
                disabled={
                  generatePayslip.isPending || !employee.base_salary || periodLocked
                }
                className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-teal px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {generatePayslip.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" />
                )}
                {generatePayslip.isPending ? labels.generatingPayslip : labels.generatePayslip}
              </button>
              {!employee.base_salary ? (
                <p className="text-xs font-semibold text-ink-soft">{labels.noSalary}</p>
              ) : null}
              {periodLocked ? (
                <p className="text-xs font-semibold text-rose-700">{labels.periodLockedHint}</p>
              ) : periodClosed ? (
                <p className="text-xs font-semibold text-amber-800">{labels.periodClosedHint}</p>
              ) : null}
            </div>
          </div>
          {payslipDocuments.length ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {payslipDocuments.map((document) => (
                <DocumentCard
                  key={document.id}
                  document={document}
                  icon={FileSpreadsheet}
                  labels={labels}
                  locale={locale}
                  onDownload={downloadDocument}
                  onRegenerate={
                    document.payslip_meta?.needsRecalculation
                      ? () => regeneratePayslip.mutate(document)
                      : undefined
                  }
                  isRegenerating={
                    regeneratePayslip.isPending && regeneratePayslip.variables?.id === document.id
                  }
                />
              ))}
            </div>
          ) : (
            <p className="mt-5 rounded-[12px] border border-dashed border-line bg-surface-2 px-4 py-8 text-center text-sm text-ink-soft">
              {labels.noPayslips}
            </p>
          )}
        </section>

        <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <SectionTitle icon={FileText} title={labels.otherDocuments} />
            <button
              type="button"
              onClick={() => setUploadOpen((value) => !value)}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-teal/25 bg-teal/5 px-4 text-sm font-extrabold text-teal transition hover:bg-teal/10 sm:w-auto"
            >
              {uploadOpen ? <ArrowUpLeft className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
              {uploadOpen ? labels.closeUpload : labels.uploadDocument}
            </button>
          </div>

          {uploadOpen ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                uploadDocument.mutate();
              }}
              className="mt-5 rounded-[12px] border border-line bg-surface-2 p-4"
            >
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <label className="text-xs font-bold text-ink-soft md:col-span-2">
                  {labels.documentTitle}
                  <input
                    value={uploadForm.title}
                    onChange={(event) => setUploadForm({ ...uploadForm, title: event.target.value })}
                    className={`${inputClass} mt-2`}
                    placeholder={uploadFile?.name || labels.documentTitle}
                  />
                </label>
                <label className="text-xs font-bold text-ink-soft">
                  {labels.documentType}
                  <input
                    value={uploadForm.document_type}
                    onChange={(event) =>
                      setUploadForm({ ...uploadForm, document_type: event.target.value })
                    }
                    className={`${inputClass} mt-2`}
                  />
                </label>
                <label className="text-xs font-bold text-ink-soft">
                  {labels.chooseFile}
                  <span className="mt-2 flex h-11 cursor-pointer items-center gap-2 rounded-[8px] border border-dashed border-line bg-surface px-3 text-xs font-bold text-ink-soft transition hover:border-teal hover:text-teal">
                    <Upload className="h-4 w-4 shrink-0" />
                    <span className="truncate">{uploadFile?.name || labels.noFileSelected}</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(event) => setUploadFile(event.target.files?.[0] || null)}
                    />
                  </span>
                </label>
                <label className="text-xs font-bold text-ink-soft md:col-span-2 xl:col-span-4">
                  {labels.documentNotes}
                  <textarea
                    value={uploadForm.notes}
                    onChange={(event) => setUploadForm({ ...uploadForm, notes: event.target.value })}
                    className={`${inputClass} mt-2 min-h-20 resize-y py-3`}
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={!uploadFile || uploadDocument.isPending}
                className="mt-4 inline-flex h-10 items-center justify-center gap-2 rounded-[8px] bg-teal px-5 text-sm font-bold text-white transition hover:bg-petrol disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uploadDocument.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {uploadDocument.isPending ? labels.uploading : labels.saveDocument}
              </button>
            </form>
          ) : null}

          {otherDocuments.length ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {otherDocuments.map((document) => (
                <DocumentCard
                  key={document.id}
                  document={document}
                  icon={FileText}
                  labels={labels}
                  locale={locale}
                  onDownload={downloadDocument}
                />
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-[12px] border border-dashed border-line bg-surface-2 px-4 py-8 text-center text-sm text-ink-soft">
              {labels.noDocuments}
            </p>
          )}
        </section>
      </div>
    </div>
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

function isPayslipDocument(document: WorkspaceDocument) {
  return isPayslipDocumentLike(document);
}

function DocumentCard({
  document,
  icon: Icon,
  labels,
  locale,
  onDownload,
  onRegenerate,
  isRegenerating = false,
}: {
  document: WorkspaceDocument;
  icon: LucideIcon;
  labels: ReturnType<typeof employeePageLabels>;
  locale: "ar" | "fr";
  onDownload: (document: WorkspaceDocument) => void;
  onRegenerate?: () => void;
  isRegenerating?: boolean;
}) {
  const needsRecalculation = document.payslip_meta?.needsRecalculation === true;

  return (
    <article
      className={`rounded-[12px] border bg-surface-2 p-4 ${
        needsRecalculation ? "border-amber-300/80 bg-amber-50/40" : "border-line"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <Icon className={`h-7 w-7 ${needsRecalculation ? "text-amber-600" : "text-teal"}`} />
        {document.file_name ? (
          <button
            type="button"
            onClick={() => onDownload(document)}
            className="grid h-8 w-8 place-items-center rounded-full border border-line bg-surface text-ink-soft transition hover:border-teal/40 hover:text-teal"
            aria-label={labels.download}
            title={labels.download}
          >
            <Download className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      <h2 className="mt-4 line-clamp-2 min-h-10 text-sm font-extrabold text-ink">
        {localizeDocumentTitle(document, locale)}
      </h2>
      <p className="mt-2 text-xs text-ink-soft">
        {localizeDocumentType(document.document_type, locale)}
      </p>
      {needsRecalculation ? (
        <div className="mt-3 space-y-2">
          <p
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/70 bg-amber-100/70 px-2.5 py-1 text-[11px] font-bold text-amber-800"
            title={labels.payslipStaleHint}
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {labels.payslipStale}
          </p>
          {onRegenerate ? (
            <button
              type="button"
              onClick={onRegenerate}
              disabled={isRegenerating}
              className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-[8px] border border-amber-400/60 bg-amber-500 px-3 text-xs font-extrabold text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRegenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              {isRegenerating ? labels.regeneratingPayslip : labels.regeneratePayslip}
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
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

function SummaryTile({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div className="rounded-[14px] border border-line bg-surface-2/80 px-4 py-3">
      <p className="text-xs font-bold text-ink-soft">{label}</p>
      <p className="mt-1 truncate text-sm font-extrabold text-ink">{value || "-"}</p>
    </div>
  );
}

function InfoCard({
  icon: Icon,
  title,
  rows,
  empty,
  className = "",
}: {
  icon: LucideIcon;
  title: string;
  rows: InfoRow[];
  empty: string;
  className?: string;
}) {
  return (
    <section className={`rounded-[18px] border border-line bg-surface p-5 shadow-sm ${className}`}>
      <SectionTitle icon={Icon} title={title} />
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => (
          <InfoTile key={row.label} label={row.label} value={row.value || empty} />
        ))}
      </div>
    </section>
  );
}

function InfoTile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-h-[76px] rounded-[12px] border border-line bg-surface-2/70 px-4 py-3">
      <p className="text-[11px] font-bold text-ink-soft">{label}</p>
      <p className="mt-2 break-words text-sm font-extrabold leading-6 text-ink">{value}</p>
    </div>
  );
}

function employeeSummaryItems(
  employee: WorkspaceEmployee,
  labels: ReturnType<typeof employeePageLabels>,
): InfoRow[] {
  return [
    { label: labels.quickContract, value: employee.contract_type },
    {
      label: labels.quickSalary,
      value: employee.base_salary != null ? `${employee.base_salary} DT` : null,
    },
    { label: labels.quickCnss, value: employee.cnss_number },
    { label: labels.quickAgreement, value: employee.collective_agreement_title },
  ];
}

function employeeIdentityRows(
  employee: WorkspaceEmployee,
  labels: ReturnType<typeof employeePageLabels>,
): InfoRow[] {
  return [
    { label: labels.cin, value: employee.cin },
    { label: labels.birthDate, value: employee.birth_date },
    { label: labels.birthPlace, value: employee.birth_place },
    {
      label: labels.nationality,
      value: labelFromMap(employee.nationality, labels.nationalities),
    },
    { label: labels.phone, value: employee.phone },
    { label: labels.email, value: employee.email },
    { label: labels.address, value: employee.address },
  ];
}

function employeeProfessionalRows(
  employee: WorkspaceEmployee,
  labels: ReturnType<typeof employeePageLabels>,
): InfoRow[] {
  return [
    { label: labels.job, value: employee.job_title },
    { label: labels.category, value: employee.category },
    { label: labels.department, value: employee.department },
    { label: labels.workLocation, value: employee.work_location },
    { label: labels.manager, value: employee.manager_name },
    {
      label: labels.contract,
      value: labelFromMap(employee.contract_type, labels.contractTypes),
    },
    { label: labels.startDate, value: employee.start_date },
    { label: labels.endDate, value: employee.end_date },
    { label: labels.status, value: labels.statuses[employee.status] },
    { label: labels.leaveReason, value: employee.leave_reason },
  ];
}

function employeePayrollRows(
  employee: WorkspaceEmployee,
  labels: ReturnType<typeof employeePageLabels>,
): InfoRow[] {
  return [
    { label: labels.payUnit, value: labels.payUnits[employee.pay_unit || "monthly"] },
    {
      label: labels.salary,
      value: employee.base_salary != null ? `${employee.base_salary} DT` : null,
    },
    {
      label: labels.allowances,
      value: employee.allowances_total != null ? `${employee.allowances_total} DT` : null,
    },
    {
      label: labels.advances,
      value: employee.advances != null ? `${employee.advances} DT` : null,
    },
    {
      label: labels.workDays,
      value: employee.work_days_per_month != null ? `${employee.work_days_per_month}` : null,
    },
    {
      label: labels.hoursMonth,
      value: employee.hours_per_month != null ? `${employee.hours_per_month}` : null,
    },
    {
      label: labels.hoursWeek,
      value: employee.weekly_hours != null ? `${employee.weekly_hours}` : null,
    },
    {
      label: labels.paymentMethod,
      value: labelFromMap(employee.payment_method, labels.paymentMethods),
    },
    { label: labels.bank, value: employee.bank_name },
    { label: "RIB", value: employee.rib },
    { label: "IBAN", value: employee.iban },
  ];
}

function employeeFiscalRows(
  employee: WorkspaceEmployee,
  labels: ReturnType<typeof employeePageLabels>,
): InfoRow[] {
  return [
    { label: labels.employeeNumber, value: employee.employee_number },
    { label: labels.cnss, value: employee.cnss_number },
    { label: labels.taxId, value: employee.tax_identifier },
    {
      label: labels.maritalStatus,
      value: labelFromMap(employee.marital_status, labels.maritalStatuses),
    },
    { label: labels.familyHead, value: employee.is_head_of_family ? labels.yes : labels.no },
    { label: labels.children, value: employee.children_count ?? 0 },
    { label: labels.dependentChildren, value: employee.dependent_children_count ?? 0 },
    { label: labels.studentChildren, value: employee.student_children_count ?? 0 },
    { label: labels.disabledChildren, value: employee.disabled_children_count ?? 0 },
    { label: labels.dependentParents, value: employee.dependent_parents_count ?? 0 },
    { label: labels.disabled, value: employee.disabled_person ? labels.yes : labels.no },
    {
      label: labels.accidentRate,
      value: employee.accident_rate != null ? String(employee.accident_rate) : null,
    },
  ];
}

function employeeAgreementRows(
  employee: WorkspaceEmployee,
  labels: ReturnType<typeof employeePageLabels>,
): InfoRow[] {
  return [
    {
      label: labels.sectorRegime,
      value: labelFromMap(employee.sector_regime, labels.sectorRegimes),
    },
    { label: labels.collectiveAgreement, value: employee.collective_agreement_title },
    { label: labels.wageTableId, value: employee.wage_table_id },
    { label: labels.classLabel, value: employee.class_label },
    { label: labels.degree, value: employee.degree },
    {
      label: labels.seniority,
      value: employee.seniority_years != null ? String(employee.seniority_years) : null,
    },
    { label: labels.notes, value: employee.notes },
  ];
}

function labelFromMap(
  value: string | null | undefined,
  map: Record<string, string>,
): string | null {
  if (value == null || value === "") return null;
  const key = String(value).trim().toLowerCase().replace(/\s+/g, "_");
  return map[key] || map[String(value).trim()] || value;
}

function employeePageLabels(locale: "ar" | "fr") {
  return locale === "ar"
    ? {
        eyebrow: "ملف موظف",
        back: "العودة إلى مساحة العمل",
        notFound: "تعذر تحميل ملف الموظف.",
        info: "معلومات الموظف",
        identitySection: "الهوية والاتصال",
        professionalSection: "المسار المهني",
        payrollSection: "الأجر والدفع",
        fiscalSection: "CNSS والجباية والعائلة",
        agreementSection: "الاتفاقية وجدول الأجور",
        payrollActionTitle: "بطاقة الخلاص",
        payrollActionText: "ولّد بطاقة خلاص من بيانات هذا الموظف والقالب المعتمد في المنصة.",
        quickContract: "العقد",
        quickSalary: "الأجر الأساسي",
        quickCnss: "CNSS",
        quickAgreement: "الاتفاقية",
        yes: "نعم",
        no: "لا",
        workspace: "الشركة المرتبطة",
        documents: "مستندات الموظف",
        payslips: "بطاقات الخلاص",
        otherDocuments: "مستندات أخرى",
        generatePayslip: "توليد بطاقة خلاص",
        generatingPayslip: "جاري التوليد...",
        payslipGenerated: "تم توليد بطاقة الخلاص وحفظها في ملف الموظف.",
        payslipHint:
          "يتم توليد ملف Excel من القالب الرسمي اعتماداً على بيانات الموظف والأجر الأساسي.",
        payslipMonth: "الشهر",
        payslipYear: "السنة",
        periodStatusOpen: "فترة مفتوحة",
        periodStatusClosed: "فترة مغلقة",
        periodStatusLocked: "فترة مقفلة",
        closePeriod: "إغلاق الفترة",
        reopenPeriod: "إعادة الفتح",
        lockPeriod: "قفل نهائي",
        periodClosed: "تم إغلاق فترة الأجور.",
        periodReopened: "أُعيد فتح فترة الأجور.",
        periodLocked: "تم قفل فترة الأجور.",
        periodClosedHint: "الفترة مغلقة: لا إدخالات من البوابة. يمكن توليد البطاقة.",
        periodLockedHint: "الفترة مقفلة: إعادة الفتح مطلوبة قبل توليد البطاقة.",
        noPayslips: "لا توجد بطاقات خلاص لهذا الموظف بعد.",
        noSalary: "أضف الأجر الأساسي للموظف قبل توليد بطاقة الخلاص.",
        payslipStale: "إعادة حساب مطلوبة",
        payslipStaleHint: "تغيّرت بيانات الأجر بعد إصدار هذه البطاقة.",
        regeneratePayslip: "إعادة حساب البطاقة",
        regeneratingPayslip: "جاري إعادة الحساب...",
        payslipRegenerated: "تم تحديث بطاقة الخلاص بالبيانات الجديدة.",
        payslipRegenerateMissingPeriod: "تعذر تحديد شهر البطاقة لإعادة الحساب.",
        download: "تحميل الملف",
        error: "تعذر إتمام العملية.",
        noDocuments: "لا توجد مستندات أخرى مرتبطة بهذا الموظف بعد.",
        uploadDocument: "إضافة مستند",
        closeUpload: "إغلاق الرفع",
        documentTitle: "عنوان المستند",
        documentType: "نوع المستند",
        documentNotes: "ملاحظات المستند",
        chooseFile: "اختيار ملف",
        noFileSelected: "لم يتم اختيار ملف",
        saveDocument: "حفظ المستند",
        uploading: "جاري الرفع...",
        documentUploaded: "تم رفع المستند وربطه بالموظف.",
        fileRequired: "اختر ملفاً قبل الحفظ.",
        fileTooLarge: "حجم الملف يتجاوز 2 م.ب.",
        noJob: "الخطة المهنية غير محددة",
        empty: "غير محدد",
        cin: "رقم بطاقة التعريف",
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
        payUnits: { monthly: "شهري", hourly: "بالساعة", daily: "يومي" },
        paymentMethods: {
          bank_transfer: "تحويل بنكي",
          cash: "نقداً",
          check: "شيك",
          cheque: "شيك",
        },
        maritalStatuses: {
          married: "متزوج",
          single: "أعزب",
          divorced: "مطلق",
          widowed: "أرمل",
        },
        nationalities: {
          tunisienne: "تونسية",
          tunisien: "تونسي",
          tunisian: "تونسي",
        },
        contractTypes: {
          cdi: "قار (CDI)",
          cdd: "محدد المدة (CDD)",
          civp: "CIVP",
          sivp: "SIVP",
        },
        sectorRegimes: {
          non_agricultural: "غير فلاحي",
          agricultural: "فلاحي",
        },
        salary: "الأجر الأساسي",
        allowances: "مجموع المنح الخاضعة",
        advances: "تسبقات / قروض",
        workDays: "أيام العمل في الشهر",
        workTime: "نظام العمل",
        days: "يوم",
        hoursMonth: "ساعة/شهر",
        hoursWeek: "ساعة/أسبوع",
        paymentMethod: "طريقة الدفع",
        bank: "البنك",
        employeeNumber: "الرقم الوظيفي",
        cnss: "رقم CNSS",
        taxId: "المعرف الجبائي",
        maritalStatus: "الحالة العائلية",
        family: "الوضعية العائلية والطرح",
        familyHead: "رب عائلة (فصل 5)",
        children: "أطفال",
        dependentChildren: "في الكفالة < 20",
        studentChildren: "طلبة دون منحة",
        disabledChildren: "أطفال ذوو إعاقة",
        dependentParents: "أولياء في الكفالة",
        disabled: "الموظف ذو إعاقة",
        sectorRegime: "النظام / القطاع",
        collectiveAgreement: "الاتفاقية المشتركة",
        wageTableId: "معرّف جدول الأجور",
        classLabel: "الصنف داخل جدول الأجور",
        degree: "الدرجة",
        seniority: "الأقدمية بالسنوات",
        accidentRate: "نسبة حوادث الشغل",
        status: "الوضعية",
        statuses: { active: "نشط", suspended: "معلّق", left: "غادر" },
        notes: "ملاحظات",
      }
    : {
        eyebrow: "Dossier employe",
        back: "Retour a l'espace",
        notFound: "Impossible de charger cet employe.",
        info: "Informations",
        identitySection: "Identite et contact",
        professionalSection: "Parcours professionnel",
        payrollSection: "Paie et paiement",
        fiscalSection: "CNSS, fiscalite et famille",
        agreementSection: "Convention et grille salariale",
        payrollActionTitle: "Fiche de paie",
        payrollActionText: "Generez une fiche de paie depuis les donnees de cet employe et le modele de la plateforme.",
        quickContract: "Contrat",
        quickSalary: "Salaire de base",
        quickCnss: "CNSS",
        quickAgreement: "Convention",
        yes: "Oui",
        no: "Non",
        workspace: "Entreprise liee",
        documents: "Documents de l'employe",
        payslips: "Fiches de paie",
        otherDocuments: "Autres documents",
        generatePayslip: "Generer une fiche de paie",
        generatingPayslip: "Generation...",
        payslipGenerated: "La fiche de paie a ete generee et enregistree.",
        payslipHint:
          "Le fichier Excel est genere depuis le modele officiel avec les donnees de l'employe.",
        payslipMonth: "Mois",
        payslipYear: "Annee",
        periodStatusOpen: "Periode ouverte",
        periodStatusClosed: "Periode cloturee",
        periodStatusLocked: "Periode verrouillee",
        closePeriod: "Cloturer la periode",
        reopenPeriod: "Rouvrir",
        lockPeriod: "Verrouiller",
        periodClosed: "Periode de paie cloturee.",
        periodReopened: "Periode de paie rouverte.",
        periodLocked: "Periode de paie verrouillee.",
        periodClosedHint: "Periode cloturee : plus de saisies portail. Emission de fiche encore possible.",
        periodLockedHint: "Periode verrouillee : rouvrir avant d'emettre une fiche.",
        noPayslips: "Aucune fiche de paie generee pour cet employe.",
        noSalary: "Ajoutez le salaire de base avant de generer une fiche de paie.",
        payslipStale: "Recalcul requis",
        payslipStaleHint: "Les donnees de paie ont change depuis l'emission de cette fiche.",
        regeneratePayslip: "Recalculer la fiche",
        regeneratingPayslip: "Recalcul en cours...",
        payslipRegenerated: "La fiche de paie a ete mise a jour avec les nouvelles donnees.",
        payslipRegenerateMissingPeriod: "Impossible d'identifier la periode de cette fiche.",
        download: "Telecharger",
        error: "Impossible de terminer l'operation.",
        noDocuments: "Aucun autre document lie a cet employe.",
        uploadDocument: "Ajouter un document",
        closeUpload: "Fermer l'ajout",
        documentTitle: "Titre du document",
        documentType: "Type de document",
        documentNotes: "Notes du document",
        chooseFile: "Choisir un fichier",
        noFileSelected: "Aucun fichier choisi",
        saveDocument: "Enregistrer le document",
        uploading: "Envoi...",
        documentUploaded: "Document ajoute au dossier de l'employe.",
        fileRequired: "Choisissez un fichier avant d'enregistrer.",
        fileTooLarge: "Le fichier depasse 2 Mo.",
        noJob: "Poste non renseigne",
        empty: "Non renseigne",
        cin: "CIN",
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
        payUnits: { monthly: "Mensuelle", hourly: "Horaire", daily: "Journaliere" },
        paymentMethods: {
          bank_transfer: "Virement",
          cash: "Especes",
          check: "Cheque",
          cheque: "Cheque",
        },
        maritalStatuses: {
          married: "Marie",
          single: "Celibataire",
          divorced: "Divorce",
          widowed: "Veuf",
        },
        nationalities: {
          tunisienne: "Tunisienne",
          tunisien: "Tunisien",
          tunisian: "Tunisien",
        },
        contractTypes: {
          cdi: "CDI",
          cdd: "CDD",
          civp: "CIVP",
          sivp: "SIVP",
        },
        sectorRegimes: {
          non_agricultural: "Non agricole",
          agricultural: "Agricole",
        },
        salary: "Salaire de base",
        allowances: "Total primes soumises",
        advances: "Avances / prets",
        workDays: "Jours travailles/mois",
        workTime: "Temps de travail",
        days: "jours",
        hoursMonth: "heures/mois",
        hoursWeek: "heures/semaine",
        paymentMethod: "Mode de paiement",
        bank: "Banque",
        employeeNumber: "Matricule",
        cnss: "Numero CNSS",
        taxId: "Identifiant fiscal",
        maritalStatus: "Situation familiale",
        family: "Famille et deductions",
        familyHead: "Chef de famille (art. 5)",
        children: "enfants",
        dependentChildren: "a charge < 20",
        studentChildren: "Etudiants sans bourse",
        disabledChildren: "Enfants infirmes",
        dependentParents: "Parents a charge",
        disabled: "Salarie handicape",
        sectorRegime: "Regime / secteur",
        collectiveAgreement: "Convention collective",
        wageTableId: "ID grille salariale",
        classLabel: "Classe dans la grille",
        degree: "Echelon",
        seniority: "Anciennete en annees",
        accidentRate: "Taux accident du travail",
        status: "Statut",
        statuses: { active: "Actif", suspended: "Suspendu", left: "Sorti" },
        notes: "Notes",
      };
}




