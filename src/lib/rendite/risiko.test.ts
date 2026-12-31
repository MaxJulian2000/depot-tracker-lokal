import { describe, expect, it } from "vitest";

import { risikoRechnen, volleMonate } from "./risiko";

// Erfundene Monatsrenditen.
const m = (werte: number[]) => werte.map((rendite, i) => ({ monat: `2026-${String(i + 1).padStart(2, "0")}`, rendite }));

describe("Risiko-Kennzahlen", () => {
  it("gegen Handrechnung: sechs Monate", () => {
    // Mittel 0,01; Abweichungen 0,02 −0,02 0,02 −0,02 0 0 → Summe Quadrate 0,0016; / 5 = 0,00032.
    const r = risikoRechnen(m([0.03, -0.01, 0.03, -0.01, 0.01, 0.01]), 0)!;
    expect(r.volatilitaetPa).toBeCloseTo(Math.sqrt(0.00032) * Math.sqrt(12), 12);
    const produkt = 1.03 * 0.99 * 1.03 * 0.99 * 1.01 * 1.01;
    expect(r.renditePa).toBeCloseTo(produkt ** 2 - 1, 12);
    expect(r.sharpe).toBeCloseTo(r.renditePa / r.volatilitaetPa, 12);
    expect(r.besterMonat.rendite).toBe(0.03);
    expect(r.schlechtesterMonat).toEqual({ monat: "2026-02", rendite: -0.01 });
    expect(r.anteilPositiv).toBeCloseTo(4 / 6, 12);
  });

  it("zieht den risikofreien Zins ab", () => {
    const r = risikoRechnen(m([0.03, -0.01, 0.03, -0.01, 0.01, 0.01]), 0.025)!;
    expect(r.sharpe).toBeCloseTo((r.renditePa - 0.025) / r.volatilitaetPa, 12);
  });

  it("unter sechs Monaten keine Zahlen, ohne Schwankung keine Sharpe-Quote", () => {
    expect(risikoRechnen(m([0.01, 0.02, 0.03, 0.04, 0.05]))).toBeNull();
    expect(risikoRechnen(m([0.01, 0.01, 0.01, 0.01, 0.01, 0.01]))!.sharpe).toBeNull();
  });

  it("Teilmonate zählen nicht", () => {
    const voll = volleMonate([
      { jahr: 2026, jahrRendite: 0, monate: [{ rendite: 0.5, teil: true }, { rendite: 0.01, teil: false }, null, ...Array(9).fill(null)] },
    ]);
    expect(voll).toEqual([{ monat: "2026-02", rendite: 0.01 }]);
  });
});
