import { createFileRoute } from "@tanstack/react-router";
import { Clock3, MessageSquareText, ShieldCheck, Sparkles } from "lucide-react";
import { useI18n } from "@/i18n";

export const Route = createFileRoute("/_authenticated/consultations")({
  component: ConsultationsComingSoonPage,
});

const copy = {
  ar: {
    badge: "قيد التحضير",
    title: "الاستشارات القانونية قيد التحضير",
    subtitle:
      "سنفتح هذا القسم لاحقاً بعد تجهيز تجربة موثوقة للربط بين المستخدمين والخبراء القانونيين.",
    note: "في هذه النسخة ركّزنا على المكتبة، مساحات العمل، والمساعد الذكي.",
    items: ["اختيار خبير مناسب", "إدارة طلبات الاستشارة", "متابعة الملفات والمواعيد"],
  },
  fr: {
    badge: "En préparation",
    title: "Les consultations juridiques sont en préparation",
    subtitle:
      "Cette section sera ouverte plus tard avec une expérience fiable pour connecter les utilisateurs aux experts juridiques.",
    note: "Dans cette version, nous priorisons la bibliothèque, les espaces de travail et l'assistant intelligent.",
    items: ["Choisir le bon expert", "Gérer les demandes", "Suivre les dossiers et échéances"],
  },
};

function ConsultationsComingSoonPage() {
  const { locale } = useI18n();
  const c = copy[locale];

  return (
    <section className="mx-auto max-w-5xl">
      <div className="modern-card overflow-hidden rounded-[22px] px-6 py-14 text-center sm:px-10">
        <span className="mx-auto inline-flex items-center gap-2 rounded-full border border-teal/20 bg-teal/10 px-4 py-1.5 text-sm font-extrabold text-teal shadow-sm shadow-teal/5">
          <span className="grid h-5 w-5 place-items-center rounded-full bg-surface text-teal">
            <Clock3 className="h-3.5 w-3.5" />
          </span>
          {c.badge}
        </span>
        <div className="mx-auto mt-8 grid h-20 w-20 place-items-center rounded-full bg-teal/10 text-teal ring-1 ring-teal/20">
          <MessageSquareText className="h-10 w-10" />
        </div>
        <h1 className="mt-6 font-display text-3xl font-extrabold text-ink sm:text-5xl">
          {c.title}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-8 text-ink-soft sm:text-base">
          {c.subtitle}
        </p>

        <div className="mx-auto mt-8 grid max-w-3xl gap-3 sm:grid-cols-3">
          {c.items.map((item, index) => {
            const Icon = index === 0 ? ShieldCheck : index === 1 ? Sparkles : Clock3;
            return (
              <div key={item} className="rounded-[12px] border border-line bg-surface-2/70 p-4">
                <Icon className="mx-auto h-5 w-5 text-teal" />
                <p className="mt-3 text-sm font-bold text-ink">{item}</p>
              </div>
            );
          })}
        </div>

        <p className="mx-auto mt-8 max-w-xl rounded-[12px] border border-line bg-surface-2 px-4 py-3 text-sm leading-7 text-ink-soft">
          {c.note}
        </p>
      </div>
    </section>
  );
}
