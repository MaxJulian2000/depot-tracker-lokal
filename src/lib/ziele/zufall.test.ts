import { describe, expect, it } from "vitest";

import { inKaufkraft, topfVerlauf } from "./ziele";
import { spanneRechnen, verlaufWuerfeln, zufallAus, type Zufallsplan } from "./zufall";

const plan: Zufallsplan = {
  topf: { startwert: 10_000, eingezahlt: 9_000, plan: { monatlich: 300, startetNach: 2, steigerung: 25, deckel: 500 } },
  monate: 240, proJahr: 7, schwankung: 0.15, real: false,
};

describe("Zufallsverläufe", () => {
  it("ergeben ohne Schwankung genau die Hochrechnung, nominal und in Kaufkraft", () => {
    const soll = topfVerlauf(plan.topf, 240, 7).wert;
    const ist = verlaufWuerfeln({ ...plan, schwankung: 0 }, zufallAus(1));
    expect(ist).toHaveLength(241);
    ist.forEach((w, i) => expect(w).toBeCloseTo(soll[i], 4));
    expect(verlaufWuerfeln({ ...plan, schwankung: 0, real: true }, zufallAus(1))[240]).toBeCloseTo(inKaufkraft(soll[240], 240), 4);
  });

  it("haben ihre Mitte nahe der Hochrechnung und geordnete Ränder", () => {
    const s = spanneRechnen(plan, 1, 4000);
    const soll = topfVerlauf(plan.topf, 240, 7).wert[240];
    const ende = s.punkte.at(-1)!;
    expect(ende.monat).toBe(240);
    expect(ende.werte[2] / soll).toBeGreaterThan(0.93);
    expect(ende.werte[2] / soll).toBeLessThan(1.07);
    for (const p of s.punkte) expect([...p.werte].sort((a, b) => a - b)).toEqual(p.werte);
    expect(s.chance).toBe(1);
  });

  it("zeigen für denselben Plan dieselbe Spanne; ein höheres Ziel senkt die Chance", () => {
    expect(spanneRechnen(plan, 150_000, 300)).toEqual(spanneRechnen(plan, 150_000, 300));
    expect(spanneRechnen(plan, 300_000, 300).chance).toBeLessThan(spanneRechnen(plan, 120_000, 300).chance);
    expect(spanneRechnen(plan, 1e12, 300).chance).toBe(0);
  });

  it("schließen das genaue Ende ein, auch mitten im Jahr und bei kurzer Zeit", () => {
    expect(spanneRechnen({ ...plan, monate: 41 }, 1, 50).punkte.map((p) => p.monat)).toEqual([0, 12, 24, 36, 41]);
    expect(spanneRechnen({ ...plan, monate: 3 }, 1, 50).punkte.map((p) => p.monat)).toEqual([0, 1, 2, 3]);
  });
});
