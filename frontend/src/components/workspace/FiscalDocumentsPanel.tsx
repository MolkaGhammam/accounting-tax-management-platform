import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronUp, Copy, Eye, FilePlus2, Plus, ReceiptText, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n";
import {
  api,
  ApiError,
  type FiscalDocument,
  type FiscalDocumentLineInput,
  type FiscalSourceParty,
  type FiscalTaxParameter,
} from "@/lib/api";
import { getFiscalDocumentsCopy } from "@/lib/fiscal-documents-i18n";
import { calculateFiscalPreview, calculateNetToPay, formatTndAmount } from "@/lib/fiscal-calculations";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Kind = "sale" | "purchase";
type FormErrors = Record<string, string>;

type EditableLine = {
  localId: string;
  description: string;
  quantity: string;
  unitPriceHT: string;
  discountRate: string;
  fiscalNature: string;
  vatRateCode: string;
  vatDeductibility: "unknown" | "deductible" | "non_deductible";
  vatDeductionCategory: "unknown" | "immovable" | "equipment_local" | "equipment_import" | "other_local" | "other_import";
  vatDeductibilityReference: string;
  fodecEligible: boolean;
  fodecCode: string;
};

let nextLineId = 0;

const emptyLine = (): EditableLine => ({
  localId: `fiscal-line-${++nextLineId}`,
  description: "",
  quantity: "1",
  unitPriceHT: "",
  discountRate: "0",
  fiscalNature: "normal",
  vatRateCode: "",
  vatDeductibility: "unknown",
  vatDeductionCategory: "unknown",
  vatDeductibilityReference: "",
  fodecEligible: false,
  fodecCode: "",
});

function today() {
  return new Date().toISOString().slice(0, 10);
}

function amount(value: number) {
  return formatTndAmount(value);
}

function parseNumber(value: string) {
  const result = Number(value.replace(",", "."));
  return Number.isFinite(result) ? result : 0;
}

function formatDocumentDate(value: string) {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function parameterRate(parameter: FiscalTaxParameter | undefined) {
  return parameter && typeof parameter.ratePercent === "number" && Number.isFinite(parameter.ratePercent)
    ? parameter.ratePercent
    : 0;
}

function displayTaxParameter(parameter: FiscalTaxParameter, locale: "fr" | "ar") {
  const rate = parameter.ratePercent === null ? "" : ` — ${parameter.ratePercent} %`;
  const test = parameter.testOnly ? (locale === "ar" ? " (اختبار)" : " (test)") : "";
  return `${parameter.label}${rate}${test}`;
}

function backendErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    const details = error.details as { fieldErrors?: Record<string, unknown>; formErrors?: unknown } | null;
    const fieldMessage = details?.fieldErrors
      ? Object.values(details.fieldErrors)
        .flatMap((messages) => Array.isArray(messages) ? messages : [])
        .find((message): message is string => typeof message === "string" && Boolean(message.trim()))
      : undefined;
    const formMessage = Array.isArray(details?.formErrors)
      ? details.formErrors.find((message): message is string => typeof message === "string" && Boolean(message.trim()))
      : undefined;
    return fieldMessage || formMessage || error.message || fallback;
  }
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

/** Sales and purchases share one entry form; fiscal computation remains server-side. */
export function FiscalDocumentsPanel({
  workspaceId,
  kind,
  showCreation = true,
  showDocuments = true,
  allowValidation = true,
  portalToken,
}: {
  workspaceId: string;
  kind: Kind;
  showCreation?: boolean;
  showDocuments?: boolean;
  /** Company users can prepare and read documents, but accountant approval stays server-side. */
  allowValidation?: boolean;
  portalToken?: string;
}) {
  const { locale } = useI18n();
  const c = getFiscalDocumentsCopy(locale);
  const isSale = kind === "sale";
  const partyLabel = isSale ? c.client : c.supplier;
  const documentKindLabel = isSale ? c.sale : c.purchase;
  const queryClient = useQueryClient();
  const descriptionRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [formOpen, setFormOpen] = useState(false);
  const [partySearch, setPartySearch] = useState("");
  const [partySearchDebounced, setPartySearchDebounced] = useState("");
  const [partyMenuOpen, setPartyMenuOpen] = useState(false);
  const [partyCreateOpen, setPartyCreateOpen] = useState(false);
  const [selectedParty, setSelectedParty] = useState<FiscalSourceParty | null>(null);
  const [documentType, setDocumentType] = useState<"invoice" | "credit_note">("invoice");
  const [originalId, setOriginalId] = useState("");
  const [partyId, setPartyId] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentDate, setDocumentDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [purchaseStampDuty, setPurchaseStampDuty] = useState("0");
  const [lines, setLines] = useState<EditableLine[]>([emptyLine()]);
  const [partyName, setPartyName] = useState("");
  const [partyTaxId, setPartyTaxId] = useState("");
  const [partyEntityType, setPartyEntityType] = useState<"company" | "individual">("company");
  const [partyResidency, setPartyResidency] = useState<"resident" | "non_resident">("resident");
  const [partyVatStatus, setPartyVatStatus] = useState<"subject" | "not_subject" | "partial" | "unknown">("unknown");
  const [partyAddress, setPartyAddress] = useState("");
  const [partyPhone, setPartyPhone] = useState("");
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [detailsDocument, setDetailsDocument] = useState<FiscalDocument | null>(null);
  const detailsTriggerRef = useRef<HTMLButtonElement | null>(null);

  const documents = useQuery({
    queryKey: ["fiscal-documents", kind, workspaceId, portalToken ? "company-portal" : "accountant"],
    queryFn: () => portalToken
      ? (isSale ? api.companyPortalSales(portalToken) : api.companyPortalPurchases(portalToken))
      : (isSale ? api.workspaceSales(workspaceId) : api.workspacePurchases(workspaceId)),
    enabled: showDocuments,
    refetchOnMount: "always",
  });
  const documentDetails = useQuery({
    queryKey: ["fiscal-document-details", kind, detailsDocument?.workspaceId, detailsDocument?.id, portalToken ? "company-portal" : "accountant"],
    queryFn: () => portalToken
      ? (isSale ? api.companyPortalSale(portalToken, detailsDocument!.id) : api.companyPortalPurchase(portalToken, detailsDocument!.id))
      : (isSale ? api.workspaceSale(detailsDocument!.workspaceId, detailsDocument!.id) : api.workspacePurchase(detailsDocument!.workspaceId, detailsDocument!.id)),
    enabled: showDocuments && Boolean(detailsDocument?.workspaceId && detailsDocument.id),
    retry: false,
  });
  useEffect(() => {
    const timer = window.setTimeout(() => setPartySearchDebounced(partySearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [partySearch]);
  const parties = useQuery({
    queryKey: ["fiscal-parties", kind, workspaceId, portalToken, partySearchDebounced],
    queryFn: () => portalToken
      ? (isSale ? api.companyPortalCustomers(portalToken, partySearchDebounced) : api.companyPortalSuppliers(portalToken, partySearchDebounced))
      : (isSale ? api.workspaceCustomers(workspaceId, partySearchDebounced) : api.workspaceSuppliers(workspaceId, partySearchDebounced)),
    enabled: showCreation && formOpen && documentType === "invoice",
  });
  const taxParameters = useQuery({
    queryKey: ["fiscal-tax-parameters", workspaceId, portalToken, documentDate],
    queryFn: () => portalToken ? api.companyPortalTaxParameters(portalToken, documentDate) : api.workspaceTaxParameters(workspaceId, documentDate),
    enabled: showCreation && Boolean(documentDate),
  });

  const vatParameters = (taxParameters.data?.items || []).filter((item) => item.category === "vat");
  const fodecParameters = (taxParameters.data?.items || []).filter((item) => item.category === "fodec");
  const taxRulesLoading = taxParameters.isLoading;
  const taxRulesError = taxParameters.isError
    ? taxParameters.error instanceof Error
      ? taxParameters.error.message
      : c.rulesUnavailable
    : null;
  const hasTestParameters = taxParameters.data?.items.some((item) => item.testOnly) || false;
  const validInvoices = useMemo(
    () => (documents.data?.items || []).filter((item) => item.documentType === "invoice" && item.status === "validated"),
    [documents.data],
  );
  const selectedOriginal = validInvoices.find((invoice) => invoice.id === originalId);

  const preview = useMemo(
    () => calculateFiscalPreview(lines.map((line) => {
      const fodecRule = fodecParameters.find((parameter) => parameter.code === line.fodecCode);
      const vatRule = vatParameters.find((parameter) => parameter.code === line.vatRateCode);
      return {
        quantity: line.quantity,
        unitPriceHT: line.unitPriceHT,
        discountRate: line.discountRate,
        vatRate: parameterRate(vatRule),
        applyVat: line.fiscalNature === "normal",
        fodecEligible: line.fodecEligible,
        fodecRate: parameterRate(fodecRule),
      };
    })),
    [fodecParameters, lines, vatParameters],
  );
  const previewStampDuty = isSale ? 0 : parseNumber(purchaseStampDuty);
  const previewNetToPay = calculateNetToPay(preview.total, previewStampDuty);

  const validation = useMemo<FormErrors>(() => {
    const errors: FormErrors = {};
    if (documentType === "invoice" && !partyId) errors.party = c.requiredParty(partyLabel);
    if (documentType === "credit_note" && !originalId) errors.original = c.noOriginalInvoice;
    if (!documentNumber.trim()) errors.documentNumber = c.requiredDocumentNumber;
    if (!documentDate) errors.documentDate = c.requiredDate;
    if (!isSale && (purchaseStampDuty.trim() === "" || parseNumber(purchaseStampDuty) < 0)) errors.stampDuty = c.invalidStampDuty;
    lines.forEach((line, index) => {
      const key = `line.${index}`;
      if (!line.description.trim()) errors[`${key}.description`] = c.requiredDescription;
      if (!line.quantity.trim() || parseNumber(line.quantity) <= 0) errors[`${key}.quantity`] = c.invalidQuantity;
      if (!line.unitPriceHT.trim() || parseNumber(line.unitPriceHT) < 0) errors[`${key}.unitPriceHT`] = c.invalidUnitPrice;
      if (!line.discountRate.trim() || parseNumber(line.discountRate) < 0 || parseNumber(line.discountRate) > 100) errors[`${key}.discountRate`] = c.invalidDiscount;
      if (line.fiscalNature === "normal") {
        if (taxRulesLoading) errors[`${key}.vatRateCode`] = c.rulesStillLoading;
        else if (taxParameters.isError) errors[`${key}.vatRateCode`] = c.rulesUnavailable;
        else if (!vatParameters.length) errors[`${key}.vatRateCode`] = c.noVatRule;
        else if (!line.vatRateCode) errors[`${key}.vatRateCode`] = c.requiredVat;
        if (!isSale && line.vatDeductibility === "unknown") errors[`${key}.vatDeductibility`] = c.requiredVatDeductibility;
        if (!isSale && line.vatDeductibility === "deductible" && line.vatDeductionCategory === "unknown") errors[`${key}.vatDeductionCategory`] = c.requiredVatDeductionCategory;
      }
      if (line.fodecEligible) {
        if (taxRulesLoading) errors[`${key}.fodecCode`] = c.rulesStillLoading;
        else if (!fodecParameters.length) errors[`${key}.fodecCode`] = c.noFodecRule;
        else if (!line.fodecCode) errors[`${key}.fodecCode`] = c.requiredFodec;
      }
    });
    return errors;
  }, [c, documentDate, documentNumber, documentType, fodecParameters.length, isSale, lines, originalId, partyId, partyLabel, purchaseStampDuty, taxParameters.isError, taxRulesLoading, vatParameters.length]);

  const touch = (key: string) => setTouched((current) => {
    if (current.has(key)) return current;
    const next = new Set(current);
    next.add(key);
    return next;
  });
  const visibleError = (key: string) => (submitted || touched.has(key) ? validation[key] : undefined);

  const resetForm = () => {
    setDocumentType("invoice");
    setOriginalId("");
    setPartyId("");
    setDocumentNumber("");
    setDocumentDate(today());
    setNotes("");
    setPurchaseStampDuty("0");
    setLines([emptyLine()]);
    setPartySearch("");
    setPartySearchDebounced("");
    setPartyMenuOpen(false);
    setPartyCreateOpen(false);
    setSelectedParty(null);
    setPartyName("");
    setPartyTaxId("");
    setPartyEntityType("company");
    setPartyResidency("resident");
    setPartyVatStatus("unknown");
    setPartyAddress("");
    setPartyPhone("");
    setTouched(new Set());
    setSubmitted(false);
    setServerError(null);
  };
  const refreshDocuments = () => {
    queryClient.invalidateQueries({ queryKey: ["fiscal-documents", kind, workspaceId, portalToken ? "company-portal" : "accountant"] });
    queryClient.invalidateQueries({ queryKey: ["monthly-declaration-snapshot", workspaceId] });
  };
  const closeDocumentDetails = () => {
    setDetailsDocument(null);
    requestAnimationFrame(() => detailsTriggerRef.current?.focus());
  };

  const createParty = useMutation({
    mutationFn: () => {
      const body = { name: partyName.trim(), taxIdentifier: partyTaxId.trim() || null, country: "Tunisie", vatStatus: partyVatStatus, entityType: partyEntityType, residency: partyResidency, address: partyAddress.trim() || null, phone: partyPhone.trim() || null };
      if (portalToken) return isSale ? api.createCompanyPortalCustomer(portalToken, body) : api.createCompanyPortalSupplier(portalToken, body);
      return isSale ? api.createWorkspaceCustomer(workspaceId, body) : api.createWorkspaceSupplier(workspaceId, body);
    },
    onSuccess: (created) => {
      setPartyId(created.id);
      setSelectedParty(created);
      setPartySearch(created.name);
      setPartyName("");
      setPartyTaxId("");
      setPartyCreateOpen(false);
      setPartyMenuOpen(false);
      touch("party");
      queryClient.invalidateQueries({ queryKey: ["fiscal-parties", kind, workspaceId, portalToken] });
      toast.success(c.partyAdded(partyLabel));
    },
    onError: () => toast.error(c.createPartyError),
  });

  const createDocument = useMutation({
    mutationFn: async () => {
      const normalizedLines: FiscalDocumentLineInput[] = lines.map((line) => {
        const sharedLine = {
          description: line.description.trim(), quantity: parseNumber(line.quantity), unitPriceHT: parseNumber(line.unitPriceHT), discountRate: parseNumber(line.discountRate),
          fiscalNature: line.fiscalNature as FiscalDocumentLineInput["fiscalNature"],
          vatRateCode: line.fiscalNature === "normal" ? line.vatRateCode.trim() || null : null,
          fodecEligible: line.fodecEligible,
          fodecCode: line.fodecEligible ? line.fodecCode.trim() || null : null,
        };

        // VAT deductibility is a purchase-only fiscal treatment. Sale schemas stay strict.
        if (isSale) return sharedLine;

        return {
          ...sharedLine,
          vatDeductibility: line.fiscalNature === "normal" ? line.vatDeductibility : "unknown",
          vatDeductionCategory: line.fiscalNature === "normal" ? line.vatDeductionCategory : "unknown",
          vatDeductibilityReference: line.vatDeductibility === "deductible" ? line.vatDeductibilityReference.trim() || null : null,
        };
      });
      const body = { documentNumber: documentNumber.trim(), documentDate, lines: normalizedLines, notes: notes.trim() || null };
      if (!portalToken && documentType === "credit_note") {
        if (!originalId) throw new Error(c.noOriginalInvoice);
        return isSale ? api.createWorkspaceSaleCreditNote(workspaceId, originalId, body) : api.createWorkspacePurchaseCreditNote(workspaceId, originalId, body);
      }
      if (!partyId) throw new Error(c.requiredParty(partyLabel));
      if (portalToken) return isSale
        ? api.createCompanyPortalSale(portalToken, { ...body, customerId: partyId })
        : api.createCompanyPortalPurchase(portalToken, { ...body, supplierId: partyId, stampDuty: parseNumber(purchaseStampDuty) });
      return isSale ? api.createWorkspaceSale(workspaceId, { ...body, customerId: partyId }) : api.createWorkspacePurchase(workspaceId, { ...body, supplierId: partyId, stampDuty: parseNumber(purchaseStampDuty) });
    },
    onSuccess: () => {
      resetForm();
      setFormOpen(false);
      refreshDocuments();
      toast.success(c.savedDraft(documentKindLabel));
    },
    onError: (error) => {
      const message = backendErrorMessage(error, c.createDocumentError);
      setServerError(message);
      toast.error(message);
    },
  });

  const validateDocument = useMutation({
    mutationFn: (document: FiscalDocument) => {
      if (document.documentType === "credit_note") {
        const original = isSale ? document.originalSaleId : document.originalPurchaseId;
        if (!original) throw new Error(c.missingOriginalInvoice);
        return isSale ? api.validateWorkspaceSaleCreditNote(workspaceId, original, document.id) : api.validateWorkspacePurchaseCreditNote(workspaceId, original, document.id);
      }
      return isSale ? api.validateWorkspaceSale(workspaceId, document.id) : api.validateWorkspacePurchase(workspaceId, document.id);
    },
    onSuccess: () => {
      refreshDocuments();
      toast.success(c.validatedToast);
    },
    onError: (error) => toast.error(backendErrorMessage(error, c.validationError)),
  });

  const updateLine = (index: number, update: Partial<EditableLine>) => setLines((current) => current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...update } : line)));
  const addLine = () => {
    const next = emptyLine();
    setLines((current) => [...current, next]);
    requestAnimationFrame(() => descriptionRefs.current[next.localId]?.focus());
  };
  const duplicateLine = (index: number) => setLines((current) => {
    const source = current[index];
    if (!source) return current;
    const duplicate = { ...source, localId: emptyLine().localId };
    return [...current.slice(0, index + 1), duplicate, ...current.slice(index + 1)];
  });
  const removeLine = (index: number) => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index));
  const lineNatureHelp = (nature: string) => nature === "exempt" ? c.exemptHelp : nature === "suspension" ? c.suspensionHelp : nature === "export" ? c.exportHelp : nature === "import" ? c.importHelp : nature === "other" ? c.otherHelp : c.normalHelp;

  return (
    <div className="space-y-5">
      {showCreation ? <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-extrabold text-ink">{isSale ? c.salesTitle : c.purchasesTitle}</h2>
            <ol className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
              {c.workflow.map((step, index) => <li key={step} className="flex items-center gap-2">{index > 0 ? <span className="text-teal" aria-hidden="true">→</span> : null}<span><strong className="text-ink">{index + 1}.</strong> {step}</span></li>)}
            </ol>
          </div>
          <button type="button" onClick={() => { setFormOpen((open) => !open); if (formOpen) resetForm(); }} className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white hover:bg-teal">
            {formOpen ? <ChevronUp className="h-4 w-4" /> : <FilePlus2 className="h-4 w-4" />}{formOpen ? c.close : isSale ? c.newSale : c.newPurchase}
          </button>
        </div>

        {formOpen ? <form noValidate className="mt-5 space-y-5 border-t border-line pt-5" onSubmit={(event) => { event.preventDefault(); setSubmitted(true); setServerError(null); if (Object.keys(validation).length) return; createDocument.mutate(); }}>
          <TaxRulesNotice copy={c} date={documentDate} loading={taxRulesLoading} error={taxRulesError} loaded={taxParameters.isSuccess} hasVatRules={vatParameters.length > 0} hasTestRules={hasTestParameters} />
          {serverError ? <p className="rounded-[10px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{serverError}</p> : null}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {!portalToken ? <Field label={c.type}><select value={documentType} onChange={(event) => { setDocumentType(event.target.value as "invoice" | "credit_note"); setOriginalId(""); }} className={inputClass()}><option value="invoice">{c.invoice}</option><option value="credit_note">{c.creditNote}</option></select></Field> : null}
            {documentType === "credit_note" ? <Field label={c.originalInvoice} error={visibleError("original")}><select value={originalId} onBlur={() => touch("original")} onChange={(event) => setOriginalId(event.target.value)} className={inputClass(visibleError("original"))}><option value="">{c.select}</option>{validInvoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.documentNumber} — {invoice.documentDate} — {amount(invoice.totalTTC)} TND</option>)}</select></Field> : <PartyCombobox label={partyLabel} value={partySearch} selected={selectedParty} items={parties.data?.items || []} loading={parties.isLoading} error={visibleError("party")} open={partyMenuOpen} onOpenChange={setPartyMenuOpen} onSearch={(value) => { setPartySearch(value); if (selectedParty && value !== selectedParty.name) { setSelectedParty(null); setPartyId(""); } }} onSelect={(party) => { setSelectedParty(party); setPartyId(party.id); setPartySearch(party.name); setPartyMenuOpen(false); touch("party"); }} onCreate={() => { setPartyName(partySearch.trim()); setPartyCreateOpen(true); setPartyMenuOpen(false); }} createOpen={partyCreateOpen} createName={partyName} taxId={partyTaxId} entityType={partyEntityType} residency={partyResidency} vatStatus={partyVatStatus} address={partyAddress} phone={partyPhone} onCreateName={setPartyName} onTaxId={setPartyTaxId} onEntityType={setPartyEntityType} onResidency={setPartyResidency} onVatStatus={setPartyVatStatus} onAddress={setPartyAddress} onPhone={setPartyPhone} onCancelCreate={() => setPartyCreateOpen(false)} onConfirmCreate={() => createParty.mutate()} creating={createParty.isPending} />}
            <Field label={c.documentNumber} error={visibleError("documentNumber")}><input value={documentNumber} onBlur={() => touch("documentNumber")} onChange={(event) => setDocumentNumber(event.target.value)} className={inputClass(visibleError("documentNumber"))} dir="ltr" /></Field>
            <Field label={c.date} error={visibleError("documentDate")}><input type="date" value={documentDate} onBlur={() => touch("documentDate")} onChange={(event) => setDocumentDate(event.target.value)} className={inputClass(visibleError("documentDate"))} dir="ltr" /></Field>
            {!isSale && documentType === "invoice" ? <Field label={c.purchaseStampDuty} error={visibleError("stampDuty")}><input min="0" step="0.001" type="number" value={purchaseStampDuty} onBlur={() => touch("stampDuty")} onChange={(event) => setPurchaseStampDuty(event.target.value)} className={inputClass(visibleError("stampDuty"))} dir="ltr" /><span className="mt-1 block text-[10px] font-normal leading-4 text-ink-soft">{c.purchaseStampDutyHelp}</span></Field> : null}
            <Field label={c.notes} className="md:col-span-2 xl:col-span-4"><input value={notes} onChange={(event) => setNotes(event.target.value)} className={inputClass()} /></Field>
          </div>

          {false ? <div /> : null}
          {documentType === "credit_note" && selectedOriginal ? <p className="rounded-[10px] border border-teal/20 bg-teal/5 px-3 py-2 text-xs text-ink-soft">{c.creditNoteLinked} <strong dir="ltr">{selectedOriginal.documentNumber}</strong>. {c.creditNoteBackend}</p> : null}

          <div className="overflow-x-auto rounded-[12px] border border-line"><table className="min-w-[1080px] w-full text-sm"><thead className="bg-surface-2 text-start text-[11px] font-bold uppercase tracking-wide text-ink-soft"><tr><th className="px-3 py-3">{c.description}</th><th className="px-3 py-3">{c.quantity}</th><th className="px-3 py-3">{c.unitPriceHt}</th><th className="px-3 py-3">{c.discount}</th><th className="px-3 py-3">{c.fiscalNature}</th><th className="px-3 py-3">{c.vat}</th>{!isSale ? <th className="px-3 py-3">{c.vatDeductibility}</th> : null}<th className="px-3 py-3">{c.fodec}</th><th className="px-3 py-3">{c.actions}</th></tr></thead><tbody className="divide-y divide-line bg-white">
            {lines.map((line, index) => {
              const key = `line.${index}`;
              const vatError = visibleError(`${key}.vatRateCode`);
              const vatDeductibilityError = visibleError(`${key}.vatDeductibility`);
              const vatDeductionCategoryError = visibleError(`${key}.vatDeductionCategory`);
              const fodecError = visibleError(`${key}.fodecCode`);
              return <tr key={line.localId}>
                <td className="p-2 align-top"><input ref={(element) => { descriptionRefs.current[line.localId] = element; }} value={line.description} onBlur={() => touch(`${key}.description`)} onChange={(event) => updateLine(index, { description: event.target.value })} className={compactInputClass(visibleError(`${key}.description`))} />{inlineError(visibleError(`${key}.description`))}</td>
                <td className="p-2 align-top"><input min="0.001" step="0.001" type="number" value={line.quantity} onBlur={() => touch(`${key}.quantity`)} onChange={(event) => updateLine(index, { quantity: event.target.value })} className={compactInputClass(visibleError(`${key}.quantity`))} dir="ltr" />{inlineError(visibleError(`${key}.quantity`))}</td>
                <td className="p-2 align-top"><input min="0" step="0.001" type="number" value={line.unitPriceHT} onBlur={() => touch(`${key}.unitPriceHT`)} onChange={(event) => updateLine(index, { unitPriceHT: event.target.value })} className={compactInputClass(visibleError(`${key}.unitPriceHT`))} dir="ltr" />{inlineError(visibleError(`${key}.unitPriceHT`))}</td>
                <td className="p-2 align-top"><input min="0" max="100" step="0.001" type="number" value={line.discountRate} onBlur={() => touch(`${key}.discountRate`)} onChange={(event) => updateLine(index, { discountRate: event.target.value })} className={compactInputClass(visibleError(`${key}.discountRate`))} dir="ltr" />{inlineError(visibleError(`${key}.discountRate`))}</td>
                <td className="p-2 align-top"><select value={line.fiscalNature} onChange={(event) => { const fiscalNature = event.target.value; updateLine(index, { fiscalNature, vatRateCode: fiscalNature === "normal" ? line.vatRateCode : "" }); }} className={compactInputClass()}><option value="normal">{c.normal}</option><option value="exempt">{c.exempt}</option><option value="suspension">{c.suspension}</option>{isSale ? <option value="export">{c.export}</option> : <option value="import">{c.import}</option>}{!isSale ? <option value="other">{c.other}</option> : null}</select><p className="mt-1 max-w-44 text-[10px] leading-4 text-ink-soft">{lineNatureHelp(line.fiscalNature)}</p></td>
                <td className="p-2 align-top"><select disabled={line.fiscalNature !== "normal" || taxRulesLoading || taxParameters.isError || !vatParameters.length} value={line.vatRateCode} onBlur={() => touch(`${key}.vatRateCode`)} onChange={(event) => updateLine(index, { vatRateCode: event.target.value })} className={compactInputClass(vatError)}><option value="">{line.fiscalNature === "normal" ? c.choose : c.notApplicable}</option>{vatParameters.map((parameter) => <option key={parameter.code} value={parameter.code}>{displayTaxParameter(parameter, locale)}</option>)}</select>{inlineError(vatError)}</td>
                {!isSale ? <td className="p-2 align-top"><select disabled={line.fiscalNature !== "normal"} value={line.vatDeductibility} onBlur={() => touch(`${key}.vatDeductibility`)} onChange={(event) => updateLine(index, { vatDeductibility: event.target.value as EditableLine["vatDeductibility"], vatDeductionCategory: event.target.value === "deductible" ? line.vatDeductionCategory : "unknown", vatDeductibilityReference: event.target.value === "deductible" ? line.vatDeductibilityReference : "" })} className={compactInputClass(vatDeductibilityError)}><option value="unknown">{c.choose}</option><option value="deductible">{c.vatDeductible}</option><option value="non_deductible">{c.vatNonDeductible}</option></select>{line.vatDeductibility === "deductible" ? <><select value={line.vatDeductionCategory} onBlur={() => touch(`${key}.vatDeductionCategory`)} onChange={(event) => updateLine(index, { vatDeductionCategory: event.target.value as EditableLine["vatDeductionCategory"] })} className={`mt-1 ${compactInputClass(vatDeductionCategoryError)}`}><option value="unknown">{c.choose}</option><option value="immovable">{c.vatCategoryImmovable}</option><option value="equipment_local">{c.vatCategoryEquipmentLocal}</option><option value="equipment_import">{c.vatCategoryEquipmentImport}</option><option value="other_local">{c.vatCategoryOtherLocal}</option><option value="other_import">{c.vatCategoryOtherImport}</option></select><input value={line.vatDeductibilityReference} onChange={(event) => updateLine(index, { vatDeductibilityReference: event.target.value })} className={`mt-1 ${compactInputClass()}`} placeholder={c.vatReference} /></> : null}{inlineError(vatDeductibilityError)}{inlineError(vatDeductionCategoryError)}</td> : null}
                <td className="p-2 align-top"><label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft"><input type="checkbox" disabled={taxRulesLoading || !fodecParameters.length} checked={line.fodecEligible} onChange={(event) => updateLine(index, { fodecEligible: event.target.checked, fodecCode: event.target.checked ? line.fodecCode : "" })} /> {c.fodecYes}</label>{line.fodecEligible ? <><span className="mt-2 block text-[10px] font-bold text-ink-soft">{c.fodecRule}</span><select value={line.fodecCode} onBlur={() => touch(`${key}.fodecCode`)} onChange={(event) => updateLine(index, { fodecCode: event.target.value })} className={`mt-1 ${compactInputClass(fodecError)}`}><option value="">{c.choose}</option>{fodecParameters.map((parameter) => <option key={parameter.code} value={parameter.code}>{displayTaxParameter(parameter, locale)}</option>)}</select>{inlineError(fodecError)}</> : null}{!line.fodecEligible && taxRulesLoading ? <p className="mt-1 text-[10px] text-ink-soft">{c.rulesLoading}</p> : null}{!line.fodecEligible && !taxRulesLoading && !fodecParameters.length ? <p className="mt-1 text-[10px] text-amber-800">{c.noFodecRule}</p> : null}</td>
                <td className="p-2 align-top"><div className="flex justify-center gap-1"><button type="button" onClick={() => duplicateLine(index)} className="rounded p-2 text-ink-soft hover:bg-teal/10 hover:text-teal" aria-label={c.duplicate} title={c.duplicate}><Copy className="h-4 w-4" /></button><button type="button" disabled={lines.length === 1} onClick={() => removeLine(index)} className="rounded p-2 text-ink-soft hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30" aria-label={c.delete} title={c.delete}><Trash2 className="h-4 w-4" /></button></div></td>
              </tr>;
            })}
          </tbody></table></div>
          <div className="flex flex-wrap items-start justify-between gap-3"><button type="button" onClick={addLine} className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-line px-3 text-xs font-bold text-petrol hover:border-teal"><Plus className="h-3.5 w-3.5" /> {c.addLine}</button><EstimateSummary copy={c} preview={preview} stampDuty={previewStampDuty} total={previewNetToPay} isSale={isSale} /></div>
          <div className="flex justify-end"><button type="submit" disabled={createDocument.isPending} className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-teal px-5 text-sm font-bold text-white hover:bg-petrol disabled:opacity-50"><ReceiptText className="h-4 w-4" />{createDocument.isPending ? c.saving : c.saveDraft}</button></div>
        </form> : null}
      </section> : null}

      {showDocuments ? <section className="overflow-hidden rounded-[18px] border border-line bg-surface shadow-sm">
        <div className="flex items-center justify-between gap-3 p-5"><div><h3 className="font-display text-lg font-extrabold text-ink">{c.documents}</h3><p className="mt-1 text-xs text-ink-soft">{c.documentsHint}</p></div><span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-bold text-ink-soft" dir="ltr">{documents.data?.total || 0}</span></div>
        {documents.isLoading ? <p className="border-t border-line p-5 text-sm text-ink-soft">{c.loadingDocuments}</p> : null}
        {documents.isError ? <p className="border-t border-line p-5 text-sm text-rose-700">{c.documentsError}</p> : null}
        {!documents.isLoading && !documents.data?.items.length ? <p className="border-t border-line p-8 text-center text-sm text-ink-soft">{c.noDocuments}</p> : null}
        {documents.data?.items.length ? <><div className="overflow-x-auto border-t border-line"><table className="min-w-[760px] w-full text-sm"><thead className="bg-surface-2/70 text-start text-[11px] font-bold uppercase tracking-wide text-ink-soft"><tr><th className="px-4 py-3">{c.document}</th><th className="px-4 py-3">{c.party}</th><th className="px-4 py-3">{c.date}</th><th className="px-4 py-3">{c.ht}</th><th className="px-4 py-3">{c.vat}</th><th className="px-4 py-3">{c.ttc}</th><th className="px-4 py-3">{c.status}</th><th className="px-4 py-3">{c.actions}</th></tr></thead><tbody className="divide-y divide-line">{documents.data.items.map((document) => <tr key={document.id}><td className="px-4 py-3 font-semibold text-ink"><span className="me-2 text-[10px] uppercase text-ink-soft">{document.documentType === "credit_note" ? c.creditNote : c.invoice}</span><span dir="ltr">{document.documentNumber}</span></td><td className="px-4 py-3 text-ink-soft">{isSale ? document.customerSnapshot?.name || "—" : document.supplierSnapshot?.name || "—"}</td><td className="px-4 py-3 font-mono text-xs text-ink-soft" dir="ltr">{document.documentDate}</td><td className="px-4 py-3 font-mono" dir="ltr">{amount(document.totalHT)}</td><td className="px-4 py-3 font-mono" dir="ltr">{amount(document.totalVAT)}</td><td className="px-4 py-3 font-mono font-bold" dir="ltr">{amount(document.totalTTC)}</td><td className="px-4 py-3"><Status status={document.status} copy={c} /></td><td className="px-4 py-3 text-end"><div className="flex justify-end gap-2">{allowValidation && document.status === "draft" ? <button type="button" disabled={validateDocument.isPending} onClick={() => validateDocument.mutate(document)} className="inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-teal px-2.5 text-xs font-bold text-white hover:bg-petrol disabled:opacity-50"><Check className="h-3.5 w-3.5" /> {c.validate}</button> : null}<button type="button" aria-haspopup="dialog" onClick={(event) => { detailsTriggerRef.current = event.currentTarget; setDetailsDocument(document); }} className="inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-line bg-white px-2.5 text-xs font-bold text-petrol hover:border-teal hover:bg-teal/5"><Eye className="h-3.5 w-3.5" /> {c.view}</button></div></td></tr>)}</tbody></table></div>{documents.data.items.some((document) => document.status === "validated") ? <p className="border-t border-emerald-100 bg-emerald-50/50 px-5 py-3 text-xs text-emerald-900"><Check className="me-1 inline h-3.5 w-3.5" />{c.validatedNotice}</p> : null}</> : null}
      </section> : null}
      {showDocuments ? <FiscalDocumentDetailsDialog open={Boolean(detailsDocument)} onOpenChange={(open) => { if (!open) closeDocumentDetails(); }} document={documentDetails.data} loading={documentDetails.isLoading} error={documentDetails.isError ? documentDetails.error : null} isSale={isSale} copy={c} /> : null}
    </div>
  );
}

function FiscalDocumentDetailsDialog({
  open,
  onOpenChange,
  document,
  loading,
  error,
  isSale,
  copy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document?: FiscalDocument;
  loading: boolean;
  error: unknown;
  isSale: boolean;
  copy: ReturnType<typeof getFiscalDocumentsCopy>;
}) {
  const party = isSale ? document?.customerSnapshot : document?.supplierSnapshot;
  const partyCode = isSale ? party?.customer_code : party?.supplier_code;
  const partyDetails = [partyCode, party?.tax_identifier].filter((value): value is string => Boolean(value));
  const summary = document ? [[copy.ht, document.totalHT], [copy.fodec, document.totalFodec], [copy.vat, document.totalVAT], [copy.totalTTCBeforeStamp, document.totalTTCBeforeStamp], [isSale ? copy.saleStampDutyDue : copy.purchaseStampDutySupported, isSale ? document.stampDutyDue ?? document.stampDuty : document.stampDutySupported ?? document.stampDuty], [copy.netToPay, document.netToPay]] as const : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-6xl gap-0 overflow-hidden rounded-[18px] border-line p-0 sm:w-[min(100%-2rem,72rem)]">
        <DialogHeader className="border-b border-line bg-surface px-5 py-4 pe-12 text-start sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="font-display text-lg font-extrabold text-ink">{copy.details}</DialogTitle>
            {document ? <Status status={document.status} copy={copy} /> : null}
          </div>
          <DialogDescription className="mt-1 text-xs text-ink-soft">{document ? `${document.documentType === "credit_note" ? copy.creditNote : copy.invoice} · ${document.documentNumber}` : copy.detailsDescription}</DialogDescription>
        </DialogHeader>

        <div className="max-h-[calc(90dvh-10rem)] overflow-y-auto bg-surface-2/30 px-5 py-5 sm:px-6">
          {loading ? <p className="rounded-[10px] border border-line bg-white px-4 py-5 text-center text-sm text-ink-soft">{copy.loadingDetails}</p> : null}
          {error ? <p className="rounded-[10px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{backendErrorMessage(error, copy.detailsError)}</p> : null}
          {document ? <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <DetailField label={copy.type}>{document.documentType === "credit_note" ? copy.creditNote : copy.invoice}</DetailField>
              <DetailField label={copy.documentNumber}><span dir="ltr">{document.documentNumber}</span></DetailField>
              <DetailField label={copy.date}><span dir="ltr">{formatDocumentDate(document.documentDate)}</span></DetailField>
              <DetailField label={isSale ? copy.client : copy.supplier}>{party?.name || "—"}</DetailField>
            </section>

            {partyDetails.length ? <p className="rounded-[10px] border border-line bg-white px-3 py-2 text-xs text-ink-soft" dir="ltr">{partyDetails.join(" · ")}</p> : null}

            <section className="overflow-hidden rounded-[14px] border border-line bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3"><div><h4 className="font-display text-sm font-extrabold text-ink">{copy.lines}</h4><p className="mt-0.5 text-[11px] text-ink-soft">{copy.discountsByLine}</p></div><span className="rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-ink-soft" dir="ltr">{document.lines.length}</span></div>
              {document.lines.length ? <div className="overflow-x-auto"><table className="min-w-[980px] w-full text-sm"><thead className="bg-surface-2 text-start text-[10px] font-bold uppercase tracking-wide text-ink-soft"><tr><th className="px-3 py-3">{copy.description}</th><th className="px-3 py-3">{copy.quantity}</th><th className="px-3 py-3">{copy.unitPriceHt}</th><th className="px-3 py-3">{copy.discount}</th><th className="px-3 py-3">{copy.fiscalNature}</th><th className="px-3 py-3">{copy.vat}</th><th className="px-3 py-3">{copy.fodec}</th><th className="px-3 py-3 text-end">{copy.ht}</th><th className="px-3 py-3 text-end">{copy.ttc}</th></tr></thead><tbody className="divide-y divide-line">{document.lines.map((line, index) => <tr key={`${line.description}-${index}`}><td className="max-w-72 px-3 py-3 font-medium text-ink">{line.description}</td><td className="px-3 py-3 font-mono text-xs text-ink-soft" dir="ltr">{amount(line.quantity)}</td><td className="px-3 py-3 font-mono text-xs text-ink-soft" dir="ltr">{amount(line.unitPriceHT)} TND</td><td className="px-3 py-3 font-mono text-xs text-ink-soft" dir="ltr">{amount(line.discountRate)} %</td><td className="px-3 py-3 text-xs text-ink-soft">{fiscalNatureLabel(line.fiscalNature, copy)}</td><td className="px-3 py-3 text-xs text-ink-soft"><span dir="ltr">{amount(line.vatRate)} %</span>{line.vatRateCode ? <span className="mt-0.5 block font-mono text-[10px]" dir="ltr">{line.vatRateCode}</span> : null}<span className="mt-0.5 block font-mono text-[10px]" dir="ltr">{amount(line.vatAmount)} TND</span></td><td className="px-3 py-3 text-xs text-ink-soft">{line.fodecEligible ? <><span dir="ltr">{amount(line.fodecRate)} %</span>{line.fodecCode ? <span className="mt-0.5 block font-mono text-[10px]" dir="ltr">{line.fodecCode}</span> : null}<span className="mt-0.5 block font-mono text-[10px]" dir="ltr">{amount(line.fodecAmount)} TND</span></> : "—"}</td><td className="px-3 py-3 text-end font-mono text-xs text-ink" dir="ltr">{amount(line.totalHT)} TND</td><td className="px-3 py-3 text-end font-mono text-xs font-bold text-ink" dir="ltr">{amount(line.totalTTC)} TND</td></tr>)}</tbody></table></div> : <p className="px-4 py-8 text-center text-sm text-ink-soft">{copy.noLines}</p>}
            </section>

            <section className="grid gap-4 lg:grid-cols-[1fr_19rem]">
              {document.notes ? <div className="rounded-[12px] border border-line bg-white px-4 py-3"><h4 className="text-xs font-bold text-ink">{copy.notes}</h4><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-ink-soft">{document.notes}</p></div> : <div />}
              <aside className="rounded-[12px] border border-teal/25 bg-teal/5 px-4 py-3"><h4 className="text-xs font-bold uppercase tracking-wide text-petrol">{copy.financialSummary}</h4><dl className="mt-2 space-y-2">{summary.map(([label, value], index) => <div key={label} className={`flex items-center justify-between gap-4 text-sm ${index === summary.length - 1 ? "border-t border-teal/25 pt-2.5 text-base font-extrabold text-petrol" : "text-ink-soft"}`}><dt>{label}</dt><dd className="font-mono font-bold text-ink" dir="ltr">{amount(value)} TND</dd></div>)}</dl></aside>
            </section>
          </div> : null}
        </div>

        <div className="flex justify-end border-t border-line bg-white px-5 py-3 sm:px-6"><DialogClose className="inline-flex h-9 items-center rounded-[8px] border border-line px-4 text-sm font-bold text-petrol hover:border-teal hover:bg-teal/5">{copy.close}</DialogClose></div>
      </DialogContent>
    </Dialog>
  );
}

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return <div className="rounded-[10px] border border-line bg-white px-3 py-2.5"><p className="text-[10px] font-bold uppercase tracking-wide text-ink-soft">{label}</p><p className="mt-1 text-sm font-semibold text-ink">{children}</p></div>;
}

function fiscalNatureLabel(nature: string, copy: ReturnType<typeof getFiscalDocumentsCopy>) {
  const labels: Record<string, string> = { normal: copy.normal, exempt: copy.exempt, suspension: copy.suspension, export: copy.export, import: copy.import, other: copy.other };
  return labels[nature] || nature;
}

function TaxRulesNotice({ copy, date, loading, error, loaded, hasVatRules, hasTestRules }: { copy: ReturnType<typeof getFiscalDocumentsCopy>; date: string; loading: boolean; error: string | null; loaded: boolean; hasVatRules: boolean; hasTestRules: boolean }) {
  if (loading) return <p className="rounded-[12px] border border-line bg-surface-2 px-3 py-2 text-xs text-ink-soft">{copy.rulesLoading}</p>;
  if (error) return <p className="rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">{copy.rulesUnavailable} <span className="font-medium">{error}</span></p>;
  if (loaded && !hasVatRules) return <p className="rounded-[12px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">{copy.noVatRule}</p>;
  if (!loaded) return <p className="rounded-[12px] border border-line bg-surface-2 px-3 py-2 text-xs text-ink-soft">{copy.rulesLoading}</p>;
  return <div className="rounded-[12px] border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950"><p className="inline-flex items-center gap-1.5 font-semibold"><Check className="h-3.5 w-3.5" />{copy.rulesAvailable(formatDocumentDate(date))}</p>{hasTestRules ? <p className="mt-1 text-amber-800">{copy.testRules}</p> : null}</div>;
}

type PartyComboboxProps = {
  label: string;
  value: string;
  selected: FiscalSourceParty | null;
  items: FiscalSourceParty[];
  loading: boolean;
  error?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSearch: (value: string) => void;
  onSelect: (party: FiscalSourceParty) => void;
  onCreate: () => void;
  createOpen: boolean;
  createName: string;
  taxId: string;
  entityType: "company" | "individual";
  residency: "resident" | "non_resident";
  vatStatus: "subject" | "not_subject" | "partial" | "unknown";
  address: string;
  phone: string;
  onCreateName: (value: string) => void;
  onTaxId: (value: string) => void;
  onEntityType: (value: "company" | "individual") => void;
  onResidency: (value: "resident" | "non_resident") => void;
  onVatStatus: (value: "subject" | "not_subject" | "partial" | "unknown") => void;
  onAddress: (value: string) => void;
  onPhone: (value: string) => void;
  onCancelCreate: () => void;
  onConfirmCreate: () => void;
  creating: boolean;
};

function PartyCombobox(props: PartyComboboxProps) {
  const duplicateName = props.items.find((party) => party.name.trim().toLocaleLowerCase() === props.value.trim().toLocaleLowerCase() && party.taxIdentifier !== props.taxId.trim());
  return <div className="relative">
    <label className="block text-xs font-bold text-ink-soft"><span className="mb-1.5 block">{props.label}</span>
      <input role="combobox" aria-expanded={props.open} value={props.value} placeholder="Commencez à saisir un nom…" onFocus={() => props.onOpenChange(true)} onChange={(event) => { props.onSearch(event.target.value); props.onOpenChange(true); }} onKeyDown={(event) => { if (event.key === "Escape") props.onOpenChange(false); if (event.key === "ArrowDown" && props.items[0]) props.onSelect(props.items[0]); }} className={inputClass(props.error)} autoComplete="off" />
    </label>
    {props.error ? <p className="mt-1 text-[11px] font-medium text-rose-700">{props.error}</p> : null}
    {props.open ? <div className="absolute z-30 mt-1 w-full rounded-[10px] border border-line bg-white p-1 shadow-lg">
      {props.loading ? <p className="px-3 py-2 text-xs text-ink-soft">Chargement…</p> : null}
      {!props.loading && props.items.length ? props.items.map((party) => <button type="button" key={party.id} onMouseDown={(event) => event.preventDefault()} onClick={() => props.onSelect(party)} className="block w-full rounded px-3 py-2 text-start text-sm hover:bg-teal/10"><span className="block font-semibold text-ink">{party.name}</span>{party.taxIdentifier ? <span className="block text-xs text-ink-soft" dir="ltr">{party.taxIdentifier}</span> : null}</button>) : null}
      {!props.loading && !props.items.length && props.value.trim() ? <p className="px-3 py-2 text-xs text-ink-soft">Aucun résultat.</p> : null}
      {props.value.trim() ? <button type="button" onClick={props.onCreate} className="mt-1 flex w-full items-center gap-2 border-t border-line px-3 py-2 text-start text-sm font-bold text-teal hover:bg-teal/10"><Plus className="h-4 w-4" />Créer « {props.value.trim()} »</button> : null}
    </div> : null}
    {duplicateName ? <p className="mt-1 text-[11px] text-amber-800">Un nom similaire existe déjà ({duplicateName.name}). Vérifiez l’identifiant fiscal avant de créer.</p> : null}
    {props.createOpen ? <div className="mt-2 rounded-[10px] border border-teal/30 bg-surface-2 p-3 shadow-sm"><p className="mb-2 text-xs font-bold text-ink">Créer {props.label.toLowerCase()}</p><div className="grid gap-2 sm:grid-cols-2"><input value={props.createName} onChange={(event) => props.onCreateName(event.target.value)} placeholder="Nom / raison sociale" className={inputClass()} /><input value={props.taxId} onChange={(event) => props.onTaxId(event.target.value)} placeholder="Matricule fiscal / CIN" className={inputClass()} dir="ltr" /><select value={props.entityType} onChange={(event) => props.onEntityType(event.target.value as PartyComboboxProps["entityType"])} className={inputClass()}><option value="company">Société</option><option value="individual">Personne</option></select><select value={props.residency} onChange={(event) => props.onResidency(event.target.value as PartyComboboxProps["residency"])} className={inputClass()}><option value="resident">Résident</option><option value="non_resident">Non-résident</option></select><select value={props.vatStatus} onChange={(event) => props.onVatStatus(event.target.value as PartyComboboxProps["vatStatus"])} className={inputClass()}><option value="unknown">Statut TVA inconnu</option><option value="subject">Assujetti TVA</option><option value="not_subject">Non assujetti</option><option value="partial">Partiel</option></select><input value={props.address} onChange={(event) => props.onAddress(event.target.value)} placeholder="Adresse (facultatif)" className={inputClass()} /><input value={props.phone} onChange={(event) => props.onPhone(event.target.value)} placeholder="Téléphone (facultatif)" className={inputClass()} dir="ltr" /></div><div className="mt-3 flex justify-end gap-2"><button type="button" onClick={props.onCancelCreate} className="rounded px-3 py-2 text-xs font-bold text-ink-soft">Annuler</button><button type="button" disabled={!props.createName.trim() || props.creating} onClick={props.onConfirmCreate} className="rounded bg-teal px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{props.creating ? "Création…" : "Créer"}</button></div></div> : null}
  </div>;
}

function EstimateSummary({ copy, preview, stampDuty, total, isSale }: { copy: ReturnType<typeof getFiscalDocumentsCopy>; preview: { ht: number; fodec: number; vat: number; total: number }; stampDuty: number; total: number; isSale: boolean }) {
  const values = [[copy.ht, preview.ht], [copy.fodec, preview.fodec], [copy.vat, preview.vat], [copy.totalTTCBeforeStamp, preview.total], [isSale ? copy.saleStampDutyPending : copy.purchaseStampDutySupported, stampDuty], [copy.netToPay, total]] as const;
  return <aside className="min-w-[250px] rounded-[10px] border border-teal/20 bg-teal/5 px-4 py-3"><p className="text-[10px] font-bold uppercase tracking-wide text-ink-soft">{copy.estimatedSummary}</p><dl className="mt-2 space-y-1.5 text-xs">{values.map(([label, value], index) => <div key={label} className={`flex items-center justify-between gap-6 ${index === values.length - 1 ? "border-t border-teal/20 pt-2 text-sm font-extrabold text-petrol" : "text-ink-soft"}`}><dt>{label}</dt><dd className="font-mono font-semibold text-ink" dir="ltr">{amount(value)} TND</dd></div>)}</dl><p className="mt-3 text-[10px] leading-4 text-ink-soft">{copy.estimateNote}</p></aside>;
}

function Field({ label, error, children, className = "" }: { label: string; error?: string; children: ReactNode; className?: string }) {
  return <label className={`block text-xs font-bold text-ink-soft ${className}`}><span className="mb-1.5 block">{label}</span>{children}{error ? <span className="mt-1 block text-[11px] font-medium text-rose-700">{error}</span> : null}</label>;
}

function Status({ status, copy }: { status: FiscalDocument["status"]; copy: ReturnType<typeof getFiscalDocumentsCopy> }) {
  const style = status === "validated" ? "bg-emerald-100 text-emerald-800" : status === "cancelled" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800";
  const label = status === "validated" ? copy.validated : status === "cancelled" ? copy.cancelled : copy.draft;
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${style}`}>{label}</span>;
}

function inlineError(error?: string) {
  return error ? <p className="mt-1 max-w-40 text-[10px] leading-4 text-rose-700">{error}</p> : null;
}

function inputClass(error?: string) {
  return `h-10 w-full rounded-[8px] border bg-white px-3 text-sm text-ink outline-none transition focus:ring-2 ${error ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100" : "border-line focus:border-teal focus:ring-teal/15"}`;
}

function compactInputClass(error?: string) {
  return `h-9 w-full rounded border bg-white px-2 text-xs text-ink outline-none focus:ring-2 ${error ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100" : "border-line focus:border-teal focus:ring-teal/15"}`;
}
