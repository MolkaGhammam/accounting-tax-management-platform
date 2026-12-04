import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Receipt,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { usePortal } from "@/components/company/portal-context";
import {
  EmployeeSelect,
  EmptyState,
  FileDropZone,
  PortalPageHeader,
  PortalPermissionGate,
} from "@/components/company/portal-ui";
import { api, type PortalDocument } from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { requirePortalPermission } from "@/lib/portal-guards";
import { cn, sanitizeDigits } from "@/lib/utils";

export const Route = createFileRoute("/portal/documents")({
  beforeLoad: async ({ context }) => {
    await requirePortalPermission(context.queryClient, [
      "upload_documents",
      "upload_invoices",
      "view_uploaded_documents",
    ]);
  },
  component: () => (
    <PortalPermissionGate anyOf={["upload_documents", "upload_invoices", "view_uploaded_documents"]}>
      <DocumentsPage />
    </PortalPermissionGate>
  ),
});

type DocumentDisplayType = "invoice" | "other";
type BrowseTab = DocumentDisplayType;

const DOCUMENT_PAGE_SIZE = 20;

const DOCUMENT_TYPES = [
  { value: "invoice" as const, fr: "Facture", ar: "فاتورة", permission: "upload_invoices" as const },
  { value: "other" as const, fr: "Autre", ar: "أخرى", permission: "upload_documents" as const },
];

async function fileToBase64(file: File) {
  const buffer = await file.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

function formatPeriod(year: number | null, month: number | null) {
  if (!year && !month) return "—";
  if (year && month) return `${String(month).padStart(2, "0")}/${year}`;
  return String(year || month);
}

function documentDisplayType(category: string | null | undefined): DocumentDisplayType {
  return category === "invoice" ? "invoice" : "other";
}

function sortDocuments(items: PortalDocument[]) {
  return [...items].sort((a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || "")),
  );
}

function statusMeta(status: string, fr: boolean) {
  if (status === "pending_review") {
    return { label: fr ? "En attente" : "قيد المراجعة", className: "bg-amber-50 text-amber-800" };
  }
  if (status === "approved") {
    return { label: fr ? "Approuvé" : "معتمد", className: "bg-emerald-50 text-emerald-700" };
  }
  if (status === "rejected") {
    return { label: fr ? "Rejeté" : "مرفوض", className: "bg-rose-50 text-rose-700" };
  }
  return { label: fr ? "Déposé" : "مرفوع", className: "bg-slate-100 text-slate-600" };
}

function DocumentsPage() {
  const { token, locale, hasPermission, portal } = usePortal();
  const fr = locale === "fr";
  const qc = useQueryClient();
  const canUploadDocuments = hasPermission("upload_documents");
  const canUploadInvoices = hasPermission("upload_invoices");
  const canUpload = canUploadDocuments || canUploadInvoices;
  const uploadTypes = useMemo(
    () => DOCUMENT_TYPES.filter((item) => portal.permissions.includes(item.permission)),
    [portal.permissions],
  );
  const now = new Date();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DocumentDisplayType>("other");
  const [employeeId, setEmployeeId] = useState("");
  const [periodYear, setPeriodYear] = useState(String(now.getFullYear()));
  const [periodMonth, setPeriodMonth] = useState(String(now.getMonth() + 1));
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [tab, setTab] = useState<BrowseTab>("invoice");
  const [page, setPage] = useState(1);
  const [fileBusy, setFileBusy] = useState<{ id: string; action: "open" | "download" } | null>(
    null,
  );

  useEffect(() => {
    if (!uploadTypes.some((item) => item.value === category)) {
      setCategory(uploadTypes[0]?.value ?? "other");
    }
  }, [uploadTypes, category]);

  const employees = useQuery({
    queryKey: ["portal-employees", token],
    queryFn: () => api.companyPortalEmployees(token, 1),
    enabled: hasPermission("view_employees"),
  });
  const list = useQuery({
    queryKey: ["portal-documents", token],
    queryFn: () => api.companyPortalDocuments(token),
  });

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filtered = useMemo(() => {
    const items = sortDocuments(list.data?.items ?? []);
    if (!normalizedSearch) return items;
    return items.filter((row) =>
      [row.title, row.fileName, row.documentCategory, row.notes]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [list.data?.items, normalizedSearch]);

  const invoiceCount = useMemo(
    () => filtered.filter((row) => documentDisplayType(row.documentCategory) === "invoice").length,
    [filtered],
  );
  const otherCount = useMemo(
    () => filtered.filter((row) => documentDisplayType(row.documentCategory) === "other").length,
    [filtered],
  );

  useEffect(() => {
    setPage(1);
  }, [tab, normalizedSearch, list.data?.items]);

  useEffect(() => {
    if (tab === "invoice" && invoiceCount === 0 && otherCount > 0) setTab("other");
    if (tab === "other" && otherCount === 0 && invoiceCount > 0) setTab("invoice");
  }, [tab, invoiceCount, otherCount]);

  const scoped = filtered.filter((row) => documentDisplayType(row.documentCategory) === tab);
  const totalPages = Math.max(1, Math.ceil(scoped.length / DOCUMENT_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = scoped.slice(
    (safePage - 1) * DOCUMENT_PAGE_SIZE,
    safePage * DOCUMENT_PAGE_SIZE,
  );

  const create = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error(fr ? "Fichier requis" : "الملف مطلوب");
      if (!uploadTypes.some((item) => item.value === category)) {
        throw new Error(fr ? "Type non autorisé." : "النوع غير مسموح.");
      }
      if (file.size > 10 * 1024 * 1024) {
        throw new Error(
          fr ? "Fichier trop volumineux (10 Mo max)" : "الملف كبير جداً (10 ميغابايت كحد أقصى)",
        );
      }
      const fileDataBase64 = await fileToBase64(file);
      const year = periodYear ? Number(periodYear) : null;
      const month = periodMonth ? Number(periodMonth) : null;
      return api.createCompanyPortalDocument(token, {
        title: title || file.name,
        documentCategory: category,
        employeeId: employeeId || null,
        periodYear: year,
        periodMonth: month,
        notes: notes || null,
        fileName: file.name,
        fileMime: file.type || "application/octet-stream",
        fileDataBase64,
      });
    },
    onSuccess: () => {
      toast.success(fr ? "Document déposé" : "تم رفع المستند");
      setOpen(false);
      setFile(null);
      setTitle("");
      setCategory(uploadTypes[0]?.value ?? "other");
      setEmployeeId("");
      setPeriodYear(String(new Date().getFullYear()));
      setPeriodMonth(String(new Date().getMonth() + 1));
      setNotes("");
      qc.invalidateQueries({ queryKey: ["portal-documents", token] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  async function handleFileAction(row: PortalDocument, action: "open" | "download") {
    setFileBusy({ id: row.id, action });
    const preview = action === "open" ? window.open("about:blank", "_blank") : null;
    if (action === "open") {
      if (!preview) {
        setFileBusy(null);
        toast.error(
          fr
            ? "Impossible d'ouvrir le document. Autorisez les pop-ups."
            : "تعذر فتح المستند. اسمحوا بالنوافذ المنبثقة.",
        );
        return;
      }
      preview.opener = null;
    }
    try {
      const blob = await api.fetchCompanyPortalDocumentBlob(
        token,
        row.id,
        action === "open" ? "inline" : "download",
      );
      const url = URL.createObjectURL(blob);
      if (action === "open" && preview) {
        preview.location.replace(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = row.fileName || row.title || "document";
        anchor.click();
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      preview?.close();
      toast.error(translatePortalApiError(e, locale));
    } finally {
      setFileBusy(null);
    }
  }

  function renderActions(row: PortalDocument) {
    const busy = fileBusy?.id === row.id;
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleFileAction(row, "open")}
          className="grid h-8 w-8 place-items-center rounded-[8px] border border-line text-ink hover:border-teal hover:text-teal disabled:opacity-50"
          aria-label={fr ? "Ouvrir" : "فتح"}
          title={fr ? "Ouvrir" : "فتح"}
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleFileAction(row, "download")}
          className="grid h-8 w-8 place-items-center rounded-[8px] border border-line text-ink hover:border-teal hover:text-teal disabled:opacity-50"
          aria-label={fr ? "Télécharger" : "تحميل"}
          title={fr ? "Télécharger" : "تحميل"}
        >
          <Download className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const tabs: {
    id: BrowseTab;
    fr: string;
    ar: string;
    count: number;
    icon: typeof Receipt;
  }[] = [
    { id: "invoice", fr: "Factures", ar: "الفواتير", count: invoiceCount, icon: Receipt },
    { id: "other", fr: "Autres", ar: "أخرى", count: otherCount, icon: FolderOpen },
  ];

  return (
    <div>
      <PortalPageHeader
        title={fr ? "Documents" : "المستندات"}
        subtitle={
          fr
            ? "Factures et autres documents, classés par type (10 Mo max)."
            : "فواتير ومستندات أخرى مرتبة حسب النوع (10 ميغابايت كحد أقصى)."
        }
        action={
          canUpload ? (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="rounded-[10px] bg-petrol px-4 py-2 text-xs font-bold text-white"
            >
              {fr ? "+ Déposer" : "+ رفع"}
            </button>
          ) : undefined
        }
      />

      {open && canUpload ? (
        <form
          className="mb-5 grid gap-3 rounded-[16px] border border-dashed border-teal/40 bg-surface p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <FileDropZone file={file} onFile={setFile} locale={locale} required />
          <label className="text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-soft">
              {fr ? "Titre" : "العنوان"}
            </span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-[10px] border border-line px-3 py-2"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-soft">
              {fr ? "Type de document" : "نوع المستند"}
            </span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DocumentDisplayType)}
              className="w-full rounded-[10px] border border-line px-3 py-2"
            >
              {uploadTypes.map((item) => (
                <option key={item.value} value={item.value}>
                  {fr ? item.fr : item.ar}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-soft">
              {fr ? "Période — année" : "الفترة — السنة"}
            </span>
            <input
              inputMode="numeric"
              pattern="\d*"
              maxLength={4}
              value={periodYear}
              onChange={(e) => setPeriodYear(sanitizeDigits(e.target.value, 4))}
              className="w-full rounded-[10px] border border-line px-3 py-2"
              dir="ltr"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-soft">
              {fr ? "Période — mois" : "الفترة — الشهر"}
            </span>
            <select
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
              className="w-full rounded-[10px] border border-line px-3 py-2"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={String(m)}>
                  {String(m).padStart(2, "0")}
                </option>
              ))}
            </select>
          </label>
          {hasPermission("view_employees") ? (
            <div className="sm:col-span-2">
              <EmployeeSelect
                employees={employees.data?.items || []}
                value={employeeId}
                onChange={setEmployeeId}
                locale={locale}
                required={false}
              />
            </div>
          ) : null}
          <label className="sm:col-span-2 text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-soft">
              {fr ? "Notes" : "ملاحظات"}
            </span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-[10px] border border-line px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={create.isPending}
            className="rounded-[10px] bg-teal px-4 py-2 text-xs font-bold text-white"
          >
            {fr ? "Déposer" : "رفع"}
          </button>
        </form>
      ) : null}

      {list.isLoading ? (
        <p className="text-sm text-ink-soft">{fr ? "Chargement…" : "جار التحميل…"}</p>
      ) : list.isError ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {translatePortalApiError(list.error, locale)}
        </p>
      ) : !list.data?.items.length ? (
        <EmptyState message={fr ? "Aucun document." : "لا توجد مستندات."} />
      ) : (
        <section className="space-y-4 rounded-[18px] border border-line bg-white p-4 shadow-sm sm:p-5">
          <label className="relative block">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                fr ? "Rechercher un document…" : "ابحث عن مستند..."
              }
              className="h-11 w-full rounded-[10px] border border-line bg-surface px-3 ps-10 text-sm outline-none focus:border-teal"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition",
                    active
                      ? "bg-petrol text-white"
                      : "border border-line bg-white text-ink-soft hover:border-teal hover:text-teal",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {fr ? item.fr : item.ar}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px]",
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600",
                    )}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          {!scoped.length ? (
            <p className="rounded-[12px] border border-dashed border-line bg-surface px-4 py-8 text-center text-sm text-slate-500">
              {fr ? "Aucun document dans cette vue." : "لا توجد مستندات في هذا العرض."}
            </p>
          ) : (
            <>
              <div className="space-y-2 lg:hidden">
                {pageItems.map((row) => {
                  const status = statusMeta(row.processingStatus, fr);
                  return (
                    <article
                      key={row.id}
                      className="rounded-[12px] border border-line bg-white p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-extrabold text-ink">{row.title}</p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {row.fileName || "—"}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                            status.className,
                          )}
                        >
                          {status.label}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                        <span>{formatPeriod(row.periodYear, row.periodMonth)}</span>
                        <span>
                          {row.createdAt
                            ? new Date(row.createdAt).toLocaleDateString(fr ? "fr-FR" : "ar-TN")
                            : "—"}
                        </span>
                      </div>
                      <div className="mt-3">{renderActions(row)}</div>
                    </article>
                  );
                })}
              </div>

              <div className="hidden overflow-hidden rounded-[14px] border border-line lg:block">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-xs">
                    <thead>
                      <tr className="border-b border-line bg-slate-50 text-slate-500">
                        <th className="px-3 py-2.5 text-start font-semibold">
                          {fr ? "Document" : "المستند"}
                        </th>
                        <th className="px-3 py-2.5 text-start font-semibold">
                          {fr ? "Période" : "الفترة"}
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
                      {pageItems.map((row) => {
                        const status = statusMeta(row.processingStatus, fr);
                        return (
                          <tr
                            key={row.id}
                            className="border-b border-line/70 last:border-0 hover:bg-slate-50/70"
                          >
                            <td className="px-3 py-2.5">
                              <div className="flex min-w-0 items-start gap-2">
                                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                                <div className="min-w-0">
                                  <p className="truncate font-bold text-ink">{row.title}</p>
                                  <p className="truncate text-[11px] text-slate-500">
                                    {row.fileName || "—"}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-ink">
                              {formatPeriod(row.periodYear, row.periodMonth)}
                            </td>
                            <td className="px-3 py-2.5 text-ink-soft">
                              {row.createdAt
                                ? new Date(row.createdAt).toLocaleDateString(
                                    fr ? "fr-FR" : "ar-TN",
                                  )
                                : "—"}
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                className={cn(
                                  "inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold",
                                  status.className,
                                )}
                              >
                                {status.label}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">{renderActions(row)}</td>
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
        </section>
      )}
    </div>
  );
}
