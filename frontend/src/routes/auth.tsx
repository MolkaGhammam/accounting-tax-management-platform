import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "@/components/BrandMark";
import { LangSwitch } from "@/components/LangSwitch";
import { useI18n } from "@/i18n";
import {
  api,
  getCompanyToken,
  getToken,
  setCompanyToken,
  setToken,
} from "@/lib/api";
import { portalLandingPath } from "@/components/company/portal-nav";
import { translatePortalApiError } from "@/lib/portal-api-errors";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "الدخول - منصة القانون الذكي" },
      {
        name: "description",
        content:
          "ادخل إلى منصة القانون الذكي لتصفح القوانين التونسية، بدءا بقانون الشغل والاتفاقيات المشتركة.",
      },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { locale, dir } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const c = authCopy[locale];

  useEffect(() => {
    if (getToken()) {
      navigate({ to: "/dashboard", replace: true });
      return;
    }
    if (getCompanyToken()) {
      navigate({ to: "/portal", replace: true });
    }
  }, [navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await api.login(email, password);
      setToken(result.token);
      toast.success(c.loginSuccess);
      navigate({ to: "/dashboard", replace: true });
    } catch {
      try {
        const result = await api.companyPortalLogin(email.trim(), password);
        setCompanyToken(result.token);
        toast.success(c.loginSuccess);
        navigate({
          to: result.mustChangePassword
            ? "/portal/change-password"
            : portalLandingPath(result.permissions),
          replace: true,
        });
      } catch (companyErr) {
        toast.error(translatePortalApiError(companyErr, locale));
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="h-svh max-h-svh overflow-hidden bg-paper" dir={dir}>
      <div className="app-container flex h-full flex-col py-4">
        <header className="flex shrink-0 items-center justify-between gap-3">
          <BrandMark />
          <LangSwitch />
        </header>

        <section className="grid min-h-0 flex-1 items-center gap-6 py-4 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-8 lg:py-5">
          <div className="hidden min-h-0 lg:block">
            <span className="inline-flex items-center gap-2 rounded-full border border-teal/25 bg-teal/10 px-3 py-1 text-xs font-semibold text-teal">
              <ShieldCheck className="h-3.5 w-3.5" />
              {c.badge}
            </span>
            <h1 className="mt-3 max-w-2xl font-display text-3xl font-bold leading-tight text-ink xl:text-4xl">
              {c.heroTitle}
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-7 text-ink-soft">{c.heroText}</p>

            <div className="mt-5 grid max-w-2xl gap-2.5 sm:grid-cols-3">
              {c.benefits.map(({ title, text }, index) => (
                <div
                  key={title}
                  className="rounded-[16px] border border-line bg-surface/80 p-3 shadow-sm"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-[12px] bg-teal/10 text-teal">
                    {index === 0 ? (
                      <BookOpen className="h-3.5 w-3.5" />
                    ) : index === 1 ? (
                      <LockKeyhole className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <h2 className="mt-2 font-display text-sm font-bold text-ink">{title}</h2>
                  <p className="mt-1 text-xs leading-5 text-ink-soft">{text}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="modern-card mx-auto w-full max-w-[26rem] overflow-hidden rounded-[24px]">
            <div className="border-b border-line bg-petrol px-5 py-4 text-white sm:px-6">
              <p className="text-xs font-semibold text-teal">{c.cardEyebrow}</p>
              <h1 className="mt-1.5 font-display text-xl font-bold sm:text-2xl">{c.loginTitle}</h1>
              <p className="mt-1.5 text-sm leading-5 text-white/72">{c.loginSubtitle}</p>
            </div>

            <div className="p-4 sm:p-5">
              <form onSubmit={handleSubmit} className="space-y-2.5">
                <Field icon={Mail} label={c.email}>
                  <input
                    type="email"
                    required
                    placeholder={c.emailPlaceholder}
                    value={email}
                    onChange={(e) => {
                      e.target.setCustomValidity("");
                      setEmail(e.target.value);
                    }}
                    onInvalid={(e) => {
                      e.currentTarget.setCustomValidity(c.fieldRequired);
                    }}
                    className={inputClass}
                    dir="ltr"
                  />
                </Field>
                <Field icon={LockKeyhole} label={c.password}>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder={c.passwordPlaceholder}
                    value={password}
                    onChange={(e) => {
                      e.target.setCustomValidity("");
                      setPassword(e.target.value);
                    }}
                    onInvalid={(e) => {
                      const el = e.currentTarget;
                      if (!el.value) {
                        el.setCustomValidity(c.fieldRequired);
                      } else if (el.validity.tooShort) {
                        el.setCustomValidity(c.passwordTooShort);
                      } else {
                        el.setCustomValidity(c.fieldRequired);
                      }
                    }}
                    className={inputClass}
                    dir="ltr"
                  />
                </Field>

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-petrol px-4 text-sm font-bold text-white shadow-lg shadow-petrol/15 transition hover:bg-ink disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? c.wait : c.submitLogin}
                  {!loading && (
                    <ArrowLeft className={`h-4 w-4 ${locale === "fr" ? "rotate-180" : ""}`} />
                  )}
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

const inputClass =
  "h-11 w-full rounded-[12px] border border-line bg-surface-2 px-3 text-sm text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-teal focus:bg-surface focus:ring-2 focus:ring-teal/15";

function Field({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Mail;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-2 text-xs font-bold text-ink-soft">
        <Icon className="h-3.5 w-3.5 text-teal" />
        {label}
      </span>
      {children}
    </label>
  );
}

const authCopy = {
  ar: {
    badge: "منصة تونسية ذكية للقوانين",
    heroTitle: "ادخل إلى مرجع قانوني تونسي منظم، محمي، ومصمم للبحث السريع.",
    heroText:
      "تبدأ المنصة بقانون الشغل والاتفاقيات المشتركة، ثم تتوسع تدريجيا لتغطي بقية فروع القانون التونسي في تجربة واحدة واضحة.",
    cardEyebrow: "دخول آمن",
    loginTitle: "تسجيل الدخول",
    loginSubtitle: "واصل إلى المكتبة القانونية ومساحات العمل من حسابك.",
    email: "البريد الإلكتروني",
    emailPlaceholder: "name@example.com",
    password: "كلمة السر",
    passwordPlaceholder: "6 أحرف على الأقل",
    fieldRequired: "يرجى تعبئة هذا الحقل.",
    passwordTooShort: "كلمة السر يجب أن تحتوي على 6 أحرف على الأقل.",
    submitLogin: "دخول المنصة",
    wait: "يرجى الانتظار...",
    loginSuccess: "تم تسجيل الدخول بنجاح.",
    genericError: "حدث خطأ غير متوقع.",
    companyExpired: "انتهت صلاحية هذا الوصول. اطلب وصولاً جديداً من محاسبك.",
    companyRevoked: "تم إلغاء هذا الوصول. اتصل بمحاسبك.",
    companyDisabled: "هذا الوصول غير متاح. اتصل بمحاسبك.",
    benefits: [
      { title: "مكتبة قانونية", text: "قوانين ومجلات واتفاقيات مرتبة حسب المجال والمسار." },
      { title: "قراءة محمية", text: "نصوص قانونية داخل قارئ مخصص للمشتركين." },
      { title: "مساحات عمل", text: "إدارة الشركات والملفات والموظفين مع مساعد ذكي." },
    ],
  },
  fr: {
    badge: "Plateforme juridique tunisienne intelligente",
    heroTitle:
      "Accédez à un référentiel juridique tunisien structuré, protégé et rapide à explorer.",
    heroText:
      "La plateforme démarre avec le droit du travail et les conventions collectives, puis s'étend progressivement aux autres branches du droit tunisien.",
    cardEyebrow: "Accès sécurisé",
    loginTitle: "Connexion",
    loginSubtitle: "Retrouvez votre bibliothèque juridique et vos espaces de travail.",
    email: "Adresse e-mail",
    emailPlaceholder: "nom@example.com",
    password: "Mot de passe",
    passwordPlaceholder: "6 caractères minimum",
    fieldRequired: "Veuillez renseigner ce champ.",
    passwordTooShort: "Le mot de passe doit contenir au moins 6 caractères.",
    submitLogin: "Se connecter",
    wait: "Veuillez patienter...",
    loginSuccess: "Connexion réussie.",
    genericError: "Une erreur est survenue.",
    companyExpired: "Cet accès a expiré. Contactez votre comptable pour un nouvel accès.",
    companyRevoked: "Cet accès a été révoqué. Contactez votre comptable.",
    companyDisabled: "Cet accès n'est plus disponible. Contactez votre comptable.",
    benefits: [
      { title: "Bibliothèque claire", text: "Lois, codes et conventions organisés par parcours." },
      { title: "Lecture protégée", text: "Textes juridiques dans un lecteur réservé." },
      { title: "Espaces de travail", text: "Sociétés, dossiers, employés et assistant intelligent." },
    ],
  },
} as const;
