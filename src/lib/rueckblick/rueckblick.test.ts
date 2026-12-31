import { describe, expect, it } from "vitest";

import { verlaufRechnen, type Kurspunkt } from "../bestand/verlauf";
import type { Buchung } from "../import/parser";
import { rueckblickJahre, rueckblickRechnen } from "./rueckblick";

// Erfundenes Depot: ein ETF mit Sparplan, eine Aktie mit Dividende, ein Vergleichsindex.
const A = "IE0000000AAA";
const B = "US0000000BBB";

function b(teil: Partial<Buchung> & Pick<Buchung, "datum" | "isin">): Buchung {
  return {
    transaktionId: `${teil.datum}-${teil.isin}-${teil.art ?? "kauf"}`,
    zeitpunkt: `${teil.datum}T09:00:00.000Z`,
    art: "kauf",
    name: teil.isin === A ? "Welt-ETF" : "Beispiel AG",
    klasse: teil.isin === A ? "fonds" : "aktie",
    stueckMikro: 1_000_000,
    kurs: 100,
    betragCent: 10_000,
    gebuehrCent: 0,
    steuerCent: 0,
    sparplan: false,
    ...teil,
  };
}

const buchungen: Buchung[] = [
  b({ datum: "2025-11-10", isin: A, gebuehrCent: 100 }),
  b({ datum: "2025-12-01", isin: B, kurs: 50, stueckMikro: 400_000_000, betragCent: 2_000_000, gebuehrCent: 100 }),
  // Teilverkauf im alten Jahr: zählt als Verkauf, nicht als Ausschüttung.
  b({ datum: "2025-12-15", isin: B, art: "verkauf", kurs: 50, stueckMikro: 10_000_000, betragCent: 50_000 }),
  b({ datum: "2026-01-15", isin: A, sparplan: true }),
  b({ datum: "2026-02-15", isin: A, sparplan: true }),
  b({ datum: "2026-03-15", isin: A, sparplan: true, gebuehrCent: 100 }),
  // April ohne Kauf: Die Folge reißt nach drei Monaten.
  b({ datum: "2026-05-15", isin: A, sparplan: true }),
  b({ datum: "2026-06-01", isin: B, art: "ausschuettung", kurs: 0, stueckMikro: 0, betragCent: 500 }),
];
const kurse: Record<string, Kurspunkt[]> = {
  [A]: [["2025-11-10", 100], ["2026-06-30", 110]],
  [B]: [["2025-12-01", 50], ["2026-03-31", 40], ["2026-11-30", 45]],
};
const vergleich = { name: "MSCI World", kurse: [["2025-11-10", 190], ["2025-12-31", 200], ["2026-01-01", 205], ["2026-12-04", 220]] as Kurspunkt[] };
const stichtag = "2026-12-04";
const verlauf = verlaufRechnen(buchungen, kurse, stichtag);
const rechne = (jahr: number) => rueckblickRechnen({ buchungen, kurse, verlauf, stichtag, jahr, vergleich });

describe("rueckblickRechnen", () => {
  it("bietet die Jahre vom ersten Kauf bis heute", () => {
    expect(rueckblickJahre(buchungen, stichtag)).toEqual([2025, 2026]);
    expect(rueckblickJahre([], stichtag)).toEqual([]);
  });

  it("ergibt nichts für Jahre vor dem ersten Kauf oder nach heute", () => {
    expect(rechne(2024)).toBeNull();
    expect(rechne(2027)).toBeNull();
  });

  it("Jahr in Zahlen: Anfang + eingezahlt + Gewinn = Ende, laufendes Jahr bis heute", () => {
    for (const jahr of [2025, 2026]) {
      const w = rechne(jahr)!;
      expect(w.anfangCent + w.eingezahltCent + w.gewinnCent, String(jahr)).toBe(w.endeCent);
    }
    const w = rechne(2026)!;
    expect(w.teil).toBe(true);
    expect(w.bis).toBe(stichtag);
    expect(w.endeCent).toBe(verlauf.at(-1)!.wertCent);
    // Vier Sparplankäufe zu 100 € (einer mit 1 € Gebühr) minus 5 € Dividende.
    expect(w.eingezahltCent).toBe(4 * 10_000 + 100 - 500);
    expect(rechne(2025)!.teil).toBe(false);
    expect(rechne(2025)!.bis).toBe("2025-12-31");
  });

  it("Gewinner und Verlierer: ETF vorn, Aktie hinten", () => {
    const w = rechne(2026)!;
    expect(w.beste?.isin).toBe(A);
    expect(w.beste!.gewinnCent).toBeGreaterThan(0);
    expect(w.schlechteste?.isin).toBe(B);
    expect(w.schlechteste!.gewinnCent).toBeLessThan(0);
  });

  it("bester Monat November, schlechtester März", () => {
    const w = rechne(2026)!;
    expect(w.besterMonat?.monat).toBe("2026-11");
    expect(w.schlechtesterMonat?.monat).toBe("2026-03");
    expect(w.besterMonat!.rendite).toBeGreaterThan(0);
    expect(w.schlechtesterMonat!.rendite).toBeLessThan(0);
  });

  it("Gewohnheiten: Käufe, Sparplanraten, längste Folge, Dividende, Gebühren", () => {
    const w = rechne(2026)!;
    expect(w.kaeufe).toBe(4);
    expect(w.sparplanRaten).toBe(4);
    expect(w.kaufmonate).toBe(4);
    expect(w.kaufmonateFolge).toBe(3);
    expect(w.verkaeufe).toBe(0);
    expect(w.ausschuettungCent).toBe(500);
    expect(w.gebuehrenCent).toBe(100);
    const v = rechne(2025)!;
    expect([v.kaeufe, v.sparplanRaten, v.gebuehrenCent, v.kaufmonateFolge]).toEqual([2, 0, 200, 2]);
    expect([v.verkaeufe, v.ausschuettungCent]).toEqual([1, 0]);
  });

  it("Vergleich über dieselben Tage wie die TWR des Depots", () => {
    const w = rechne(2026)!;
    // Start am Vortag des Jahres (31.12.: 200, nicht 1.1.: 205), Ende heute (220).
    expect(w.vergleich?.twr).toBeCloseTo(0.1, 10);
    expect(w.vergleich?.abstandPunkte).toBeCloseTo(w.twr - 0.1, 10);
    // 2025 beginnt das Depot am 10.11. ohne Vortag: Start am ersten Tag (190), Ende 31.12. (200).
    expect(rechne(2025)!.vergleich?.twr).toBeCloseTo(200 / 190 - 1, 10);
    expect(rueckblickRechnen({ buchungen, kurse, verlauf, stichtag, jahr: 2026, vergleich: null })!.vergleich).toBeNull();
  });

  it("mit nur einem Wertpapier kein Schlusslicht und mit nur einem Monat kein schlechtester", () => {
    const nurA = buchungen.filter((x) => x.isin === A && x.datum === "2026-01-15");
    const v = verlaufRechnen(nurA, kurse, "2026-01-20");
    const w = rueckblickRechnen({ buchungen: nurA, kurse, verlauf: v, stichtag: "2026-01-20", jahr: 2026, vergleich: null })!;
    expect(w.beste?.isin).toBe(A);
    expect(w.schlechteste).toBeNull();
    expect(w.besterMonat?.monat).toBe("2026-01");
    expect(w.schlechtesterMonat).toBeNull();
  });
});
