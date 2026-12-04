import { useI18n } from "@/i18n";

export function LangSwitch() {
  const { locale, setLocale } = useI18n();
  return (
    <div className="inline-flex overflow-hidden rounded-lg border border-line text-xs font-medium">
      <button
        onClick={() => setLocale("ar")}
        className={`px-2.5 py-1.5 transition-colors ${locale === "ar" ? "bg-petrol text-white" : "bg-surface text-ink-soft hover:bg-surface-2"}`}
        aria-pressed={locale === "ar"}
      >
        ع
      </button>
      <button
        onClick={() => setLocale("fr")}
        className={`px-2.5 py-1.5 font-mono transition-colors ${locale === "fr" ? "bg-petrol text-white" : "bg-surface text-ink-soft hover:bg-surface-2"}`}
        aria-pressed={locale === "fr"}
      >
        FR
      </button>
    </div>
  );
}
