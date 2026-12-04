import { Link } from "@tanstack/react-router";
import { CircleCheck, CircleDot, CircleX, Heart } from "lucide-react";
import { getSector } from "@/lib/sectors";
import { useI18n } from "@/i18n";

export interface AgreementCardData {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  sector: string | null;
  status: string;
  access_tier: string;
  published_at: string | null;
  revised_at: string | null;
  article_count: number;
  section_count: number;
}

export function SectorCard({
  doc,
  isFavorite = false,
  favoriteDisabled = false,
  onToggleFavorite,
}: {
  doc: AgreementCardData;
  isFavorite?: boolean;
  favoriteDisabled?: boolean;
  onToggleFavorite?: (doc: AgreementCardData) => void;
}) {
  const { t, locale } = useI18n();
  const sector = getSector(doc.sector);
  const Icon = sector.icon;
  const statusKey = (
    ["active", "revised", "repealed"].includes(doc.status) ? doc.status : "active"
  ) as "active" | "revised" | "repealed";
  const StatusIcon =
    statusKey === "active" ? CircleCheck : statusKey === "revised" ? CircleDot : CircleX;

  return (
    <div
      className="group relative flex h-full overflow-hidden rounded-[16px] border border-line bg-surface shadow-sm transition-all hover:-translate-y-0.5 hover:border-teal hover:shadow-lg hover:shadow-petrol/10"
      style={{ ["--sector-color" as string]: `var(${sector.colorVar})` }}
    >
      <div className="sector-spine flex flex-col items-center gap-2 py-4 text-white" />
      <div className="flex min-h-[17rem] flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-white"
            style={{ background: `var(${sector.colorVar})` }}
          >
            <Icon className="h-3 w-3" />
            {locale === "ar" ? sector.ar : sector.fr}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
              statusKey === "active"
                ? "border-success/40 text-success"
                : statusKey === "revised"
                  ? "border-warning/40 text-warning"
                  : "border-signal/40 text-signal"
            }`}
            style={{
              borderColor:
                statusKey === "active"
                  ? "var(--success)"
                  : statusKey === "revised"
                    ? "var(--warning)"
                    : "var(--signal)",
              color:
                statusKey === "active"
                  ? "var(--success)"
                  : statusKey === "revised"
                    ? "var(--warning)"
                    : "var(--signal)",
            }}
          >
            <StatusIcon className="h-3 w-3" />
            {t.status[statusKey]}
          </span>
        </div>
        <h3 className="line-clamp-2 font-display text-base font-bold leading-snug text-ink">
          {doc.title}
        </h3>
        {doc.description && (
          <p className="line-clamp-2 text-xs leading-6 text-ink-soft">{doc.description}</p>
        )}
        <dl className="mt-auto grid grid-cols-2 gap-2 text-[11px] text-ink-soft" dir="ltr">
          {doc.published_at && (
            <div className="rounded-[10px] bg-surface-2 px-2 py-1">
              <dt>{t.meta.published}</dt>
              <dd className="font-mono font-semibold text-ink">{doc.published_at}</dd>
            </div>
          )}
          {doc.revised_at && (
            <div className="rounded-[10px] bg-surface-2 px-2 py-1">
              <dt>{t.meta.revised}</dt>
              <dd className="font-mono font-semibold text-ink">{doc.revised_at}</dd>
            </div>
          )}
          <div className="rounded-[10px] bg-surface-2 px-2 py-1">
            <dt>{t.meta.chapters}</dt>
            <dd className="font-mono font-semibold text-ink">{doc.section_count}</dd>
          </div>
          <div className="rounded-[10px] bg-surface-2 px-2 py-1">
            <dt>{t.meta.articles}</dt>
            <dd className="font-mono font-semibold text-ink">{doc.article_count}</dd>
          </div>
        </dl>
        <div className="flex items-center gap-2 pt-1">
          <Link
            to="/document/$slug"
            params={{ slug: doc.slug }}
            className="inline-flex flex-1 items-center justify-center rounded-[12px] bg-petrol px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-ink"
          >
            {t.library.openDoc}
          </Link>
          {onToggleFavorite && (
            <button
              type="button"
              aria-label={isFavorite ? "Remove favorite" : "Add favorite"}
              aria-pressed={isFavorite}
              disabled={favoriteDisabled && !isFavorite}
              onClick={() => onToggleFavorite(doc)}
              title={favoriteDisabled && !isFavorite ? "Maximum 5 favorites" : undefined}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-[10px] border transition-colors ${
                isFavorite
                  ? "border-teal bg-teal/10 text-teal"
                  : "border-line text-ink-soft hover:border-teal hover:text-teal disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-line disabled:hover:text-ink-soft"
              }`}
            >
              <Heart className="h-4 w-4" fill={isFavorite ? "currentColor" : "none"} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
