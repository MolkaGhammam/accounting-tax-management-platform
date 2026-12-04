import { useI18n } from "@/i18n";

export function BrandMark({ className = "" }: { className?: string }) {
  const { t } = useI18n();

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <img
        src="/legal-smart-icon.svg"
        alt={t.productName}
        className="h-10 w-10 shrink-0 object-contain"
      />
      <span className="font-display text-lg font-bold text-ink">{t.productName}</span>
    </div>
  );
}
