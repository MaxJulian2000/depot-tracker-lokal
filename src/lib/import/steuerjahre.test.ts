import { describe, expect, it } from "vitest";

import { steuerjahreLesen } from "./steuerjahre";

// Erfundenes Konto. Spalten wie im Export, absteigend sortiert wie dort.
const KOPF = "datetime,date,type,asset_class,symbol,shares,amount,fee,tax,currency,counterparty_iban";
const z = (...felder: string[]) => felder.join(",");
const EXPORT = [
  KOPF,
  z("2026-03-01T10:00:00Z", "2026-03-01", "TAX_OPTIMIZATION", "", "", "", "0", "", "12.00", "EUR", ""),
  z("2026-02-01T10:00:00Z", "2026-02-01", "SELL", "STOCK", "DE000AKTIE01", "-5", "450.00", "-1.00", "-10.00", "EUR", ""),
  z("2026-01-15T10:00:00Z", "2026-01-15", "SELL", "CRYPTO", "XF000KRYPTO1", "-1", "900.00", "-1.00", "", "EUR", ""),
  z("2025-12-31T10:00:00Z", "2025-12-31", "INTEREST_PAYMENT", "", "", "", "20.00", "", "-5.28", "EUR", ""),
  z("2025-11-01T10:00:00Z", "2025-11-01", "SELL", "STOCK", "US000AKTIE02", "-2", "150.00", "-1.00", "", "EUR", ""),
  z("2025-10-01T10:00:00Z", "2025-10-01", "SELL", "STOCK", "DE000AKTIE01", "-10", "1300.00", "-1.00", "-52.75", "EUR", ""),
  z("2025-09-01T10:00:00Z", "2025-09-01", "DIVIDEND", "STOCK", "DE000AKTIE01", "20", "30.00", "", "-7.91", "EUR", ""),
  z("2025-08-01T10:00:00Z", "2025-08-01", "DIVIDEND", "STOCK", "DE000AKTIE01", "20", "-4.00", "", "", "EUR", ""),
  z("2025-07-01T10:00:00Z", "2025-07-01", "SELL", "FUND", "XX00000WLDB1", "-1", "100.00", "", "-3.00", "EUR", ""),
  z("2025-03-01T10:00:00Z", "2025-03-01", "BUY", "STOCK", "US000AKTIE02", "2", "-200.00", "-1.00", "", "EUR", ""),
  z("2025-02-01T10:00:00Z", "2025-02-01", "BUY", "STOCK", "DE000AKTIE01", "10", "-1200.00", "-1.00", "", "EUR", ""),
  z("2025-01-01T10:00:00Z", "2025-01-01", "BUY", "STOCK", "DE000AKTIE01", "10", "-1000.00", "-1.00", "", "EUR", ""),
  z("2025-01-01T09:00:00Z", "2025-01-01", "CARD_TRANSACTION", "", "", "", "-50.00", "", "", "EUR", "DE00123456780000000000"),
].join("\n");

describe("steuerjahreLesen", () => {
  const { jahre, verkaeufeOhneKauf } = steuerjahreLesen(EXPORT);
  const j2025 = jahre.find((j) => j.jahr === 2025)!;
  const j2026 = jahre.find((j) => j.jahr === 2026)!;

  it("Aktien nach FIFO je Wertpapier, Gebühren in Einstand und Erlös", () => {
    // Aktie 1: 10 Stück aus dem ersten Kauf (1001 €) für 1299 € → +298 €.
    // Aktie 2: 201 € für 149 € → −52 €.
    expect(j2025.aktienGewinnCent).toBe(29_800);
    expect(j2025.aktienVerlustCent).toBe(5_200);
    // 2026: 5 Stück aus dem zweiten Kauf, 600,50 € Einstand, 449 € Erlös → −151,50 €.
    expect(j2026.aktienVerlustCent).toBe(15_150);
    expect(j2026.aktienGewinnCent).toBe(0);
  });

  it("Zinsen und Dividenden, Storno als Verlust; ETF und Krypto nicht", () => {
    expect(j2025.sonstigeErtraegeCent).toBe(2_000 + 3_000);
    expect(j2025.sonstigeVerlusteCent).toBe(400);
    expect(j2026.sonstigeErtraegeCent).toBe(0);
  });

  it("Steuer aus allen Zeilen, Erstattung mindert", () => {
    expect(j2025.steuerCent).toBe(528 + 5_275 + 791 + 300);
    expect(j2026.steuerCent).toBe(1_000 - 1_200);
  });

  it("zählt Verkäufe ohne passenden Kauf", () => {
    expect(verkaeufeOhneKauf).toBe(0);
    const ohne = steuerjahreLesen([KOPF, z("2025-05-01T10:00:00Z", "2025-05-01", "SELL", "STOCK", "DE000AKTIE09", "-1", "10.00", "", "", "EUR", "")].join("\n"));
    expect(ohne.verkaeufeOhneKauf).toBe(1);
    expect(ohne.jahre[0].aktienGewinnCent).toBe(1_000);
  });

  it("gibt keine Kennungen oder Namen heraus", () => {
    expect(JSON.stringify(jahre)).not.toMatch(/AKTIE|IE00|DE00/);
  });
});
