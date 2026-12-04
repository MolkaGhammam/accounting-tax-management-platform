import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BriefcaseBusiness, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n";
import { api, type Profession } from "@/lib/api";
import { getWorkspaceText, professionValues, workspaceConfigs } from "@/lib/workspace-config";

const copy = {
  ar: {
    eyebrow: "إعداد فضاء العمل",
    title: "اختر المجال الذي يطابق عملك",
    text: "ستبقى كل خدمات المنصة متاحة، وسنكيّف لوحة القيادة والمهام والوثائق واقتراحات المساعد مع اختيارك.",
    save: "إنشاء فضاء العمل",
    saving: "جاري الحفظ...",
    success: "تم إعداد فضاء العمل.",
    error: "تعذر حفظ فضاء العمل.",
  },
  fr: {
    eyebrow: "Configuration de l'espace",
    title: "Choisissez le profil qui correspond à votre activité",
    text: "Tous les services restent accessibles. Le tableau de bord, les tâches, documents et suggestions seront adaptés à votre choix.",
    save: "Créer mon espace",
    saving: "Enregistrement...",
    success: "Votre espace de travail est prêt.",
    error: "Impossible d'enregistrer cet espace.",
  },
};

export function WorkspaceSetup() {
  const { locale } = useI18n();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Profession>("comptable");
  const c = copy[locale];

  const update = useMutation({
    mutationFn: () => api.updateProfile({ profession: selected }),
    onSuccess: (access) => {
      queryClient.setQueryData(["access"], {
        ...access,
        trialEndsAt: access.trialEndsAt ? new Date(access.trialEndsAt) : null,
      });
      toast.success(c.success);
    },
    onError: () => toast.error(c.error),
  });

  return (
    <section className="modern-card mx-auto max-w-5xl overflow-hidden rounded-[24px]">
      <div className="border-b border-line bg-petrol px-5 py-6 text-white sm:px-8">
        <p className="text-xs font-bold text-teal">{c.eyebrow}</p>
        <h1 className="mt-2 font-display text-2xl font-bold sm:text-3xl">{c.title}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-white/75">{c.text}</p>
      </div>

      <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-8 lg:grid-cols-3">
        {professionValues.map((profession) => {
          const config = workspaceConfigs[profession];
          const active = selected === profession;
          return (
            <button
              key={profession}
              type="button"
              onClick={() => setSelected(profession)}
              className={`min-h-32 border p-4 text-start transition ${
                active
                  ? "border-teal bg-teal/5 shadow-sm"
                  : "border-line bg-surface hover:border-teal/60"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-surface-2 text-teal">
                  <BriefcaseBusiness className="h-5 w-5" />
                </span>
                {active ? <CheckCircle2 className="h-5 w-5 text-teal" /> : null}
              </div>
              <h2 className="mt-4 font-display text-base font-bold text-ink">
                {getWorkspaceText(config.shortLabel, locale)}
              </h2>
              <p className="mt-1 text-xs leading-5 text-ink-soft">
                {getWorkspaceText(config.description, locale)}
              </p>
            </button>
          );
        })}
      </div>

      <div className="flex justify-end border-t border-line bg-surface-2/60 px-5 py-4 sm:px-8">
        <button
          type="button"
          onClick={() => update.mutate()}
          disabled={update.isPending}
          className="inline-flex min-h-11 items-center gap-2 rounded-[8px] bg-petrol px-5 text-sm font-bold text-white transition hover:bg-ink disabled:opacity-60"
        >
          <CheckCircle2 className="h-4 w-4" />
          {update.isPending ? c.saving : c.save}
        </button>
      </div>
    </section>
  );
}

export function WorkspaceSwitcher({ profession }: { profession: Profession }) {
  const { locale } = useI18n();
  const queryClient = useQueryClient();
  const update = useMutation({
    mutationFn: (nextProfession: Profession) => api.updateProfile({ profession: nextProfession }),
    onSuccess: (access) => {
      queryClient.setQueryData(["access"], {
        ...access,
        trialEndsAt: access.trialEndsAt ? new Date(access.trialEndsAt) : null,
      });
    },
    onError: () => toast.error(copy[locale].error),
  });

  return (
    <label className="hidden items-center gap-2 border-s border-line ps-3 xl:flex">
      <BriefcaseBusiness className="h-4 w-4 text-teal" />
      <span className="sr-only">{copy[locale].eyebrow}</span>
      <select
        value={profession}
        disabled={update.isPending}
        onChange={(event) => update.mutate(event.target.value as Profession)}
        className="max-w-36 bg-transparent text-xs font-bold text-ink outline-none"
      >
        {professionValues.map((value) => (
          <option key={value} value={value}>
            {getWorkspaceText(workspaceConfigs[value].shortLabel, locale)}
          </option>
        ))}
      </select>
    </label>
  );
}
