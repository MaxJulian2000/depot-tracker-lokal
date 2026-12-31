import { describe, expect, it } from "vitest";

import { hochrechnen } from "@/lib/sparplan/hochrechnung";
import { inKaufkraft, rateFuer, topfVerlauf, wannErreicht, type Topf } from "./ziele";

// Erfundene Werte.
const frei: Topf = { startwert: 5_000, eingezahlt: 4_000, plan: { monatlich: 200, steigerung: 25, deckel: 500 } };
const spaeter: Topf = { startwert: 0, eingezahlt: 0, plan: { monatlich: 100, startetNach: 3, jaehrlich: 300, jaehrlichNach: 17 } };
const r7 = Math.pow(1.07, 1 / 12) - 1;

describe("Monatsverlauf", () => {
  it("gleich hochrechnen für jede Laufzeit, mit Steigerung, Deckel, Start und Zulage", () => {
    // Zulage genau an der Jahresgrenze (Monat 12) prüft die Bedingung „ab Monat“.
    for (const topf of [frei, spaeter, { ...spaeter, plan: { ...spaeter.plan, jaehrlichNach: 12 } }]) {
      const v = topfVerlauf(topf, 480, 7);
      for (const m of [0, 1, 11, 12, 13, 24, 120, 479, 480]) {
        const h = hochrechnen(topf.startwert, topf.eingezahlt, topf.plan, m / 12, 7);
        expect(v.wert[m]).toBeCloseTo(h.wert, 6);
        expect(v.eingezahlt[m]).toBeCloseTo(h.eingezahlt, 6);
      }
    }
  });
});

describe("Zielrechner", () => {
  const ohneSteigerung: Topf = { startwert: 10_000, eingezahlt: 10_000, plan: { monatlich: 300 } };
  // Geschlossene Formel: Rate am Monatsanfang, dann Verzinsung (vorschüssig).
  const geschlossen = (n: number) => 10_000 * (1 + r7) ** n + 300 * (((1 + r7) ** n - 1) / r7) * (1 + r7);

  it("„Wann?“ trifft den ersten Monat über dem Ziel, gegen die geschlossene Formel", () => {
    const ziel = 100_000;
    const m = wannErreicht(ohneSteigerung, ziel, 7, false)!;
    expect(geschlossen(m)).toBeGreaterThanOrEqual(ziel);
    expect(geschlossen(m - 1)).toBeLessThan(ziel);
  });

  it("in Kaufkraft später als nominal, nie erreicht ergibt null", () => {
    const nominal = wannErreicht(ohneSteigerung, 100_000, 7, false)!;
    const real = wannErreicht(ohneSteigerung, 100_000, 7, true)!;
    expect(real).toBeGreaterThan(nominal);
    expect(inKaufkraft(topfVerlauf(ohneSteigerung, real, 7).wert[real], real)).toBeGreaterThanOrEqual(100_000);
    expect(wannErreicht({ startwert: 0, eingezahlt: 0, plan: { monatlich: 0 } }, 1, 7, false)).toBeNull();
  });

  it("„Welche Rate?“ ergibt genau das Ziel, gegen die geschlossene Formel", () => {
    const n = 240;
    const rate = rateFuer(ohneSteigerung, 250_000, n, 7, false);
    const erwartet = (250_000 - 10_000 * (1 + r7) ** n) / ((((1 + r7) ** n - 1) / r7) * (1 + r7));
    expect(rate).toBeCloseTo(erwartet, 1);
    expect(rateFuer(ohneSteigerung, 1_000, n, 7, false)).toBe(0);
  });

  it("„Welche Rate?“ in Kaufkraft: höher als nominal, Endwert in Kaufkraft trifft das Ziel", () => {
    const n = 240;
    const nominal = rateFuer(ohneSteigerung, 250_000, n, 7, false);
    const real = rateFuer(ohneSteigerung, 250_000, n, 7, true);
    expect(real).toBeGreaterThan(nominal);
    const t = { ...ohneSteigerung, plan: { monatlich: real } };
    expect(inKaufkraft(topfVerlauf(t, n, 7).wert[n], n)).toBeCloseTo(250_000, -1);
  });
});

describe("hochrechnen", () => {
  it("rechnet 1.000 € mit 100 € im Monat über ein Jahr bei 0 % auf 2.200 €", () => {
    expect(hochrechnen(1_000, 1_000, { monatlich: 100 }, 1, 0)).toMatchObject({ wert: 2_200, eingezahlt: 2_200 });
  });
  it("zieht die Steuer auf die Vorabpauschale ab, wenn sie über dem Pauschbetrag liegt", () => {
    const steuer = { basiszins: 3.2, teilfreistellung: 0.3, satz: 0.26375, pauschbetrag: 1_000 };
    const h = hochrechnen(100_000, 100_000, { monatlich: 0, steuer }, 1, 7);
    // 100.000 · 3,2 % · 70 % = 2.240; davon 70 % minus 1.000 = 568; mal 26,375 %.
    expect(h.steuerGezahlt).toBeCloseTo(149.81, 2);
    expect(h.wert).toBeCloseTo(107_000 - 149.81, 2);
  });
});
