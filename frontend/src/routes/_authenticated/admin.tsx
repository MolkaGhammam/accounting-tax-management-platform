import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Save, Search, ShieldCheck, UserCog, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAccess } from "@/hooks/use-access";
import { useI18n } from "@/i18n";
import { api, type AdminUser } from "@/lib/api";

export const Route = createFileRoute("/_authenticated/admin")({
  component: AdminPage,
});

const copy = {
  ar: {
    loading: "جاري التثبت من الصلاحيات...",
    denied: "هذه الصفحة مخصصة للمدير فقط.",
    title: "إدارة المستخدمين",
    subtitle:
      "تم تقليص لوحة الإدارة في هذه النسخة إلى إدارة المستخدمين فقط. إدخال المحتوى سيتم لاحقاً عبر مسار آلي منفصل.",
    search: "ابحث بالاسم، البريد، الهاتف أو المهنة...",
    users: "المستخدمون",
    admins: "المديرون",
    subscribed: "مشتركون",
    name: "المستخدم",
    contact: "الاتصال",
    access: "النفاذ",
    dates: "فترة النفاذ",
    actions: "إجراءات",
    adminRole: "مدير",
    subscribedLabel: "مشترك",
    trialEnds: "نهاية التجربة",
    subscriptionEnds: "نهاية الاشتراك",
    save: "حفظ",
    saving: "جاري الحفظ...",
    saved: "تم تحديث المستخدم.",
    failed: "تعذر تحديث المستخدم.",
    empty: "لا يوجد مستخدمون مطابقون.",
    noName: "دون اسم",
    noJob: "دون مهنة",
    noPhone: "دون هاتف",
    noDate: "غير محدد",
  },
  fr: {
    loading: "Verification des permissions...",
    denied: "Cette page est reservee a l'administrateur.",
    title: "Gestion des utilisateurs",
    subtitle:
      "Dans cette version, l'administration est limitee aux utilisateurs. L'injection du contenu passera plus tard par un flux automatise separe.",
    search: "Rechercher par nom, e-mail, telephone ou metier...",
    users: "Utilisateurs",
    admins: "Admins",
    subscribed: "Abonnes",
    name: "Utilisateur",
    contact: "Contact",
    access: "Acces",
    dates: "Periode d'acces",
    actions: "Actions",
    adminRole: "Admin",
    subscribedLabel: "Abonne",
    trialEnds: "Fin essai",
    subscriptionEnds: "Fin abonnement",
    save: "Enregistrer",
    saving: "Enregistrement...",
    saved: "Utilisateur mis a jour.",
    failed: "Impossible de mettre a jour l'utilisateur.",
    empty: "Aucun utilisateur correspondant.",
    noName: "Sans nom",
    noJob: "Sans metier",
    noPhone: "Sans telephone",
    noDate: "Non renseigne",
  },
};

function AdminPage() {
  const { locale } = useI18n();
  const c = copy[locale];
  const access = useAccess();
  const users = useQuery({ queryKey: ["admin-users"], queryFn: api.adminUsers });
  const [query, setQuery] = useState("");

  const filteredUsers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return users.data || [];
    return (users.data || []).filter((user) =>
      [displayName(user), user.email, user.phone, user.job]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    );
  }, [query, users.data]);

  const adminCount = useMemo(
    () => (users.data || []).filter((user) => user.roles.includes("admin")).length,
    [users.data],
  );
  const subscribedCount = useMemo(
    () => (users.data || []).filter((user) => user.subscriber?.subscribed).length,
    [users.data],
  );

  if (access.isLoading) return <div className="modern-card rounded-[18px] p-6">{c.loading}</div>;
  if (!access.data?.isAdmin)
    return <div className="modern-card rounded-[18px] p-6">{c.denied}</div>;

  return (
    <section className="w-full min-w-0 space-y-4 sm:space-y-5">
      <header className="modern-card w-full min-w-0 rounded-[18px] p-4 sm:rounded-[22px] sm:p-6">
        <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-5">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-2 rounded-full bg-teal/10 px-3 py-1 text-xs font-bold text-teal">
              <UserCog className="h-4 w-4 shrink-0" />
              {c.admins}
            </span>
            <h1 className="mt-3 font-display text-xl font-extrabold leading-snug text-ink sm:mt-4 sm:text-3xl">
              {c.title}
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-soft sm:leading-7">{c.subtitle}</p>
          </div>

          <div className="grid w-full min-w-0 grid-cols-3 gap-2 sm:gap-3 lg:w-auto lg:min-w-[22rem]">
            <Metric icon={Users} label={c.users} value={users.data?.length ?? 0} />
            <Metric icon={ShieldCheck} label={c.admins} value={adminCount} />
            <Metric icon={Crown} label={c.subscribed} value={subscribedCount} />
          </div>
        </div>
      </header>

      <div className="modern-card w-full min-w-0 rounded-[18px] p-3 sm:p-4">
        <label className="relative block min-w-0">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft sm:start-4" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={c.search}
            className="h-11 w-full min-w-0 rounded-[10px] border border-line bg-surface ps-10 pe-3 text-sm text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15 sm:h-12 sm:ps-11 sm:pe-4"
          />
        </label>

        <div className="mt-3 space-y-3 xl:hidden">
          {filteredUsers.map((user) => (
            <UserMobileCard key={user.id} user={user} labels={c} />
          ))}
          {!users.isLoading && filteredUsers.length === 0 ? (
            <p className="rounded-[12px] border border-dashed border-line px-4 py-10 text-center text-sm text-ink-soft">
              {c.empty}
            </p>
          ) : null}
        </div>

        <div className="mt-4 hidden overflow-x-auto rounded-[14px] border border-line xl:block">
          <table className="min-w-[980px] w-full divide-y divide-line text-sm">
            <thead className="bg-surface-2 text-xs font-bold text-ink-soft">
              <tr>
                <th className="px-4 py-3 text-start">{c.name}</th>
                <th className="px-4 py-3 text-start">{c.contact}</th>
                <th className="px-4 py-3 text-start">{c.access}</th>
                <th className="px-4 py-3 text-start">{c.dates}</th>
                <th className="px-4 py-3 text-start">{c.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-surface">
              {filteredUsers.map((user) => (
                <UserRow key={user.id} user={user} labels={c} />
              ))}
              {!users.isLoading && filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-ink-soft">
                    {c.empty}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function Metric({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number }) {
  return (
    <div className="min-w-0 rounded-[12px] border border-line bg-surface-2/70 p-2.5 sm:p-4">
      <Icon className="h-4 w-4 text-teal sm:h-5 sm:w-5" />
      <p className="mt-2 truncate text-[10px] font-bold text-ink-soft sm:mt-3 sm:text-xs">{label}</p>
      <p className="text-lg font-extrabold text-ink sm:text-2xl">{value}</p>
    </div>
  );
}

function UserMobileCard({ user, labels }: { user: AdminUser; labels: (typeof copy)["ar"] }) {
  const queryClient = useQueryClient();
  const [isAdmin, setIsAdmin] = useState(user.roles.includes("admin"));
  const [subscribed, setSubscribed] = useState(Boolean(user.subscriber?.subscribed));
  const [trialEnds, setTrialEnds] = useState(toDateInput(user.subscriber?.trial_ends_at));
  const [subscriptionEnds, setSubscriptionEnds] = useState(
    toDateInput(user.subscriber?.subscription_ends_at),
  );

  const updateUser = useMutation({
    mutationFn: () =>
      api.updateAdminUser(user.id, {
        roles: isAdmin ? ["user", "admin"] : ["user"],
        subscribed,
        trial_ends_at: fromDateInput(trialEnds),
        subscription_ends_at: subscriptionEnds ? fromDateInput(subscriptionEnds) : null,
      }),
    onSuccess: () => {
      toast.success(labels.saved);
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.failed),
  });

  return (
    <article className="w-full min-w-0 rounded-[14px] border border-line bg-surface p-3.5 sm:p-4">
      <p className="break-words font-bold text-ink">{displayName(user) || labels.noName}</p>
      <p className="mt-1 text-xs text-ink-soft">{user.job || labels.noJob}</p>
      <p className="mt-2 break-all text-sm font-semibold text-ink" dir="ltr">
        {user.email}
      </p>
      <p className="mt-1 text-xs text-ink-soft" dir="ltr">
        {user.phone || labels.noPhone}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="inline-flex min-w-0 items-center gap-2 rounded-[10px] border border-line bg-surface-2/60 px-2.5 py-2 text-xs font-bold text-ink-soft">
          <input
            type="checkbox"
            checked={isAdmin}
            onChange={(event) => setIsAdmin(event.target.checked)}
            className="h-4 w-4 shrink-0 accent-teal"
          />
          <span className="truncate">{labels.adminRole}</span>
        </label>
        <label className="inline-flex min-w-0 items-center gap-2 rounded-[10px] border border-line bg-surface-2/60 px-2.5 py-2 text-xs font-bold text-ink-soft">
          <input
            type="checkbox"
            checked={subscribed}
            onChange={(event) => setSubscribed(event.target.checked)}
            className="h-4 w-4 shrink-0 accent-teal"
          />
          <span className="truncate">{labels.subscribedLabel}</span>
        </label>
      </div>
      <div className="mt-3 grid gap-2">
        <DateField label={labels.trialEnds} value={trialEnds} onChange={setTrialEnds} />
        <DateField
          label={labels.subscriptionEnds}
          value={subscriptionEnds}
          onChange={setSubscriptionEnds}
        />
      </div>
      <button
        type="button"
        disabled={updateUser.isPending}
        onClick={() => updateUser.mutate()}
        className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-petrol px-4 text-xs font-bold text-white transition hover:bg-teal disabled:opacity-60"
      >
        <Save className="h-4 w-4 shrink-0" />
        {updateUser.isPending ? labels.saving : labels.save}
      </button>
    </article>
  );
}

function UserRow({ user, labels }: { user: AdminUser; labels: (typeof copy)["ar"] }) {
  const queryClient = useQueryClient();
  const [isAdmin, setIsAdmin] = useState(user.roles.includes("admin"));
  const [subscribed, setSubscribed] = useState(Boolean(user.subscriber?.subscribed));
  const [trialEnds, setTrialEnds] = useState(toDateInput(user.subscriber?.trial_ends_at));
  const [subscriptionEnds, setSubscriptionEnds] = useState(
    toDateInput(user.subscriber?.subscription_ends_at),
  );

  const updateUser = useMutation({
    mutationFn: () =>
      api.updateAdminUser(user.id, {
        roles: isAdmin ? ["user", "admin"] : ["user"],
        subscribed,
        trial_ends_at: fromDateInput(trialEnds),
        subscription_ends_at: subscriptionEnds ? fromDateInput(subscriptionEnds) : null,
      }),
    onSuccess: () => {
      toast.success(labels.saved);
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : labels.failed),
  });

  return (
    <tr>
      <td className="px-4 py-4 align-top">
        <p className="font-bold text-ink">{displayName(user) || labels.noName}</p>
        <p className="mt-1 text-xs text-ink-soft">{user.job || labels.noJob}</p>
      </td>
      <td className="px-4 py-4 align-top">
        <p className="break-all font-semibold text-ink" dir="ltr">
          {user.email}
        </p>
        <p className="mt-1 text-xs text-ink-soft" dir="ltr">
          {user.phone || labels.noPhone}
        </p>
      </td>
      <td className="px-4 py-4 align-top">
        <div className="flex flex-col gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-ink-soft">
            <input
              type="checkbox"
              checked={isAdmin}
              onChange={(event) => setIsAdmin(event.target.checked)}
              className="h-4 w-4 accent-teal"
            />
            {labels.adminRole}
          </label>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-ink-soft">
            <input
              type="checkbox"
              checked={subscribed}
              onChange={(event) => setSubscribed(event.target.checked)}
              className="h-4 w-4 accent-teal"
            />
            {labels.subscribedLabel}
          </label>
        </div>
      </td>
      <td className="px-4 py-4 align-top">
        <div className="grid gap-2 sm:grid-cols-2">
          <DateField label={labels.trialEnds} value={trialEnds} onChange={setTrialEnds} />
          <DateField
            label={labels.subscriptionEnds}
            value={subscriptionEnds}
            onChange={setSubscriptionEnds}
          />
        </div>
      </td>
      <td className="px-4 py-4 align-top">
        <button
          type="button"
          disabled={updateUser.isPending}
          onClick={() => updateUser.mutate()}
          className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-petrol px-4 text-xs font-bold text-white transition hover:bg-teal disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {updateUser.isPending ? labels.saving : labels.save}
        </button>
      </td>
    </tr>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block min-w-0 text-xs font-bold text-ink-soft">
      {label}
      <input
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 h-10 w-full min-w-0 max-w-full rounded-[8px] border border-line bg-surface px-2 text-xs text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15"
      />
    </label>
  );
}

function displayName(user: AdminUser) {
  return user.full_name || `${user.first_name || ""} ${user.last_name || ""}`.trim();
}

function toDateInput(value?: string | null) {
  if (!value) return "";
  return value.slice(0, 10);
}

function fromDateInput(value: string) {
  return value ? new Date(`${value}T23:59:59.000Z`).toISOString() : new Date().toISOString();
}
