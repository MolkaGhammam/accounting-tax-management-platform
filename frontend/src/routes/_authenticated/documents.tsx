import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  FileCheck2,
  FilePlus2,
  FileText,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAccess } from "@/hooks/use-access";
import { useI18n } from "@/i18n";
import { api, type WorkspaceDocument } from "@/lib/api";
import { localizeDocumentTitle, localizeDocumentType } from "@/lib/document-i18n";
import { getWorkspaceConfig, getWorkspaceText } from "@/lib/workspace-config";

export const Route = createFileRoute("/_authenticated/documents")({
  component: DocumentsPage,
});

const MAX_FILE_SIZE = 2 * 1024 * 1024;

const copy = {
  ar: {
    eyebrow: "إدارة الوثائق المشتركة",
    title: "الوثائق المهنية",
    text: "احفظ وثائق العمل في مكان واحد واربطها بالحريف ونوع المهمة.",
    add: "إضافة وثيقة",
    close: "إغلاق",
    search: "ابحث عن وثيقة أو حريف...",
    documentTitle: "عنوان الوثيقة",
    type: "نوع الوثيقة",
    client: "الحريف أو المؤسسة",
    noClient: "دون حريف محدد",
    status: "الحالة",
    draft: "مسودة",
    review: "قيد المراجعة",
    final: "نهائية",
    notes: "ملاحظات",
    file: "الملف المرفق",
    chooseFile: "اختيار ملف حتى 2 م.ب",
    fileTooLarge: "حجم الملف يتجاوز 2 م.ب.",
    save: "حفظ الوثيقة",
    saving: "جاري الحفظ...",
    download: "تنزيل",
    empty: "لا توجد وثائق مطابقة.",
    added: "تمت إضافة الوثيقة.",
    updated: "تم تحديث الوثيقة.",
    deleted: "تم حذف الوثيقة.",
    error: "تعذر إتمام العملية.",
    noFile: "سجل دون ملف مرفق",
  },
  fr: {
    eyebrow: "Gestion documentaire partagée",
    title: "Documents professionnels",
    text: "Centralisez les pièces de travail et rattachez-les au client et au bon type métier.",
    add: "Ajouter un document",
    close: "Fermer",
    search: "Rechercher un document ou un client...",
    documentTitle: "Titre du document",
    type: "Type de document",
    client: "Client ou entreprise",
    noClient: "Sans client",
    status: "Statut",
    draft: "Brouillon",
    review: "En révision",
    final: "Final",
    notes: "Notes",
    file: "Fichier joint",
    chooseFile: "Choisir un fichier jusqu'à 2 Mo",
    fileTooLarge: "Le fichier dépasse la limite de 2 Mo.",
    save: "Enregistrer le document",
    saving: "Enregistrement...",
    download: "Télécharger",
    empty: "Aucun document correspondant.",
    added: "Document ajouté.",
    updated: "Document mis à jour.",
    deleted: "Document supprimé.",
    error: "Impossible de terminer l'opération.",
    noFile: "Fiche sans fichier joint",
  },
};

function DocumentsPage() {
  const { locale } = useI18n();
  const { data: access } = useAccess();
  const queryClient = useQueryClient();
  const c = copy[locale];
  const config = getWorkspaceConfig(access?.profession);
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    title: "",
    document_type: config.documentTypes[0]?.id || "professional-document",
    client_id: "",
    status: "draft" as WorkspaceDocument["status"],
    notes: "",
  });

  const clientsQuery = useQuery({ queryKey: ["workspace-clients"], queryFn: api.workspaceClients });
  const documentsQuery = useQuery({
    queryKey: ["workspace-documents"],
    queryFn: api.workspaceDocuments,
  });
  const createDocument = useMutation({
    mutationFn: async () => {
      if (file && file.size > MAX_FILE_SIZE) throw new Error(c.fileTooLarge);
      const fileData = file ? await fileToBase64(file) : undefined;
      return api.createWorkspaceDocument({
        ...form,
        client_id: form.client_id || null,
        file_name: file?.name || null,
        file_mime: file?.type || null,
        file_size: file?.size || 0,
        file_data_base64: fileData,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-documents"] });
      setForm({
        title: "",
        document_type: config.documentTypes[0]?.id || "professional-document",
        client_id: "",
        status: "draft",
        notes: "",
      });
      setFile(null);
      setFormOpen(false);
      toast.success(c.added);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });
  const updateDocument = useMutation({
    mutationFn: ({ id, status }: { id: string; status: WorkspaceDocument["status"] }) =>
      api.updateWorkspaceDocument(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-documents"] });
      toast.success(c.updated);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });
  const deleteDocument = useMutation({
    mutationFn: api.deleteWorkspaceDocument,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-documents"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-tasks"] });
      toast.success(c.deleted);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const documents = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return documentsQuery.data || [];
    return (documentsQuery.data || []).filter((document) =>
      [document.title, document.client?.name, document.document_type, document.file_name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalized)),
    );
  }, [documentsQuery.data, query]);

  const typeLabel = (type: string) => {
    const known = config.documentTypes.find((item) => item.id === type);
    if (known) return getWorkspaceText(known.label, locale);
    return localizeDocumentType(type, locale);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold text-teal">{c.eyebrow}</p>
          <h1 className="mt-2 font-display text-3xl font-bold text-ink">{c.title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-ink-soft">{c.text}</p>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen((value) => !value)}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white hover:bg-ink"
        >
          {formOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {formOpen ? c.close : c.add}
        </button>
      </header>

      {formOpen ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            createDocument.mutate();
          }}
          className="border border-line bg-surface p-4 shadow-sm sm:p-5"
        >
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Field label={c.documentTitle} className="md:col-span-2">
              <input
                required
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.type}>
              <select
                value={form.document_type}
                onChange={(event) => setForm({ ...form, document_type: event.target.value })}
                className={inputClass}
              >
                {config.documentTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {getWorkspaceText(type.label, locale)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={c.client}>
              <select
                value={form.client_id}
                onChange={(event) => setForm({ ...form, client_id: event.target.value })}
                className={inputClass}
              >
                <option value="">{c.noClient}</option>
                {(clientsQuery.data || [])
                  .filter((client) => client.status === "active")
                  .map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={c.status}>
              <select
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as WorkspaceDocument["status"] })
                }
                className={inputClass}
              >
                <option value="draft">{c.draft}</option>
                <option value="review">{c.review}</option>
                <option value="final">{c.final}</option>
              </select>
            </Field>
            <Field label={c.notes} className="md:col-span-2">
              <input
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.file}>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 border border-dashed border-line bg-surface-2 px-3 text-xs font-medium text-ink-soft hover:border-teal">
                <Upload className="h-4 w-4 shrink-0 text-teal" />
                <span className="truncate">{file?.name || c.chooseFile}</span>
                <input
                  type="file"
                  className="sr-only"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                  onChange={(event) => {
                    const nextFile = event.target.files?.[0] || null;
                    if (nextFile && nextFile.size > MAX_FILE_SIZE) {
                      toast.error(c.fileTooLarge);
                      event.target.value = "";
                      return;
                    }
                    setFile(nextFile);
                  }}
                />
              </label>
            </Field>
            <div className="flex items-end">
              <button
                disabled={createDocument.isPending || !form.title.trim()}
                className="min-h-11 w-full rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-petrol disabled:opacity-50"
              >
                {createDocument.isPending ? c.saving : c.save}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      <label className="relative block max-w-xl">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={c.search}
          className={`${inputClass} ps-10`}
        />
      </label>

      <section className="divide-y divide-line border border-line bg-surface">
        {documents.map((document) => (
          <article
            key={document.id}
            className="grid gap-3 p-4 lg:grid-cols-[auto_minmax(0,1fr)_auto_auto] lg:items-center"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-[8px] bg-surface-2 text-teal">
              {document.status === "final" ? (
                <FileCheck2 className="h-5 w-5" />
              ) : document.file_name ? (
                <FileText className="h-5 w-5" />
              ) : (
                <FolderOpen className="h-5 w-5" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-ink">
                {localizeDocumentTitle(document, locale)}
              </h2>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-soft">
                <span>{typeLabel(document.document_type)}</span>
                <span>{document.client?.name || c.noClient}</span>
                <span>{document.file_name || c.noFile}</span>
              </p>
            </div>
            <div className="flex flex-col gap-2 border-t border-line/60 pt-3 sm:flex-row sm:items-center sm:justify-between lg:contents lg:border-0 lg:pt-0">
              <select
                value={document.status}
                onChange={(event) =>
                  updateDocument.mutate({
                    id: document.id,
                    status: event.target.value as WorkspaceDocument["status"],
                  })
                }
                className="min-h-9 w-full border border-line bg-surface px-2 text-xs font-bold text-ink outline-none focus:border-teal sm:w-auto"
              >
                <option value="draft">{c.draft}</option>
                <option value="review">{c.review}</option>
                <option value="final">{c.final}</option>
              </select>
              <div className="flex items-center gap-2">
                {document.file_name ? (
                  <button
                    type="button"
                    onClick={() =>
                      api
                        .downloadWorkspaceDocument(document.id, document.file_name || "document")
                        .catch((error) =>
                          toast.error(error instanceof Error ? error.message : c.error),
                        )
                    }
                    className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 border border-line px-3 text-xs font-bold text-ink hover:border-teal hover:text-teal sm:flex-none"
                  >
                    <Download className="h-4 w-4" />
                    {c.download}
                  </button>
                ) : (
                  <span className="flex h-9 w-9 items-center justify-center text-ink-soft">
                    <FilePlus2 className="h-4 w-4" />
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => deleteDocument.mutate(document.id)}
                  className="flex h-9 w-9 items-center justify-center text-ink-soft hover:bg-red-50 hover:text-red-700"
                  aria-label={c.deleted}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </article>
        ))}
        {!documents.length ? (
          <p className="px-4 py-12 text-center text-sm text-ink-soft">{c.empty}</p>
        ) : null}
      </section>
    </div>
  );
}

function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`text-xs font-bold text-ink-soft ${className}`}>
      {label}
      <span className="mt-2 block">{children}</span>
    </label>
  );
}

const inputClass =
  "min-h-11 w-full rounded-[8px] border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/10";

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(
        String(reader.result || "")
          .split(",")
          .pop() || "",
      );
    reader.onerror = () => reject(new Error("Unable to read this file."));
    reader.readAsDataURL(file);
  });
}
