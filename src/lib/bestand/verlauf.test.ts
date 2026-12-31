import { describe, expect, it } from "vitest";

import type { Buchung } from "../import/parser";
import { kursstand, tageVon, verlaufRechnen } from "./verlauf";

function b(teil: Partial<Buchung> & Pick<Buchung, "datum">): Buchung {
  return {
    transaktionId: `${teil.datum}-${teil.isin ?? "A"}-${teil.art ?? "kauf"}`,
    zeitpunkt: `${teil.datum}T09:00:00.000Z`,
    art: "kauf",
    isin: "IE0000000001",
    name: "Test",
    stueckMikro: 2_000_000,
    kurs: 100,
    betragCent: 20_000,
    gebuehrCent: 100,
    steuerCent: 0,
    sparplan: false,
    klasse: "fonds",
    ...teil,
  };
}

describe("verlaufRechnen", () => {
  it("bewertet jeden Tag mit dem letzten Kurs bis zu diesem Tag", () => {
    const punkte = verlaufRechnen(
      [b({ datum: "2026-01-01" })],
      { IE0000000001: [["2026-01-01", 100], ["2026-01-03", 110]] },
      "2026-01-04",
    );
    expect(punkte).toEqual([
      { datum: "2026-01-01", wertCent: 20_000, eingezahltCent: 20_100 },
      { datum: "2026-01-02", wertCent: 20_000, eingezahltCent: 20_100 },
      { datum: "2026-01-03", wertCent: 22_000, eingezahltCent: 20_100 },
      { datum: "2026-01-04", wertCent: 22_000, eingezahltCent: 20_100 },
    ]);
  });

  it("senkt das Eingezahlte bei einem Verkauf um den Erlös nach Gebühr und Steuer", () => {
    const punkte = verlaufRechnen(
      [
        b({ datum: "2026-01-01" }),
        b({ datum: "2026-01-02", art: "verkauf", stueckMikro: 1_000_000, betragCent: 12_000, steuerCent: 500 }),
      ],
      { IE0000000001: [["2026-01-01", 100], ["2026-01-02", 120]] },
      "2026-01-02",
    );
    expect(punkte[1]).toEqual({ datum: "2026-01-02", wertCent: 12_000, eingezahltCent: 20_100 - (12_000 - 100 - 500) });
  });

  it("nimmt den Ausführungskurs, wenn die Kursreihe fehlt oder später beginnt", () => {
    const punkte = verlaufRechnen(
      [b({ datum: "2026-01-01", kurs: 95 }), b({ datum: "2026-01-01", isin: "IE0000000002", kurs: 50 })],
      { IE0000000001: [["2026-01-02", 105]] },
      "2026-01-02",
    );
    expect(punkte.map((p) => p.wertCent)).toEqual([2 * 95 * 100 + 2 * 50 * 100, 2 * 105 * 100 + 2 * 50 * 100]);
  });

  it("liefert ohne Buchungen eine leere Reihe", () => {
    expect(verlaufRechnen([], {}, "2026-01-01")).toEqual([]);
  });
});

describe("kursstand", () => {
  const buchungen = [b({ datum: "2026-01-01", kurs: 95 })];

  it("nimmt den letzten Punkt der Reihe", () => {
    expect(kursstand("IE0000000001", buchungen, { IE0000000001: [["2026-01-01", 100], ["2026-01-05", 101]] })).toEqual({
      isin: "IE0000000001",
      kurs: 101,
      datum: "2026-01-05",
      quelle: "reihe",
    });
  });

  it("fällt auf den letzten Ausführungskurs mit dessen Datum zurück", () => {
    expect(kursstand("IE0000000001", buchungen, {})).toEqual({
      isin: "IE0000000001",
      kurs: 95,
      datum: "2026-01-01",
      quelle: "buchung",
    });
  });
});

it("tageVon zählt über Monatsgrenzen", () => {
  expect(tageVon("2026-01-30", "2026-02-02")).toEqual(["2026-01-30", "2026-01-31", "2026-02-01", "2026-02-02"]);
});
