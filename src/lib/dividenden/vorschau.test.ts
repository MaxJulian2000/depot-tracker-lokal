import { describe, expect, it } from "vitest";

import type { Buchung } from "../import/parser";
import { dividendenVorschau } from "./vorschau";

// Erfundene ISINs, Stücke und Beträge.
const A = "IE0000000001";
const B = "IE0000000002";
let n = 0;
const b = (teil: Partial<Buchung> & Pick<Buchung, "datum">): Buchung => ({
  transaktionId: `t-${++n}`,
  zeitpunkt: `${teil.datum}T09:00:00.000Z`,
  art: "kauf",
  isin: A,
  name: "Erfunden Dist",
  klasse: "fonds",
  stueckMikro: 10_000_000,
  kurs: 100,
  betragCent: 100_000,
  gebuehrCent: 0,
  steuerCent: 0,
  sparplan: false,
  ...teil,
});
const aus = (datum: string, cent: number, isin = A, steuer = 0) => b({ datum, isin, art: "ausschuettung", stueckMikro: 0, betragCent: cent, steuerCent: steuer });

describe("Dividendenkalender der nächsten 12 Monate", () => {
  it("zwölf volle Monate nach dem Stichtag, Zahlungen ein Jahr später, netto", () => {
    const v = dividendenVorschau([b({ datum: "2029-01-02" }), aus("2029-06-15", 1_000, A, 200), aus("2030-01-15", 900)], "2030-03-10");
    expect(v.monate.map((m) => m.monat)).toEqual(["2030-04", "2030-05", "2030-06", "2030-07", "2030-08", "2030-09", "2030-10", "2030-11", "2030-12", "2031-01", "2031-02", "2031-03"]);
    expect(v.monate[2].posten).toEqual([{ datum: "2030-06-15", isin: A, name: "Erfunden Dist", cent: 800 }]);
    expect(v.monate[9].summeCent).toBe(900);
    expect(v.summeCent).toBe(1_700);
  });

  it("rechnet auf die heutigen Stücke um", () => {
    // Am Zahltag 10 Stück, danach 10 dazugekauft: heute 20 → doppelter Betrag.
    const v = dividendenVorschau([b({ datum: "2029-01-02" }), aus("2029-06-15", 1_000), b({ datum: "2029-07-01" })], "2030-03-10");
    expect(v.summeCent).toBe(2_000);
  });

  it("verkaufte Positionen, Korrekturen und ältere Zahlungen fallen weg", () => {
    const v = dividendenVorschau(
      [
        b({ datum: "2028-01-02", isin: B }),
        aus("2028-06-15", 5_000, B),
        b({ datum: "2029-01-02" }),
        aus("2029-06-15", 1_000),
        aus("2029-07-15", -300),
        b({ datum: "2029-08-01", art: "verkauf" }),
      ],
      "2030-03-10",
    );
    expect(v.summeCent).toBe(0);
    expect(v.monate.every((m) => m.posten.length === 0)).toBe(true);
  });

  it("29. Februar wird zum 28.", () => {
    const w = dividendenVorschau([b({ datum: "2027-01-02" }), aus("2028-02-29", 100)], "2028-03-10");
    expect(w.monate.find((m) => m.monat === "2029-02")!.posten[0].datum).toBe("2029-02-28");
  });
});
