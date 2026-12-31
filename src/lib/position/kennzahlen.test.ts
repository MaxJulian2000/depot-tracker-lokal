import { describe, expect, it } from "vitest";

import type { Buchung } from "../import/parser";
import { blaettern, isinAusAdresse, positionImZeitraum, positionKennzahlen, positionsfolge } from "./kennzahlen";

const ISIN = "IE0000000001";
const ANDERE = "IE0000000002";

/** Erfundene Buchung; Stück in Millionsteln, Beträge in Cent. */
function b(teil: Partial<Buchung> & Pick<Buchung, "datum">): Buchung {
  return {
    transaktionId: `${teil.datum}-${teil.isin ?? ISIN}-${teil.art ?? "kauf"}-${teil.betragCent ?? 0}`,
    zeitpunkt: `${teil.datum}T09:00:00.000Z`,
    art: "kauf",
    isin: ISIN,
    name: "Testfonds",
    stueckMikro: 10_000_000,
    kurs: 100,
    betragCent: 100_000,
    gebuehrCent: 0,
    steuerCent: 0,
    sparplan: false,
    klasse: "fonds",
    ...teil,
  };
}

describe("positionKennzahlen", () => {
  // Handrechnung: 10 Stück zu 100 € am 01.01.2025, 10 Stück zu 120 € am 02.07.2025 (182 Tage später),
  // Kurs am 01.01.2026 (365 Tage nach dem ersten Kauf) 110 €. Der Kurs steht schon am Vortag des zweiten
  // Kaufs bei 120 €, weil die TWR Einzahlungen zum Tagesbeginn zählt.
  // Wert 20 × 110 = 2.200 €, eingezahlt 1.000 + 1.200 = 2.200 € → IZF genau 0 %.
  // TWR = 120/100 × 110/120 − 1 = 10 %.
  const kaeufe = [
    b({ datum: "2025-01-01", kurs: 100, betragCent: 100_000 }),
    b({ datum: "2025-07-02", kurs: 120, betragCent: 120_000 }),
  ];
  const kurse = { [ISIN]: [["2025-01-01", 100], ["2025-07-01", 120], ["2026-01-01", 110]] as [string, number][] };

  it("rechnet Wert, Einstand, Kursgewinn und Ø Einstieg einer offenen Position", () => {
    const k = positionKennzahlen(ISIN, kaeufe, kurse, "2026-01-01")!;
    expect(k.offen).toBe(true);
    expect(k.stueckMikro).toBe(20_000_000);
    expect(k.wertCent).toBe(220_000);
    expect(k.einstandCent).toBe(220_000);
    expect(k.kursgewinnCent).toBe(0);
    expect(k.kursgewinnAnteil).toBe(0);
    expect(k.einstiegKurs).toBeCloseTo(110, 10);
    expect(k.investiertCent).toBe(220_000);
  });

  it("trifft IZF und TWR der Handrechnung", () => {
    const k = positionKennzahlen(ISIN, kaeufe, kurse, "2026-01-01")!;
    expect(k.izfPa).not.toBeNull();
    expect(Math.abs(k.izfPa!)).toBeLessThan(1e-9);
    expect(k.twr).toBeCloseTo(0.1, 10);
  });

  it("zählt nur Buchungen dieser ISIN", () => {
    const fremd = b({ datum: "2025-03-01", isin: ANDERE, betragCent: 999_900, gebuehrCent: 500 });
    const ohne = positionKennzahlen(ISIN, kaeufe, kurse, "2026-01-01")!;
    const mit = positionKennzahlen(ISIN, [...kaeufe, fremd], kurse, "2026-01-01")!;
    expect(mit).toEqual(ohne);
    expect(mit.buchungen.every((x) => x.isin === ISIN)).toBe(true);
  });

  it("gibt null für eine ISIN ohne Buchungen im Depot", () => {
    expect(positionKennzahlen(ANDERE, kaeufe, kurse, "2026-01-01")).toBeNull();
  });

  it("summiert Gebühren, Ausschüttungen nach Steuer und realisierten Gewinn", () => {
    const buchungen = [
      b({ datum: "2025-01-01", betragCent: 100_000, gebuehrCent: 100 }),
      b({ datum: "2025-03-01", art: "ausschuettung", stueckMikro: 0, kurs: 0, betragCent: 1_000, steuerCent: 150 }),
      // Hälfte verkauft zu 120 €: Erlös 600 €, Gebühr 1 €, abgehender Einstand (1.000 + 1) / 2 = 500,50 €.
      b({ datum: "2025-06-01", art: "verkauf", stueckMikro: 5_000_000, kurs: 120, betragCent: 60_000, gebuehrCent: 100, steuerCent: 2_000 }),
    ];
    const k = positionKennzahlen(ISIN, buchungen, { [ISIN]: [["2025-06-01", 120]] }, "2025-06-01")!;
    expect(k.gebuehrenCent).toBe(200);
    expect(k.ausschuettungenCent).toBe(850);
    expect(k.realisiertCent).toBe(60_000 - 100 - 50_050);
    expect(k.steuernCent).toBe(2_150);
    expect(k.stueckMikro).toBe(5_000_000);
    expect(k.einstandCent).toBe(50_050);
    expect(k.wertCent).toBe(60_000);
    expect(k.kursgewinnCent).toBe(60_000 - 50_050);
    expect(k.kursgewinnAnteil).toBeCloseTo((60_000 - 50_050) / 50_050, 12);
    expect(k.einstiegKurs).toBeCloseTo(100.1, 10);
    expect(k.investiertCent).toBe(100_100);
  });

  it("führt den Einstand im Verlauf mit und senkt ihn beim Verkauf anteilig", () => {
    const buchungen = [
      b({ datum: "2025-01-01", betragCent: 100_000 }),
      b({ datum: "2025-01-03", art: "verkauf", stueckMikro: 4_000_000, kurs: 100, betragCent: 40_000 }),
    ];
    const k = positionKennzahlen(ISIN, buchungen, { [ISIN]: [["2025-01-01", 100]] }, "2025-01-04")!;
    expect(k.verlauf.map((p) => [p.datum, p.wertCent, p.einstandCent])).toEqual([
      ["2025-01-01", 100_000, 100_000],
      ["2025-01-02", 100_000, 100_000],
      ["2025-01-03", 60_000, 60_000],
      ["2025-01-04", 60_000, 60_000],
    ]);
  });

  it("rechnet eine verkaufte Position bis zum Verkaufstag: IZF und TWR aus dem Erlös", () => {
    // 10 Stück zu 100 €, ein Jahr später alles zu 110 € verkauft: IZF 10 %, TWR 10 %.
    const buchungen = [
      b({ datum: "2025-01-01", betragCent: 100_000 }),
      b({ datum: "2026-01-01", art: "verkauf", stueckMikro: 10_000_000, kurs: 110, betragCent: 110_000 }),
    ];
    const k = positionKennzahlen(ISIN, buchungen, { [ISIN]: [["2025-01-01", 100], ["2026-01-01", 110]] }, "2026-06-30")!;
    expect(k.offen).toBe(false);
    expect(k.wertCent).toBe(0);
    expect(k.realisiertCent).toBe(10_000);
    expect(k.izfPa).toBeCloseTo(0.1, 8);
    expect(k.twr).toBeCloseTo(0.1, 10);
    expect(k.bis).toBe("2026-01-01");
  });

  it("zählt eine Ausschüttung nach dem Vollverkauf in IZF und TWR mit", () => {
    // Wie oben, dazu 50 € Ausschüttung am 20.01.2026, also nach dem Verkauf gezahlt.
    // TWR: die Ausschüttung zählt am Verkaufstag, (1.100 + 50) / 1.000 − 1 = 15 %.
    // IZF: Zahlungen +1.000 € (01.01.2025), −1.100 € (01.01.2026), −50 € (20.01.2026), knapp unter 15 %, weil die 50 € erst 19 Tage nach dem Verkauf kommen
    // (1.000 = 1.100 / 1,1496 + 50 / 1,1496^(384/365)).
    const buchungen = [
      b({ datum: "2025-01-01", betragCent: 100_000 }),
      b({ datum: "2026-01-01", art: "verkauf", stueckMikro: 10_000_000, kurs: 110, betragCent: 110_000 }),
      b({ datum: "2026-01-20", art: "ausschuettung", stueckMikro: 0, kurs: 0, betragCent: 5_000 }),
    ];
    const k = positionKennzahlen(ISIN, buchungen, { [ISIN]: [["2025-01-01", 100], ["2026-01-01", 110]] }, "2026-06-30")!;
    expect(k.ausschuettungenCent).toBe(5_000);
    expect(k.twr).toBeCloseTo(0.15, 10);
    expect(k.izfPa).toBeCloseTo(0.1496, 4);
    expect(k.bis).toBe("2026-01-20");
  });

  it("zählt eine Ausschüttung netto nach Steuer, auch im TWR", () => {
    // Wie oben, aber von 50 € Ausschüttung gehen 10 € Steuer ab: TWR (1.100 + 40) / 1.000 − 1 = 14 %.
    const buchungen = [
      b({ datum: "2025-01-01", betragCent: 100_000 }),
      b({ datum: "2026-01-01", art: "verkauf", stueckMikro: 10_000_000, kurs: 110, betragCent: 110_000 }),
      b({ datum: "2026-01-20", art: "ausschuettung", stueckMikro: 0, kurs: 0, betragCent: 5_000, steuerCent: 1_000 }),
    ];
    const k = positionKennzahlen(ISIN, buchungen, { [ISIN]: [["2025-01-01", 100], ["2026-01-01", 110]] }, "2026-06-30")!;
    expect(k.ausschuettungenCent).toBe(4_000);
    expect(k.steuernCent).toBe(1_000);
    expect(k.twr).toBeCloseTo(0.14, 10);
  });

  it("zählt eine Ausschüttung in einer Bestandslücke im TWR am Verkaufstag", () => {
    // Kauf 1.000 €, Verkauf 06.2025 zu 1.100 €, Ausschüttung 50 € in der Lücke, Wiederkauf 09.2025 zu 110 €,
    // Kurs bleibt 110 €. TWR = 1.150 / 1.000 × 1 − 1 = 15 %.
    const buchungen = [
      b({ datum: "2025-01-01", betragCent: 100_000 }),
      b({ datum: "2025-06-01", art: "verkauf", stueckMikro: 10_000_000, kurs: 110, betragCent: 110_000 }),
      b({ datum: "2025-06-20", art: "ausschuettung", stueckMikro: 0, kurs: 0, betragCent: 5_000 }),
      b({ datum: "2025-09-01", kurs: 110, betragCent: 110_000 }),
    ];
    const k = positionKennzahlen(ISIN, buchungen, { [ISIN]: [["2025-01-01", 100], ["2025-06-01", 110]] }, "2026-01-01")!;
    expect(k.offen).toBe(true);
    expect(k.twr).toBeCloseTo(0.15, 10);
  });

  it("rechnet Kauf und Vollverkauf am selben Tag als Verlust der Spanne, nicht als −100 %", () => {
    // 10 Stück für 1.000 € gekauft und am selben Tag für 990 € verkauft: TWR −1 %, IZF ohne Lösung.
    const buchungen = [
      b({ datum: "2025-01-01", betragCent: 100_000 }),
      { ...b({ datum: "2025-01-01", art: "verkauf", stueckMikro: 10_000_000, kurs: 99, betragCent: 99_000 }), zeitpunkt: "2025-01-01T15:00:00.000Z" },
    ];
    const k = positionKennzahlen(ISIN, buchungen, { [ISIN]: [["2025-01-01", 100]] }, "2025-03-01")!;
    expect(k.realisiertCent).toBe(-1_000);
    expect(k.twr).toBeCloseTo(-0.01, 10);
    expect(k.izfPa).toBeNull();
  });

  it("listet die Buchungen neueste zuerst", () => {
    const k = positionKennzahlen(ISIN, kaeufe, kurse, "2026-01-01")!;
    expect(k.buchungen.map((x) => x.datum)).toEqual(["2025-07-02", "2025-01-01"]);
  });

  it("markiert Käufe und Verkäufe für das Diagramm", () => {
    const buchungen = [
      ...kaeufe,
      b({ datum: "2025-09-01", art: "ausschuettung", stueckMikro: 0, kurs: 0, betragCent: 500 }),
      b({ datum: "2025-10-01", art: "verkauf", stueckMikro: 1_000_000, kurs: 115, betragCent: 11_500 }),
    ];
    const k = positionKennzahlen(ISIN, buchungen, kurse, "2026-01-01")!;
    expect(k.marker).toEqual([
      { datum: "2025-01-01", art: "kauf" },
      { datum: "2025-07-02", art: "kauf" },
      { datum: "2025-10-01", art: "verkauf" },
    ]);
  });
});

describe("positionsfolge", () => {
  it("ordnet offene Positionen nach Wert absteigend, verkaufte danach nach letzter Buchung (wie depotRechnen)", () => {
    const folge = positionsfolge([
      { isin: "A", offen: true, wertCent: 100, letzteBuchung: "2025-01-01" },
      { isin: "B", offen: false, wertCent: 0, letzteBuchung: "2025-02-01" },
      { isin: "C", offen: true, wertCent: 300, letzteBuchung: "2025-01-01" },
      { isin: "D", offen: false, wertCent: 0, letzteBuchung: "2025-05-01" },
    ]);
    expect(folge).toEqual(["C", "A", "D", "B"]);
  });
});

describe("blaettern", () => {
  const folge = ["C", "A", "D"];

  it("zählt ab 1 und nennt beide Nachbarn in der Mitte", () => {
    expect(blaettern(folge, "A")).toEqual({ nummer: 2, anzahl: 3, vorher: "C", nachher: "D" });
  });

  it("hat am Anfang keinen Vorgänger und am Ende keinen Nachfolger", () => {
    expect(blaettern(folge, "C")).toEqual({ nummer: 1, anzahl: 3, vorher: null, nachher: "A" });
    expect(blaettern(folge, "D")).toEqual({ nummer: 3, anzahl: 3, vorher: "A", nachher: null });
  });

  it("gibt null für eine ISIN außerhalb der Folge", () => {
    expect(blaettern(folge, "X")).toBeNull();
  });
});

describe("isinAusAdresse", () => {
  it("nimmt eine ISIN auch klein geschrieben an", () => {
    expect(isinAusAdresse("xx00000wlda1")).toBe("XX00000WLDA1");
  });

  it("lehnt alles ab, was keine ISIN sein kann", () => {
    for (const w of ["", "IE00B4L5Y98", "XX00000WLDA13", "..%2F..%2Fetc", "IE00B4L5Y98X", "1E00B4L5Y983", "XXXX00000WLDA1"]) expect(isinAusAdresse(w)).toBeNull();
  });
});

describe("positionImZeitraum", () => {
  // Wie oben: 10 Stück zu 100 €, ab 01.07.2025 Kurs 120 €, am 02.07.2025 10 Stück zu 120 € dazu, am 01.01.2026 110 €.
  const kaeufe = [
    b({ datum: "2025-01-01", kurs: 100, betragCent: 100_000 }),
    b({ datum: "2025-07-02", kurs: 120, betragCent: 120_000 }),
  ];
  const kurse = { [ISIN]: [["2025-01-01", 100], ["2025-07-01", 120], ["2026-01-01", 110]] as [string, number][] };
  const k = positionKennzahlen(ISIN, kaeufe, kurse, "2026-01-01")!;

  it("rechnet Gewinn und TWR ab dem Tag vor dem Beginn", () => {
    // Vortag 01.07.2025: Wert 1.200 €; Kauf 1.200 €; Ende 2.200 € → Gewinn −200 €. TWR 110/120 − 1.
    const z = positionImZeitraum(k, "2025-07-02")!;
    expect(z.gewinnCent).toBe(-20_000);
    expect(z.twr).toBeCloseTo(110 / 120 - 1, 12);
    expect(k.index.find((x) => x.datum === "2025-07-01")?.index).toBeCloseTo(1.2, 12);
  });

  it("misst ab dem Vortag, auch wenn sich der Kurs am ersten Tag des Zeitraums bewegt", () => {
    // Vortag 31.12.2025: Kurs 120 €; am 01.01.2026 fällt er auf 110 €. 20 Stück: −200 €.
    const z = positionImZeitraum(k, "2026-01-01")!;
    expect(z.twr).toBeCloseTo(110 / 120 - 1, 12);
    expect(z.gewinnCent).toBe(-20_000);
  });

  it("ist über die ganze Haltedauer gleich den Kennzahlen seit Kauf", () => {
    const z = positionImZeitraum(k, k.von)!;
    expect(z.twr).toBeCloseTo(k.twr!, 12);
    expect(z.gewinnCent).toBe(k.wertCent - k.investiertCent);
  });

  it("zeigt nach dem Verkauf nur die Ausschüttung als Gewinn und keine zeitgewichtete Rendite", () => {
    const mitNachzahlung = positionKennzahlen(
      ISIN,
      [
        b({ datum: "2025-01-01", kurs: 100 }),
        b({ datum: "2025-10-01", art: "verkauf", kurs: 110, betragCent: 110_000 }),
        b({ datum: "2025-11-20", art: "ausschuettung", stueckMikro: 0, kurs: 0, betragCent: 5_000 }),
      ],
      kurse,
      "2026-01-01",
    )!;
    const z = positionImZeitraum(mitNachzahlung, "2025-11-08")!;
    expect(z.gewinnCent).toBe(5_000);
    expect(z.twr).toBeNull();
    // Beginnt der Zeitraum am Verkaufstag, lag am Vortag noch Bestand: TWR aus 1.200 € → Erlös 1.100 € plus
    // Ausschüttung (sie zählt am Tag, an dem der Bestand endete).
    expect(positionImZeitraum(mitNachzahlung, "2025-10-01")!.twr).toBeCloseTo(115_000 / 120_000 - 1, 12);
  });

  it("ist null, wenn die Position im Zeitraum nicht mehr im Depot lag", () => {
    const verkauft = positionKennzahlen(
      ISIN,
      [b({ datum: "2025-01-01", kurs: 100 }), b({ datum: "2025-06-02", art: "verkauf", kurs: 120, betragCent: 120_000 })],
      kurse,
      "2026-01-01",
    )!;
    expect(verkauft.bis).toBe("2025-06-02");
    expect(positionImZeitraum(verkauft, "2025-12-02")).toBeNull();
    expect(positionImZeitraum(verkauft, "2025-06-02")).not.toBeNull();
  });
});
