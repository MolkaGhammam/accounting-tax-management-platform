import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Search } from "lucide-react";
import { ProtectedText } from "@/components/ProtectedText";
import { PaywallNotice } from "@/components/PaywallNotice";
import { useAccess } from "@/hooks/use-access";
import { useI18n } from "@/i18n";
import { api } from "@/lib/api";

export const Route = createFileRoute("/_authenticated/recherche")({
  component: RecherchePage,
});

function RecherchePage() {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const { data: access } = useAccess();

  const search = useMutation({
    mutationFn: (q: string) => api.search(q, locale),
  });

  const accessDenied = access !== undefined && access !== null && !access.hasAccess;

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl font-bold text-ink">{t.search.title}</h1>
      <p className="mt-1 text-sm text-ink-soft">{t.search.subtitle}</p>

      {accessDenied ? (
        <div className="mt-10">
          <PaywallNotice />
        </div>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim().length >= 2) search.mutate(query.trim());
            }}
            className="mt-6 flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.search.placeholder}
                className="w-full rounded-[10px] border border-line bg-surface py-2.5 ps-9 pe-3 text-sm text-ink outline-none focus:border-teal"
              />
            </div>
            <button
              type="submit"
              disabled={search.isPending}
              className="rounded-[10px] bg-petrol px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-ink disabled:opacity-60 sm:shrink-0"
            >
              {search.isPending ? t.search.searching : t.search.button}
            </button>
          </form>

          {search.data && (
            <div className="mt-8">
              <p className="text-sm text-ink-soft">{t.search.results(search.data.length)}</p>
              <ProtectedText className="mt-4 space-y-4">
                {search.data.map((r) => (
                  <div
                    key={r.article_id}
                    className="rounded-[14px] border border-line bg-surface p-5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-ink">
                        {t.reader.article}{" "}
                        <span className="font-mono text-petrol" dir="ltr">
                          {r.article_number}
                        </span>
                      </h3>
                      <Link
                        to="/document/$slug"
                        params={{ slug: r.document_slug }}
                        className="text-xs font-medium text-teal hover:underline"
                      >
                        {r.document_title}
                      </Link>
                    </div>
                    {r.section_title && (
                      <p className="mt-0.5 text-xs uppercase tracking-wide text-ink-soft">
                        {r.section_title}
                      </p>
                    )}
                    <p
                      className="mt-2 text-sm leading-[1.9] text-ink"
                      dangerouslySetInnerHTML={{ __html: `…${r.headline}…` }}
                    />
                  </div>
                ))}
                {search.data.length === 0 && (
                  <p className="rounded-[14px] border border-line bg-surface p-6 text-sm text-ink-soft">
                    {t.search.noResults}
                  </p>
                )}
              </ProtectedText>
            </div>
          )}
        </>
      )}
    </div>
  );
}
