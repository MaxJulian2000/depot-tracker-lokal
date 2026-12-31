import { describe, expect, it } from "vitest";

import type { Buchung } from "../import/parser";
import { verlaufRechnen, type Verlaufspunkt } from "../bestand/verlauf";
import { drawdownRechnen } from "./drawdown";
import { izfRechnen, zeitraumRechnen } from "./izf";
import { monatsrasterRechnen } from "./monate";
import { schattendepotRechnen } from "./schatten";
import { twrIndex, zahlungenRechnen } from "./zahlungen";
import { renditeansichtRechnen } from "./ansicht";

function b(teil: Partial<Buchung> & Pick<Buchung, "datum">): Buchung {
  return {
    transaktionId: `${teil.datum}-${teil.isin ?? "A"}-${teil.art ?? "kauf"}-${teil.betragCent ?? 0}`,
    zeitpunkt: `${teil.datum}T09:00:00.000Z`,
    art: "kauf",
    isin: "IE0000000001",
    name: "Test",
    stueckMikro: 1_000_000,
    kurs: 100,
    betragCent: 10_000,
    gebuehrCent: 0,
    steuerCent: 0,
    sparplan: false,
    klasse: "fonds",
    ...teil,
  };
}

const p = (datum: string, wertCent: number): Verlaufspunkt => ({ datum, wertCent, eingezahltCent: 0 });

describe("zahlungenRechnen", () => {
  it("zählt Kauf mit Gebühr hinein, Verkauf und Ausschüttung nach Gebühr und Steuer hinaus", () => {
    const z = zahlungenRechnen([
      b({ datum: "2026-01-01", betragCent: 10_000, gebuehrCent: 100 }),
      b({ datum: "2026-02-01", art: "verkauf", betragCent: 5_000, gebuehrCent: 100, steuerCent: 200 }),
      b({ datum: "2026-03-01", art: "ausschuettung", stueckMikro: 0, betragCent: 300, steuerCent: 50 }),
    ]);
    expect(z).toEqual([
      { datum: "2026-01-01", cent: 10_100 },
      { datum: "2026-02-01", cent: -4_700 },
      { datum: "2026-03-01", cent: -250 },
    ]);
  });

  it("fasst Buchungen eines Tages zusammen", () => {
    const z = zahlungenRechnen([
      b({ datum: "2026-01-01", betragCent: 1_000 }),
      b({ datum: "2026-01-01", isin: "IE0000000002", betragCent: 2_000 }),
    ]);
    expect(z).toEqual([{ datum: "2026-01-01", cent: 3_000 }]);
  });
});

describe("twrIndex", () => {
  it("ist unabhängig von der Höhe der Einzahlungen", () => {
    const klein = twrIndex(
      [p("2026-01-01", 100), p("2026-01-02", 110), p("2026-01-03", 1110), p("2026-01-04", 1221)],
      [{ datum: "2026-01-01", cent: 100 }, { datum: "2026-01-03", cent: 1000 }],
    );
    expect(klein.map((x) => x.index)).toEqual([1, 1.1, 1.1, expect.closeTo(1.21, 10)]);
  });

  it("wertet einen Verkauf am Tagesende nicht als Verlust", () => {
    const i = twrIndex(
      [p("2026-01-01", 1000), p("2026-01-02", 500)],
      [{ datum: "2026-01-01", cent: 1000 }, { datum: "2026-01-02", cent: -500 }],
    );
    expect(i.at(-1)!.index).toBeCloseTo(1, 12);
  });

  it("kippt nicht, wenn ein großer Kauf auf ein fast leeres Depot trifft", () => {
    // Vortag 100 Cent, Kauf 10 000 Cent, Tageswert 9 900 (Gebühr und Kursabweichung).
    const i = twrIndex(
      [p("2026-01-01", 100), p("2026-01-02", 9_900)],
      [{ datum: "2026-01-01", cent: 100 }, { datum: "2026-01-02", cent: 10_000 }],
    );
    expect(i.at(-1)!.index).toBeCloseTo(9_900 / 10_100, 12);
  });

  it("bleibt stehen, solange das Depot leer ist", () => {
    const i = twrIndex(
      [p("2026-01-01", 1000), p("2026-01-02", 0), p("2026-01-03", 0), p("2026-01-04", 1100)],
      [
        { datum: "2026-01-01", cent: 1000 },
        { datum: "2026-01-02", cent: -1000 },
        { datum: "2026-01-04", cent: 1000 },
      ],
    );
    expect(i.map((x) => x.index)).toEqual([1, 1, 1, expect.closeTo(1.1, 12)]);
  });
});

describe("izfRechnen", () => {
  it("ergibt 10 % für 1000 auf 1100 nach 365 Tagen", () => {
    expect(izfRechnen([{ datum: "2025-01-01", cent: 100_000 }], 110_000, "2026-01-01")).toBeCloseTo(0.1, 6);
  });

  it("trifft eine Handrechnung mit zwei Einzahlungen", () => {
    // 1000 am Anfang, 1000 nach einem halben Jahr (182,5 Tage gerundet auf 182), Ende nach 365 Tagen.
    // Lösung von 1000·(1+r) + 1000·(1+r)^(183/365) = 2200, gerechnet mit Bisektion außerhalb.
    const r = izfRechnen(
      [
        { datum: "2025-01-01", cent: 100_000 },
        { datum: "2025-07-02", cent: 100_000 },
      ],
      220_000,
      "2026-01-01",
    )!;
    expect(100_000 * (1 + r) + 100_000 * (1 + r) ** (183 / 365)).toBeCloseTo(220_000, 2);
    expect(r).toBeGreaterThan(0.12);
    expect(r).toBeLessThan(0.14);
  });

  it("gibt null ohne Lösung", () => {
    expect(izfRechnen([{ datum: "2025-01-01", cent: 100_000 }], 0, "2026-01-01")).toBeNull();
    expect(izfRechnen([], 1000, "2026-01-01")).toBeNull();
  });

  it("verträgt einen Totalverlust nahe -100 %", () => {
    const r = izfRechnen([{ datum: "2025-01-01", cent: 100_000 }], 1, "2026-01-01");
    expect(r).not.toBeNull();
    expect(r!).toBeLessThan(-0.99);
  });
});

describe("zeitraumRechnen", () => {
  const verlauf = [p("2026-01-01", 1000), p("2026-01-02", 1100), p("2026-01-03", 2100), p("2026-01-04", 2310)];
  const zahlungen = [
    { datum: "2026-01-01", cent: 1000 },
    { datum: "2026-01-03", cent: 1000 },
  ];

  it("nimmt den Wert am Vortag des Beginns als Einzahlung", () => {
    const z = zeitraumRechnen(verlauf, zahlungen, "2026-01-03", "2026-01-04");
    expect(z.zahlungen).toEqual([
      { datum: "2026-01-02", cent: 1100 },
      { datum: "2026-01-03", cent: 1000 },
    ]);
    expect(z.endwertCent).toBe(2310);
    expect(z.twr).toBeCloseTo(0.1, 12);
  });

  it("beginnt beim ersten Tag, wenn der Zeitraum davor anfängt", () => {
    const z = zeitraumRechnen(verlauf, zahlungen, "2025-01-01", "2026-01-04");
    expect(z.zahlungen).toEqual(zahlungen);
    expect(z.twr).toBeCloseTo(0.21, 12);
    expect(z.tage).toBe(3);
  });

  it("zieht die Gebühr des ersten Kaufs von der Max-TWR ab", () => {
    const mitGebuehr = [p("2026-01-01", 990), p("2026-01-02", 990)];
    const z = zeitraumRechnen(mitGebuehr, [{ datum: "2026-01-01", cent: 1000 }], "2025-01-01", "2026-01-02");
    expect(z.twr).toBeCloseTo(-0.01, 12);
  });

  it("rechnet unter einem Jahr die Rendite im Zeitraum, nicht hochgerechnet", () => {
    const z = zeitraumRechnen(verlauf, zahlungen, "2025-01-01", "2026-01-04");
    expect(z.izfZeitraum).not.toBeNull();
    expect((1 + z.izfPa!) ** (z.tage / 365) - 1).toBeCloseTo(z.izfZeitraum!, 10);
  });
});

describe("schattendepotRechnen", () => {
  it("ist gleich dem Depot, wenn das Depot nur den Vergleichs-ETF zu dessen Kursen kauft", () => {
    const kurse: [string, number][] = [
      ["2026-01-01", 100],
      ["2026-01-02", 104.37],
      ["2026-01-05", 99.12],
      ["2026-01-08", 111.111],
    ];
    const buchungen = [
      b({ datum: "2026-01-01", kurs: 100, stueckMikro: 1_500_000, betragCent: 15_000 }),
      b({ datum: "2026-01-02", kurs: 104.37, stueckMikro: 958_129, betragCent: 10_000 }),
      b({ datum: "2026-01-05", kurs: 99.12, stueckMikro: 504_439, betragCent: 5_000 }),
    ];
    const verlauf = verlaufRechnen(buchungen, { IE0000000001: kurse }, "2026-01-09");
    const schatten = schattendepotRechnen(zahlungenRechnen(buchungen), kurse, "2026-01-09");
    expect(schatten.punkte.map((x) => x.datum)).toEqual(verlauf.map((x) => x.datum));
    for (let i = 0; i < verlauf.length; i++) {
      expect(Math.abs(schatten.punkte[i].wertCent - verlauf[i].wertCent)).toBeLessThanOrEqual(3);
    }
    expect(schatten.fehlbetragCent).toBe(0);
  });

  it("verkauft bei einem zu großen Abfluss alles und meldet den Rest", () => {
    const s = schattendepotRechnen(
      [
        { datum: "2026-01-01", cent: 10_000 },
        { datum: "2026-01-02", cent: -15_000 },
      ],
      [["2026-01-01", 100]],
      "2026-01-03",
    );
    expect(s.punkte.map((x) => x.wertCent)).toEqual([10_000, 0, 0]);
    expect(s.fehlbetragCent).toBe(5_000);
    expect(s.zahlungen).toEqual([
      { datum: "2026-01-01", cent: 10_000 },
      { datum: "2026-01-02", cent: -10_000 },
    ]);
  });

  it("nimmt am Wochenende den letzten Kurs davor", () => {
    const s = schattendepotRechnen(
      [{ datum: "2026-01-02", cent: 10_000 }],
      [["2026-01-02", 100], ["2026-01-05", 110]],
      "2026-01-05",
    );
    expect(s.punkte.map((x) => x.wertCent)).toEqual([10_000, 10_000, 10_000, 11_000]);
  });

  it("gibt ohne Kursreihe nichts zurück", () => {
    expect(schattendepotRechnen([{ datum: "2026-01-01", cent: 1 }], [], "2026-01-02").punkte).toEqual([]);
  });
});

describe("drawdownRechnen", () => {
  it("findet den größten Rückgang mit Hoch und Tief und den aktuellen Abstand", () => {
    const d = drawdownRechnen([
      { datum: "2026-01-01", index: 1 },
      { datum: "2026-01-02", index: 1.2 },
      { datum: "2026-01-03", index: 0.9 },
      { datum: "2026-01-04", index: 1.3 },
      { datum: "2026-01-05", index: 1.17 },
    ]);
    expect(d.maximal).toBeCloseTo(-0.25, 12);
    expect(d.hoch).toBe("2026-01-02");
    expect(d.tief).toBe("2026-01-03");
    expect(d.aktuell).toBeCloseTo(-0.1, 12);
    expect(d.reihe.map((x) => x.abstand)).toEqual([0, 0, expect.closeTo(-0.25, 12), 0, expect.closeTo(-0.1, 12)]);
  });

  it("meldet null ohne Rückgang", () => {
    const d = drawdownRechnen([
      { datum: "2026-01-01", index: 1 },
      { datum: "2026-01-02", index: 1.1 },
    ]);
    expect(d.maximal).toBe(0);
    expect(d.tief).toBeNull();
  });
});

describe("monatsrasterRechnen", () => {
  it("rechnet Monatsrenditen, verkettet das Jahr und kennzeichnet Teilmonate", () => {
    const r = monatsrasterRechnen([
      { datum: "2025-11-15", index: 1 },
      { datum: "2025-11-30", index: 1.1 },
      { datum: "2025-12-31", index: 0.99 },
      { datum: "2026-01-31", index: 1.089 },
      { datum: "2026-02-10", index: 1.1979 },
    ]);
    expect(r).toHaveLength(2);
    expect(r[0].jahr).toBe(2025);
    expect(r[0].monate[10]).toEqual({ rendite: expect.closeTo(0.1, 12), teil: true });
    expect(r[0].monate[11]).toEqual({ rendite: expect.closeTo(-0.1, 12), teil: false });
    expect(r[0].monate[0]).toBeNull();
    expect(r[0].jahrRendite).toBeCloseTo(-0.01, 12);
    expect(r[1].monate[0]).toEqual({ rendite: expect.closeTo(0.1, 12), teil: false });
    expect(r[1].monate[1]).toEqual({ rendite: expect.closeTo(0.1, 12), teil: true });
    expect(r[1].jahrRendite).toBeCloseTo(0.21, 12);
  });
});

const LISTE = [{ name: "Welt", isin: "XX00000WLDA1" }, { name: "Ohne Kurse", isin: "XX00000WLDB1" }];

describe("renditeansichtRechnen", () => {
  it("legt Depot, Eingezahlt und Vergleich auf dieselben Tage und rechnet den Abstand", () => {
    const kurse: [string, number][] = [["2026-01-01", 100], ["2026-01-03", 110]];
    const buchungen = [b({ datum: "2026-01-01", isin: "XX00000WLDA1", stueckMikro: 1_000_000, betragCent: 10_000 })];
    const verlauf = verlaufRechnen(buchungen, { XX00000WLDA1: kurse }, "2026-01-04");
    const a = renditeansichtRechnen(verlauf, zahlungenRechnen(buchungen), { XX00000WLDA1: { punkte: kurse } }, "2026-01-04", [], "Max", LISTE);
    const max = a.zeitraum;
    expect(max.spanne).toEqual({ name: "Max", von: "2026-01-01", bis: "2026-01-04", gekuerzt: false });
    expect(max.tage).toEqual(["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"]);
    expect(max.depot).toEqual([10_000, 10_000, 11_000, 11_000]);
    expect(max.eingezahlt).toEqual([10_000, 10_000, 10_000, 10_000]);
    const world = max.vergleiche.find((v) => v.name === "Welt")!;
    expect(world.punkte).toEqual(max.depot);
    expect(world.abstandCent).toBe(0);
    expect(world.twr).toBeCloseTo(0.1, 10);
    expect(world.abstandPunkte).toBeCloseTo(0, 10);
    const allworld = max.vergleiche.find((v) => v.name === "Ohne Kurse")!;
    expect(allworld.fehler).toBe("keine Kursreihe");
    // Jünger als ein Jahr: der Zeitraum beginnt am ersten Tag und gilt als gekürzt.
    const jahr = renditeansichtRechnen(verlauf, zahlungenRechnen(buchungen), { XX00000WLDA1: { punkte: kurse } }, "2026-01-04", [], "1J").zeitraum;
    expect(jahr.spanne).toMatchObject({ von: "2026-01-01", gekuerzt: true });
    expect(jahr.tage).toEqual(max.tage);
    expect(jahr.werte!.twr).toBeCloseTo(max.werte!.twr, 12);
    expect(max.hochgerechnet).toBe(false);
  });
});

describe("renditeansichtRechnen im Zeitraum", () => {
  it("rechnet nur den gewählten Zeitraum, ab dem Tag vor dessen Beginn", () => {
    const kurse: [string, number][] = [["2026-01-01", 100], ["2026-01-03", 110], ["2026-02-10", 121]];
    const buchungen = [b({ datum: "2026-01-01", isin: "XX00000WLDA1", stueckMikro: 1_000_000, betragCent: 10_000 })];
    const verlauf = verlaufRechnen(buchungen, { XX00000WLDA1: kurse }, "2026-02-15");
    const z = renditeansichtRechnen(verlauf, zahlungenRechnen(buchungen), { XX00000WLDA1: { punkte: kurse } }, "2026-02-15", [], "1M").zeitraum;
    expect(z.spanne).toEqual({ name: "1M", von: "2026-01-16", bis: "2026-02-15", gekuerzt: false });
    expect(z.tage[0]).toBe("2026-01-15");
    expect(z.werte!.twr).toBeCloseTo(0.1, 12);
    expect(z.werte!.gewinnCent).toBe(1_100);
  });
});

describe("Monatsraster mit leerem Depot", () => {
  it("lässt Monate ohne Geld im Depot leer und verkettet den Vergleich nur über investierte Tage", () => {
    const kurse: [string, number][] = [["2026-01-01", 100], ["2026-02-15", 200], ["2026-03-31", 220]];
    const buchungen = [
      b({ datum: "2026-01-01", isin: "XX00000WLDA1", stueckMikro: 1_000_000, betragCent: 10_000 }),
      b({ datum: "2026-01-31", isin: "XX00000WLDA1", art: "verkauf", stueckMikro: 1_000_000, betragCent: 10_000 }),
      b({ datum: "2026-03-01", isin: "XX00000WLDA1", stueckMikro: 1_000_000, betragCent: 20_000, kurs: 200 }),
    ];
    const verlauf = verlaufRechnen(buchungen, { XX00000WLDA1: kurse }, "2026-03-31");
    const a = renditeansichtRechnen(verlauf, zahlungenRechnen(buchungen), { XX00000WLDA1: { punkte: kurse } }, "2026-03-31", [], "Max", [{ name: "Welt", isin: "XX00000WLDA1" }]);
    expect(a.monate[0].monate[1]).toBeNull();
    expect(a.monate[0].monate[2]!.rendite).toBeCloseTo(0.1, 10);
    // Vergleich: Januar 0 %, Februar ohne Geld, März +10 % → Jahr +10 %, nicht +120 %.
    expect(a.vergleichJahre.XX00000WLDA1[2026]).toBeCloseTo(0.1, 10);
  });
});

describe("lange Laufzeiten", () => {
  it.each([["2023-01-01", 3], ["2016-01-01", 10], ["1986-01-01", 40]])("findet den Zinsfuß seit %s", (von, jahre) => {
    const tage = (Date.parse("2026-01-01") - Date.parse(von)) / 86_400_000;
    expect(jahre).toBe(Math.round(tage / 365.25));
    const endwert = 100_000 * 1.07 ** (tage / 365);
    expect(izfRechnen([{ datum: von, cent: 100_000 }], endwert, "2026-01-01")).toBeCloseTo(0.07, 9);
    expect(izfRechnen([{ datum: von, cent: 100_000 }], 1_000, "2026-01-01")).toBeCloseTo(0.01 ** (365 / tage) - 1, 9);
  });
});
