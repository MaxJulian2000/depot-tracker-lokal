import { describe, expect, it } from "vitest";

import type { Buchung } from "../import/parser";
import { verlaufRechnen, type Kurspunkt } from "../bestand/verlauf";
import { ZEITRAEUME, type Zeitraumname } from "../zeitraum/zeitraum";
import { renditeansichtRechnen } from "./ansicht";
import { zahlungenRechnen } from "./zahlungen";
import { einzelreihen, jahresbilanzRechnen, periodenRechnen } from "./zerlegung";

// Erfundene Buchungen und Kurse.
const A = "IE0000000AAA";
const B = "IE0000000BBB";
const C = "IE0000000CCC";

function b(teil: Partial<Buchung> & Pick<Buchung, "datum" | "isin">): Buchung {
  return {
    transaktionId: `${teil.datum}-${teil.isin}-${teil.art ?? "kauf"}`,
    zeitpunkt: `${teil.datum}T09:00:00.000Z`,
    art: "kauf",
    name: `ETF ${teil.isin.slice(-3)}`,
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

const buchungen: Buchung[] = [
  b({ datum: "2025-03-10", isin: A, kurs: 100, betragCent: 10_000, gebuehrCent: 100 }),
  b({ datum: "2026-02-01", isin: A, kurs: 110, betragCent: 11_000, name: "ETF AAA umbenannt" }),
  b({ datum: "2025-06-01", isin: B, kurs: 50, stueckMikro: 2_000_000, betragCent: 10_000 }),
  b({ datum: "2026-05-01", isin: B, art: "verkauf", kurs: 60, betragCent: 6_000, gebuehrCent: 100, steuerCent: 200 }),
  b({ datum: "2026-07-01", isin: B, art: "ausschuettung", kurs: 0, stueckMikro: 0, betragCent: 300, steuerCent: 50 }),
  // Geschlossen vor dem letzten Jahr.
  b({ datum: "2025-04-01", isin: C, kurs: 20, betragCent: 2_000 }),
  b({ datum: "2025-08-01", isin: C, art: "verkauf", kurs: 50, betragCent: 5_000 }),
];
const kurse: Record<string, Kurspunkt[]> = {
  [A]: [["2025-03-10", 100], ["2025-12-31", 105], ["2026-06-30", 120], ["2026-11-30", 118]],
  [B]: [["2025-06-01", 50], ["2025-12-31", 55], ["2026-06-30", 62], ["2026-11-30", 64]],
  [C]: [["2025-04-01", 20], ["2025-08-01", 50]],
};
const stichtag = "2026-12-04";
const verlauf = verlaufRechnen(buchungen, kurse, stichtag);
const zahlungen = zahlungenRechnen(buchungen);
const reihen = einzelreihen(buchungen, kurse, stichtag);
const ansicht = renditeansichtRechnen(verlauf, zahlungen, {}, stichtag, reihen);
const imZeitraum = (name: Zeitraumname) => renditeansichtRechnen(verlauf, zahlungen, {}, stichtag, reihen, name).zeitraum;

describe("Gewinnbeitrag je ETF", () => {
  it("ergibt in jedem Zeitraum auf den Cent den Gewinn des Depots", () => {
    for (const name of ZEITRAEUME) {
      const z = imZeitraum(name);
      expect(z.verfuegbar, name).toBe(true);
      const summe = z.beitraege.reduce((s, x) => s + x.gewinnCent, 0);
      expect(summe, name).toBe(z.werte!.gewinnCent);
    }
  });

  it("stimmt seit dem ersten Kauf mit der Handrechnung, Ausschüttung und Verkauf zählen", () => {
    const max = ansicht.zeitraum;
    const nach = Object.fromEntries(max.beitraege.map((x) => [x.isin, x]));
    // A: 2 Stück zu 118 € minus 101 € und 110 €.
    expect(nach[A].gewinnCent).toBe(23_600 - 10_100 - 11_000);
    expect(nach[A].endwertCent).toBe(23_600);
    // B: 1 Stück zu 64 € minus (100 € − 57 € Verkauf − 2,50 € Ausschüttung).
    expect(nach[B].gewinnCent).toBe(6_400 - (10_000 - 5_700 - 250));
    // C: gekauft zu 20 €, verkauft zu 50 €.
    expect(nach[C].gewinnCent).toBe(3_000);
    expect(nach[C].endwertCent).toBe(0);
    // Größter Beitrag zuerst (nicht nach ISIN), Anteile ergeben 1.
    expect(max.beitraege.map((x) => x.isin)).toEqual([C, A, B]);
    expect(max.beitraege.reduce((s, x) => s + x.anteil!, 0)).toBeCloseTo(1, 12);
    // Name aus der jüngsten Buchung.
    expect(nach[A].name).toBe("ETF AAA umbenannt");
  });

  it("lässt ETFs weg, die im Zeitraum weder Bestand noch Bewegung hatten", () => {
    const einJahr = imZeitraum("1J");
    expect(einJahr.beitraege.map((x) => x.isin).sort()).toEqual([A, B]);
  });

  it("ohne Einzelreihen bleibt die Liste leer", () => {
    const ohne = renditeansichtRechnen(verlauf, zahlungen, {}, stichtag);
    expect(ohne.zeitraum.beitraege).toEqual([]);
  });
});

describe("Eingezahlt und gewachsen je Jahr", () => {
  const jahre = jahresbilanzRechnen(verlauf, zahlungen, stichtag);

  it("ein Eintrag je Kalenderjahr, das laufende als angebrochen", () => {
    expect(jahre.map((j) => [j.jahr, j.teil])).toEqual([
      [2025, false],
      [2026, true],
    ]);
  });

  it("Anfang + eingezahlt + Zuwachs = Ende, und das Ende ist der nächste Anfang", () => {
    expect(jahre[0].anfangCent).toBe(0);
    for (const j of jahre) expect(j.anfangCent + j.eingezahltCent + j.gewinnCent).toBe(j.endeCent);
    expect(jahre[1].anfangCent).toBe(jahre[0].endeCent);
    expect(jahre.at(-1)!.endeCent).toBe(verlauf.at(-1)!.wertCent);
  });

  it("die Jahre ergeben zusammen den Gewinn seit dem ersten Kauf", () => {
    const max = ansicht.zeitraum;
    expect(jahre.reduce((s, j) => s + j.gewinnCent, 0)).toBe(max.werte!.gewinnCent);
    expect(ansicht.jahre).toEqual(jahre);
  });

  it("2025 mit Handrechnung: Käufe und Verkauf von C, Kurse am 31.12.", () => {
    // Eingezahlt: A 101 €, B 100 €, C 20 €, C verkauft 50 €.
    expect(jahre[0].eingezahltCent).toBe(10_100 + 10_000 + 2_000 - 5_000);
    // Ende: A 1 × 105 €, B 2 × 55 €.
    expect(jahre[0].endeCent).toBe(10_500 + 11_000);
  });
});

describe("Eingezahlt und gewachsen je Monat und Woche", () => {
  const max = ansicht.zeitraum;

  for (const einheit of ["jahr", "monat", "woche"] as const) {
    it(`${einheit}: Zeilengleichung, lückenlos verkettet, Summe gleich dem Gewinn seit Beginn`, () => {
      const p = periodenRechnen(verlauf, zahlungen, stichtag, einheit);
      expect(p[0].anfangCent).toBe(0);
      for (const x of p) expect(x.anfangCent + x.eingezahltCent + x.gewinnCent).toBe(x.endeCent);
      for (let i = 1; i < p.length; i += 1) {
        expect(p[i].anfangCent).toBe(p[i - 1].endeCent);
        expect(p[i].von).toBe(tagDanach(p[i - 1].bis));
      }
      expect(p.reduce((s, x) => s + x.gewinnCent, 0)).toBe(max.werte!.gewinnCent);
      expect(p.at(-1)!.bis).toBe(stichtag);
      expect(p.at(-1)!.teil).toBe(true);
    });
  }

  it("Jahre wie die Jahresbilanz", () => {
    const p = periodenRechnen(verlauf, zahlungen, stichtag, "jahr");
    expect(p.map(({ anfangCent, eingezahltCent, gewinnCent, endeCent, teil }) => ({ anfangCent, eingezahltCent, gewinnCent, endeCent, teil }))).toEqual(
      jahresbilanzRechnen(verlauf, zahlungen, stichtag).map(({ anfangCent, eingezahltCent, gewinnCent, endeCent, teil }) => ({ anfangCent, eingezahltCent, gewinnCent, endeCent, teil })),
    );
  });

  it("Monate beginnen am Ersten, Wochen am Montag nach ISO mit Kalenderwoche", () => {
    const m = periodenRechnen(verlauf, zahlungen, stichtag, "monat");
    expect(m[0]).toMatchObject({ schluessel: "2025-03", von: "2025-03-01", bis: "2025-03-31" });
    expect(m.at(-1)).toMatchObject({ schluessel: "2026-12", von: "2026-12-01", bis: "2026-12-04" });
    const w = periodenRechnen(verlauf, zahlungen, stichtag, "woche");
    // 2025-03-10 ist ein Montag in KW 11; 2026-12-04 ein Freitag in KW 49.
    expect(w[0]).toMatchObject({ schluessel: "2025-W11", von: "2025-03-10", bis: "2025-03-16" });
    expect(w.at(-1)).toMatchObject({ schluessel: "2026-W49", von: "2026-11-30", bis: "2026-12-04" });
    // KW 1 2026 beginnt am 29.12.2025.
    expect(w.find((x) => x.von === "2025-12-29")?.schluessel).toBe("2026-W01");
  });
});

function tagDanach(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
