import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { exportLesen, type Buchung } from "../import/parser";
import { BestandFehler, positionenRechnen } from "./positionen";
import { monatSpaeter, sparplaeneErkennen } from "./sparplaene";

const wurzel = path.join(__dirname, "../../..");
const beispiel = exportLesen(readFileSync(path.join(wurzel, "tests/daten/export-beispiel.csv"), "utf8"));

function kauf(teil: Partial<Buchung>): Buchung {
  return {
    transaktionId: Math.random().toString(36),
    zeitpunkt: `${teil.datum ?? "2026-01-01"}T08:00:00.000Z`,
    datum: "2026-01-01",
    art: "kauf",
    isin: "IE0000000001",
    name: "Test-ETF",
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

describe("positionenRechnen", () => {
  const positionen = positionenRechnen(beispiel.buchungen);
  const na = positionen.find((p) => p.isin === "IE00BEISPIE2")!;
  const world = positionen.find((p) => p.isin === "XX00000WLDA1")!;

  it("summiert Stück und Einstand inklusive Kaufgebühr", () => {
    expect(na.stueckMikro).toBe(400_000 + 2_000_000 + 375_000);
    expect(na.einstandCent).toBe(6000 + 31000 + 100 + 6000);
    expect(na.offen).toBe(true);
  });

  it("schließt eine voll verkaufte Position und rechnet den Gewinn vor Steuer", () => {
    // Einstand 150,00 + 1,00 Gebühr; Erlös 180,00 − 1,00 Gebühr → 28,00 €.
    expect(world).toMatchObject({ stueckMikro: 0, einstandCent: 0, realisiertCent: 2800, steuerCent: 725, offen: false });
  });

  it("nimmt bei einem Teilverkauf den anteiligen Einstand heraus", () => {
    const [p] = positionenRechnen([
      kauf({ datum: "2026-01-01", stueckMikro: 4_000_000, betragCent: 40_000 }),
      kauf({ datum: "2026-02-01", art: "verkauf", stueckMikro: 1_000_000, betragCent: 12_000 }),
    ]);
    expect(p.stueckMikro).toBe(3_000_000);
    expect(p.einstandCent).toBe(30_000);
    expect(p.realisiertCent).toBe(2_000);
  });

  it("bricht bei einem Verkauf ohne Kauf ab und nennt ISIN und Datum", () => {
    expect(() => positionenRechnen([kauf({ art: "verkauf", datum: "2026-03-04" })])).toThrow(BestandFehler);
    expect(() => positionenRechnen([kauf({ art: "verkauf", datum: "2026-03-04" })])).toThrow(/IE0000000001.*2026-03-04/);
  });

  it("bricht ab, wenn mehr verkauft wird als gehalten", () => {
    expect(() =>
      positionenRechnen([kauf({}), kauf({ datum: "2026-02-01", art: "verkauf", stueckMikro: 2_000_000 })]),
    ).toThrow(/mehr Stück/);
  });
});

describe("sparplaeneErkennen", () => {
  it("nimmt die letzte Ausführung als Rate und rechnet die nächste", () => {
    const [plan] = sparplaeneErkennen(beispiel.buchungen, "2026-02-20");
    expect(plan).toMatchObject({
      isin: "IE00BEISPIE2",
      rateCent: 6000,
      letzteAusfuehrung: "2026-02-02",
      naechsteAusfuehrung: "2026-03-02",
      inTagen: 10,
      aktiv: true,
    });
  });

  it("zählt normale Käufe nicht als Sparplan", () => {
    expect(sparplaeneErkennen(beispiel.buchungen, "2026-02-20")).toHaveLength(1);
  });

  it("meldet einen Sparplan als beendet, wenn die fällige Ausführung mehr als 7 Tage ausbleibt", () => {
    // Letzte Ausführung 02.02., fällig 02.03., Kulanz bis 09.03.
    expect(sparplaeneErkennen(beispiel.buchungen, "2026-03-09")[0].aktiv).toBe(true);
    expect(sparplaeneErkennen(beispiel.buchungen, "2026-03-10")[0].aktiv).toBe(false);
  });

  it("rechnet den nächsten Termin vom Plantag, nicht vom Montag nach dem Wochenende", () => {
    const plan = (...tage: string[]) => sparplaeneErkennen(tage.map((datum) => kauf({ datum, sparplan: true })), tage.at(-1)!)[0].naechsteAusfuehrung;
    // Plan zum 2.: Der 02.05.2026 ist ein Samstag, ausgeführt wurde am Montag, dem 04.05.
    expect(plan("2026-03-02", "2026-04-02", "2026-05-04")).toBe("2026-06-02");
    expect(plan("2026-05-04")).toBe("2026-06-04");
    // Ein neuer Plantag mehr als vier Tage daneben ist keine Verschiebung.
    expect(plan("2026-04-02", "2026-05-15")).toBe("2026-06-15");
  });

  it("schneidet den Folgemonat am Monatsende ab", () => {
    expect(monatSpaeter("2026-01-31")).toBe("2026-02-28");
    expect(monatSpaeter("2028-01-31")).toBe("2028-02-29");
    expect(monatSpaeter("2026-12-15")).toBe("2027-01-15");
  });
});
