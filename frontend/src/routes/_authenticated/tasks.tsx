import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock3,
  FileText,
  Filter,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAccess } from "@/hooks/use-access";
import { useI18n } from "@/i18n";
import { api, type WorkspaceTask } from "@/lib/api";
import {
  getWorkspaceConfig,
  getWorkspaceText,
  type TaskTemplateConfig,
} from "@/lib/workspace-config";

export const Route = createFileRoute("/_authenticated/tasks")({
  component: TasksPage,
});

const copy = {
  ar: {
    eyebrow: "تنظيم العمل",
    title: "المهام والآجال",
    text: "أنشئ مهمة من نموذج مهني، اربطها بالحريف والوثائق، ثم تابع إنجازها.",
    newTask: "مهمة جديدة",
    close: "إغلاق",
    templates: "نماذج مناسبة لفضائك",
    titleField: "عنوان المهمة",
    client: "الحريف أو المؤسسة",
    noClient: "دون حريف محدد",
    deadline: "الأجل",
    status: "الحالة",
    notes: "ملاحظات",
    documents: "الوثائق المرتبطة",
    noDocuments: "لا توجد وثائق بعد.",
    save: "حفظ المهمة",
    saving: "جاري الحفظ...",
    all: "الكل",
    todo: "للإنجاز",
    inProgress: "قيد الإنجاز",
    done: "مكتملة",
    noDeadline: "دون أجل",
    empty: "لا توجد مهام في هذا العرض.",
    added: "تمت إضافة المهمة.",
    updated: "تم تحديث المهمة.",
    deleted: "تم حذف المهمة.",
    error: "تعذر إتمام العملية.",
    assignedToYou: "مسندة إليك",
  },
  fr: {
    eyebrow: "Organisation du travail",
    title: "Tâches et échéances",
    text: "Créez une tâche depuis un modèle métier, liez client et documents, puis suivez son avancement.",
    newTask: "Nouvelle tâche",
    close: "Fermer",
    templates: "Modèles adaptés à votre espace",
    titleField: "Titre de la tâche",
    client: "Client ou entreprise",
    noClient: "Sans client",
    deadline: "Échéance",
    status: "Statut",
    notes: "Notes",
    documents: "Documents liés",
    noDocuments: "Aucun document disponible.",
    save: "Enregistrer la tâche",
    saving: "Enregistrement...",
    all: "Toutes",
    todo: "À faire",
    inProgress: "En cours",
    done: "Terminées",
    noDeadline: "Sans échéance",
    empty: "Aucune tâche dans cette vue.",
    added: "Tâche ajoutée.",
    updated: "Tâche mise à jour.",
    deleted: "Tâche supprimée.",
    error: "Impossible de terminer l'opération.",
    assignedToYou: "Assignée à vous",
  },
};

type TaskStatusFilter = "all" | WorkspaceTask["status"];

function TasksPage() {
  const { locale } = useI18n();
  const { data: access } = useAccess();
  const queryClient = useQueryClient();
  const config = getWorkspaceConfig(access?.profession);
  const c = copy[locale];
  const [formOpen, setFormOpen] = useState(false);
  const [filter, setFilter] = useState<TaskStatusFilter>("all");
  const [form, setForm] = useState({
    title: "",
    client_id: "",
    deadline: "",
    status: "todo" as WorkspaceTask["status"],
    notes: "",
    category: "general",
    template_id: "",
    related_documents: [] as string[],
  });

  const clientsQuery = useQuery({ queryKey: ["workspace-clients"], queryFn: api.workspaceClients });
  const tasksQuery = useQuery({ queryKey: ["workspace-tasks"], queryFn: api.workspaceTasks });
  const documentsQuery = useQuery({
    queryKey: ["workspace-documents"],
    queryFn: api.workspaceDocuments,
  });
  const createTask = useMutation({
    mutationFn: () =>
      api.createWorkspaceTask({
        ...form,
        client_id: form.client_id || null,
        deadline: form.deadline || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-tasks"] });
      resetForm();
      setFormOpen(false);
      toast.success(c.added);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });
  const updateTask = useMutation({
    mutationFn: ({ id, status }: { id: string; status: WorkspaceTask["status"] }) =>
      api.updateWorkspaceTask(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-tasks"] });
      toast.success(c.updated);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });
  const deleteTask = useMutation({
    mutationFn: api.deleteWorkspaceTask,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspace-tasks"] });
      toast.success(c.deleted);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  function resetForm() {
    setForm({
      title: "",
      client_id: "",
      deadline: "",
      status: "todo",
      notes: "",
      category: "general",
      template_id: "",
      related_documents: [],
    });
  }

  function chooseTemplate(template: TaskTemplateConfig) {
    const deadline = new Date(Date.now() + template.defaultDays * 86400000);
    setForm({
      ...form,
      title: getWorkspaceText(template.title, locale),
      deadline: deadline.toISOString().slice(0, 10),
      category: template.category,
      template_id: template.id,
    });
    setFormOpen(true);
  }

  const tasks = useMemo(
    () => (tasksQuery.data || []).filter((task) => filter === "all" || task.status === filter),
    [filter, tasksQuery.data],
  );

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
          {formOpen ? c.close : c.newTask}
        </button>
      </header>

      <section>
        <h2 className="mb-3 text-xs font-bold text-ink-soft">{c.templates}</h2>
        <div className="flex gap-2 overflow-x-auto pb-2">
          {config.taskTemplates.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => chooseTemplate(template)}
              className={`shrink-0 border px-3 py-2 text-start text-xs font-bold transition hover:border-teal hover:text-teal ${
                form.template_id === template.id
                  ? "border-teal bg-teal/5 text-teal"
                  : "border-line bg-surface text-ink"
              }`}
            >
              <Plus className="me-2 inline h-3.5 w-3.5" />
              {getWorkspaceText(template.title, locale)}
            </button>
          ))}
        </div>
      </section>

      {formOpen ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            createTask.mutate();
          }}
          className="border border-line bg-surface p-4 shadow-sm sm:p-5"
        >
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Field label={c.titleField} className="md:col-span-2">
              <input
                required
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                className={inputClass}
              />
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
            <Field label={c.deadline}>
              <input
                type="date"
                value={form.deadline}
                onChange={(event) => setForm({ ...form, deadline: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.status}>
              <select
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as WorkspaceTask["status"] })
                }
                className={inputClass}
              >
                <option value="todo">{c.todo}</option>
                <option value="in_progress">{c.inProgress}</option>
                <option value="done">{c.done}</option>
              </select>
            </Field>
            <Field label={c.notes} className="md:col-span-2">
              <input
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={c.documents}>
              <div className="max-h-28 overflow-y-auto border border-line bg-surface-2/50 p-2">
                {(documentsQuery.data || []).length ? (
                  (documentsQuery.data || []).map((document) => (
                    <label
                      key={document.id}
                      className="flex cursor-pointer items-start gap-2 border-b border-line/70 px-1 py-2 last:border-0"
                    >
                      <input
                        type="checkbox"
                        checked={form.related_documents.includes(document.id)}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            related_documents: event.target.checked
                              ? [...form.related_documents, document.id]
                              : form.related_documents.filter((id) => id !== document.id),
                          })
                        }
                        className="mt-0.5 accent-teal"
                      />
                      <span className="line-clamp-2 text-xs font-medium text-ink">
                        {document.title}
                      </span>
                    </label>
                  ))
                ) : (
                  <p className="px-1 py-2 text-xs font-normal text-ink-soft">{c.noDocuments}</p>
                )}
              </div>
            </Field>
            <div className="flex items-end">
              <button
                disabled={createTask.isPending || !form.title.trim()}
                className="min-h-11 w-full rounded-[8px] bg-teal px-4 text-sm font-bold text-white hover:bg-petrol disabled:opacity-50"
              >
                {createTask.isPending ? c.saving : c.save}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      <div className="flex items-center gap-2 overflow-x-auto border-b border-line pb-3">
        <Filter className="h-4 w-4 shrink-0 text-ink-soft" />
        {(["all", "todo", "in_progress", "done"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`shrink-0 px-3 py-1.5 text-xs font-bold ${
              filter === value ? "bg-petrol text-white" : "bg-surface-2 text-ink-soft"
            }`}
          >
            {value === "all"
              ? c.all
              : value === "todo"
                ? c.todo
                : value === "in_progress"
                  ? c.inProgress
                  : c.done}
          </button>
        ))}
      </div>

      <section className="divide-y divide-line border border-line bg-surface">
        {tasks.map((task) => {
          const StatusIcon =
            task.status === "done" ? CheckCircle2 : task.status === "in_progress" ? Clock3 : Circle;
          return (
            <article
              key={task.id}
              className="grid gap-3 p-4 lg:grid-cols-[auto_minmax(0,1fr)_auto_auto] lg:items-center"
            >
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-[8px] ${
                  task.status === "done"
                    ? "bg-teal/10 text-teal"
                    : task.status === "in_progress"
                      ? "bg-blue-50 text-blue-700"
                      : "bg-amber-50 text-amber-700"
                }`}
              >
                <StatusIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-ink">{task.title}</h2>
                  <span className="bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-ink-soft">
                    {task.category}
                  </span>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-ink-soft">
                  <span>{task.client?.name || c.noClient}</span>
                  <span>{c.assignedToYou}</span>
                  {task.related_documents.length ? (
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5" />
                      {task.related_documents.length}
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="flex flex-col gap-2 border-t border-line/60 pt-3 sm:flex-row sm:items-center sm:justify-between lg:contents lg:border-0 lg:pt-0">
                <p className="inline-flex items-center gap-2 text-xs font-medium text-ink-soft">
                  <CalendarClock className="h-4 w-4 text-teal" />
                  {task.deadline ? formatDate(task.deadline, locale) : c.noDeadline}
                </p>
                <div className="flex items-center gap-2">
                  <select
                    value={task.status}
                    onChange={(event) =>
                      updateTask.mutate({
                        id: task.id,
                        status: event.target.value as WorkspaceTask["status"],
                      })
                    }
                    className="min-h-9 w-full border border-line bg-surface px-2 text-xs font-bold text-ink outline-none focus:border-teal sm:w-auto"
                  >
                    <option value="todo">{c.todo}</option>
                    <option value="in_progress">{c.inProgress}</option>
                    <option value="done">{c.done}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => deleteTask.mutate(task.id)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center text-ink-soft hover:bg-red-50 hover:text-red-700"
                    aria-label={c.deleted}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
        {!tasks.length ? (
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

function formatDate(value: string, locale: "ar" | "fr") {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-TN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}
