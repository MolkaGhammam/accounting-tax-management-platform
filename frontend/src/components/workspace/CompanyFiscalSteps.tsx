import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useI18n } from "@/i18n";
import { FiscalCombobox, FiscalMultiCombobox } from "@/components/ui/fiscal-combobox";
import { api } from "@/lib/api";
import {
  CATEGORY_CODES,
  LEGAL_FORMS,
  TCL_METHODS,
  TFP_CATEGORIES,
  VAT_CODES,
  WITHHOLDING_NATURES,
} from "@/lib/fiscal-catalog";
import { getFiscalCopy } from "@/lib/fiscal-i18n";
import {
  RS_UI_CATALOG,
  TCL_RATE_HINTS,
  TFP_RATE_BY_CATEGORY,
  VAT_RATE_HINTS,
  showsProrata,
  showsTclOpening,
  showsTfpFields,
  showsVatCredit,
  showsWithholdingCodes,
  syncFromLegalForm,
  syncFromVatCode,
  syncFromVatStatus,
} from "@/lib/fiscal-rules";
import {
  REST_DAY_OPTIONS,
  TUNISIA_GOVERNORATES,
  WEEKLY_HOURS_OPTIONS,
  citiesForGovernorate,
  formatAgreementLabel,
  governorateLabel,
  normalizeRestDay,
  normalizeWeeklyHours,
  resolvePostalCode,
} from "@/lib/tunisia-locations";

const inputClass =
  "h-11 w-full rounded-[8px] border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15";

export type CompanyFiscalForm = {
  name: string;
  commercial_name: string;
  matricule_fiscal: string;
  legal_form: string;
  taxpayer_kind: "moral" | "physical" | "";
  fiscal_regime: "reel" | "forfaitaire" | "";
  vat_code: string;
  category_code: string;
  vat_status: "subject" | "not_subject" | "partial" | "unknown";
  activity_label: string;
  activity_start_date: string;
  activity_end_date: string;
  rne_number: string;
  address_street: string;
  postal_code: string;
  city: string;
  governorate: string;
  prorata_current: string;
  prorata_previous: string;
  withholding_collector: boolean;
  withholding_codes: string[];
  tfp_applicable: boolean;
  tfp_activity_category: string;
  tfp_exemption_ref: string;
  foprolos_applicable: boolean;
  tcl_method: string;
  hotel_applicable: boolean;
  license_applicable: boolean;
  stamp_applicable: boolean;
  consumption_applicable: boolean;
  municipality: string;
  built_surface: string;
  opening_period: string;
  opening_reference: string;
  vat_credit: string;
  vat_credit_confirmed_zero: boolean;
  tfp_balance: string;
  tfp_confirmed_zero: boolean;
  tcl_cumulative: string;
  tcl_confirmed_zero: boolean;
  proof_note: string;
  cnss_employer_number: string;
  legal_representative_name: string;
  collective_agreement: string;
  collective_agreement_slug: string;
  weekly_hours: string;
  rest_day: string;
  accountant_name: string;
  accountant_email: string;
};

function Field({
  label,
  fieldId,
  hint,
  children,
}: {
  label: string;
  fieldId?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label
      id={fieldId ? `fiscal-field-${fieldId}` : undefined}
      data-fiscal-field={fieldId}
      className="block scroll-mt-24 text-sm font-semibold text-ink transition"
    >
      {label}
      <div className="mt-1.5 font-normal">{children}</div>
      {hint ? <p className="mt-1 text-[11px] font-normal leading-4 text-ink-soft">{hint}</p> : null}
    </label>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

function HintBox({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[10px] border border-teal/20 bg-teal/5 px-3 py-2 text-xs leading-5 text-ink-soft">
      {children}
    </div>
  );
}

export function CompanyFiscalSteps<T extends CompanyFiscalForm>({
  step,
  form,
  onChange,
}: {
  step: 2 | 3 | 4 | 5;
  form: T;
  onChange: (form: T) => void;
}) {
  const { locale } = useI18n();
  const f = getFiscalCopy(locale);
  const set = (patch: Partial<CompanyFiscalForm>) => onChange({ ...form, ...patch });

  const agreementsQuery = useQuery({
    queryKey: ["collective-agreements"],
    queryFn: () => api.collectiveAgreements({ limit: 300 }),
    enabled: step === 5,
    staleTime: 5 * 60_000,
  });

  const normalizedWeeklyHours = normalizeWeeklyHours(form.weekly_hours);
  const normalizedRestDay = normalizeRestDay(form.rest_day);

  const cityOptions = (() => {
    const options = citiesForGovernorate(form.governorate).map((item) => ({
      value: item.name,
      label: item.name,
      hint: item.postalCode,
      keywords: `${item.name} ${item.postalCode}`,
    }));
    if (form.city && !options.some((item) => item.value === form.city)) {
      options.unshift({
        value: form.city,
        label: form.city,
        hint: form.postal_code || undefined,
        keywords: form.city,
      });
    }
    return options;
  })();

  const governorateOptions = (() => {
    const options = TUNISIA_GOVERNORATES.map((name) => ({
      value: name,
      label: governorateLabel(name, locale),
      keywords: `${name} ${governorateLabel(name, "ar")} ${governorateLabel(name, "fr")}`,
    }));
    if (
      form.governorate &&
      !options.some((item) => item.value.toLowerCase() === form.governorate.trim().toLowerCase())
    ) {
      options.unshift({
        value: form.governorate,
        label: governorateLabel(form.governorate, locale) || form.governorate,
        keywords: form.governorate,
      });
    }
    return options;
  })();

  const weeklyHoursOptions = WEEKLY_HOURS_OPTIONS.map((item) => ({
    value: item.value,
    label: locale === "ar" ? item.labelAr : item.labelFr,
  }));

  const restDayOptions = REST_DAY_OPTIONS.map((item) => ({
    value: item.value,
    label: locale === "ar" ? item.labelAr : item.labelFr,
  }));

  const agreementOptions = (() => {
    const options = (agreementsQuery.data || []).map((item) => {
      const title = formatAgreementLabel(item.title);
      const original = formatAgreementLabel(item.original_title);
      const type = formatAgreementLabel(item.agreement_type);
      return {
        value: item.slug,
        label: title,
        hint: type || undefined,
        keywords: `${item.slug} ${title} ${original}`,
      };
    });
    if (
      form.collective_agreement_slug &&
      !options.some((item) => item.value === form.collective_agreement_slug)
    ) {
      options.unshift({
        value: form.collective_agreement_slug,
        label: formatAgreementLabel(form.collective_agreement || form.collective_agreement_slug),
        hint: undefined,
        keywords: form.collective_agreement_slug,
      });
    }
    return options;
  })();

  const setGovernorate = (governorate: string) => {
    const cities = citiesForGovernorate(governorate);
    const cityStillValid = cities.some((item) => item.name === form.city);
    const nextCity = cityStillValid ? form.city : "";
    const postal = nextCity ? resolvePostalCode(governorate, nextCity) || "" : "";
    set({ governorate, city: nextCity, postal_code: postal });
  };

  const setCity = (city: string) => {
    const postal = city ? resolvePostalCode(form.governorate, city) || "" : "";
    set({ city, postal_code: postal });
  };

  const vatOptions = VAT_CODES.map((item) => ({
    value: item.code,
    label: f.vatCodes[item.code] || item.label,
    hint: item.code === "P" ? f.prorataOnlyPartial : undefined,
    keywords: item.code,
  }));

  const categoryOptions = CATEGORY_CODES.map((item) => ({
    value: item.code,
    label: item.code,
    keywords: item.code,
  }));

  const legalFormOptions = LEGAL_FORMS.map((item) => ({
    value: item.code,
    label: f.legalForms[item.code] || item.label,
    hint: item.code,
    keywords: item.code,
  }));

  const taxpayerOptions = [
    { value: "moral", label: f.moral },
    { value: "physical", label: f.physical },
  ];

  const regimeOptions = [
    { value: "reel", label: f.reel },
    { value: "forfaitaire", label: f.forfaitaire },
  ];

  const vatStatusOptions = [
    { value: "unknown", label: f.vatUnknown },
    { value: "subject", label: f.vatSubject, hint: "A" },
    { value: "not_subject", label: f.vatNotSubject, hint: "B / N" },
    { value: "partial", label: f.vatPartial, hint: "P" },
  ];

  const tfpOptions = TFP_CATEGORIES.map((item) => {
    const meta = TFP_RATE_BY_CATEGORY[item.code];
    return {
      value: item.code,
      label: f.tfpCategories[item.code] || item.label,
      hint: meta ? meta.rateLabel : undefined,
      keywords: `${item.code} ${meta?.rateLabel || ""}`,
    };
  });

  const tclOptions = TCL_METHODS.map((item) => {
    const meta = item.code ? TCL_RATE_HINTS[item.code] : undefined;
    return {
      value: item.code,
      label: f.tclMethods[item.code] || item.label,
      hint: meta?.rates,
      keywords: item.code,
    };
  });

  const rsOptions = WITHHOLDING_NATURES.map((item) => {
    const meta = RS_UI_CATALOG.find((row) => row.code === item.code);
    return {
      value: item.code,
      label: `${item.code} — ${f.withholding[item.code] || item.label}`,
      hint: meta ? `${meta.rateHint} · ${meta.legal}` : undefined,
      keywords: `${item.code} ${meta?.rateHint || ""} ${meta?.legal || ""}`,
    };
  });

  if (step === 2) {
    return (
      <div>
        <h3 className="font-display text-2xl font-extrabold text-ink">{f.identityTitle}</h3>
        <p className="mt-2 text-sm text-ink-soft">{f.identityHint}</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label={f.legalName} fieldId="name">
            <input className={inputClass} value={form.name} onChange={(event) => set({ name: event.target.value })} />
          </Field>
          <Field label={f.commercialName} fieldId="commercial_name">
            <input
              className={inputClass}
              value={form.commercial_name}
              onChange={(event) => set({ commercial_name: event.target.value })}
            />
          </Field>
          <Field label={f.matriculeFiscal} fieldId="matricule_fiscal">
            <input
              className={inputClass}
              dir="ltr"
              value={form.matricule_fiscal}
              onChange={(event) => set({ matricule_fiscal: event.target.value })}
            />
          </Field>
          <Field label={f.vatCode} fieldId="vat_code" hint={f.linkedHint}>
            <FiscalCombobox
              value={form.vat_code}
              placeholder={f.choose}
              searchPlaceholder={f.searchPlaceholder}
              emptyLabel={f.emptyOptions}
              options={vatOptions}
              onChange={(value) => {
                const linked = syncFromVatCode(value);
                const nextStatus = linked.vat_status || form.vat_status;
                set({
                  vat_code: value,
                  ...linked,
                  ...(nextStatus === "partial" || value === "P"
                    ? {}
                    : { prorata_current: "", prorata_previous: "" }),
                });
              }}
            />
          </Field>
          <Field label={f.categoryCode} fieldId="category_code">
            <FiscalCombobox
              value={form.category_code}
              placeholder={f.choose}
              searchPlaceholder={f.searchPlaceholder}
              emptyLabel={f.emptyOptions}
              options={categoryOptions}
              onChange={(value) => set({ category_code: value })}
            />
          </Field>
          <Field label={f.legalForm} fieldId="legal_form" hint={f.linkedHint}>
            <FiscalCombobox
              value={form.legal_form}
              placeholder={f.choose}
              searchPlaceholder={f.searchPlaceholder}
              emptyLabel={f.emptyOptions}
              options={legalFormOptions}
              onChange={(value) =>
                set({
                  legal_form: value,
                  ...syncFromLegalForm(value),
                })
              }
            />
          </Field>
          <Field label={f.taxpayer} fieldId="taxpayer_kind" hint={f.linkedHint}>
            <FiscalCombobox
              value={form.taxpayer_kind}
              placeholder={f.choose}
              searchPlaceholder={f.searchPlaceholder}
              emptyLabel={f.emptyOptions}
              options={taxpayerOptions}
              onChange={(value) =>
                set({ taxpayer_kind: value as CompanyFiscalForm["taxpayer_kind"] })
              }
            />
          </Field>
          <Field label={f.regime} fieldId="fiscal_regime">
            <FiscalCombobox
              value={form.fiscal_regime}
              placeholder={f.choose}
              searchPlaceholder={f.searchPlaceholder}
              emptyLabel={f.emptyOptions}
              options={regimeOptions}
              onChange={(value) =>
                set({ fiscal_regime: value as CompanyFiscalForm["fiscal_regime"] })
              }
            />
          </Field>
          <Field label={f.activity} fieldId="activity_label">
            <input
              className={inputClass}
              value={form.activity_label}
              onChange={(event) => set({ activity_label: event.target.value })}
            />
          </Field>
          <Field label={f.activityStart}>
            <input
              className={inputClass}
              type="date"
              value={form.activity_start_date}
              onChange={(event) => set({ activity_start_date: event.target.value })}
            />
          </Field>
          <Field label={f.activityEnd}>
            <input
              className={inputClass}
              type="date"
              value={form.activity_end_date}
              onChange={(event) => set({ activity_end_date: event.target.value })}
            />
          </Field>
          <Field label={f.rne}>
            <input
              className={inputClass}
              value={form.rne_number}
              onChange={(event) => set({ rne_number: event.target.value })}
            />
          </Field>
          <Field label={f.seat} fieldId="address_street">
            <input
              className={inputClass}
              value={form.address_street}
              onChange={(event) => set({ address_street: event.target.value })}
            />
          </Field>
          <Field label={f.governorate}>
            <FiscalCombobox
              value={form.governorate}
              placeholder={f.choose}
              searchPlaceholder={f.searchGovernorate}
              emptyLabel={f.emptyOptions}
              options={governorateOptions}
              onChange={setGovernorate}
            />
          </Field>
          <Field label={f.city}>
            <FiscalCombobox
              value={form.city}
              placeholder={f.choose}
              searchPlaceholder={f.searchCity}
              emptyLabel={f.emptyOptions}
              options={cityOptions}
              disabled={!form.governorate}
              onChange={setCity}
            />
          </Field>
          <Field label={f.postalCode}>
            <input
              className={inputClass}
              dir="ltr"
              value={form.postal_code}
              readOnly
              placeholder={form.governorate && form.city ? form.postal_code : "—"}
            />
          </Field>
        </div>
        <div className="mt-4">
          <HintBox>
            <p className="font-bold text-petrol">{f.vatRatesTitle}</p>
            <p className="mt-1">
              {VAT_RATE_HINTS.map((item) => `${item.code === "0" ? "0" : item.code} %`).join(" · ")}{" "}
              — Code TVA
            </p>
          </HintBox>
        </div>
      </div>
    );
  }

  if (step === 3) {
    const tfpMeta = TFP_RATE_BY_CATEGORY[form.tfp_activity_category];
    const tclMeta = form.tcl_method ? TCL_RATE_HINTS[form.tcl_method] : undefined;
    const partial = showsProrata(form.vat_status, form.vat_code);

    return (
      <div>
        <h3 className="font-display text-2xl font-extrabold text-ink">{f.regimeTitle}</h3>
        <p className="mt-2 text-sm text-ink-soft">{f.regimeHint}</p>
        <div className="mt-5 grid gap-4">
          <Field label={f.vat} fieldId="vat_status" hint={f.linkedHint}>
            <FiscalCombobox
              value={form.vat_status}
              placeholder={f.choose}
              searchPlaceholder={f.searchPlaceholder}
              emptyLabel={f.emptyOptions}
              options={vatStatusOptions}
              allowClear={false}
              onChange={(value) => {
                const status = value as CompanyFiscalForm["vat_status"];
                set({
                  vat_status: status,
                  ...syncFromVatStatus(status),
                  ...(status !== "partial" ? { prorata_current: "", prorata_previous: "" } : {}),
                });
              }}
            />
          </Field>
          {partial ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={f.prorataCurrent} hint={f.prorataOnlyPartial}>
                <input
                  className={inputClass}
                  value={form.prorata_current}
                  onChange={(event) => set({ prorata_current: event.target.value })}
                  placeholder="0.500 ou 50"
                />
              </Field>
              <Field label={f.prorataPrevious}>
                <input
                  className={inputClass}
                  value={form.prorata_previous}
                  onChange={(event) => set({ prorata_previous: event.target.value })}
                  placeholder="0.000"
                />
              </Field>
            </div>
          ) : null}

          <Check
            label={f.withholdingCollector}
            checked={form.withholding_collector}
            onChange={(value) =>
              set({
                withholding_collector: value,
                withholding_codes: value ? form.withholding_codes : [],
              })
            }
          />
          {showsWithholdingCodes(form.withholding_collector) ? (
            <div className="space-y-2 rounded-[12px] border border-line/80 bg-canvas/40 p-3">
              <p className="text-xs text-ink-soft">{f.rsCodesHint}</p>
              <FiscalMultiCombobox
                values={form.withholding_codes}
                options={rsOptions}
                placeholder={f.rsSelectedNone}
                searchPlaceholder={f.searchPlaceholder}
                emptyLabel={f.emptyOptions}
                addLabel={f.addRsCode}
                onChange={(values) => set({ withholding_codes: values })}
              />
            </div>
          ) : null}

          <Check
            label={f.tfpApplicable}
            checked={form.tfp_applicable}
            onChange={(value) =>
              set({
                tfp_applicable: value,
                ...(value ? {} : { tfp_activity_category: "", tfp_exemption_ref: "" }),
              })
            }
          />
          {showsTfpFields(form.tfp_applicable) ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={f.tfpCategory}>
                <FiscalCombobox
                  value={form.tfp_activity_category}
                  placeholder={f.choose}
                  searchPlaceholder={f.searchPlaceholder}
                  emptyLabel={f.emptyOptions}
                  options={tfpOptions}
                  onChange={(value) => set({ tfp_activity_category: value })}
                />
              </Field>
              <Field label={f.tfpExemption}>
                <input
                  className={inputClass}
                  value={form.tfp_exemption_ref}
                  onChange={(event) => set({ tfp_exemption_ref: event.target.value })}
                />
              </Field>
              {tfpMeta ? (
                <div className="sm:col-span-2">
                  <HintBox>{f.tfpRateHint(tfpMeta.rateLabel, tfpMeta.legal)}</HintBox>
                </div>
              ) : null}
            </div>
          ) : null}

          <Check
            label={f.foprolosApplicable}
            checked={form.foprolos_applicable}
            onChange={(value) => set({ foprolos_applicable: value })}
          />
          {form.foprolos_applicable ? <HintBox>{f.foprolosHint}</HintBox> : null}

          <Field label={f.tclMethod}>
            <FiscalCombobox
              value={form.tcl_method}
              placeholder={f.choose}
              searchPlaceholder={f.searchPlaceholder}
              emptyLabel={f.emptyOptions}
              options={tclOptions}
              onChange={(value) => set({ tcl_method: value })}
            />
          </Field>
          {tclMeta ? <HintBox>{f.tclHint(tclMeta.rates, tclMeta.legal)}</HintBox> : null}

          <Check
            label={f.hotelApplicable}
            checked={form.hotel_applicable}
            onChange={(value) => set({ hotel_applicable: value })}
          />
          <Check
            label={f.licenseApplicable}
            checked={form.license_applicable}
            onChange={(value) => set({ license_applicable: value })}
          />
          <Check
            label={f.stampApplicable}
            checked={form.stamp_applicable}
            onChange={(value) => set({ stamp_applicable: value })}
          />
          <Check
            label={f.consumptionApplicable}
            checked={form.consumption_applicable}
            onChange={(value) => set({ consumption_applicable: value })}
          />
        </div>
      </div>
    );
  }

  if (step === 4) {
    const showVat = showsVatCredit(form.vat_status, form.vat_code);
    const showTfp = showsTfpFields(form.tfp_applicable);
    const showTcl = showsTclOpening(form.tcl_method);

    return (
      <div>
        <h3 className="font-display text-2xl font-extrabold text-ink">{f.openingTitle}</h3>
        <p className="mt-2 text-sm text-ink-soft">{f.openingHint}</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label={f.municipality}>
            <input
              className={inputClass}
              value={form.municipality}
              onChange={(event) => set({ municipality: event.target.value })}
            />
          </Field>
          <Field label={f.builtSurface}>
            <input
              className={inputClass}
              value={form.built_surface}
              onChange={(event) => set({ built_surface: event.target.value })}
            />
          </Field>
          <Field label={f.firstMonth} fieldId="opening_period">
            <input
              className={inputClass}
              type="month"
              value={form.opening_period}
              onChange={(event) => set({ opening_period: event.target.value })}
            />
          </Field>
          <Field label={f.lastDeclarationRef}>
            <input
              className={inputClass}
              value={form.opening_reference}
              onChange={(event) => set({ opening_reference: event.target.value })}
            />
          </Field>
          {showVat ? (
            <Field label={f.vatCredit} hint={f.openingVatOnly}>
              <input
                className={inputClass}
                value={form.vat_credit}
                onChange={(event) => set({ vat_credit: event.target.value })}
                placeholder="0.000"
              />
            </Field>
          ) : null}
          {showTfp ? (
            <Field label={f.tfpBalance} hint={f.openingTfpOnly}>
              <input
                className={inputClass}
                value={form.tfp_balance}
                onChange={(event) => set({ tfp_balance: event.target.value })}
                placeholder="0.000"
              />
            </Field>
          ) : null}
          {showTcl ? (
            <Field label={f.tclCumulative} hint={f.openingTclOnly}>
              <input
                className={inputClass}
                value={form.tcl_cumulative}
                onChange={(event) => set({ tcl_cumulative: event.target.value })}
                placeholder="0.000"
              />
            </Field>
          ) : null}
          <Field label={f.proofNote}>
            <input
              className={inputClass}
              value={form.proof_note}
              onChange={(event) => set({ proof_note: event.target.value })}
            />
          </Field>
        </div>
        <div className="mt-4 grid gap-2">
          {showVat ? (
            <Check
              label={f.vatZeroConfirmed}
              checked={form.vat_credit_confirmed_zero}
              onChange={(value) => set({ vat_credit_confirmed_zero: value })}
            />
          ) : null}
          {showTfp ? (
            <Check
              label={f.tfpZeroConfirmed}
              checked={form.tfp_confirmed_zero}
              onChange={(value) => set({ tfp_confirmed_zero: value })}
            />
          ) : null}
          {showTcl ? (
            <Check
              label={f.tclZeroConfirmed}
              checked={form.tcl_confirmed_zero}
              onChange={(value) => set({ tcl_confirmed_zero: value })}
            />
          ) : null}
        </div>
        {!showVat && !showTfp && !showTcl ? (
          <p className="mt-4 text-xs text-ink-soft">
            {locale === "fr"
              ? "Aucun solde d'ouverture fiscal à saisir selon le régime choisi à l'étape précédente."
              : "لا يوجد رصيد افتتاح جبائي للإدخال حسب النظام المختار في الخطوة السابقة."}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div id="fiscal-field-activation" data-fiscal-field="activation" className="scroll-mt-24">
      <h3 className="font-display text-2xl font-extrabold text-ink">{f.activationTitle}</h3>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label={f.legalRepresentative} fieldId="legal_representative_name">
          <input
            className={inputClass}
            value={form.legal_representative_name}
            onChange={(event) => set({ legal_representative_name: event.target.value })}
          />
        </Field>
        <Field label={f.cnssEmployer} fieldId="cnss_employer_number">
          <input
            className={inputClass}
            dir="ltr"
            value={form.cnss_employer_number}
            onChange={(event) => set({ cnss_employer_number: event.target.value })}
          />
        </Field>
        <Field label={f.collectiveAgreement}>
          <FiscalCombobox
            value={form.collective_agreement_slug}
            placeholder={f.choose}
            searchPlaceholder={f.searchAgreement}
            emptyLabel={f.emptyOptions}
            options={agreementOptions}
            onChange={(slug) => {
              const selected = (agreementsQuery.data || []).find((item) => item.slug === slug);
              set({
                collective_agreement_slug: slug,
                collective_agreement: formatAgreementLabel(selected?.title || ""),
              });
            }}
          />
        </Field>
        <Field label={f.weeklyHours}>
          <FiscalCombobox
            value={normalizedWeeklyHours}
            placeholder={f.choose}
            searchPlaceholder={f.searchHours}
            emptyLabel={f.emptyOptions}
            options={weeklyHoursOptions}
            onChange={(weekly_hours) => set({ weekly_hours: normalizeWeeklyHours(weekly_hours) })}
          />
        </Field>
        <Field label={f.restDay}>
          <FiscalCombobox
            value={normalizedRestDay}
            placeholder={f.choose}
            searchPlaceholder={f.searchRestDay}
            emptyLabel={f.emptyOptions}
            options={restDayOptions}
            onChange={(rest_day) => set({ rest_day: normalizeRestDay(rest_day) })}
          />
        </Field>
        <Field label={f.accountant}>
          <input
            className={inputClass}
            value={form.accountant_name || form.accountant_email || f.connectedAccount}
            readOnly
          />
        </Field>
      </div>
      <p className="mt-4 text-sm leading-6 text-ink-soft">{f.activationHint}</p>
    </div>
  );
}
