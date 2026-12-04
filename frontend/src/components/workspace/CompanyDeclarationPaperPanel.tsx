import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n";
import { api, type WorkspaceClient } from "@/lib/api";
import { cn } from "@/lib/utils";

const TOTAL_PAGES = 12;

type TaxFlags = {
  vat: boolean;
  rs: boolean;
  tfp: boolean;
  foprolos: boolean;
  consumption: boolean;
  stamp: boolean;
  hotel: boolean;
  establishments: boolean;
  license: boolean;
  otherTurnover: boolean;
};

export function resolveDeclarationTaxBoxes(workspace: WorkspaceClient): TaxFlags {
  const vat =
    workspace.vat_status === "subject" ||
    workspace.vat_status === "partial" ||
    workspace.vat_code === "A" ||
    workspace.vat_code === "P";
  return {
    vat,
    rs: Boolean(workspace.withholding_collector),
    tfp: Boolean(workspace.tfp_applicable),
    foprolos: Boolean(workspace.foprolos_applicable),
    consumption: Boolean(workspace.consumption_applicable),
    stamp: Boolean(workspace.stamp_applicable),
    hotel: Boolean(workspace.hotel_applicable),
    establishments: Boolean(workspace.tcl_method),
    license: Boolean(workspace.license_applicable),
    otherTurnover: false,
  };
}

function Mark({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 w-6 shrink-0 items-center justify-center border border-black text-xs font-black",
        on ? "bg-black text-white" : "bg-white text-transparent",
      )}
    >
      ×
    </span>
  );
}

function Cell({
  children,
  className,
  dir,
  colSpan,
}: {
  children?: ReactNode;
  className?: string;
  dir?: "ltr" | "rtl";
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      className={cn("border border-black px-1.5 py-1 align-middle text-[11px]", className)}
      dir={dir}
    >
      {children ?? ""}
    </td>
  );
}

function PageShell({
  page,
  title,
  children,
}: {
  page: number;
  title?: string;
  children: ReactNode;
}) {
  return (
    <article
      className="declaration-print-page relative mx-auto mb-6 min-h-[297mm] w-full max-w-[210mm] border border-black/40 bg-[#f7f4ea] px-5 py-5 shadow-sm print:mb-0 print:min-h-[297mm] print:max-w-none print:break-after-page print:border-black print:shadow-none"
      dir="rtl"
    >
      <div className="mb-3 flex items-start justify-between gap-2 border-b border-black pb-2 text-[10px]">
        <div>
          <p className="font-bold">الجمهورية التونسية</p>
          <p>وزارة المالية — الإدارة العامة للأداءات</p>
          {title ? <p className="mt-1 text-[11px] font-extrabold">{title}</p> : null}
        </div>
        <div className="text-left font-bold" dir="ltr">
          {page}/{TOTAL_PAGES}
        </div>
      </div>
      {children}
      <p className="mt-4 text-center text-[10px] text-black/50">
        مطبوعة التصريح الشهري بالأداءات — نسخة عرض (مملوءة من بيانات المنصة)
      </p>
    </article>
  );
}

function EmptyAnnex({ label }: { label: string }) {
  return (
    <div className="mt-4 rounded border border-dashed border-black/40 bg-white/60 p-4 text-center text-xs text-black/60">
      {label}
      <div className="mt-4 grid gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-6 border-b border-dotted border-black/25" />
        ))}
      </div>
    </div>
  );
}

export function CompanyDeclarationPaperPanel({
  workspaceId,
  workspace,
}: {
  workspaceId: string;
  workspace: WorkspaceClient;
}) {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const [period, setPeriod] = useState("2026-03");
  const boxes = useMemo(() => resolveDeclarationTaxBoxes(workspace), [workspace]);
  const [year = "", month = ""] = period.split("-");

  const summary = useQuery({
    queryKey: ["workspace-monthly", workspaceId, period],
    queryFn: () => api.workspaceMonthlyDeclaration(workspaceId, period),
    enabled: Boolean(period),
  });
  const vatQ = useQuery({
    queryKey: ["workspace-vat-period", workspaceId, period],
    queryFn: () => api.workspaceVatPeriod(workspaceId, period),
    enabled: Boolean(period) && boxes.vat,
  });
  const rsQ = useQuery({
    queryKey: ["workspace-rs-period", workspaceId, period],
    queryFn: () => api.workspaceRsPeriod(workspaceId, period),
    enabled: Boolean(period) && boxes.rs,
  });
  const tfpQ = useQuery({
    queryKey: ["workspace-tfp-period", workspaceId, period],
    queryFn: () => api.workspaceTfpPeriod(workspaceId, period),
    enabled: Boolean(period) && boxes.tfp,
  });
  const contribQ = useQuery({
    queryKey: ["workspace-contributions-period", workspaceId, period],
    queryFn: () => api.workspaceContributionsPeriod(workspaceId, period),
    enabled: Boolean(period) && (boxes.foprolos || boxes.establishments),
  });

  const vat = vatQ.data;
  const rs = rsQ.data;
  const tfp = tfpQ.data;
  const contrib = contribQ.data;
  const totals = summary.data?.totals;

  const rsLines =
    rs?.result?.lines?.length
      ? rs.result.lines
      : (rs?.lines || []).map((line) => ({
          code: line.code,
          base: line.base || "0.000",
          rate: line.rate,
          tax: line.tax || "0.000",
        }));

  const headerChecks: Array<{ key: keyof TaxFlags; ar: string; fr: string }> = [
    { key: "rs", ar: "الخصم من المورد", fr: "Retenue à la source" },
    { key: "tfp", ar: "الأداء على التكوين المهني", fr: "TFP" },
    { key: "foprolos", ar: "صندوق النهوض بالمسكن (فوبرولوس)", fr: "FOPROLOS" },
    { key: "consumption", ar: "المعلوم على الاستهلاك", fr: "Consommation" },
    { key: "vat", ar: "الأداء على القيمة المضافة", fr: "TVA" },
    { key: "otherTurnover", ar: "معاليم أخرى على رقم المعاملات", fr: "Autres CA" },
    { key: "stamp", ar: "معلوم الطابع الجبائي", fr: "Timbre" },
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-surface px-4 py-3 print:hidden">
        <p className="max-w-2xl text-sm text-ink-soft">
          {fr
            ? "Imprimé officiel multi-pages (structure PDF 12 pages), rempli avec les données de la période."
            : "المطبوعة الرسمية متعددة الصفحات (هيكل PDF 12 صفحة)، مملوءة ببيانات الفترة."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-bold text-ink-soft">
            {fr ? "Période" : "الفترة"}
            <input
              type="month"
              className="ms-2 h-10 rounded-[8px] border border-line bg-surface px-3 text-sm"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-petrol px-4 text-xs font-bold text-petrol hover:bg-teal/10"
          >
            <Printer className="h-3.5 w-3.5" />
            {fr ? "Imprimer / PDF" : "طباعة / PDF"}
          </button>
        </div>
      </div>

      {/* PAGE 1 — Identité + cases (x) */}
      <PageShell page={1} title="التصريح الشهري بالأداءات">
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <div className="border border-black p-1.5">
            <p className="font-bold">رمز التصريح</p>
            <p dir="ltr">0</p>
          </div>
          <div className="border border-black p-1.5">
            <p className="font-bold">رمز الصنف</p>
            <p dir="ltr">{workspace.category_code || "M"}</p>
          </div>
          <div className="border border-black p-1.5">
            <p className="font-bold">رمز أ.ق.م</p>
            <p dir="ltr">{workspace.vat_code || "—"}</p>
          </div>
        </div>

        <table className="mt-3 w-full border-collapse text-[11px]">
          <tbody>
            <tr>
              <Cell className="w-36 bg-black/5 font-bold">المعرّف الجبائي</Cell>
              <Cell dir="ltr">{workspace.matricule_fiscal || "—"}</Cell>
              <Cell className="w-28 bg-black/5 font-bold">الشهر / السنة</Cell>
              <Cell dir="ltr">
                {month} / {year}
              </Cell>
            </tr>
            <tr>
              <Cell className="bg-black/5 font-bold">الاسم الاجتماعي</Cell>
              <Cell colSpan={3}>{workspace.name}</Cell>
            </tr>
            <tr>
              <Cell className="bg-black/5 font-bold">العنوان / المقر</Cell>
              <Cell colSpan={3}>
                {[workspace.address_street, workspace.city].filter(Boolean).join(" — ") ||
                  workspace.location ||
                  "—"}
              </Cell>
            </tr>
            <tr>
              <Cell className="bg-black/5 font-bold">الترقيم البريدي</Cell>
              <Cell dir="ltr">{workspace.postal_code || "—"}</Cell>
              <Cell className="bg-black/5 font-bold">النشاط</Cell>
              <Cell>{workspace.activity_label || workspace.sector || "—"}</Cell>
            </tr>
          </tbody>
        </table>

        <div className="mt-4 border-2 border-black p-2">
          <p className="text-[11px] font-extrabold">
            نوع الأداء أو المعلوم المدفوع على أساس هذا التصريح
          </p>
          <p className="text-[10px]">ضع علامة (×) في الخانة المناسبة</p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {headerChecks.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 border border-black/40 bg-white px-2 py-1.5 text-[10px] font-semibold"
              >
                <span>{fr ? item.fr : item.ar}</span>
                <Mark on={boxes[item.key]} />
              </div>
            ))}
          </div>
          <div className="mt-2 border border-black bg-white p-2">
            <p className="text-[10px] font-extrabold">المعاليم الراجعة للجماعات المحلية</p>
            <div className="mt-1 grid grid-cols-3 gap-2 text-[10px] font-semibold">
              <div className="flex items-center justify-between gap-1">
                <span>المعلوم على النزل</span>
                <Mark on={boxes.hotel} />
              </div>
              <div className="flex items-center justify-between gap-1">
                <span>المعلوم على المؤسسات</span>
                <Mark on={boxes.establishments} />
              </div>
              <div className="flex items-center justify-between gap-1">
                <span>معلوم الإجازة</span>
                <Mark on={boxes.license} />
              </div>
            </div>
          </div>
        </div>

        <table className="mt-4 w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-black text-white">
              <Cell className="border-white font-bold text-white">الأداء</Cell>
              <Cell className="border-white text-end font-bold text-white">المستوجب (د.ت)</Cell>
            </tr>
          </thead>
          <tbody>
            {[
              { on: boxes.vat, label: "الأداء على القيمة المضافة", v: summary.data?.taxes.vat.debt },
              { on: boxes.rs, label: "الخصم من المورد", v: summary.data?.taxes.rs.debt },
              { on: boxes.tfp, label: "الأداء على التكوين المهني", v: summary.data?.taxes.tfp.debt },
              {
                on: boxes.foprolos,
                label: "مساهمة فوبرولوس",
                v: summary.data?.taxes.foprolos.debt,
              },
              {
                on: boxes.establishments,
                label: "المعلوم على المؤسسات",
                v: summary.data?.taxes.tcl.debt,
              },
            ]
              .filter((row) => row.on)
              .map((row) => (
                <tr key={row.label}>
                  <Cell>{row.label}</Cell>
                  <Cell className="text-end font-bold" dir="ltr">
                    {row.v || "0.000"}
                  </Cell>
                </tr>
              ))}
            <tr className="bg-black/10">
              <Cell className="font-extrabold">المجموع العام</Cell>
              <Cell className="text-end text-sm font-extrabold" dir="ltr">
                {totals?.total_to_pay || "0.000"}
              </Cell>
            </tr>
          </tbody>
        </table>
      </PageShell>

      {/* PAGES 2-3 — Retenue à la source */}
      <PageShell page={2} title="الخصم من المورد — التفصيل (1)">
        {!boxes.rs ? (
          <EmptyAnnex label="غير منطبق — الشركة غير مصرّح بها كمقتطعة من المورد" />
        ) : (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-black/10">
                <Cell className="font-bold">البيان / الرمز</Cell>
                <Cell className="text-end font-bold">أساس الخصم (د)</Cell>
                <Cell className="text-end font-bold">النسبة</Cell>
                <Cell className="text-end font-bold">مبلغ الخصم (د)</Cell>
              </tr>
            </thead>
            <tbody>
              {(rsLines.length ? rsLines : [{ code: "—", base: "0.000", rate: null, tax: "0.000" }]).map(
                (line, i) => (
                  <tr key={`${line.code}-${i}`}>
                    <Cell>{line.code}</Cell>
                    <Cell className="text-end" dir="ltr">
                      {line.base}
                    </Cell>
                    <Cell className="text-end" dir="ltr">
                      {line.rate != null
                        ? `${(Number(line.rate) * 100).toFixed(2)} %`
                        : "—"}
                    </Cell>
                    <Cell className="text-end font-bold" dir="ltr">
                      {line.tax}
                    </Cell>
                  </tr>
                ),
              )}
              <tr className="bg-black/10">
                <Cell className="font-extrabold" colSpan={3}>
                  المجموع
                </Cell>
                <Cell className="text-end font-extrabold" dir="ltr">
                  {rs?.result?.debt || rs?.result?.total_tax || "0.000"}
                </Cell>
              </tr>
            </tbody>
          </table>
        )}
      </PageShell>

      <PageShell page={3} title="الخصم من المورد — تتمة / ملاحظات (2)">
        {!boxes.rs ? (
          <EmptyAnnex label="غير منطبق" />
        ) : (
          <>
            <p className="text-[11px] leading-5">
              {rs?.result?.explanation ||
                "تُعبَّأ الأسطر حسب طبائع الاقتطاع المختارة في ملف الشركة (RS01–RS31)."}
            </p>
            <EmptyAnnex label="ملحق دفع لحساب الغير / ملاحظات (الصفحة 11 من المطبوعة الرسمية — فارغ إن لم ينطبق)" />
          </>
        )}
      </PageShell>

      {/* PAGE 4 — TFP */}
      <PageShell page={4} title="الأداء على التكوين المهني">
        {!boxes.tfp ? (
          <EmptyAnnex label="غير منطبق — أ.ت.م غير مفعّل على ملف الشركة" />
        ) : (
          <table className="w-full border-collapse text-[11px]">
            <tbody>
              <tr>
                <Cell className="bg-black/5 font-bold">أساس الأداء (كتلة الأجور)</Cell>
                <Cell dir="ltr">{tfp?.wage_base || "0.000"}</Cell>
              </tr>
              <tr>
                <Cell className="bg-black/5 font-bold">الصنف</Cell>
                <Cell>
                  {tfp?.category === "industry" ? "الصناعات المعملية — 1 %" : "الأنشطة الأخرى — 2 %"}
                </Cell>
              </tr>
              <tr>
                <Cell className="bg-black/5 font-bold">النسبة</Cell>
                <Cell dir="ltr">
                  {tfp?.rate ? `${(Number(tfp.rate) * 100).toFixed(0)} %` : "2 %"}
                </Cell>
              </tr>
              <tr>
                <Cell className="bg-black/5 font-bold">الأداء المستوجب (I)</Cell>
                <Cell dir="ltr">{tfp?.result?.tax || "0.000"}</Cell>
              </tr>
              <tr>
                <Cell className="bg-black/5 font-bold">الأداء القابل للطرح / الرصيد (II)</Cell>
                <Cell dir="ltr">{tfp?.opening_balance || "0.000"}</Cell>
              </tr>
              <tr className="bg-black/10">
                <Cell className="font-extrabold">الباقي المستوجب</Cell>
                <Cell className="font-extrabold" dir="ltr">
                  {tfp?.result?.debt || "0.000"}
                </Cell>
              </tr>
            </tbody>
          </table>
        )}
      </PageShell>

      {/* PAGE 5 — TVA */}
      <PageShell page={5} title="الأداء على القيمة المضافة (أ.ق.م)">
        {!boxes.vat ? (
          <EmptyAnnex label="غير منطبق — الشركة غير خاضعة لأ.ق.م" />
        ) : (
          <>
            <p className="mb-2 text-[11px] font-bold">1 — رقم المعاملات دون اعتبار أ.ق.م</p>
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-black/10">
                  <Cell className="font-bold">البيان</Cell>
                  <Cell className="text-end font-bold">المبلغ (د)</Cell>
                  <Cell className="text-end font-bold">النسبة</Cell>
                  <Cell className="text-end font-bold">أ.ق.م المستوجب (I)</Cell>
                </tr>
              </thead>
              <tbody>
                {[
                  { label: "رقم المعاملات — 7 %", base: vat?.sales_base_7, rate: "7 %", tax: null },
                  { label: "رقم المعاملات — 13 %", base: vat?.sales_base_13, rate: "13 %", tax: null },
                  { label: "رقم المعاملات — 19 %", base: vat?.sales_base_19, rate: "19 %", tax: null },
                  {
                    label: "تصدير / إعفاء — 0 %",
                    base: (vat as { sales_base_export_0?: string } | undefined)?.sales_base_export_0,
                    rate: "0 %",
                    tax: "0.000",
                  },
                ].map((row) => {
                  const base = row.base || "0.000";
                  const rateN = Number(row.rate.replace(" %", "")) / 100;
                  const tax =
                    row.tax ??
                    (Number(base) * rateN).toLocaleString("en-US", {
                      minimumFractionDigits: 3,
                      maximumFractionDigits: 3,
                    });
                  return (
                    <tr key={row.label}>
                      <Cell>{row.label}</Cell>
                      <Cell className="text-end" dir="ltr">
                        {base}
                      </Cell>
                      <Cell className="text-end" dir="ltr">
                        {row.rate}
                      </Cell>
                      <Cell className="text-end" dir="ltr">
                        {tax}
                      </Cell>
                    </tr>
                  );
                })}
                <tr className="bg-black/5">
                  <Cell className="font-bold" colSpan={3}>
                    مجموع أ.ق.م المستوجب (I)
                  </Cell>
                  <Cell className="text-end font-bold" dir="ltr">
                    {vat?.result?.tax_due || "0.000"}
                  </Cell>
                </tr>
              </tbody>
            </table>

            <p className="mb-2 mt-4 text-[11px] font-bold">2 — الشراءات / الأداء القابل للطرح (II)</p>
            <table className="w-full border-collapse text-[11px]">
              <tbody>
                <tr>
                  <Cell>شراءت أخرى محلية (أ.ق.م)</Cell>
                  <Cell className="text-end" dir="ltr">
                    {vat?.purchases_local_tax || "0.000"}
                  </Cell>
                </tr>
                <tr>
                  <Cell>شراءت مورّدة (أ.ق.م)</Cell>
                  <Cell className="text-end" dir="ltr">
                    {vat?.purchases_import_tax || "0.000"}
                  </Cell>
                </tr>
                <tr>
                  <Cell className="font-bold">مجموع القابل للطرح (II)</Cell>
                  <Cell className="text-end font-bold" dir="ltr">
                    {vat?.result?.deductions || "0.000"}
                  </Cell>
                </tr>
                <tr>
                  <Cell>الفائض / الرصيد من الشهر السابق</Cell>
                  <Cell className="text-end" dir="ltr">
                    {vat?.opening_credit || "0.000"}
                  </Cell>
                </tr>
                <tr className="bg-black/10">
                  <Cell className="font-extrabold">الباقي المستوجب (ب) أو الفائض (ف)</Cell>
                  <Cell className="text-end font-extrabold" dir="ltr">
                    {(vat?.result?.debt && vat.result.debt !== "0.000"
                      ? `ب ${vat.result.debt}`
                      : null) ||
                      (vat?.result?.credit && vat.result.credit !== "0.000"
                        ? `ف ${vat.result.credit}`
                        : "ب 0.000")}
                  </Cell>
                </tr>
              </tbody>
            </table>
          </>
        )}
      </PageShell>

      {/* PAGE 6 — FOPROLOS + TCL */}
      <PageShell page={6} title="فوبرولوس · المعلوم على المؤسسات">
        <p className="text-[11px] font-extrabold">المساهمة في صندوق النهوض بالمسكن لفائدة الأجراء</p>
        {!boxes.foprolos ? (
          <EmptyAnnex label="غير منطبق" />
        ) : (
          <table className="mt-2 w-full border-collapse text-[11px]">
            <tbody>
              <tr>
                <Cell className="bg-black/5">أساس المساهمة</Cell>
                <Cell dir="ltr">{contrib?.foprolos_wage_base || "0.000"}</Cell>
              </tr>
              <tr>
                <Cell className="bg-black/5">النسبة</Cell>
                <Cell dir="ltr">1 %</Cell>
              </tr>
              <tr className="bg-black/10">
                <Cell className="font-extrabold">المساهمة المستوجبة</Cell>
                <Cell className="font-extrabold" dir="ltr">
                  {contrib?.foprolos_result?.debt || "0.000"}
                </Cell>
              </tr>
            </tbody>
          </table>
        )}

        <p className="mt-5 text-[11px] font-extrabold">المعلوم على المؤسسات (TCL)</p>
        {!boxes.establishments ? (
          <EmptyAnnex label="غير منطبق" />
        ) : (
          <table className="mt-2 w-full border-collapse text-[11px]">
            <tbody>
              <tr>
                <Cell className="bg-black/5">رقم معاملات محلي</Cell>
                <Cell dir="ltr">{contrib?.tcl_ca_local || "0.000"}</Cell>
              </tr>
              <tr>
                <Cell className="bg-black/5">رقم معاملات تصدير</Cell>
                <Cell dir="ltr">{contrib?.tcl_ca_export || "0.000"}</Cell>
              </tr>
              <tr className="bg-black/10">
                <Cell className="font-extrabold">المعلوم المستوجب</Cell>
                <Cell className="font-extrabold" dir="ltr">
                  {contrib?.tcl_result?.debt || "0.000"}
                </Cell>
              </tr>
            </tbody>
          </table>
        )}
      </PageShell>

      {/* PAGES 7-11 — annexes officielles non couvertes / vides */}
      <PageShell page={7} title="المعلوم على الاستهلاك">
        <EmptyAnnex
          label={
            boxes.consumption
              ? "قسم الاستهلاك — يُستكمل لاحقاً"
              : "غير منطبق على هذه الشركة (غير مفعّل في الملف)"
          }
        />
      </PageShell>
      <PageShell page={8} title="معلوم الطابع الجبائي">
        <EmptyAnnex
          label={
            boxes.stamp ? "قسم الطابع — يُستكمل لاحقاً" : "غير منطبق على هذه الشركة"
          }
        />
      </PageShell>
      <PageShell page={9} title="معاليم أخرى / التأمين">
        <EmptyAnnex label="ملحق المطبوعة الرسمية — فارغ إن لم ينطبق" />
      </PageShell>
      <PageShell page={10} title="التوزيع حسب المنشآت">
        <EmptyAnnex label="V1: المقر فقط (رمز 0) — لا توزيع منشآت إضافية" />
      </PageShell>
      <PageShell page={11} title="ملحق الدفع لحساب الغير">
        <EmptyAnnex label="يُعبَّأ فقط عند الدفع لحساب الغير" />
      </PageShell>

      {/* PAGE 12 — Signature */}
      <PageShell page={12} title="الخلاصة والتوقيع">
        <table className="w-full border-collapse text-[11px]">
          <tbody>
            <tr className="bg-black/10">
              <Cell className="font-extrabold">المجموع الواجب دفعه عن الشهر</Cell>
              <Cell className="text-end text-base font-extrabold" dir="ltr">
                {totals?.total_to_pay || "0.000"}
              </Cell>
            </tr>
          </tbody>
        </table>
        <p className="mt-3 text-[10px] leading-5 text-black/70">
          لا تتم المقاصة بين الأداءات. كل أداء يُصرَّح ويدفع على حدة — وفق هيكل مطبوعة التصريح الشهري.
        </p>
        <div className="mt-8 grid grid-cols-2 gap-6">
          <div>
            <p className="text-[11px] font-bold">المحاسب / المكتب</p>
            <p className="mt-2 border-b border-black pb-1 text-sm font-semibold">
              {workspace.accountant_name || "—"}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-bold">إمضاء وختم المطالب بالأداء</p>
            <div className="mt-2 h-24 border border-dashed border-black/50" />
          </div>
        </div>
      </PageShell>

      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .declaration-print-page, .declaration-print-page * { visibility: visible !important; }
          .declaration-print-page {
            position: relative !important;
            inset: auto !important;
            width: 210mm !important;
            margin: 0 auto !important;
          }
        }
      `}</style>
    </section>
  );
}
