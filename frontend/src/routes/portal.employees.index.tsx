import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  MoreVertical,
  Plus,
  Search,
  UsersRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { usePortal } from "@/components/company/portal-context";
import { filterEmployeeActions } from "@/components/company/portal-nav";
import { PortalEmployeeFormDialog } from "@/components/company/PortalEmployeeFormDialog";
import { EmptyState, PortalPermissionGate } from "@/components/company/portal-ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api, type CompanyPortalEmployee } from "@/lib/api";
import { requirePortalPermission } from "@/lib/portal-guards";
import { PortalLtrValue } from "@/components/ui/portal-ltr-value";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import {
  formatPortalContractType,
  formatPortalDate,
  PORTAL_CONTRACT_TYPES,
  formatPortalPosition,
  formatPortalSalary,
} from "@/lib/portal-format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/portal/employees/")({
  beforeLoad: async ({ context }) => {
    await requirePortalPermission(context.queryClient, ["view_employees"]);
  },
  component: () => (
    <PortalPermissionGate anyOf={["view_employees"]}>
      <EmployeesPage />
    </PortalPermissionGate>
  ),
});

function initials(first: string, last: string) {
  return `${(first || "?").charAt(0)}${(last || "?").charAt(0)}`.toUpperCase();
}

function statusMeta(status: string, fr: boolean) {
  if (status === "active") {
    return {
      label: fr ? "Actif" : "نشط",
      className: "bg-emerald-50 text-emerald-700",
      dot: "bg-emerald-500",
    };
  }
  if (status === "suspended") {
    return {
      label: fr ? "Suspendu" : "معلق",
      className: "bg-amber-50 text-amber-800",
      dot: "bg-amber-500",
    };
  }
  return {
    label: fr ? "Parti" : "مغادر",
    className: "bg-slate-100 text-slate-600",
    dot: "bg-slate-400",
  };
}

function EmployeesPage() {
  const { token, locale, portal } = usePortal();
  const fr = locale === "fr";
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "suspended" | "left">("all");
  const [department, setDepartment] = useState("");
  const [contractType, setContractType] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQ, status, pageSize, department, contractType]);

  const hasExtraFilters = Boolean(department.trim() || contractType.trim());

  const query = useQuery({
    queryKey: [
      "portal-employees",
      token,
      page,
      pageSize,
      status,
      debouncedQ,
      department,
      contractType,
    ],
    queryFn: () =>
      api.companyPortalEmployees(
        token,
        page,
        pageSize,
        status === "all" ? undefined : status,
        debouncedQ || undefined,
        {
          department: department.trim() || undefined,
          contractType: contractType.trim() || undefined,
        },
      ),
  });

  const create = useMutation({
    mutationFn: (body: Parameters<typeof api.createCompanyPortalEmployee>[1]) =>
      api.createCompanyPortalEmployee(token, body),
    onSuccess: () => {
      toast.success(fr ? "Employé ajouté" : "تمت إضافة الموظف");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["portal-employees", token] });
      qc.invalidateQueries({ queryKey: ["portal-employees-preview", token] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  const items = query.data?.items || [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="mt-1 grid h-10 w-10 place-items-center rounded-full bg-teal/10 text-teal">
            <UsersRound className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-ink">
              {fr ? "Employés" : "الموظفون"}
            </h1>
            <p className="mt-1 max-w-xl text-sm text-ink-soft">
              {fr
                ? "Gérez les employés de votre entreprise et consultez toutes leurs informations."
                : "إدارة موظفي شركتكم والاطلاع على جميع المعلومات المتعلقة بهم."}
            </p>
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={
              fr
                ? "Rechercher un employé par nom, téléphone, poste…"
                : "ابحث عن موظف بالاسم، رقم الهاتف، المنصب..."
            }
            className="w-full rounded-[12px] border border-line bg-white py-2.5 pe-3 ps-10 text-sm outline-none focus:border-teal"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="rounded-[12px] border border-line bg-white px-3 py-2.5 text-sm font-semibold text-ink"
          >
            <option value="all">{fr ? "Tous les statuts" : "كل الحالات"}</option>
            <option value="active">{fr ? "Actif" : "نشط"}</option>
            <option value="suspended">{fr ? "Suspendu" : "معلق"}</option>
            <option value="left">{fr ? "Parti" : "مغادر"}</option>
          </select>

          <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className={cn(
                  "relative grid h-10 w-10 place-items-center rounded-[12px] border bg-white",
                  hasExtraFilters
                    ? "border-teal text-teal"
                    : "border-line text-ink-soft hover:text-ink",
                )}
                aria-label={fr ? "Filtres" : "تصفية"}
              >
                <Filter className="h-4 w-4" aria-hidden="true" />
                {hasExtraFilters ? (
                  <span className="absolute end-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-teal" />
                ) : null}
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-72 rounded-[14px] border-line bg-white p-3 shadow-md"
            >
              <p className="mb-3 text-xs font-bold uppercase tracking-wide text-ink-soft">
                {fr ? "Filtres" : "تصفية"}
              </p>
              <div className="space-y-3">
                <label className="block text-sm">
                  <span className="mb-1 block text-xs font-bold text-ink-soft">
                    {fr ? "Département" : "القسم"}
                  </span>
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder={fr ? "Ex. Production" : "مثال: الإنتاج"}
                    className="w-full rounded-[10px] border border-line px-3 py-2 text-sm outline-none focus:border-teal"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-xs font-bold text-ink-soft">
                    {fr ? "Type de contrat" : "نوع العقد"}
                  </span>
                  <select
                    value={contractType}
                    onChange={(e) => setContractType(e.target.value)}
                    className="w-full rounded-[10px] border border-line bg-white px-3 py-2 text-sm outline-none focus:border-teal"
                  >
                    <option value="">{fr ? "Tous" : "الكل"}</option>
                    {PORTAL_CONTRACT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {formatPortalContractType(type, locale)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDepartment("");
                      setContractType("");
                    }}
                    disabled={!hasExtraFilters}
                    className="text-xs font-bold text-ink-soft hover:text-ink disabled:opacity-40"
                  >
                    {fr ? "Réinitialiser" : "إعادة تعيين"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltersOpen(false)}
                    className="rounded-[10px] bg-petrol px-3 py-1.5 text-xs font-bold text-white"
                  >
                    {fr ? "Appliquer" : "تطبيق"}
                  </button>
                </div>
              </div>
            </PopoverContent>
          </Popover>

          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-[12px] bg-petrol px-4 py-2.5 text-sm font-bold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {fr ? "Ajouter un employé" : "إضافة موظف"}
          </button>
        </div>
      </div>

      <PortalEmployeeFormDialog
        open={open}
        onOpenChange={setOpen}
        locale={locale}
        pending={create.isPending}
        onSubmit={(payload) => create.mutate(payload)}
      />

      {query.isLoading ? (
        <p className="text-sm text-ink-soft">{fr ? "Chargement…" : "جار التحميل…"}</p>
      ) : query.isError ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {translatePortalApiError(query.error, locale)}
        </p>
      ) : items.length === 0 ? (
        <EmptyState message={fr ? "Aucun employé trouvé." : "لم يتم العثور على موظفين."} />
      ) : (
        <div className="overflow-hidden rounded-[16px] border border-line bg-white">
          <div className="space-y-3 p-3 lg:hidden">
            {items.map((employee) => (
              <EmployeeMobileCard
                key={employee.id}
                employee={employee}
                fr={fr}
                locale={locale}
                actions={filterEmployeeActions(portal.permissions)}
              />
            ))}
          </div>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[920px] text-sm">
              <thead>
                <tr className="border-b border-line bg-[#f8fafa] text-ink-soft">
                  <th className="px-4 py-3 text-start font-semibold">{fr ? "Employé" : "الموظف"}</th>
                  <th className="px-4 py-3 text-start font-semibold">{fr ? "Poste" : "المنصب"}</th>
                  <th className="px-4 py-3 text-start font-semibold">
                    {fr ? "Type de contrat" : "نوع العقد"}
                  </th>
                  <th className="px-4 py-3 text-start font-semibold">
                    {fr ? "Salaire de base" : "الأجر الأساسي"}
                  </th>
                  <th className="px-4 py-3 text-start font-semibold">{fr ? "Statut" : "الحالة"}</th>
                  <th className="px-4 py-3 text-start font-semibold">
                    {fr ? "Date d'entrée" : "تاريخ الانضمام"}
                  </th>
                  <th className="w-14 px-4 py-3 text-start font-semibold">
                    {fr ? "Actions" : "إجراءات"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((employee) => (
                  <EmployeeRow
                    key={employee.id}
                    employee={employee}
                    fr={fr}
                    locale={locale}
                    actions={filterEmployeeActions(portal.permissions)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-ink-soft">
            <p className="font-semibold">
              {total} {fr ? (total > 1 ? "employés" : "employé") : "موظفين"}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="grid h-8 w-8 place-items-center rounded-full border border-line disabled:opacity-40"
              >
                {locale === "ar" ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
              </button>
              <span className="grid h-8 min-w-8 place-items-center rounded-full bg-petrol px-2 font-bold text-white">
                {page}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="grid h-8 w-8 place-items-center rounded-full border border-line disabled:opacity-40"
              >
                {locale === "ar" ? (
                  <ChevronLeft className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>
            </div>
            <label className="flex items-center gap-2 font-semibold">
              <span>{fr ? "Éléments par page" : "عدد العناصر في الصفحة"}</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-[8px] border border-line bg-white px-2 py-1.5 text-ink"
              >
                {[10, 20, 50].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

function EmployeeMobileCard({
  employee,
  fr,
  locale,
  actions,
}: {
  employee: CompanyPortalEmployee;
  fr: boolean;
  locale: "ar" | "fr";
  actions: ReturnType<typeof filterEmployeeActions>;
}) {
  const status = statusMeta(employee.status, fr);
  const avatarColors = [
    "bg-teal/15 text-teal",
    "bg-sky-100 text-sky-700",
    "bg-violet-100 text-violet-700",
    "bg-amber-100 text-amber-800",
  ];
  const color = avatarColors[(employee.firstName?.charCodeAt(0) || 0) % avatarColors.length];

  return (
    <article className="rounded-[14px] border border-line bg-[#f8fafa]/60 p-4">
      <div className="flex items-start justify-between gap-3">
        <Link
          to="/portal/employees/$employeeId"
          params={{ employeeId: employee.id }}
          search={{ tab: "profile" }}
          className="flex min-w-0 flex-1 items-center gap-3"
        >
          <span
            className={cn(
              "grid h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-extrabold",
              color,
            )}
          >
            {initials(employee.firstName, employee.lastName)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-bold text-ink">
              {employee.firstName} {employee.lastName}
            </span>
            <span className="block truncate text-xs text-ink-soft" dir="ltr">
              {employee.phone || employee.email || "—"}
            </span>
          </span>
        </Link>
        <EmployeeActionsMenu employee={employee} fr={fr} actions={actions} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <p className="font-semibold text-ink-soft">{fr ? "Poste" : "المنصب"}</p>
          <p className="mt-0.5 font-semibold text-ink">
            {formatPortalPosition(employee.position, locale)}
          </p>
        </div>
        <div>
          <p className="font-semibold text-ink-soft">{fr ? "Contrat" : "العقد"}</p>
          <p className="mt-0.5 font-semibold text-ink">
            {formatPortalContractType(employee.contractType, locale)}
          </p>
        </div>
        <div>
          <p className="font-semibold text-ink-soft">{fr ? "Salaire" : "الأجر"}</p>
          <p className="mt-0.5 font-semibold text-ink">
            <PortalLtrValue>{formatPortalSalary(employee.baseSalary, locale)}</PortalLtrValue>
          </p>
        </div>
        <div>
          <p className="font-semibold text-ink-soft">{fr ? "Entrée" : "الانضمام"}</p>
          <p className="mt-0.5 font-semibold text-ink">
            <PortalLtrValue>{formatPortalDate(employee.startDate, locale)}</PortalLtrValue>
          </p>
        </div>
      </div>
      <div className="mt-3">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold",
            status.className,
          )}
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", status.dot)} />
          {status.label}
        </span>
      </div>
    </article>
  );
}

function EmployeeActionsMenu({
  employee,
  fr,
  actions,
}: {
  employee: CompanyPortalEmployee;
  fr: boolean;
  actions: ReturnType<typeof filterEmployeeActions>;
}) {
  const navigate = useNavigate();

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-soft outline-none hover:bg-[#eef2f2] hover:text-ink data-[state=open]:bg-teal/10 data-[state=open]:text-teal"
          aria-label={fr ? "Actions" : "إجراءات"}
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side="bottom"
        sideOffset={6}
        collisionPadding={12}
        className="z-[80] w-60 rounded-[14px] border border-line bg-white p-1.5 text-ink shadow-[0_18px_48px_rgba(15,27,45,0.16)]"
      >
        {actions.length === 0 ? (
          <div className="px-3 py-2 text-xs text-ink-soft">
            {fr ? "Aucune action disponible." : "لا توجد إجراءات متاحة."}
          </div>
        ) : (
          actions.map((action) => {
            const Icon = action.icon;
            return (
              <DropdownMenuItem
                key={action.id}
                className="cursor-pointer gap-2.5 rounded-[10px] px-3 py-2.5 text-sm font-semibold text-ink focus:bg-teal/10 focus:text-teal"
                onSelect={() => {
                  void navigate({
                    to: "/portal/employees/$employeeId",
                    params: { employeeId: employee.id },
                    search: {
                      tab: action.id,
                      add: action.openAdd ? 1 : undefined,
                    },
                  });
                }}
              >
                <Icon className="h-4 w-4 shrink-0 text-ink-soft" />
                {fr ? action.fr : action.ar}
              </DropdownMenuItem>
            );
          })
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function EmployeeRow({
  employee,
  fr,
  locale,
  actions,
}: {
  employee: CompanyPortalEmployee;
  fr: boolean;
  locale: "ar" | "fr";
  actions: ReturnType<typeof filterEmployeeActions>;
}) {
  const status = statusMeta(employee.status, fr);
  const avatarColors = [
    "bg-teal/15 text-teal",
    "bg-sky-100 text-sky-700",
    "bg-violet-100 text-violet-700",
    "bg-amber-100 text-amber-800",
  ];
  const color = avatarColors[(employee.firstName?.charCodeAt(0) || 0) % avatarColors.length];

  return (
    <tr className="border-b border-line/70 last:border-0 hover:bg-[#f8fafa]/60">
      <td className="px-4 py-3">
        <Link
          to="/portal/employees/$employeeId"
          params={{ employeeId: employee.id }}
          search={{ tab: "profile" }}
          className="flex items-center gap-3"
        >
          <span
            className={cn(
              "grid h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-extrabold",
              color,
            )}
          >
            {initials(employee.firstName, employee.lastName)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-bold text-ink">
              {employee.firstName} {employee.lastName}
            </span>
            <span className="block truncate text-xs text-ink-soft" dir="ltr">
              {employee.phone || employee.email || "—"}
            </span>
          </span>
        </Link>
      </td>
      <td className="px-4 py-3 text-ink-soft">
        {formatPortalPosition(employee.position, locale)}
      </td>
      <td className="px-4 py-3 font-semibold text-ink">
        {formatPortalContractType(employee.contractType, locale)}
      </td>
      <td className="px-4 py-3 font-semibold text-ink">
        <PortalLtrValue>{formatPortalSalary(employee.baseSalary, locale)}</PortalLtrValue>
      </td>
      <td className="px-4 py-3">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold",
            status.className,
          )}
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", status.dot)} />
          {status.label}
        </span>
      </td>
      <td className="px-4 py-3 text-ink-soft">
        <PortalLtrValue>{formatPortalDate(employee.startDate, locale)}</PortalLtrValue>
      </td>
      <td className="px-4 py-3">
        <EmployeeActionsMenu employee={employee} fr={fr} actions={actions} />
      </td>
    </tr>
  );
}
