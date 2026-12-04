import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, KeyboardEvent, ReactNode, SetStateAction } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  ChevronDown,
  ChevronUp,
  FileText,
  Lightbulb,
  ListTree,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PaywallNotice } from "@/components/PaywallNotice";
import { ProtectedText } from "@/components/ProtectedText";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAccess } from "@/hooks/use-access";
import { useI18n } from "@/i18n";
import { expandQuery, normalizeArabic } from "@/lib/arabic-normalize";
import {
  api,
  type LegalAssistantCitation,
  type LegalAssistantMode,
  type LegalDocument,
} from "@/lib/api";
import { getSector } from "@/lib/sectors";

export const Route = createFileRoute("/_authenticated/document/$slug")({
  head: () => ({ meta: [{ name: "robots", content: "noindex,nofollow" }] }),
  component: DocumentPage,
});

interface ArticleRow {
  id: string;
  section_id: string | null;
  article_number: string;
  content: string;
  position: number;
}

interface SectionRow {
  id: string;
  parent_id: string | null;
  kind: string;
  number: string | null;
  title: string;
  position: number;
}

type AiScope =
  | { type: "document"; label: string; sectionId?: null; articleId?: null }
  | { type: "section"; label: string; sectionId: string; articleId?: null }
  | { type: "article"; label: string; articleId: string; sectionId?: null };

function DocumentPage() {
  const { slug } = Route.useParams();
  const { data: access } = useAccess();
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const [matchIdx, setMatchIdx] = useState(0);
  const [tocOpen, setTocOpen] = useState(false);
  const [aiScope, setAiScope] = useState<AiScope | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["legal_document", slug, locale],
    queryFn: () =>
      api.legalDocument(slug, locale) as Promise<{
        doc: LegalDocument;
        sections: SectionRow[];
        articles: ArticleRow[];
      }>,
  });

  const matches = useMemo(() => {
    if (!data || !query.trim()) return [] as ArticleRow[];
    const terms = expandQuery(query);
    return data.articles.filter((article) => {
      const haystack = `${normalizeArabic(article.content)} ${normalizeArabic(article.article_number)}`;
      return terms.some((term) => term && haystack.includes(term));
    });
  }, [data, query]);

  useEffect(() => setMatchIdx(0), [query]);

  useEffect(() => {
    const match = matches[matchIdx];
    if (!match) return;
    document.getElementById(`article-${match.id}`)?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [matchIdx, matches]);

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") setQuery("");
    if (event.key !== "Enter" || matches.length === 0) return;
    event.preventDefault();
    setMatchIdx((current) =>
      event.shiftKey
        ? (current - 1 + matches.length) % matches.length
        : (current + 1) % matches.length,
    );
  }

  if (isLoading) return <p className="text-sm text-ink-soft">...</p>;

  if (!data) {
    return (
      <div className="text-center">
        <p className="text-ink-soft">—</p>
        <Link to="/bibliotheque" className="mt-4 inline-block text-sm text-petrol hover:underline">
          {t.reader.backToLibrary}
        </Link>
      </div>
    );
  }

  const { doc, sections, articles } = data;
  const currentAiScope: AiScope = aiScope ?? { type: "document", label: doc.title };
  const sector = getSector(doc.sector);
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;
  const accessDenied = access !== undefined && access !== null && !access.hasAccess;
  const orphanArticles = articles.filter((article) => !article.section_id);
  const matchedIds = new Set(matches.map((match) => match.id));
  const statusKey = (
    ["active", "revised", "repealed"].includes(doc.status) ? doc.status : "active"
  ) as "active" | "revised" | "repealed";
  const accessKey = ((doc.access_tier ?? "subscription") === "free" ? "free" : "subscription") as
    "free" | "subscription";
  const aiFirst = locale === "ar";

  return (
    <div ref={containerRef} className="min-w-0">
      <div className="flex min-w-0 flex-col gap-5 xl:block" dir="ltr">
        <section
          className={`order-1 min-w-0 space-y-4 ${
            aiFirst ? "xl:ml-[29rem] 2xl:ml-[32rem]" : "xl:mr-[29rem] 2xl:mr-[32rem]"
          }`}
          dir={locale === "ar" ? "rtl" : "ltr"}
        >
          <ReaderHeader
            doc={doc}
            sector={sector}
            statusLabel={t.status[statusKey]}
            accessLabel={t.access[accessKey]}
            backLabel={t.reader.backToLibrary}
            protectedLabel={t.reader.protected}
            demoLabel={t.reader.demo}
            BackIcon={BackIcon}
            locale={locale}
          />

          <div className="grid min-w-0 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
            <TableOfContents
              sections={sections}
              open={tocOpen}
              onClose={() => setTocOpen(false)}
              title={t.reader.toc}
            />

            <main className="relative min-w-0">
              {accessDenied ? (
                <div className="mt-4">
                  <PaywallNotice />
                </div>
              ) : (
                <>
                  <ReaderSearch
                    query={query}
                    setQuery={setQuery}
                    onSearchKey={onSearchKey}
                    matches={matches}
                    matchIdx={matchIdx}
                    setMatchIdx={setMatchIdx}
                    onOpenToc={() => setTocOpen(true)}
                    labels={{
                      toc: t.reader.toc,
                      placeholder: t.reader.searchInDoc,
                      of: t.reader.of,
                      prev: t.reader.prev,
                      next: t.reader.next,
                      close: t.reader.close,
                    }}
                  />

                  <div className="reader-watermark" aria-hidden>
                    {access?.email ? maskedEmail(access.email) : ""}
                  </div>

                  <ProtectedText className="legal-body relative z-10 space-y-10">
                    {orphanArticles.length > 0 && (
                      <ArticleList
                        articles={orphanArticles}
                        matchedIds={matchedIds}
                        query={query}
                        onAskArticle={(article) =>
                          setAiScope({
                            type: "article",
                            articleId: article.id,
                            label: formatArticleLabel(t.reader.article, article.article_number),
                          })
                        }
                      />
                    )}

                    {sections.map((section) => {
                      const sectionArticles = articles.filter(
                        (article) => article.section_id === section.id,
                      );
                      return (
                        <section key={section.id} id={`section-${section.id}`}>
                          <h2 className="border-b border-line pb-2 font-display text-xl font-bold text-petrol">
                            {section.number && (
                              <span className="me-2 font-mono" dir="ltr">
                                {section.number}
                              </span>
                            )}
                            — {section.title}
                          </h2>
                          <button
                            type="button"
                            onClick={() =>
                              setAiScope({
                                type: "section",
                                sectionId: section.id,
                                label: section.title,
                              })
                            }
                            className="mt-2 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-teal transition hover:border-teal hover:bg-teal/5"
                          >
                            <Bot className="h-3.5 w-3.5" />
                            {locale === "ar" ? "اسأل عن هذا القسم" : "Interroger cette section"}
                          </button>
                          {sectionArticles.length > 0 ? (
                            <ArticleList
                              articles={sectionArticles}
                              matchedIds={matchedIds}
                              query={query}
                              sectionTitle={section.title}
                              onAskArticle={(article) =>
                                setAiScope({
                                  type: "article",
                                  articleId: article.id,
                                  label: formatArticleLabel(
                                    t.reader.article,
                                    article.article_number,
                                  ),
                                })
                              }
                            />
                          ) : (
                            <p className="mt-3 text-sm italic text-ink-soft">
                              {t.reader.noArticles}
                            </p>
                          )}
                        </section>
                      );
                    })}

                    {articles.length === 0 && (
                      <p className="rounded-[14px] border border-line bg-surface p-6 text-sm text-ink-soft">
                        {t.reader.empty}
                      </p>
                    )}
                  </ProtectedText>
                </>
              )}
            </main>
          </div>
        </section>

        <aside
          className={`order-2 min-w-0 xl:fixed xl:bottom-4 xl:top-24 xl:z-30 xl:w-[27rem] 2xl:w-[30rem] ${
            aiFirst ? "xl:left-4" : "xl:right-4"
          }`}
          dir={locale === "ar" ? "rtl" : "ltr"}
        >
          <LegalAiWorkspaceLive
            slug={slug}
            documentTitle={doc.title}
            locale={locale}
            scope={currentAiScope}
          />
        </aside>
      </div>
    </div>
  );
}

function LegalAiWorkspaceLive({
  slug,
  documentTitle,
  locale,
  scope,
}: {
  slug: string;
  documentTitle: string;
  locale: "ar" | "fr";
  scope: AiScope;
}) {
  const ui = getLegalAiLiveText(locale);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<
    Array<{ role: "assistant" | "user"; content: string; citations?: LegalAssistantCitation[] }>
  >([{ role: "assistant", content: ui.welcome }]);
  const [activeCitation, setActiveCitation] = useState<LegalAssistantCitation | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const assistantMutation = useMutation({
    mutationFn: (input: { question: string; mode: LegalAssistantMode }) =>
      api.askLegalAssistant(
        slug,
        {
          question: input.question,
          mode: input.mode,
          sectionId: scope.sectionId ?? null,
          articleId: scope.articleId ?? null,
        },
        locale,
      ),
    onSuccess: (data) => {
      setMessages((current) => [
        ...current,
        { role: "assistant", content: data.answer, citations: data.citations },
      ]);
    },
    onError: (error) => {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: error instanceof Error ? error.message : ui.error,
          citations: [],
        },
      ]);
    },
  });

  function submit(nextQuestion = question, mode: LegalAssistantMode = "chat") {
    const cleanQuestion = nextQuestion.trim();
    if (!cleanQuestion || assistantMutation.isPending) return;
    setMessages((current) => [...current, { role: "user", content: cleanQuestion }]);
    setQuestion("");
    assistantMutation.mutate({ question: cleanQuestion, mode });
  }

  const quickActions: Array<{ label: string; mode: LegalAssistantMode; question: string }> = [
    { label: ui.buttons.summary, mode: "summary", question: ui.prompts.summary },
    { label: ui.buttons.explain, mode: "explain", question: ui.prompts.explain },
    { label: ui.buttons.obligations, mode: "obligations", question: ui.prompts.obligations },
    { label: ui.buttons.related, mode: "related", question: ui.prompts.related },
  ];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, assistantMutation.isPending]);

  return (
    <div className="flex h-[42rem] max-h-[calc(100vh-7rem)] flex-col overflow-hidden rounded-[18px] border border-line bg-surface shadow-xl shadow-petrol/10 xl:h-full xl:max-h-none">
      <header className="border-b border-line bg-petrol p-5 text-white">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-white/15 bg-white/10 text-teal shadow-inner">
              <Bot className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold">{ui.title}</h2>
              <p className="mt-1 text-xs text-white/70">{ui.badge}</p>
            </div>
          </div>
          <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] text-white/80">
            Beta
          </span>
        </div>
      </header>

      <section className="border-b border-line bg-surface-2/45 p-4">
        <p className="text-[11px] font-bold uppercase tracking-wide text-teal">{ui.context}</p>
        <div className="mt-3 rounded-[10px] border border-line bg-surface p-3 shadow-sm">
          <div className="flex items-start gap-2">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
            <div className="min-w-0">
              <p className="line-clamp-2 text-sm leading-6 text-ink">{documentTitle}</p>
              <p className="mt-1 text-xs text-ink-soft">
                {ui.scope}: <span className="font-medium text-petrol">{scope.label}</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="min-h-0 flex-1 overflow-y-auto bg-[#f7faf9] p-4">
        <div className="space-y-3">
          {messages.map((message, index) => (
            <div
              key={`${message.role}-${index}`}
              className={message.role === "user" ? "flex justify-end" : "flex items-start gap-2"}
            >
              {message.role === "assistant" && (
                <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal/10 text-teal">
                  <Bot className="h-4 w-4" />
                </span>
              )}
              <div
                className={`max-w-[88%] rounded-[14px] px-4 py-3 text-sm leading-7 shadow-sm ${
                  message.role === "user"
                    ? "rounded-ee-md bg-petrol text-white"
                    : "rounded-ss-md border border-line bg-surface text-ink"
                }`}
              >
                <CitedAnswer
                  text={message.content}
                  citations={message.citations || []}
                  onOpenCitation={setActiveCitation}
                />
              </div>
            </div>
          ))}
          {assistantMutation.isPending && (
            <div className="flex items-center gap-2 text-sm text-ink-soft">
              <Bot className="h-4 w-4 text-teal" />
              {ui.thinking}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="my-5 border-t border-line" />

        <p className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-ink-soft">
          <Lightbulb className="h-3.5 w-3.5 text-teal" />
          {ui.actions}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {quickActions.map((action) => (
            <button
              key={action.mode}
              className="rounded-[10px] border border-line bg-surface px-3 py-2.5 text-start text-xs text-ink-soft shadow-sm transition hover:border-teal/50 hover:bg-teal/5 hover:text-petrol disabled:opacity-60"
              type="button"
              disabled={assistantMutation.isPending}
              onClick={() => submit(action.question, action.mode)}
            >
              {action.label}
            </button>
          ))}
        </div>
      </section>

      <form
        className="border-t border-line bg-surface p-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={ui.input}
            className="min-h-16 flex-1 resize-none rounded-[10px] border border-line bg-surface-2/70 px-3 py-3 text-sm text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-teal focus:bg-surface"
          />
          <button
            type="submit"
            disabled={assistantMutation.isPending || !question.trim()}
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] bg-petrol text-white shadow-sm transition hover:bg-teal disabled:cursor-not-allowed disabled:opacity-50"
            aria-label={ui.send}
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-ink-soft">{ui.note}</p>
      </form>

      <CitationDialog
        citation={activeCitation}
        locale={locale}
        onOpenChange={(open) => {
          if (!open) setActiveCitation(null);
        }}
      />
    </div>
  );
}

function CitedAnswer({
  text,
  citations,
  onOpenCitation,
}: {
  text: string;
  citations: LegalAssistantCitation[];
  onOpenCitation: (citation: LegalAssistantCitation) => void;
}) {
  return (
    <div className="space-y-2">
      {text.split(/\n{2,}/).map((block, blockIndex) => (
        <p key={`block-${blockIndex}`} className="whitespace-pre-wrap">
          {renderInlineLegalText(block, citations, onOpenCitation)}
        </p>
      ))}
    </div>
  );
}

function renderInlineLegalText(
  text: string,
  citations: LegalAssistantCitation[],
  onOpenCitation: (citation: LegalAssistantCitation) => void,
) {
  const parts = text.split(/(\[\d+\]|\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    const citationMatch = part.match(/^\[(\d+)\]$/);
    if (citationMatch) {
      const citation = citations.find((item) => item.id === Number(citationMatch[1]));
      if (!citation) return <span key={`${part}-${index}`}>{part}</span>;
      return (
        <button
          key={`${part}-${index}`}
          type="button"
          onClick={() => onOpenCitation(citation)}
          className="mx-0.5 inline-flex rounded bg-teal/10 px-1.5 py-0.5 font-mono text-xs font-bold text-teal underline-offset-2 hover:bg-teal/20 hover:underline"
        >
          {part}
        </button>
      );
    }

    const boldMatch = part.match(/^\*\*([^*]+)\*\*$/);
    if (boldMatch) {
      return (
        <strong key={`${part}-${index}`} className="font-bold text-petrol">
          {boldMatch[1]}
        </strong>
      );
    }

    return <span key={`${part}-${index}`}>{part}</span>;
  });
}

function CitationDialog({
  citation,
  locale,
  onOpenChange,
}: {
  citation: LegalAssistantCitation | null;
  locale: "ar" | "fr";
  onOpenChange: (open: boolean) => void;
}) {
  const title = locale === "ar" ? "النص القانوني المستند إليه" : "Texte juridique cité";
  const articleLabel = locale === "ar" ? "الفصل" : "Article";
  return (
    <Dialog open={Boolean(citation)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-[10px] bg-surface text-ink sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-petrol">{title}</DialogTitle>
          {citation && (
            <DialogDescription>
              {articleLabel} <span dir="ltr">{citation.article_number}</span>
              {citation.section_title ? ` - ${citation.section_title}` : ""}
            </DialogDescription>
          )}
        </DialogHeader>
        {citation && (
          <div className="space-y-3">
            <div className="rounded-[10px] border border-line bg-surface-2/60 p-4">
              <p className="whitespace-pre-wrap text-sm leading-8 text-ink">
                {citation.exact_text}
              </p>
            </div>
            {citation.note && <p className="text-xs leading-6 text-ink-soft">{citation.note}</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function getLegalAiLiveText(locale: "ar" | "fr") {
  if (locale === "fr") {
    return {
      title: "Assistant juridique",
      badge: "Réponses limitées au texte ouvert",
      context: "Document actuel",
      scope: "Portée",
      actions: "Actions rapides",
      welcome:
        "Bonjour. Posez une question sur ce document : je répondrai uniquement avec les articles fournis et chaque point devra citer le texte exact.",
      input: "Écrivez votre question sur ce document...",
      note: "Les réponses sont générées à partir du texte chargé uniquement. Cliquez sur [1], [2]... pour voir l'extrait exact.",
      send: "Envoyer",
      thinking: "Analyse du texte et préparation des références...",
      error: "L'assistant n'a pas pu répondre pour le moment.",
      buttons: {
        summary: "Résumé du document",
        explain: "Expliquer cette partie",
        obligations: "Extraire les obligations",
        related: "Articles liés",
      },
      prompts: {
        summary:
          "Résume ce texte en extrayant les obligations principales. Chaque obligation ou conclusion doit avoir une citation.",
        explain:
          "Explique cette partie simplement, sans ajouter d'information externe. Cite chaque point avec le texte exact.",
        obligations:
          "Extrais les obligations, droits, délais, conditions et sanctions présents dans ce texte. Cite chaque élément.",
        related:
          "Identifie les articles ou passages liés dans le texte fourni et explique le lien avec citations.",
      },
    };
  }

  return {
    title: "المساعد القانوني",
    badge: "إجابات محصورة في النص المفتوح",
    context: "الوثيقة الحالية",
    scope: "النطاق",
    actions: "إجراءات سريعة",
    welcome:
      "مرحبا. اسأل عن هذه الوثيقة وسأجيب فقط من النصوص المتوفرة، مع إحالة كل نقطة إلى المقتطف القانوني الدقيق.",
    input: "اكتب سؤالك حول هذه الوثيقة...",
    note: "الإجابات مولدة من النص المحمل فقط. اضغط على [1] أو [2] لعرض المقتطف القانوني الكامل.",
    send: "إرسال",
    thinking: "جاري تحليل النص وتجهيز الإحالات...",
    error: "تعذر على المساعد الإجابة الآن.",
    buttons: {
      summary: "تلخيص الوثيقة",
      explain: "شرح هذا الجزء",
      obligations: "استخراج الالتزامات",
      related: "مواد مرتبطة",
    },
    prompts: {
      summary:
        "لخص هذا النص واستخرج الالتزامات الرئيسية فقط من المواد المتوفرة. يجب توثيق كل نتيجة بإحالة.",
      explain: "اشرح هذا الجزء بلغة واضحة دون إضافة أي معلومة خارج النص. وثق كل نقطة بالنص الدقيق.",
      obligations:
        "استخرج الالتزامات والحقوق والآجال والشروط والعقوبات الموجودة في هذا النص. ضع إحالة لكل عنصر.",
      related: "حدد المواد أو المقاطع المرتبطة داخل النص المتوفر واشرح العلاقة بينها مع الإحالات.",
    },
  };
}

function LegalAiWorkspace({
  documentTitle,
  locale,
}: {
  documentTitle: string;
  locale: "ar" | "fr";
}) {
  const text =
    locale === "ar"
      ? {
          title: "المساعد القانوني",
          badge: "قيد الإطلاق داخل المنصة",
          context: "الوثيقة الحالية",
          actions: "إجراءات جاهزة",
          output: "مساحة التحليل",
          empty:
            "هذه المساحة مخصصة للتحليل القانوني، التلخيص، استخراج الالتزامات، وربط المواد ذات الصلة بالنص المفتوح.",
          input: "اطلب شرحاً، تلخيصاً، أو استخراج مواد من النص...",
          note: "المساعد القانوني في مرحلة الإطلاق التدريجي. اعتمد دائما على النص الرسمي والرأي المهني عند اتخاذ قرار قانوني.",
          send: "إرسال",
          buttons: [
            "شرح الفصل الحالي",
            "تلخيص هذه الوثيقة",
            "استخراج الالتزامات",
            "إيجاد المواد المرتبطة",
          ],
        }
      : {
          title: "Assistant juridique",
          badge: "Lancement progressif",
          context: "Document actuel",
          actions: "Actions prêtes",
          output: "Espace d’analyse",
          empty:
            "Cet espace est prévu pour l’analyse juridique, les synthèses, l’extraction d’obligations et les références liées au texte ouvert.",
          input: "Demander une explication, un résumé ou une extraction...",
          note: "L’assistant juridique est en lancement progressif. Vérifiez toujours les textes officiels et l’avis d’un professionnel.",
          send: "Envoyer",
          buttons: [
            "Expliquer l’article actuel",
            "Résumer ce document",
            "Extraire les obligations",
            "Trouver les articles liés",
          ],
        };
  const ui = getLegalAiText(locale);

  return (
    <div className="flex h-[42rem] max-h-[calc(100vh-7rem)] flex-col overflow-hidden rounded-[28px] border border-line bg-surface shadow-xl shadow-petrol/10 xl:h-full xl:max-h-none">
      <header className="relative overflow-hidden border-b border-line bg-gradient-to-br from-petrol via-[#163f4b] to-ink p-5 text-white">
        <div className="absolute -start-12 -top-16 h-40 w-40 rounded-full bg-teal/20 blur-2xl" />
        <div className="absolute -bottom-20 end-0 h-44 w-44 rounded-full bg-white/10 blur-3xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] border border-white/15 bg-white/10 text-teal shadow-inner">
              <Bot className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold">{ui.title}</h2>
              <p className="mt-1 text-xs text-white/65">{ui.badge}</p>
            </div>
          </div>
          <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] text-white/80">
            Beta
          </span>
        </div>
      </header>

      <section className="border-b border-line bg-surface-2/45 p-4">
        <p className="text-[11px] font-bold uppercase tracking-wide text-teal">{ui.context}</p>
        <div className="mt-3 rounded-[18px] border border-line bg-surface p-4 shadow-sm">
          <div className="flex items-start gap-2">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
            <p className="text-sm leading-6 text-ink">{documentTitle}</p>
          </div>
        </div>
      </section>

      <section className="min-h-0 flex-1 overflow-y-auto bg-[#f7faf9] p-4">
        <div className="space-y-3">
          <div className="flex items-start gap-2">
            <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal/10 text-teal">
              <Bot className="h-4 w-4" />
            </span>
            <div className="max-w-[88%] rounded-[18px] rounded-ss-md border border-line bg-surface px-4 py-3 text-sm leading-7 text-ink shadow-sm">
              {ui.welcome}
              <div className="mt-2 text-[11px] text-ink-soft" dir="ltr">
                10:30
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <div className="max-w-[82%] rounded-[18px] rounded-ee-md bg-petrol px-4 py-3 text-sm leading-7 text-white shadow-sm">
              {ui.sampleQuestion}
              <div className="mt-2 text-[11px] text-white/65" dir="ltr">
                10:31
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2">
            <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal/10 text-teal">
              <Bot className="h-4 w-4" />
            </span>
            <div className="max-w-[88%] rounded-[18px] rounded-ss-md border border-line bg-surface px-4 py-3 text-sm leading-7 text-ink shadow-sm">
              {ui.sampleAnswer}
              <div className="mt-2 text-[11px] text-ink-soft" dir="ltr">
                10:31
              </div>
            </div>
          </div>
        </div>

        <div className="my-5 border-t border-line" />

        <p className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-ink-soft">
          <Lightbulb className="h-3.5 w-3.5 text-teal" />
          {ui.actions}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {ui.buttons.map((button) => (
            <button
              key={button}
              className="rounded-[14px] border border-line bg-surface px-3 py-2.5 text-start text-xs text-ink-soft shadow-sm transition hover:border-teal/50 hover:bg-teal/5 hover:text-petrol"
              type="button"
            >
              {button}
            </button>
          ))}
        </div>

        <p className="mb-3 mt-5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-ink-soft">
          <Sparkles className="h-3.5 w-3.5 text-teal" />
          {ui.output}
        </p>
        <div className="rounded-[20px] border border-dashed border-teal/30 bg-teal/5 p-4">
          <p className="text-sm leading-7 text-ink-soft">{ui.empty}</p>
        </div>
      </section>

      <form className="border-t border-line bg-surface p-4">
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            placeholder={ui.input}
            className="min-h-16 flex-1 resize-none rounded-[18px] border border-line bg-surface-2/70 px-3 py-3 text-sm text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-teal focus:bg-surface"
          />
          <button
            type="button"
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] bg-petrol text-white shadow-sm transition hover:bg-teal"
            aria-label={ui.send}
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-ink-soft">{ui.note}</p>
      </form>
    </div>
  );
}

function getLegalAiText(locale: "ar" | "fr") {
  if (locale === "fr") {
    return {
      title: "Assistant juridique",
      badge: "Lancement progressif",
      context: "Document actuel",
      actions: "Actions rapides",
      output: "Aide à l’analyse",
      welcome:
        "Bonjour ! Je serai votre assistant juridique pour comprendre ce texte, résumer les points importants et préparer vos questions.",
      sampleQuestion: "Quelle est l’idée principale de ce document ?",
      sampleAnswer:
        "Cet espace servira à analyser le texte ouvert, expliquer les obligations, repérer les références liées et préparer les points importants.",
      empty:
        "Les réponses générées, les explications, les références liées et les résumés apparaîtront ici sans couvrir la page.",
      input: "Écrivez votre question ici...",
      note: "Assistant en lancement progressif. Vérifiez toujours les textes officiels et l’avis d’un professionnel.",
      send: "Envoyer",
      buttons: [
        "Résumer ce document",
        "Expliquer l’article",
        "Extraire les obligations",
        "Articles liés",
      ],
    };
  }

  return {
    title: "المساعد القانوني",
    badge: "قيد الإطلاق داخل المنصة",
    context: "الوثيقة الحالية",
    actions: "إجراءات سريعة",
    output: "مساعدة التحليل",
    welcome:
      "مرحباً! سأكون مساعدك القانوني لفهم هذا النص، تلخيص النقاط المهمة، وتحضير أسئلتك حول الوثيقة.",
    sampleQuestion: "ما هي الفكرة الأساسية لهذه الوثيقة؟",
    sampleAnswer:
      "هذه المساحة ستساعد على تحليل النص المفتوح وشرح الالتزامات والمراجع المرتبطة والأجزاء المهمة داخله.",
    empty: "ستظهر هنا الإجابات، الشروحات، المراجع المرتبطة، والتلخيصات بدون تغطية صفحة القراءة.",
    input: "اكتب سؤالك هنا...",
    note: "المساعد القانوني في مرحلة الإطلاق التدريجي. اعتمد دائما على النص الرسمي والرأي المهني عند اتخاذ قرار قانوني.",
    send: "إرسال",
    buttons: ["تلخيص الوثيقة", "شرح الفصل", "استخراج الالتزامات", "مواد مرتبطة"],
  };
}

function ReaderHeader({
  doc,
  sector,
  statusLabel,
  accessLabel,
  backLabel,
  protectedLabel,
  demoLabel,
  BackIcon,
  locale,
}: {
  doc: LegalDocument;
  sector: ReturnType<typeof getSector>;
  statusLabel: string;
  accessLabel: string;
  backLabel: string;
  protectedLabel: string;
  demoLabel: string;
  BackIcon: LucideIcon;
  locale: "ar" | "fr";
}) {
  return (
    <div>
      <Link
        to="/bibliotheque"
        className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-petrol"
      >
        <BackIcon className="h-4 w-4" /> {backLabel}
      </Link>
      <div
        className="mt-3 flex overflow-hidden rounded-[14px] border border-line bg-surface"
        style={{ ["--sector-color" as string]: `var(${sector.colorVar})` }}
      >
        <div className="sector-spine" />
        <div className="flex flex-1 flex-wrap items-center gap-3 p-5">
          <h1 className="font-display text-2xl font-bold text-ink md:text-3xl">{doc.title}</h1>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-white"
            style={{ background: `var(${sector.colorVar})` }}
          >
            {locale === "ar" ? sector.ar : sector.fr}
          </span>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-soft">
            {statusLabel}
          </span>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-soft">
            {accessLabel}
          </span>
        </div>
      </div>
      {doc.description && <p className="mt-2 text-sm text-ink-soft">{doc.description}</p>}
      <div className="mt-3 flex items-center gap-1.5 rounded-md bg-surface-2 px-3 py-1.5 text-xs text-ink-soft">
        <ShieldCheck className="h-3.5 w-3.5" />
        {protectedLabel}
      </div>
      <div className="mt-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-1.5 text-[11px] font-mono text-warning">
        {demoLabel}
      </div>
    </div>
  );
}

function TableOfContents({
  sections,
  open,
  onClose,
  title,
}: {
  sections: SectionRow[];
  open: boolean;
  onClose: () => void;
  title: string;
}) {
  return (
    <aside className={`${open ? "block" : "hidden"} lg:block`}>
      <div className="sticky top-24 max-h-[calc(100vh-8rem)] overflow-y-auto rounded-[14px] border border-line bg-surface p-4 text-sm">
        <div className="flex items-center justify-between">
          <p className="font-display font-bold text-ink">{title}</p>
          <button className="lg:hidden" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <ol className="mt-3 space-y-1">
          {sections.map((section) => (
            <li key={section.id}>
              <button
                onClick={() =>
                  document
                    .getElementById(`section-${section.id}`)
                    ?.scrollIntoView({ behavior: "smooth" })
                }
                className="block w-full rounded px-2 py-1 text-start text-ink-soft hover:bg-surface-2 hover:text-ink"
              >
                {section.number && <span className="me-1 font-mono">{section.number}</span>}
                {section.title}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}

function ReaderSearch({
  query,
  setQuery,
  onSearchKey,
  matches,
  matchIdx,
  setMatchIdx,
  onOpenToc,
  labels,
}: {
  query: string;
  setQuery: (value: string) => void;
  onSearchKey: (event: KeyboardEvent<HTMLInputElement>) => void;
  matches: ArticleRow[];
  matchIdx: number;
  setMatchIdx: Dispatch<SetStateAction<number>>;
  onOpenToc: () => void;
  labels: {
    toc: string;
    placeholder: string;
    of: string;
    prev: string;
    next: string;
    close: string;
  };
}) {
  return (
    <div className="sticky top-20 z-20 -mx-1 mb-4 rounded-[14px] border border-line bg-surface/95 p-2 shadow-sm backdrop-blur">
      <div className="flex items-center gap-2">
        <button
          className="rounded-md p-1.5 text-ink-soft hover:bg-surface-2 lg:hidden"
          onClick={onOpenToc}
          aria-label={labels.toc}
        >
          <ListTree className="h-4 w-4" />
        </button>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onSearchKey}
            placeholder={labels.placeholder}
            className="w-full rounded-[10px] border border-line bg-surface py-2 ps-9 pe-3 text-sm text-ink outline-none focus:border-teal"
          />
        </div>
        {query && (
          <>
            <span className="font-mono text-xs text-ink-soft" dir="ltr">
              {matches.length > 0 ? matchIdx + 1 : 0} {labels.of} {matches.length}
            </span>
            <button
              onClick={() =>
                matches.length && setMatchIdx((i) => (i - 1 + matches.length) % matches.length)
              }
              className="rounded-md p-1.5 text-ink-soft hover:bg-surface-2"
              aria-label={labels.prev}
            >
              <ChevronUp className="h-4 w-4" />
            </button>
            <button
              onClick={() => matches.length && setMatchIdx((i) => (i + 1) % matches.length)}
              className="rounded-md p-1.5 text-ink-soft hover:bg-surface-2"
              aria-label={labels.next}
            >
              <ChevronDown className="h-4 w-4" />
            </button>
            <button
              onClick={() => setQuery("")}
              className="rounded-md p-1.5 text-ink-soft hover:bg-surface-2"
              aria-label={labels.close}
            >
              <X className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {query && matches.length > 0 && (
        <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto border-t border-line pt-2 text-xs">
          {matches.slice(0, 8).map((match, index) => (
            <li key={match.id}>
              <button
                onClick={() => setMatchIdx(index)}
                className={`block w-full rounded px-2 py-1 text-start hover:bg-surface-2 ${
                  index === matchIdx ? "bg-surface-2" : ""
                }`}
              >
                <span className="font-mono text-teal" dir="ltr">
                  #{match.article_number}
                </span>
                <span className="ms-2 text-ink-soft line-clamp-1">
                  {match.content.slice(0, 120)}…
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function maskedEmail(email: string) {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  return `${user.slice(0, 2)}***@${domain} · ${new Date().toISOString().slice(0, 10)}`;
}

function highlight(content: string, query: string): ReactNode {
  if (!query.trim()) return content;
  const terms = expandQuery(query).filter(Boolean);
  if (terms.length === 0) return content;

  const normalized = normalizeArabic(content);
  const positions: Array<[number, number]> = [];
  for (const term of terms) {
    let index = normalized.indexOf(term);
    while (index !== -1 && term.length > 0) {
      positions.push([index, index + term.length]);
      index = normalized.indexOf(term, index + term.length);
    }
  }

  if (positions.length === 0) return content;
  positions.sort((a, b) => a[0] - b[0]);

  const merged: Array<[number, number]> = [];
  for (const position of positions) {
    const last = merged[merged.length - 1];
    if (last && position[0] <= last[1]) last[1] = Math.max(last[1], position[1]);
    else merged.push(position);
  }

  const output: ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    output.push(content.slice(cursor, start));
    output.push(<mark key={start}>{content.slice(start, end)}</mark>);
    cursor = end;
  }
  output.push(content.slice(cursor));
  return output;
}

function formatArticleLabel(articleLabel: string, articleNumber: string) {
  const number = articleNumber.trim();
  if (!number) return articleLabel;

  const normalizedLabel = normalizeArabic(articleLabel).replace(/\s+/g, "");
  const normalizedNumber = normalizeArabic(number).replace(/\s+/g, "");
  if (normalizedLabel && normalizedNumber.startsWith(normalizedLabel)) return number;

  const lowerLabel = articleLabel.trim().toLowerCase();
  if (lowerLabel && number.toLowerCase().startsWith(lowerLabel)) return number;

  return `${articleLabel} ${number}`;
}

function compactArabic(value: string) {
  return normalizeArabic(value).replace(/[\s:：،,؛;.\-—–_]+/g, "");
}

function isRepeatedSectionLabel(
  articleLabel: string,
  articleNumber: string,
  sectionTitle?: string | null,
) {
  const normalizedArticle = compactArabic(articleNumber);
  const normalizedSection = compactArabic(sectionTitle || "");
  if (!normalizedArticle || !normalizedSection) return false;

  const normalizedLabel = compactArabic(articleLabel);
  const articleWithLabel = compactArabic(`${articleLabel} ${articleNumber}`);
  const sectionWithLabel = compactArabic(`${articleLabel} ${sectionTitle}`);

  return (
    normalizedArticle === normalizedSection ||
    articleWithLabel === normalizedSection ||
    normalizedArticle === sectionWithLabel ||
    articleWithLabel === sectionWithLabel ||
    (normalizedLabel && normalizedArticle.replace(normalizedLabel, "") === normalizedSection)
  );
}

function getArticleCardLabel(
  articleLabel: string,
  articleNumber: string,
  sectionTitle?: string | null,
) {
  if (isRepeatedSectionLabel(articleLabel, articleNumber, sectionTitle)) return null;
  return formatArticleLabel(articleLabel, articleNumber);
}

function stripRepeatedLead(value: string, repeated: string) {
  const text = value.trimStart();
  const label = repeated.trim();
  if (!label) return value;

  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const direct = new RegExp(`^${escaped}\\s*[:,;.-]*\\s*`, "iu");
  if (direct.test(text)) return text.replace(direct, "").trimStart();

  if (compactArabic(text).startsWith(compactArabic(label))) {
    return text
      .slice(label.length)
      .replace(/^\s*[:,;.-]*\s*/, "")
      .trimStart();
  }

  return value;
}

function getArticleCardContent(
  content: string,
  articleLabel: string,
  articleNumber: string,
  sectionTitle?: string | null,
) {
  let cleaned = content;
  for (const candidate of [
    formatArticleLabel(articleLabel, articleNumber),
    articleNumber,
    sectionTitle || "",
  ]) {
    cleaned = stripRepeatedLead(cleaned, candidate);
  }
  return cleaned;
}

function ArticleList({
  articles,
  matchedIds,
  query,
  onAskArticle,
  sectionTitle,
}: {
  articles: ArticleRow[];
  matchedIds: Set<string>;
  query: string;
  onAskArticle?: (article: ArticleRow) => void;
  sectionTitle?: string | null;
}) {
  const { t } = useI18n();
  return (
    <div className="mt-4 space-y-6">
      {articles.map((article) => {
        const isMatch = matchedIds.has(article.id);
        const label = getArticleCardLabel(t.reader.article, article.article_number, sectionTitle);
        const content = getArticleCardContent(
          article.content,
          t.reader.article,
          article.article_number,
          sectionTitle,
        );
        return (
          <article
            key={article.id}
            id={`article-${article.id}`}
            className={`rounded-[14px] border bg-surface p-5 transition-colors ${
              isMatch ? "border-teal" : "border-line"
            }`}
          >
            <div className="flex items-center justify-between">
              {label ? (
                <h3 className="font-display text-base font-bold text-ink">
                  <span className="font-mono text-petrol">{label}</span>
                </h3>
              ) : (
                <span aria-hidden="true" />
              )}
              <div className="flex items-center gap-2">
                {onAskArticle && (
                  <button
                    type="button"
                    onClick={() => onAskArticle(article)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface text-teal transition hover:border-teal hover:bg-teal/5"
                    aria-label="Ask assistant about this article"
                    title="Ask assistant about this article"
                  >
                    <Bot className="h-3.5 w-3.5" />
                  </button>
                )}
                <span className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-ink-soft">
                  official
                </span>
              </div>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-[15px] leading-[1.9] text-ink">
              {highlight(content, query)}
            </p>
          </article>
        );
      })}
    </div>
  );
}
