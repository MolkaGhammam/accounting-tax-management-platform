import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GeneratedFiles, PaymentReadiness } from "../MonthlyDeclarationSourcesPanel";
import type { MonthlyDeclarationSnapshot } from "@/lib/api";

describe("monthly declaration user downloads", () => {
  it("keeps historical Excel, PDF and internal XML accessible without offering an official corrective", () => {
    const onDownload = vi.fn();
    const declaration = {
      id: "declaration-1",
      year: 2026,
      month: 10,
      status: "generated",
      declarationType: "original",
      filingStatus: "not_filed",
      salesSnapshot: null,
      purchasesSnapshot: null,
      paymentsSnapshot: null,
      openingVatCreditSnapshot: null,
      payrollSnapshot: null,
      taxCalculationSnapshot: null,
      recapSnapshot: null,
      anomalies: [],
      generationSnapshot: { xsd_validated: true, reconciled: true },
      metadata: { demo_marker: "monthly-declaration-e2e-alpha-2026-10" },
    } as MonthlyDeclarationSnapshot;

    render(<GeneratedFiles declaration={declaration} fr busy={false} onDownload={onDownload} onInternalRevision={vi.fn()} onOfficialCorrective={vi.fn()} />);

    expect(screen.getByRole("button", { name: /XML interne/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /rectificative officielle/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /correction interne/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Excel rempli/i }));
    fireEvent.click(screen.getByRole("button", { name: /formulaire DGI rempli/i }));
    fireEvent.click(screen.getByRole("button", { name: /XML interne/i }));
    expect(onDownload.mock.calls).toEqual([["xlsx"], ["pdf"], ["xml"]]);
  });
});

describe("monthly declaration payment readiness", () => {
  it("separates declarant, payment-office, signature and optional information", () => {
    const declaration = {
      companySnapshot: {
        city: "Tunis",
        legal_representative_name: "Sami Alpha",
        legal_representative_role: null,
      },
      fieldMapSnapshot: { values: {} },
    } as unknown as MonthlyDeclarationSnapshot;

    render(<PaymentReadiness declaration={declaration} fr />);

    expect(screen.getByText("Lieu de déclaration").nextElementSibling).toHaveTextContent("Tunis");
    expect(screen.getByText("Nom du signataire").nextElementSibling).toHaveTextContent("Sami Alpha");
    expect(screen.getByText("Date de déclaration").nextElementSibling).toHaveTextContent("À renseigner par le déclarant avant dépôt");
    expect(screen.getByText("Qualité ou fonction du signataire").nextElementSibling).toHaveTextContent("À renseigner par le déclarant avant dépôt");
    expect(screen.getByText("Numéro du reçu").nextElementSibling).toHaveTextContent("À compléter lors du dépôt ou du paiement");
    expect(screen.getByText("Date du reçu").nextElementSibling).toHaveTextContent("À compléter lors du dépôt ou du paiement");
    expect(screen.getByText("Signature").nextElementSibling).toHaveTextContent("À signer par le déclarant");
    expect(screen.getByText("Observation").nextElementSibling).toHaveTextContent("Facultatif");
  });
});
