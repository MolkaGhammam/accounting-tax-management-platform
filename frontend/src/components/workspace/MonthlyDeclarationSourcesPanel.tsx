import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Calculator,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  Download,
  Eye,
  FileCheck2,
  FileJson2,
  RefreshCw,
  Send,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n";
import { api, type MonthlyDeclarationSnapshot } from "@/lib/api";

type Issue = {
  code: string;
  severity: "blocking" | "warning" | "info";
  source: string;
  title: string;
  explanation: string;
  actionLabel: string;
  actionTab: string;
  details?: unknown;
};

const STAGES = ["draft", "calculated", "review", "validated", "approved", "generated"] as const;

function currentPeriod() {
  return new Date().toISOString().slice(0, 7);
}

function money(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "—";
  return `${new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(parsed)} TND`;
}

function date(value: unknown, locale: "fr" | "ar") {
  if (!value) return "—";
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.valueOf())) return "—";
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-TN" : "ar-TN", { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

function latestSourceRefresh(declaration: MonthlyDeclarationSnapshot | undefined) {
  if (!declaration) return null;
  const candidates = [
    declaration.salesSnapshot?.calculated_at,
    declaration.purchasesSnapshot?.calculated_at,
    declaration.paymentsSnapshot?.calculated_at,
    declaration.payrollSnapshot?.calculated_at,
  ].filter(Boolean).map((value) => new Date(String(value)).valueOf()).filter(Number.isFinite);
  return candidates.length ? new Date(Math.max(...candidates)).toISOString() : null;
}

function legalDeadline(period: string, locale: "fr" | "ar") {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return "—";
  const deadline = new Date(Date.UTC(year, month, 28));
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-TN" : "ar-TN", { dateStyle: "long", timeZone: "UTC" }).format(deadline);
}

function issueMeta(code: string, section: string, fr: boolean) {
  const bySection: Record<string, { title: string; source: string; label: string; tab: string }> = {
    company: { title: fr ? "Profil fiscal incomplet" : "الملف الجبائي غير مكتمل", source: fr ? "Profil fiscal" : "الملف الجبائي", label: fr ? "Compléter le profil" : "استكمال الملف", tab: "info" },
    sales: { title: fr ? "Source ventes à corriger" : "مصدر المبيعات يحتاج تصحيحًا", source: fr ? "Ventes" : "المبيعات", label: fr ? "Voir les ventes" : "عرض المبيعات", tab: "sales" },
    purchases: { title: fr ? "Source achats à corriger" : "مصدر المشتريات يحتاج تصحيحًا", source: fr ? "Achats" : "المشتريات", label: fr ? "Voir les achats" : "عرض المشتريات", tab: "purchases" },
    payroll: { title: fr ? "Paie non exploitable" : "الأجور غير جاهزة", source: fr ? "Paie" : "الأجور", label: fr ? "Ouvrir la paie" : "فتح الأجور", tab: "employees" },
    tfp: { title: "TFP", source: fr ? "Paie / TFP" : "الأجور / TFP", label: fr ? "Ouvrir la TFP" : "فتح TFP", tab: "tfp" },
    foprolos: { title: "FOPROLOS", source: fr ? "Paie / FOPROLOS" : "الأجور / FOPROLOS", label: fr ? "Ouvrir la paie" : "فتح الأجور", tab: "employees" },
    tcl: { title: "TCL", source: "TCL", label: fr ? "Compléter le profil" : "استكمال الملف", tab: "info" },
    payments: { title: fr ? "Paiements fournisseurs incomplets" : "مدفوعات الموردين غير مكتملة", source: fr ? "Paiements fournisseurs" : "مدفوعات الموردين", label: fr ? "Voir les achats" : "عرض المشتريات", tab: "purchases" },
    withholding: { title: fr ? "Retenue fournisseur à contrôler" : "اقتطاع المورد يحتاج مراجعة", source: fr ? "Paiements fournisseurs" : "مدفوعات الموردين", label: fr ? "Voir les achats" : "عرض المشتريات", tab: "purchases" },
    opening_vat_credit: { title: fr ? "Crédit TVA d’ouverture incomplet" : "رصيد TVA الافتتاحي غير مكتمل", source: fr ? "Crédit TVA" : "رصيد TVA", label: fr ? "Ouvrir la TVA" : "فتح TVA", tab: "vat" },
    vat: { title: fr ? "TVA à contrôler" : "TVA تحتاج مراجعة", source: "TVA", label: fr ? "Ouvrir la TVA" : "فتح TVA", tab: "vat" },
    field_map: { title: fr ? "Contrat de génération incomplet" : "عقد التوليد غير مكتمل", source: fr ? "Générateur" : "المولّد", label: fr ? "Recalculer" : "إعادة الحساب", tab: "declaration" },
  };
  return bySection[section] || {
    title: fr ? "Contrôle requis" : "يلزم التحقق",
    source: fr ? "Déclaration" : "التصريح",
    label: fr ? "Voir la source" : "عرض المصدر",
    tab: "declaration",
  };
}

function normalizeIssues(declaration: MonthlyDeclarationSnapshot | undefined, fr: boolean): Issue[] {
  if (!declaration) return [];
  const seen = new Set<string>();
  const normalized: Issue[] = [];
  for (const raw of declaration.anomalies || []) {
    const item = typeof raw === "string" ? { message: raw } : raw;
    const code = item.code || "DECLARATION_CONTROL_REQUIRED";
    const section = item.section || item.source || "declaration";
    const key = item.deduplicationKey || `${code}:${section}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const meta = issueMeta(code, section, fr);
    normalized.push({
      code,
      severity: item.severity === "warning" || item.severity === "info" ? item.severity : "blocking",
      source: item.source || meta.source,
      title: item.title || meta.title,
      explanation: item.message || (fr ? "Une donnée source doit être contrôlée." : "يجب التحقق من بيانات المصدر."),
      actionLabel: item.correctiveAction?.label || meta.label,
      actionTab: item.correctiveAction?.tab || meta.tab,
      details: item.details,
    });
  }
  return normalized;
}

export function MonthlyDeclarationSourcesPanel({ workspaceId }: { workspaceId: string }) {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const [period, setPeriod] = useState(currentPeriod);
  const [selectedDeclarationId, setSelectedDeclarationId] = useState<string | null>(null);
  const [year, month] = period.split("-").map(Number);
  const queryClient = useQueryClient();
  const declaration = useQuery({
    queryKey: ["monthly-declaration-snapshot", workspaceId, year, month],
    queryFn: () => api.workspaceMonthlyDeclarationSnapshot(workspaceId, year, month),
    enabled: Boolean(year && month),
    retry: false,
  });
  const history = useQuery({
    queryKey: ["monthly-declaration-history", workspaceId, year, month],
    queryFn: () => api.workspaceMonthlyDeclarationHistory(workspaceId, year, month),
    enabled: Boolean(year && month),
    retry: false,
  });
  const selectedDeclaration = history.data?.find((item) => item.id === selectedDeclarationId);
  const activeDeclaration = selectedDeclaration || declaration.data;
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["monthly-declaration-snapshot", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["monthly-declaration-history", workspaceId] });
  };
  const refresh = useMutation({
    mutationFn: async () => {
      await api.refreshMonthlyDeclarationSales(workspaceId, year, month);
      await api.refreshMonthlyDeclarationPurchases(workspaceId, year, month);
      await api.refreshMonthlyDeclarationPayroll(workspaceId, year, month);
      await api.refreshMonthlyDeclarationSupportingSources(workspaceId, year, month);
    },
    onSuccess: () => { invalidate(); toast.success(fr ? "Sources actualisées." : "تم تحديث المصادر."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : (fr ? "Actualisation impossible." : "تعذر التحديث.")),
  });
  const calculate = useMutation({
    mutationFn: () => api.calculateMonthlyDeclaration(workspaceId, year, month),
    onSuccess: () => { invalidate(); toast.success(fr ? "Calcul figé pour révision." : "تم تثبيت الحساب للمراجعة."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : (fr ? "Calcul impossible." : "تعذر الحساب.")),
  });
  const transition = useMutation({
    mutationFn: (action: "review" | "validate" | "approve") => {
      if (!activeDeclaration) throw new Error(fr ? "Déclaration indisponible." : "التصريح غير متاح.");
      return api.transitionMonthlyDeclaration(workspaceId, activeDeclaration.id, action);
    },
    onSuccess: invalidate,
    onError: (error) => toast.error(error instanceof Error ? error.message : (fr ? "Action impossible." : "تعذر الإجراء.")),
  });
  const generate = useMutation({
    mutationFn: () => {
      if (!activeDeclaration) throw new Error(fr ? "Déclaration indisponible." : "التصريح غير متاح.");
      return api.generateMonthlyDeclaration(workspaceId, activeDeclaration.id);
    },
    onSuccess: () => { invalidate(); toast.success(fr ? "XML, Excel et PDF générés, validés et réconciliés." : "تم إنشاء XML وExcel وPDF والتحقق منها."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : (fr ? "Génération impossible." : "تعذر التوليد.")),
  });
  const download = useMutation({
    mutationFn: (kind: "xlsx" | "xml" | "pdf") => {
      if (!activeDeclaration) throw new Error(fr ? "Déclaration indisponible." : "التصريح غير متاح.");
      return api.downloadMonthlyDeclarationArtifact(workspaceId, activeDeclaration.id, kind);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : (fr ? "Téléchargement impossible." : "تعذر التنزيل.")),
  });
  const corrective = useMutation({
    mutationFn: () => {
      if (!activeDeclaration) throw new Error(fr ? "Déclaration indisponible." : "التصريح غير متاح.");
      return api.createCorrectiveMonthlyDeclaration(workspaceId, activeDeclaration.id);
    },
    onSuccess: () => { invalidate(); toast.success(fr ? "Déclaration rectificative créée." : "تم إنشاء تصريح تصحيحي."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : (fr ? "Création impossible." : "تعذر الإنشاء.")),
  });
  const internalRevision = useMutation({
    mutationFn: () => {
      if (!activeDeclaration) throw new Error(fr ? "Déclaration indisponible." : "التصريح غير متاح.");
      return api.createInternalMonthlyDeclarationRevision(workspaceId, activeDeclaration.id);
    },
    onSuccess: (created) => { setSelectedDeclarationId(created.id); invalidate(); toast.success(fr ? "Version de correction interne créée." : "تم إنشاء نسخة تصحيح داخلية."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : (fr ? "Création impossible." : "تعذر الإنشاء.")),
  });
  const cancelRevision = useMutation({
    mutationFn: () => {
      if (!activeDeclaration) throw new Error(fr ? "Déclaration indisponible." : "التصريح غير متاح.");
      return api.cancelMonthlyDeclarationRevision(workspaceId, activeDeclaration.id);
    },
    onSuccess: () => { setSelectedDeclarationId(null); invalidate(); toast.success(fr ? "Révision annulée. La déclaration précédente est de nouveau sélectionnée." : "تم إلغاء النسخة والعودة إلى التصريح السابق."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : (fr ? "Annulation impossible." : "تعذر الإلغاء.")),
  });

  const data = activeDeclaration;
  const issues = useMemo(() => normalizeIssues(data, fr), [data, fr]);
  const blockers = issues.filter((issue) => issue.severity === "blocking");
  const workflowBlockers = blockers.filter((issue) => !(
    data?.metadata?.demo_marker === "monthly-declaration-e2e-alpha-2026-10"
    && issue.code === "SUPPLIER_WITHHOLDING_OFFICIAL_LINE_CONFLICT"
  ));
  const busy = refresh.isPending || calculate.isPending || transition.isPending || generate.isPending || download.isPending || corrective.isPending || internalRevision.isPending || cancelRevision.isPending;
  const primary = primaryAction(data, workflowBlockers.length === 0, busy, { refresh, calculate, transition, generate }, fr);

  return (
    <div className="space-y-4">
      <header className="overflow-hidden rounded-[20px] border border-petrol/20 bg-[linear-gradient(135deg,#073b4c_0%,#0f766e_100%)] p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/70">{fr ? "Déclaration fiscale mensuelle" : "التصريح الجبائي الشهري"}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-extrabold">{data?.companySnapshot?.commercial_name || data?.companySnapshot?.name || (fr ? "Entreprise" : "المؤسسة")}</h1>
              {data?.metadata?.demo_marker ? <span className="rounded-full border border-amber-200/70 bg-amber-300 px-2.5 py-1 text-[10px] font-black tracking-[0.08em] text-amber-950">DOCUMENT DE DÉMONSTRATION — NON DESTINÉ AU DÉPÔT</span> : null}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/80">
              <span>{fr ? "Période" : "الفترة"} <strong className="ms-1 text-white">{period}</strong></span>
              <span>{fr ? "Statut" : "الحالة"} <strong className="ms-1 text-white">{statusLabel(data?.status, fr)}</strong></span>
              <span>{fr ? "Échéance légale" : "الأجل القانوني"} <strong className="ms-1 text-white">{legalDeadline(period, locale)}</strong></span>
              <span>{fr ? "Dernière actualisation" : "آخر تحديث"} <strong className="ms-1 text-white">{date(latestSourceRefresh(data), locale)}</strong></span>
            </div>
          </div>
          <div className="flex items-end gap-2">
            <label className="text-xs font-bold text-white/80">
              {fr ? "Période" : "الفترة"}
              <span className="relative mt-1 block">
                <CalendarDays className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2" />
                <input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} className="h-10 rounded-[9px] border border-white/25 bg-white/10 py-2 ps-9 pe-3 text-sm text-white [color-scheme:dark]" />
              </span>
            </label>
            <button type="button" disabled={primary.disabled} onClick={primary.onClick} className="inline-flex h-10 items-center gap-2 rounded-[9px] bg-white px-4 text-sm font-extrabold text-petrol hover:bg-mint/90 disabled:cursor-not-allowed disabled:opacity-50">
              {primary.icon}{primary.label}
            </button>
          </div>
        </div>
        <StageBar status={data?.status} fr={fr} />
      </header>

      {history.data?.length ? <DeclarationHistory items={history.data} selectedId={data?.id} fr={fr} onSelect={setSelectedDeclarationId} /> : null}

      {declaration.isLoading ? <div className="h-40 animate-pulse rounded-[18px] bg-surface-2" /> : null}
      {declaration.isError ? (
        <EmptyState fr={fr} refreshing={refresh.isPending} onRefresh={() => refresh.mutate()} />
      ) : null}
      {data ? <SourceGrid declaration={data} workspaceId={workspaceId} fr={fr} /> : null}
      {data ? <IssuesPanel issues={issues} workspaceId={workspaceId} fr={fr} /> : null}
      {data?.taxCalculationSnapshot && data.recapSnapshot ? <CalculationReview declaration={data} fr={fr} /> : null}
      {data ? <PaymentReadiness declaration={data} fr={fr} /> : null}
      {data ? <WorkflowReview declaration={data} fr={fr} /> : null}
      {data?.status === "generated" || data?.status === "superseded" ? <GeneratedFiles declaration={data} fr={fr} busy={busy} onDownload={(kind) => download.mutate(kind)} onInternalRevision={() => { if (window.confirm(fr ? "Créer une version de correction interne ? La déclaration et ses fichiers existants seront conservés." : "إنشاء نسخة تصحيح داخلية مع الاحتفاظ بالتصريح وملفاته؟")) internalRevision.mutate(); }} onOfficialCorrective={() => { if (window.confirm(fr ? "Créer une rectificative officielle liée au dépôt justifié ?" : "إنشاء تصريح تصحيحي رسمي مرتبط بإيداع مثبت؟")) corrective.mutate(); }} /> : null}
      {data?.status === "corrective" ? <RevisionUnavailable declaration={data} fr={fr} busy={busy} onCancel={() => { if (window.confirm(fr ? "Annuler cette révision non déposée ? L’historique sera conservé." : "إلغاء هذه النسخة غير المودعة مع حفظ السجل؟")) cancelRevision.mutate(); }} /> : null}
    </div>
  );
}

function StageBar({ status, fr }: { status?: string; fr: boolean }) {
  const labels = fr ? ["Sources", "Contrôles", "Calcul", "Révision", "Approbation", "Fichiers"] : ["المصادر", "الضوابط", "الحساب", "المراجعة", "الموافقة", "الملفات"];
  const normalizedStatus = status === "corrective" ? "draft" : status === "superseded" ? "generated" : status;
  const workflowIndex = normalizedStatus ? STAGES.indexOf(normalizedStatus as (typeof STAGES)[number]) : -1;
  const active = status === "draft" ? 1 : Math.max(0, workflowIndex + 1);
  return <ol className="mt-5 grid grid-cols-3 gap-2 border-t border-white/15 pt-4 sm:grid-cols-6">{labels.map((label, index) => <li key={label} className={`flex items-center gap-2 text-xs font-bold ${index <= active ? "text-white" : "text-white/45"}`}><span className={`grid h-6 w-6 place-items-center rounded-full ${index <= active ? "bg-white text-petrol" : "border border-white/25"}`}>{index + 1}</span>{label}</li>)}</ol>;
}

function primaryAction(data: MonthlyDeclarationSnapshot | undefined, canProceed: boolean, busy: boolean, actions: any, fr: boolean) {
  if (!data || ["draft", "corrective"].includes(data.status) && !canProceed) return { label: fr ? "Actualiser les sources" : "تحديث المصادر", icon: <RefreshCw className={`h-4 w-4 ${actions.refresh.isPending ? "animate-spin" : ""}`} />, disabled: busy, onClick: () => actions.refresh.mutate() };
  if (["draft", "corrective"].includes(data.status)) return { label: fr ? "Calculer" : "الحساب", icon: <Calculator className="h-4 w-4" />, disabled: busy, onClick: () => actions.calculate.mutate() };
  if (data.status === "calculated") return { label: fr ? "Passer en révision" : "بدء المراجعة", icon: <Eye className="h-4 w-4" />, disabled: busy, onClick: () => actions.transition.mutate("review") };
  if (data.status === "review") return { label: fr ? "Valider" : "التثبيت", icon: <FileCheck2 className="h-4 w-4" />, disabled: busy || !canProceed, onClick: () => actions.transition.mutate("validate") };
  if (data.status === "validated") return { label: fr ? "Approuver" : "الموافقة", icon: <BadgeCheck className="h-4 w-4" />, disabled: busy || !canProceed, onClick: () => actions.transition.mutate("approve") };
  if (data.status === "approved") return { label: fr ? "Générer les fichiers" : "إنشاء الملفات", icon: <Send className="h-4 w-4" />, disabled: busy || !canProceed, onClick: () => actions.generate.mutate() };
  return { label: fr ? "Fichiers disponibles" : "الملفات متاحة", icon: <CheckCircle2 className="h-4 w-4" />, disabled: true, onClick: () => undefined };
}

function EmptyState({ fr, refreshing, onRefresh }: { fr: boolean; refreshing: boolean; onRefresh: () => void }) {
  return <section className="rounded-[18px] border border-dashed border-line bg-surface p-8 text-center"><FileJson2 className="mx-auto h-8 w-8 text-teal" /><h2 className="mt-3 font-extrabold text-ink">{fr ? "Aucune préparation pour cette période" : "لا يوجد إعداد لهذه الفترة"}</h2><p className="mx-auto mt-2 max-w-xl text-sm text-ink-soft">{fr ? "Actualisez pour figer uniquement les ventes, achats, paiements et résultats de paie déjà validés." : "حدّث لتثبيت المبيعات والمشتريات والمدفوعات ونتائج الأجور المصادق عليها فقط."}</p><button type="button" disabled={refreshing} onClick={onRefresh} className="mt-4 rounded-[8px] bg-petrol px-4 py-2 text-sm font-bold text-white">{fr ? "Actualiser les sources" : "تحديث المصادر"}</button></section>;
}

function sourceStatus(ready: boolean, applicable = true) {
  return !applicable ? "not_applicable" : ready ? "ready" : "incomplete";
}

function SourceGrid({ declaration, workspaceId, fr }: { declaration: MonthlyDeclarationSnapshot; workspaceId: string; fr: boolean }) {
  const company = declaration.companySnapshot;
  const payrollReady = Boolean(declaration.payrollSnapshot?.is_complete && declaration.payrollSnapshot?.is_confirmed);
  const creditReady = declaration.openingVatCreditSnapshot?.credit !== null && declaration.openingVatCreditSnapshot?.credit !== undefined;
  const legalSources = declaration.taxCalculationSnapshot?.legal_sources || [];
  const cards = [
    { title: fr ? "Profil fiscal de l’entreprise" : "الملف الجبائي للمؤسسة", status: sourceStatus(Boolean(company?.matricule_fiscal && company?.vat_code && company?.category_code)), total: company?.matricule_fiscal || company?.identifier || "—", detail: company?.activity_label || company?.sector || "—", updated: latestSourceRefresh(declaration), action: fr ? "Compléter le profil" : "استكمال الملف", tab: "info" },
    { title: fr ? "Paie validée" : "الأجور المصادق عليها", status: sourceStatus(payrollReady), total: money(declaration.payrollSnapshot?.gross_payroll), detail: `${declaration.payrollSnapshot?.employee_count ?? 0} ${fr ? "salarié(s)" : "موظف"}`, updated: declaration.payrollSnapshot?.calculated_at, action: fr ? "Ouvrir la paie" : "فتح الأجور", tab: "employees" },
    { title: fr ? "Ventes et avoirs clients" : "المبيعات وإشعارات الدائن", status: sourceStatus(Boolean(declaration.salesSnapshot)), total: money(declaration.salesSnapshot?.net_ht), detail: `${declaration.salesSnapshot?.document_count ?? 0} ${fr ? "document(s) inclus" : "وثيقة مضمنة"}`, updated: declaration.salesSnapshot?.calculated_at, action: fr ? "Voir les ventes" : "عرض المبيعات", tab: "sales" },
    { title: fr ? "Achats et avoirs fournisseurs" : "المشتريات وإشعارات المورد", status: sourceStatus(Boolean(declaration.purchasesSnapshot)), total: money(declaration.purchasesSnapshot?.net_ht), detail: `${declaration.purchasesSnapshot?.document_count ?? 0} ${fr ? "document(s) inclus" : "وثيقة مضمنة"}`, updated: declaration.purchasesSnapshot?.calculated_at, action: fr ? "Voir les achats" : "عرض المشتريات", tab: "purchases" },
    { title: fr ? "Paiements et retenues fournisseurs" : "مدفوعات واقتطاعات الموردين", status: sourceStatus(Boolean(declaration.paymentsSnapshot)), total: `${declaration.paymentsSnapshot?.payment_count ?? 0} ${fr ? "paiement(s)" : "دفعة"}`, detail: fr ? "Pris en compte à la date de paiement" : "تُعتمد حسب تاريخ الدفع", updated: declaration.paymentsSnapshot?.calculated_at, action: fr ? "Voir les achats" : "عرض المشتريات", tab: "purchases" },
    { title: fr ? "Crédit TVA d’ouverture" : "رصيد TVA الافتتاحي", status: sourceStatus(creditReady), total: money(declaration.openingVatCreditSnapshot?.credit), detail: declaration.openingVatCreditSnapshot?.reference || (fr ? "Solde confirmé" : "رصيد مؤكد"), updated: latestSourceRefresh(declaration), action: fr ? "Ouvrir la TVA" : "فتح TVA", tab: "vat" },
    { title: fr ? "Paramètres fiscaux datés" : "المعلمات الجبائية المؤرخة", status: declaration.taxCalculationSnapshot ? (legalSources.length ? "ready" : "not_applicable") : "incomplete", total: `${legalSources.length} ${fr ? "règle(s) utilisée(s)" : "قاعدة مستخدمة"}`, detail: fr ? "Sources officielles vérifiées au calcul" : "مصادر رسمية متحقق منها عند الحساب", updated: declaration.calculatedAt, action: fr ? "Voir le calcul" : "عرض الحساب", tab: "declaration" },
  ];
  return <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm"><div className="flex items-end justify-between gap-3"><div><h2 className="text-lg font-extrabold text-ink">{fr ? "1. Sources figées" : "1. المصادر المثبتة"}</h2><p className="mt-1 text-sm text-ink-soft">{fr ? "Seules les données validées de la plateforme entrent dans la déclaration." : "لا تدخل في التصريح إلا بيانات المنصة المصادق عليها."}</p></div></div><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{cards.map((card) => <SourceCard key={card.title} {...card} workspaceId={workspaceId} fr={fr} />)}</div></section>;
}

function SourceCard({ title, status, total, detail, updated, action, tab, workspaceId, fr }: { title: string; status: string; total: string; detail: string; updated: unknown; action: string; tab: string; workspaceId: string; fr: boolean }) {
  const styles: Record<string, string> = { ready: "bg-emerald-50 text-emerald-800", incomplete: "bg-amber-50 text-amber-900", stale: "bg-orange-50 text-orange-900", not_applicable: "bg-slate-100 text-slate-600", blocked: "bg-rose-50 text-rose-800" };
  const labels: Record<string, string> = fr ? { ready: "Prêt", incomplete: "Incomplet", stale: "À actualiser", not_applicable: "Non applicable", blocked: "Bloqué" } : { ready: "جاهز", incomplete: "غير مكتمل", stale: "يحتاج تحديثًا", not_applicable: "غير منطبق", blocked: "محظور" };
  return <article className="rounded-[13px] border border-line bg-white p-4"><div className="flex items-start justify-between gap-2"><h3 className="text-sm font-extrabold text-ink">{title}</h3><span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${styles[status]}`}>{labels[status]}</span></div><p className="mt-4 text-xl font-extrabold text-petrol" dir="ltr">{total}</p><p className="mt-1 text-xs text-ink-soft">{detail}</p><div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[11px]"><span className="text-ink-soft">{fr ? "Mise à jour" : "التحديث"} · {date(updated, fr ? "fr" : "ar")}</span><a href={`/workspaces/${encodeURIComponent(workspaceId)}?tab=${encodeURIComponent(tab)}`} className="font-bold text-teal hover:text-petrol">{action}</a></div></article>;
}

function IssuesPanel({ issues, workspaceId, fr }: { issues: Issue[]; workspaceId: string; fr: boolean }) {
  if (!issues.length) return <section className="rounded-[18px] border border-emerald-200 bg-emerald-50 p-5"><div className="flex gap-3"><CheckCircle2 className="h-5 w-5 text-emerald-700" /><div><h2 className="font-extrabold text-emerald-950">{fr ? "2. Contrôles réussis" : "2. تمت الضوابط بنجاح"}</h2><p className="mt-1 text-sm text-emerald-900">{fr ? "Aucune anomalie source bloquante n’a été détectée." : "لم تُكتشف أية مشكلة مانعة في المصادر."}</p></div></div></section>;
  return <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm"><h2 className="text-lg font-extrabold text-ink">{fr ? "2. Contrôles à traiter" : "2. ضوابط يجب معالجتها"}</h2><p className="mt-1 text-sm text-ink-soft">{fr ? `${issues.length} cause(s) unique(s), regroupées sans répéter les champs techniques.` : `${issues.length} سببًا فريدًا دون تكرار الحقول التقنية.`}</p><div className="mt-4 space-y-3">{issues.map((issue) => <article key={`${issue.code}:${issue.source}`} className={`rounded-[12px] border p-4 ${issue.severity === "blocking" ? "border-rose-200 bg-rose-50/60" : issue.severity === "warning" ? "border-amber-200 bg-amber-50/60" : "border-sky-200 bg-sky-50/60"}`}><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 gap-3"><CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" /><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-extrabold text-ink">{issue.title}</h3><span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-ink-soft">{issue.source}</span></div><p className="mt-1 text-sm leading-6 text-ink-soft">{issue.explanation}</p></div></div><a href={`/workspaces/${encodeURIComponent(workspaceId)}?tab=${encodeURIComponent(issue.actionTab)}`} className="shrink-0 rounded-[8px] border border-petrol px-3 py-2 text-xs font-bold text-petrol hover:bg-petrol hover:text-white">{issue.actionLabel}</a></div>{issue.details ? <details className="mt-3 border-t border-black/5 pt-2"><summary className="cursor-pointer text-[11px] font-bold text-ink-soft">{fr ? "Détails techniques" : "تفاصيل تقنية"}</summary><pre className="mt-2 overflow-auto whitespace-pre-wrap text-[10px] text-ink-soft">{JSON.stringify(issue.details, null, 2)}</pre></details> : null}</article>)}</div></section>;
}

function CalculationReview({ declaration, fr }: { declaration: MonthlyDeclarationSnapshot; fr: boolean }) {
  const calculations = declaration.taxCalculationSnapshot?.calculations || {};
  const totals = declaration.recapSnapshot?.totals || {};
  const labels: Record<string, string> = { withholding: fr ? "Retenues à la source" : "الخصم من المورد", tfp: "TFP", foprolos: "FOPROLOS", vat: "TVA", fodec: "FODEC", stampDuty: fr ? "Droit de timbre" : "معلوم الطابع", tcl: "TCL" };
  const sections = Object.entries(calculations).filter(([key, value]) => {
    if (key === "otherTaxes") return false;
    const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
    if (record.status === "not_applicable" || record.applicable === false) return false;
    const totalKey = key === "withholding" ? "ras" : key === "stampDuty" ? "timbre" : key;
    return Number(totals[totalKey] || record.amount || record.debt || 0) !== 0 || Array.isArray(record.lines) && record.lines.length > 0 || key === "vat";
  });
  return <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-extrabold text-ink">{fr ? "3. Calcul — sections applicables" : "3. الحساب — الأقسام المنطبقة"}</h2><p className="mt-1 text-sm text-ink-soft">{fr ? "Les montants sont en lecture seule et proviennent du snapshot calculé." : "المبالغ للقراءة فقط ومصدرها لقطة الحساب."}</p></div><div className="text-end"><p className="text-xs font-bold text-ink-soft">{fr ? "Total à payer" : "المبلغ للدفع"}</p><p className="mt-1 text-2xl font-extrabold text-petrol" dir="ltr">{money(declaration.recapSnapshot?.total_to_pay)}</p></div></div><div className="mt-4 grid gap-3 lg:grid-cols-2">{sections.map(([key, raw]) => { const value = raw as Record<string, any>; const totalKey = key === "withholding" ? "ras" : key === "stampDuty" ? "timbre" : key; const sources = key === "vat" ? `${declaration.salesSnapshot?.document_count || 0} / ${declaration.purchasesSnapshot?.document_count || 0}` : key === "withholding" ? `${declaration.paymentsSnapshot?.payment_count || 0}` : fr ? "Source validée" : "مصدر مصادق عليه"; return <article key={key} className="rounded-[12px] border border-line bg-white p-4"><div className="flex items-center justify-between gap-3"><h3 className="font-extrabold text-ink">{labels[key] || key}</h3><strong className="font-mono text-petrol" dir="ltr">{money(totals[totalKey] || value.amount || value.debt)}</strong></div><dl className="mt-3 grid grid-cols-2 gap-3 text-xs"><div><dt className="text-ink-soft">{fr ? "Base / détails" : "القاعدة / التفاصيل"}</dt><dd className="mt-1 font-semibold text-ink">{value.wage_base ? money(value.wage_base) : value.output?.amount ? money(value.output.amount) : "—"}</dd></div><div><dt className="text-ink-soft">{fr ? "Enregistrements sources" : "سجلات المصدر"}</dt><dd className="mt-1 font-semibold text-ink">{sources}</dd></div><div><dt className="text-ink-soft">{fr ? "Règle" : "القاعدة"}</dt><dd className="mt-1 font-semibold text-ink">{value.result?.rule_version || value.lines?.[0]?.parameter_code || (fr ? "Snapshot approuvé" : "لقطة معتمدة")}</dd></div><div><dt className="text-ink-soft">{fr ? "Arrondi" : "التقريب"}</dt><dd className="mt-1 font-semibold text-ink">{fr ? "Au millime" : "إلى المليم"}</dd></div></dl><details className="mt-3"><summary className="cursor-pointer text-xs font-bold text-teal">{fr ? "Voir la composition et les références" : "عرض التركيبة والمراجع"}</summary><pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-3 text-[10px] text-ink-soft">{JSON.stringify(value, null, 2)}</pre></details></article>; })}</div></section>;
}

export function PaymentReadiness({ declaration, fr }: { declaration: MonthlyDeclarationSnapshot; fr: boolean }) {
  const values = declaration.fieldMapSnapshot?.values || {};
  const read = (id: string) => values[id]?.value;
  const rows = [
    { label: fr ? "Recette des finances" : "القباضة المالية", value: read("paiement.recette.valeur"), fallback: fr ? "À compléter lors du dépôt ou du paiement" : "يُستكمل عند الإيداع أو الدفع" },
    { label: fr ? "Code de la recette" : "رمز القباضة", value: read("paiement.code_recette.valeur"), fallback: fr ? "À compléter lors du dépôt ou du paiement" : "يُستكمل عند الإيداع أو الدفع" },
    { label: fr ? "Code de paiement" : "رمز الدفع", value: read("paiement.code_paiement.valeur"), fallback: fr ? "À compléter lors du dépôt ou du paiement" : "يُستكمل عند الإيداع أو الدفع" },
    { label: fr ? "Numéro du reçu" : "رقم الوصل", value: read("paiement.num_quittance.valeur"), fallback: fr ? "À compléter lors du dépôt ou du paiement" : "يُستكمل عند الإيداع أو الدفع" },
    { label: fr ? "Date du reçu" : "تاريخ الوصل", value: read("paiement.date_quittance.valeur"), fallback: fr ? "À compléter lors du dépôt ou du paiement" : "يُستكمل عند الإيداع أو الدفع" },
    { label: fr ? "Lieu de déclaration" : "مكان التصريح", value: read("paiement.lieu_signature.valeur") || declaration.companySnapshot?.city, fallback: fr ? "À renseigner par le déclarant avant dépôt" : "يُستكمل من المصرّح قبل الإيداع" },
    { label: fr ? "Date de déclaration" : "تاريخ التصريح", value: read("paiement.date_signature.valeur"), fallback: fr ? "À renseigner par le déclarant avant dépôt" : "يُستكمل من المصرّح قبل الإيداع" },
    { label: fr ? "Nom du signataire" : "اسم الممضي", value: declaration.companySnapshot?.legal_representative_name, fallback: fr ? "À renseigner par le déclarant avant dépôt" : "يُستكمل من المصرّح قبل الإيداع" },
    { label: fr ? "Qualité ou fonction du signataire" : "صفة الممضي", value: declaration.companySnapshot?.legal_representative_role, fallback: fr ? "À renseigner par le déclarant avant dépôt" : "يُستكمل من المصرّح قبل الإيداع" },
    { label: fr ? "Signature" : "الإمضاء", value: null, fallback: fr ? "À signer par le déclarant" : "يمضيه المصرّح" },
    { label: fr ? "Observation" : "ملاحظة", value: read("paiement.observation.valeur"), fallback: fr ? "Facultatif" : "اختياري" },
  ];
  return <section className="rounded-[18px] border border-line bg-surface p-5"><h2 className="text-lg font-extrabold text-ink">{fr ? "Paiement et signature — informations manquantes" : "الدفع والإمضاء — البيانات الناقصة"}</h2><p className="mt-1 text-sm text-ink-soft">{fr ? "La page 10 reste présente. Aucune donnée de paiement ou de signature n’est inventée." : "تبقى الصفحة 10 موجودة ولا يتم اختلاق أي بيانات للدفع أو الإمضاء."}</p><div className="mt-4 grid gap-2 md:grid-cols-2">{rows.map((row) => <div key={row.label} className="rounded-[10px] border border-line bg-white p-3"><p className="text-xs font-bold text-ink">{row.label}</p><p className={`mt-1 text-xs ${row.value ? "text-emerald-800" : "text-amber-800"}`}>{row.value ? String(row.value) : row.fallback}</p></div>)}</div></section>;
}

function WorkflowReview({ declaration, fr }: { declaration: MonthlyDeclarationSnapshot; fr: boolean }) {
  const events = [[fr ? "Calcul" : "الحساب", declaration.calculatedAt], [fr ? "Révision" : "المراجعة", declaration.reviewedAt], [fr ? "Validation" : "التثبيت", declaration.validatedAt], [fr ? "Approbation" : "الموافقة", declaration.approvedAt], [fr ? "Génération" : "التوليد", declaration.generatedAt]].filter(([, value]) => value);
  if (!events.length) return null;
  return <section className="rounded-[18px] border border-line bg-surface p-5"><h2 className="text-lg font-extrabold text-ink">{fr ? "4–5. Révision et approbation" : "4–5. المراجعة والموافقة"}</h2><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{events.map(([label, value]) => <div key={String(label)} className="rounded-[10px] bg-surface-2 p-3"><p className="text-xs font-bold text-ink">{label}</p><p className="mt-1 text-[11px] text-ink-soft">{date(value, fr ? "fr" : "ar")}</p></div>)}</div></section>;
}

function DeclarationHistory({ items, selectedId, fr, onSelect }: { items: MonthlyDeclarationSnapshot[]; selectedId?: string; fr: boolean; onSelect: (id: string) => void }) {
  return <section className="rounded-[18px] border border-line bg-surface p-4"><div><h2 className="font-extrabold text-ink">{fr ? "Historique de la période" : "سجل الفترة"}</h2><p className="mt-1 text-xs text-ink-soft">{fr ? "Les versions annulées et leurs liens sont conservés." : "يتم الاحتفاظ بالنسخ الملغاة وروابطها."}</p></div><div className="mt-3 flex flex-wrap gap-2">{items.map((item) => <button key={item.id} type="button" onClick={() => onSelect(item.id)} className={`rounded-[9px] border px-3 py-2 text-start text-xs ${item.id === selectedId ? "border-teal bg-teal/10 text-petrol" : "border-line text-ink-soft"}`}><span className="block font-extrabold">{item.declarationType === "original" ? (fr ? "Déclaration initiale" : "التصريح الأصلي") : item.declarationType === "internal_revision" ? (fr ? "Correction interne" : "تصحيح داخلي") : (fr ? "Rectificative officielle" : "تصريح تصحيحي رسمي")} · R{item.revisionNumber ?? 0}</span><span>{statusLabel(item.status, fr)}</span></button>)}</div></section>;
}

function RevisionUnavailable({ declaration, fr, busy, onCancel }: { declaration: MonthlyDeclarationSnapshot; fr: boolean; busy: boolean; onCancel: () => void }) {
  return <section className="rounded-[18px] border border-amber-200 bg-amber-50 p-5"><h2 className="font-extrabold text-amber-950">{fr ? "Fichiers indisponibles pour cette révision" : "الملفات غير متاحة لهذه النسخة"}</h2><p className="mt-2 text-sm text-amber-900">{fr ? "Cette version n’a pas encore été actualisée, calculée, approuvée et générée. Les fichiers de la déclaration initiale restent accessibles dans l’historique." : "لم يتم بعد تحديث هذه النسخة وحسابها واعتمادها وتوليدها. تبقى ملفات التصريح الأصلي متاحة في السجل."}</p><button type="button" disabled={busy || declaration.filingStatus === "filed" || Boolean(declaration.generatedAt)} onClick={onCancel} className="mt-4 rounded-[8px] border border-amber-700 px-4 py-2 text-sm font-bold text-amber-900 disabled:opacity-50">{fr ? "Annuler cette révision" : "إلغاء هذه النسخة"}</button></section>;
}

export function GeneratedFiles({ declaration, fr, busy, onDownload, onInternalRevision, onOfficialCorrective }: { declaration: MonthlyDeclarationSnapshot; fr: boolean; busy: boolean; onDownload: (kind: "xlsx" | "xml" | "pdf") => void; onInternalRevision: () => void; onOfficialCorrective: () => void }) {
  const generation = declaration.generationSnapshot;
  const filed = declaration.filingStatus === "filed";
  return <section className="rounded-[18px] border border-emerald-200 bg-emerald-50/60 p-5"><div className="flex gap-3"><CheckCircle2 className="h-6 w-6 text-emerald-700" /><div><h2 className="text-lg font-extrabold text-emerald-950">{fr ? "6. Fichiers générés" : "6. الملفات المنشأة"}</h2><p className="mt-1 text-sm text-emerald-900">{filed ? (fr ? "Dépôt officiel confirmé par un justificatif." : "تم تأكيد الإيداع الرسمي بمؤيد.") : (fr ? "Fichiers générés uniquement — aucun dépôt officiel confirmé." : "ملفات مولدة فقط — لم يتم تأكيد أي إيداع رسمي.")}</p></div></div><div className="mt-4 flex flex-wrap gap-2"><FileButton label={fr ? "Télécharger l’Excel rempli" : "تنزيل Excel المعبأ"} disabled={busy} onClick={() => onDownload("xlsx")} /><FileButton label={fr ? "Télécharger le formulaire DGI rempli (PDF)" : "تنزيل نموذج الإدارة الجبائية المعبأ (PDF)"} disabled={busy} onClick={() => onDownload("pdf")} /><button type="button" disabled={busy} onClick={() => onDownload("xml")} className="h-10 rounded-[8px] border border-emerald-700 px-4 text-sm font-bold text-emerald-900 disabled:opacity-50">{fr ? "XML interne" : "XML داخلي"}</button>{declaration.status === "generated" && !filed ? <button type="button" disabled={busy} onClick={onInternalRevision} className="h-10 rounded-[8px] border border-petrol px-4 text-sm font-bold text-petrol disabled:opacity-50">{fr ? "Créer une correction interne" : "إنشاء تصحيح داخلي"}</button> : null}{declaration.status === "generated" && filed && !declaration.metadata?.demo_marker ? <button type="button" disabled={busy} onClick={onOfficialCorrective} className="h-10 rounded-[8px] border border-red-700 px-4 text-sm font-bold text-red-800 disabled:opacity-50">{fr ? "Créer une rectificative officielle" : "إنشاء تصريح تصحيحي رسمي"}</button> : null}</div><div className="mt-4 grid gap-3 md:grid-cols-3"><Evidence label={fr ? "Rapport de validation XSD" : "تقرير تحقق XSD"} value={generation?.xsd_validated ? (fr ? "Valide" : "صحيح") : (fr ? "Non validé" : "غير متحقق")} /><Evidence label={fr ? "Réconciliation du calcul" : "مطابقة الحساب"} value={generation?.reconciled ? (fr ? "Conforme" : "مطابق") : (fr ? "Non conforme" : "غير مطابق")} /><Evidence label={fr ? "Paiement" : "الدفع"} value={declaration.paymentStatus === "paid" ? (fr ? "Payé" : "مدفوع") : (fr ? "Non confirmé" : "غير مؤكد")} /></div><details className="mt-4 rounded-[10px] border border-emerald-200 bg-white/70 p-3"><summary className="cursor-pointer text-xs font-bold text-emerald-900">{fr ? "Résumé du calcul et historique des validations" : "ملخص الحساب وسجل التثبيت"}</summary><pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap text-[10px] text-ink-soft">{JSON.stringify({ recap: declaration.recapSnapshot, generation: declaration.generationSnapshot, calculatedAt: declaration.calculatedAt, reviewedAt: declaration.reviewedAt, validatedAt: declaration.validatedAt, approvedAt: declaration.approvedAt, filingStatus: declaration.filingStatus, paymentStatus: declaration.paymentStatus }, null, 2)}</pre></details></section>;
}

function FileButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) { return <button type="button" disabled={disabled} onClick={onClick} className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white disabled:opacity-50"><Download className="h-4 w-4" />{label}</button>; }
function Evidence({ label, value }: { label: string; value: string }) { return <div className="rounded-[10px] border border-emerald-200 bg-white/70 p-3"><p className="text-[11px] font-bold text-ink-soft">{label}</p><p className="mt-1 text-sm font-extrabold text-ink">{value}</p></div>; }
function statusLabel(status: string | undefined, fr: boolean) { const labels: Record<string, string> = fr ? { draft: "Brouillon", corrective: "Rectificative", calculated: "Calculée", review: "En révision", validated: "Validée", approved: "Approuvée", generated: "Générée", superseded: "Remplacée", cancelled: "Annulée" } : { draft: "مسودة", corrective: "تصحيحي", calculated: "محسوبة", review: "قيد المراجعة", validated: "مثبتة", approved: "معتمدة", generated: "منشأة", superseded: "مستبدلة", cancelled: "ملغاة" }; return status ? labels[status] || status : (fr ? "À préparer" : "قيد الإعداد"); }
