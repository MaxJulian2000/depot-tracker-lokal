import { describe, expect, it } from "vitest";

import { positionenRechnen } from "../bestand/positionen";
import type { Buchung } from "../import/parser";
import { dividendenRechnen, einordnen, letzte12Beginn } from "./dividenden";

let n = 0;
const b = (teil: Partial<Buchung> & Pick<Buchung, "datum">): Buchung => ({
  transaktionId: `t-${++n}`,
  zeitpunkt: `${teil.datum}T09:00:00.000Z`,
  art: "kauf",
  isin: "IE0000000001",
  name: "Testfonds Dist",
  klasse: "fonds",
  stueckMikro: 10_000_000,
  kurs: 100,
  betragCent: 100_000,
  gebuehrCent: 100,
  steuerCent: 0,
  sparplan: false,
  ...teil,
});
const aus = (datum: string, isin: string, brutto: number, steuer = 0, name = "Testfonds Dist") =>
  b({ datum, isin, name, art: "ausschuettung", stueckMikro: 0, kurs: 0, betragCent: brutto, gebuehrCent: 0, steuerCent: steuer });

const DIST = "IE0000000001";
const ACC = "IE0000000002";
const AKTIE = "DE0000000003";

function rechnen(buchungen: Buchung[], stichtag: string, von: string, ertrag = new Map<string, boolean | null>()) {
  return dividendenRechnen({ buchungen, positionen: positionenRechnen(buchungen), stichtag, von, ertrag });
}

describe("letzte12Beginn", () => {
  it("beginnt am Tag nach demselben Datum vor zwölf Monaten, am Monatsende gekürzt", () => {
    expect(letzte12Beginn("2026-12-07")).toBe("2025-12-08");
    expect(letzte12Beginn("2024-02-29")).toBe("2023-03-01");
    expect(letzte12Beginn("2026-03-31")).toBe("2025-04-01");
  });
});

describe("einordnen", () => {
  it("ausschüttend mit Zahlung oder laut Profil, thesaurierend nur ohne Zahlung, sonst ohne", () => {
    expect(einordnen("fonds", true, true)).toBe("ausschuettend");
    expect(einordnen("fonds", false, false)).toBe("ausschuettend");
    expect(einordnen("fonds", false, true)).toBe("thesaurierend");
    expect(einordnen("fonds", false, null)).toBe("ohne");
    expect(einordnen("aktie", false, null)).toBe("ohne");
    expect(einordnen("aktie", true, null)).toBe("ausschuettend");
    // Aktien haben kein Fondsprofil; ein Wert dort zählt nicht.
    expect(einordnen("aktie", false, true)).toBe("ohne");
  });
});

describe("dividendenRechnen", () => {
  const buchungen = [
    b({ datum: "2025-01-10", isin: DIST, betragCent: 100_000, gebuehrCent: 0 }),
    b({ datum: "2025-01-10", isin: ACC, name: "Testfonds Acc", betragCent: 50_000, gebuehrCent: 0 }),
    aus("2025-03-20", DIST, 1_000, 200),
    aus("2025-12-07", DIST, 2_000, 500), // genau zwölf Monate vor dem Stichtag: nicht mehr in den letzten 12 Monaten
    aus("2025-12-08", DIST, 3_000, 0),
    aus("2026-06-15", DIST, 4_000, 1_000),
    aus("2026-11-30", DIST, 5_000, 1_000),
  ];

  it("rechnet netto: Betrag minus Gebühr minus Steuer", () => {
    const d = rechnen(buchungen, "2026-12-07", "2025-01-10");
    expect(d.auszahlungen.map((a) => a.nettoCent)).toEqual([4_000, 3_000, 3_000, 1_500, 800]);
    expect(d.auszahlungen[0]).toMatchObject({ datum: "2026-11-30", bruttoCent: 5_000, steuerCent: 1_000, nettoCent: 4_000 });
  });

  it("Kopf: im Zeitraum, letzte 12 Monate, Ø je Monat, Rendite auf Einstand", () => {
    const d = rechnen(buchungen, "2026-12-07", "2026-01-01");
    expect(d.kopf.imZeitraumCent).toBe(3_000 + 4_000);
    expect(d.kopf.letzte12Cent).toBe(3_000 + 3_000 + 4_000);
    expect(d.kopf.mittelMonate).toBe(12);
    expect(d.kopf.mittelJeMonatCent).toBe(Math.round(10_000 / 12));
    // Nur der ausschüttende Fonds zählt in den Einstand, nicht der thesaurierende daneben.
    expect(d.kopf.renditeAufEinstand).toBeCloseTo(10_000 / 100_000, 10);
  });

  it("Ø bei jungem Depot durch die Kalendermonate seit dem ersten Kauf", () => {
    const jung = [b({ datum: "2026-10-05", isin: DIST, betragCent: 100_000, gebuehrCent: 0 }), aus("2026-11-20", DIST, 900)];
    const d = rechnen(jung, "2026-12-07", "2026-10-05");
    expect(d.kopf.mittelMonate).toBe(3);
    expect(d.kopf.mittelJeMonatCent).toBe(300);
  });

  it("Zeilen: nur ausschüttende; Zahl der thesaurierenden und der übrigen", () => {
    const mit = [...buchungen, b({ datum: "2025-02-01", isin: AKTIE, name: "Testaktie", klasse: "aktie" })];
    const d = rechnen(mit, "2026-12-07", "2026-01-01", new Map([[ACC, true]]));
    expect(d.zeilen.map((z) => z.isin)).toEqual([DIST]);
    expect(d.thesaurierend).toBe(1);
    expect(d.ohne).toBe(1);
    expect(d.zeilen[0]).toMatchObject({ imZeitraumCent: 7_000, letzte12Cent: 10_000, einstandCent: 100_000, offen: true, letzte: "2026-11-30", anzahl: 5 });
    expect(d.zeilen[0].rendite).toBeCloseTo(0.1, 10);
  });

  it("verkaufte Position mit Ausschüttung bleibt in der Tabelle, ohne Rendite und ohne Einfluss auf die Rendite des Kopfs", () => {
    const mit = [
      ...buchungen,
      b({ datum: "2025-02-01", isin: AKTIE, name: "Testaktie", klasse: "aktie", betragCent: 20_000, gebuehrCent: 0 }),
      aus("2026-02-10", AKTIE, 600, 0, "Testaktie"),
      b({ datum: "2026-03-01", isin: AKTIE, name: "Testaktie", klasse: "aktie", art: "verkauf", betragCent: 25_000, gebuehrCent: 0 }),
    ];
    const d = rechnen(mit, "2026-12-07", "2026-01-01", new Map([[ACC, true]]));
    const aktie = d.zeilen.find((z) => z.isin === AKTIE)!;
    expect(aktie).toMatchObject({ offen: false, rendite: null, imZeitraumCent: 600, letzte12Cent: 600 });
    expect(d.kopf.letzte12Cent).toBe(10_600);
    expect(d.kopf.renditeAufEinstand).toBeCloseTo(10_000 / 100_000, 10);
    expect(d.ohne).toBe(0);
    expect(d.thesaurierend).toBe(1);
  });

  it("verkaufte Position ohne Zahlung fehlt in Tabelle und Zählung", () => {
    const mit = [
      ...buchungen,
      b({ datum: "2025-02-01", isin: AKTIE, name: "Testaktie", klasse: "aktie" }),
      b({ datum: "2025-03-01", isin: AKTIE, name: "Testaktie", klasse: "aktie", art: "verkauf" }),
    ];
    const d = rechnen(mit, "2026-12-07", "2026-01-01", new Map([[ACC, true]]));
    expect(d.zeilen.map((z) => z.isin)).toEqual([DIST]);
    expect(d.thesaurierend).toBe(1);
    expect(d.ohne).toBe(0);
  });

  it("ohne gehaltenen ausschüttenden Bestand keine Rendite", () => {
    const d = rechnen([b({ datum: "2026-01-05", isin: ACC })], "2026-12-07", "2026-01-05", new Map([[ACC, true]]));
    expect(d.kopf.renditeAufEinstand).toBeNull();
    expect(d.zeilen).toEqual([]);
    expect(d.kopf.imZeitraumCent).toBe(0);
  });

  it("Säulen und Raster summieren auf „im Zeitraum“; Kumuliert endet dort", () => {
    const d = rechnen(buchungen, "2026-12-07", "2025-12-08");
    const summe = (s: { summeCent: number }[]) => s.reduce((x, y) => x + y.summeCent, 0);
    expect(d.kopf.imZeitraumCent).toBe(3_000 + 3_000 + 4_000);
    expect(summe(d.monatlich)).toBe(d.kopf.imZeitraumCent);
    expect(summe(d.jaehrlich)).toBe(d.kopf.imZeitraumCent);
    expect(d.raster.summeCent).toBe(d.kopf.imZeitraumCent);
    expect(d.kumuliert.at(-1)!.summeCent).toBe(d.kopf.imZeitraumCent);
    // Der Dezember 2025 beginnt am 08.: Die Zahlung vom 07.12. liegt davor und fehlt.
    expect(d.monatlich[0]).toMatchObject({ schluessel: "2025-12", summeCent: 3_000 });
    expect(d.monatlich.map((s) => s.schluessel)).toHaveLength(13);
    expect(d.jaehrlich.map((s) => [s.schluessel, s.summeCent])).toEqual([
      ["2025", 3_000],
      ["2026", 7_000],
    ]);
    expect(d.kumuliert.map((s) => s.summeCent).slice(0, 7)).toEqual([3_000, 3_000, 3_000, 3_000, 3_000, 3_000, 6_000]);
    expect(d.raster.zeilen[0].monate[11]).toBe(3_000);
  });

  it("stapelt nach Position, die größten sieben einzeln, der Rest als „Weitere“", () => {
    const isins = Array.from({ length: 9 }, (_, i) => `IE00000001${String(i).padStart(2, "0")}`);
    const viele = isins.flatMap((isin, i) => [
      b({ datum: "2026-01-02", isin, name: `Fonds ${i}` }),
      aus("2026-03-02", isin, 100 * (i + 1), 0, `Fonds ${i}`),
    ]);
    const d = rechnen(viele, "2026-12-07", "2026-01-02");
    expect(d.stapel.map((s) => s.schluessel)).toEqual([...isins.slice(2).reverse(), "weitere"]);
    expect(d.stapel.at(-1)!.name).toBe("Weitere (2)");
    const maerz = d.monatlich.find((s) => s.schluessel === "2026-03")!;
    expect(maerz.teile.find((t) => t.schluessel === "weitere")!.cent).toBe(100 + 200);
    expect(maerz.teile[0]).toEqual({ schluessel: isins[8], cent: 900 });
    expect(maerz.summeCent).toBe(4_500);
  });

  it("bis acht Positionen ohne „Weitere“", () => {
    const isins = Array.from({ length: 8 }, (_, i) => `IE00000002${String(i).padStart(2, "0")}`);
    const acht = isins.flatMap((isin, i) => [b({ datum: "2026-01-02", isin, name: `Fonds ${i}` }), aus("2026-03-02", isin, 100 * (i + 1), 0, `Fonds ${i}`)]);
    const d = rechnen(acht, "2026-12-07", "2026-01-02");
    expect(d.stapel).toHaveLength(8);
    expect(d.stapel.some((s) => s.schluessel === "weitere")).toBe(false);
  });

  it("ordnet Zeilen nach dem Betrag im Zeitraum, dann nach den letzten 12 Monaten", () => {
    const zwei = [
      b({ datum: "2025-01-02", isin: DIST }),
      b({ datum: "2025-01-02", isin: ACC, name: "Zweiter Dist" }),
      aus("2025-06-01", DIST, 900),
      aus("2026-06-01", DIST, 100),
      aus("2026-06-01", ACC, 100, 0, "Zweiter Dist"),
      aus("2025-12-20", ACC, 50, 0, "Zweiter Dist"),
    ];
    const d = rechnen(zwei, "2026-12-07", "2026-01-01");
    expect(d.zeilen.map((z) => z.isin)).toEqual([ACC, DIST]);
  });

  it("zieht auch die Gebühr einer Ausschüttung ab", () => {
    const mitGebuehr = [b({ datum: "2026-01-02", isin: DIST }), { ...aus("2026-05-04", DIST, 1_000, 150), gebuehrCent: 30 }];
    const d = rechnen(mitGebuehr, "2026-12-07", "2026-01-02");
    expect(d.auszahlungen[0]).toMatchObject({ bruttoCent: 1_000, gebuehrCent: 30, steuerCent: 150, nettoCent: 820 });
    expect(d.kopf.imZeitraumCent).toBe(820);
  });

  it("verkaufte Fonds ohne Zahlung zählen weder als thesaurierend noch erscheinen sie, auch wenn das Profil ausschüttend sagt", () => {
    const FRUEHER = "IE0000000009";
    const mit = [
      ...buchungen,
      b({ datum: "2025-02-01", isin: FRUEHER, name: "Früher Acc" }),
      b({ datum: "2025-03-01", isin: FRUEHER, name: "Früher Acc", art: "verkauf" }),
      b({ datum: "2025-02-01", isin: AKTIE, name: "Früher Dist" }),
      b({ datum: "2025-03-01", isin: AKTIE, name: "Früher Dist", art: "verkauf" }),
    ];
    const d = rechnen(mit, "2026-12-07", "2026-01-01", new Map([[ACC, true], [FRUEHER, true], [AKTIE, false]]));
    expect(d.thesaurierend).toBe(1);
    expect(d.zeilen.map((z) => z.isin)).toEqual([DIST]);
  });

  it("der Betrag im Zeitraum ordnet vor den letzten 12 Monaten", () => {
    const zwei = [
      b({ datum: "2025-01-02", isin: DIST }),
      b({ datum: "2025-01-02", isin: ACC, name: "Zweiter Dist" }),
      aus("2026-03-01", DIST, 300),
      aus("2026-03-01", ACC, 200, 0, "Zweiter Dist"),
      aus("2025-12-20", ACC, 700, 0, "Zweiter Dist"),
    ];
    const d = rechnen(zwei, "2026-12-07", "2026-01-01");
    expect(d.zeilen.map((z) => [z.isin, z.imZeitraumCent, z.letzte12Cent])).toEqual([
      [DIST, 300, 300],
      [ACC, 200, 900],
    ]);
  });

  it("eine Position, deren Zahlungen sich im Zeitraum aufheben, bleibt in den Säulen wie im Raster", () => {
    const B = "IE0000000005";
    const daten = [
      b({ datum: "2026-01-02", isin: DIST }),
      b({ datum: "2026-01-02", isin: B, name: "Zweiter Dist" }),
      aus("2026-03-02", DIST, 1_000),
      aus("2026-02-02", B, 500, 0, "Zweiter Dist"),
      aus("2026-04-02", B, 0, 500, "Zweiter Dist"),
    ];
    const d = rechnen(daten, "2026-12-07", "2026-01-02");
    const feb = d.monatlich.find((s) => s.schluessel === "2026-02")!;
    expect(feb.summeCent).toBe(500);
    expect(d.monatlich.find((s) => s.schluessel === "2026-04")!.summeCent).toBe(-500);
    expect(d.raster.zeilen[0].monate[1]).toBe(500);
    expect(d.stapel.map((s) => s.schluessel)).toEqual([DIST, B]);
    expect(d.kopf.imZeitraumAnzahl).toBe(3);
  });

  it("zählt die Zahlungen im Zeitraum", () => {
    const d = rechnen(buchungen, "2026-12-07", "2026-11-01");
    expect(d.kopf.imZeitraumAnzahl).toBe(1);
    expect(rechnen(buchungen, "2026-12-07", "2026-12-01").kopf.imZeitraumAnzahl).toBe(0);
  });
});
