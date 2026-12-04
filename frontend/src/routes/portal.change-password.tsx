import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/BrandMark";
import { LangSwitch } from "@/components/LangSwitch";
import { usePortal } from "@/components/company/portal-context";
import { useI18n } from "@/i18n";
import { portalLandingPath } from "@/components/company/portal-nav";
import { api } from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { portalBootstrapQueryKey } from "@/lib/portal-guards";

export const Route = createFileRoute("/portal/change-password")({
  component: ChangePasswordPage,
});

const copy = {
  fr: {
    title: "Créer un nouveau mot de passe",
    subtitle:
      "Pour sécuriser votre accès, choisissez un nouveau mot de passe avant d'entrer dans le portail.",
    next: "Nouveau mot de passe",
    confirm: "Confirmer le nouveau mot de passe",
    submit: "Enregistrer et continuer",
    mismatch: "Les deux mots de passe ne correspondent pas.",
    tooShort: "Le nouveau mot de passe doit contenir au moins 6 caractères.",
    success: "Mot de passe mis à jour",
    error: "Impossible de changer le mot de passe.",
  },
  ar: {
    title: "إنشاء كلمة مرور جديدة",
    subtitle: "لتأمين دخولكم، اختاروا كلمة مرور جديدة قبل الدخول إلى البوابة.",
    next: "كلمة المرور الجديدة",
    confirm: "تأكيد كلمة المرور الجديدة",
    submit: "حفظ والمتابعة",
    mismatch: "كلمتا المرور غير متطابقتين.",
    tooShort: "يجب أن تحتوي كلمة المرور الجديدة على 6 أحرف على الأقل.",
    success: "تم تحديث كلمة المرور",
    error: "تعذر تغيير كلمة المرور.",
  },
};

function ChangePasswordPage() {
  const { dir } = useI18n();
  const { token, locale, portal, logout } = usePortal();
  const fr = locale === "fr";
  const c = copy[locale];
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const save = useMutation({
    mutationFn: () => api.companyPortalChangePassword(token, { newPassword }),
    onSuccess: async () => {
      toast.success(c.success);
      qc.setQueryData(
        portalBootstrapQueryKey(token),
        (old: typeof portal | undefined) =>
          old ? { ...old, mustChangePassword: false } : old,
      );
      await qc.invalidateQueries({ queryKey: portalBootstrapQueryKey(token) });
      navigate({ to: portalLandingPath(portal.permissions), replace: true });
    },
    onError: (error: unknown) => {
      toast.error(translatePortalApiError(error, locale));
    },
  });

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-paper px-4 py-8 text-ink"
      dir={dir}
      lang={locale === "ar" ? "ar-TN" : "fr-FR"}
    >
      <div className="w-full max-w-md rounded-[18px] border border-line bg-surface p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <BrandMark />
          <div className="flex items-center gap-2">
            <LangSwitch />
            <button
              type="button"
              onClick={logout}
              className="text-xs font-bold text-ink-soft hover:text-ink hover:underline"
            >
              {fr ? "Se déconnecter" : "تسجيل الخروج"}
            </button>
          </div>
        </div>

        <div className="mb-4 flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-teal/10 text-teal">
            <LockKeyhole className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-display text-xl font-extrabold text-ink">{c.title}</h1>
            <p className="mt-1 text-sm leading-6 text-ink-soft">{c.subtitle}</p>
            {portal.loginEmail ? (
              <p className="mt-1 text-xs font-semibold text-ink" dir="ltr">
                {portal.loginEmail}
              </p>
            ) : null}
          </div>
        </div>

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (newPassword.length < 6) {
              toast.error(c.tooShort);
              return;
            }
            if (newPassword !== confirmPassword) {
              toast.error(c.mismatch);
              return;
            }
            save.mutate();
          }}
        >
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-soft">{c.next}</span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="min-h-11 w-full rounded-[10px] border border-line px-3 text-sm"
              dir="ltr"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-soft">{c.confirm}</span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="min-h-11 w-full rounded-[10px] border border-line px-3 text-sm"
              dir="ltr"
            />
          </label>
          <button
            type="submit"
            disabled={save.isPending}
            className="mt-2 min-h-11 w-full rounded-[10px] bg-petrol text-sm font-bold text-white disabled:opacity-50"
          >
            {c.submit}
          </button>
        </form>
      </div>
    </main>
  );
}
