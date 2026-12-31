import { describe, expect, it } from "vitest";
import type { Buchung } from "../import/parser";
import { aktivitaetenFiltern, artenZaehlen, aktivitaetenGruppieren, filterAdresse, filterAusAdresse, letzteAktivitaeten, summieren } from "./liste";

/** Erfundene Buchung; Beträge in Cent, Stück in Millionsteln. */
function b(teil: Partial<Buchung> & Pick<Buchung, "datum">): Buchung {
  return {
    transaktionId: `${teil.datum}-${teil.isin ?? "IE0000000001"}-${teil.art ?? "kauf"}-${teil.betragCent ?? 0}-${teil.zeitpunkt ?? ""}`,
    zeitpunkt: teil.zeitpunkt ?? `${teil.datum}T09:00:00.000Z`,
    art: "kauf",
    isin: "IE0000000001",
    name: "Testfonds Eins",
    klasse: "fonds",
    stueckMikro: 1_000_000,
    kurs: 100,
    betragCent: 10_000,
    gebuehrCent: 0,
    steuerCent: 0,
    sparplan: false,
    ...teil,
  };
}

const BUCHUNGEN: Buchung[] = [
  b({ datum: "2025-11-03", betragCent: 5_000, sparplan: true }),
  b({ datum: "2025-12-02", betragCent: 5_000, sparplan: true }),
  b({ datum: "2025-12-15", art: "ausschuettung", betragCent: 312, steuerCent: 40, stueckMikro: 0, kurs: 0 }),
  b({ datum: "2026-01-02", betragCent: 5_000, sparplan: true }),
  b({ datum: "2026-01-20", art: "verkauf", betragCent: 12_345, gebuehrCent: 100, isin: "DE0000000002", name: "Erfundene AG", klasse: "aktie" }),
  b({ datum: "2026-01-20", betragCent: 20_000, gebuehrCent: 100, isin: "DE0000000002", name: "Erfundene AG", klasse: "aktie", zeitpunkt: "2026-01-20T14:00:00.000Z" }),
  b({ datum: "2026-02-02", betragCent: 5_000, sparplan: true }),
];

describe("aktivitaetenGruppieren", () => {
  const jahre = aktivitaetenGruppieren(BUCHUNGEN);

  it("gruppiert nach Jahr und Monat, neueste zuerst", () => {
    expect(jahre.map((j) => j.jahr)).toEqual(["2026", "2025"]);
    expect(jahre[0].monate.map((m) => m.schluessel)).toEqual(["2026-02", "2026-01"]);
    expect(jahre[1].monate.map((m) => m.schluessel)).toEqual(["2025-12", "2025-11"]);
  });

  it("ordnet innerhalb eines Monats nach Zeitpunkt absteigend", () => {
    const jan = jahre[0].monate[1];
    expect(jan.buchungen.map((x) => x.zeitpunkt)).toEqual(["2026-01-20T14:00:00.000Z", "2026-01-20T09:00:00.000Z", "2026-01-02T09:00:00.000Z"]);
  });

  it("summiert je Monat gekauft, verkauft, Ausschüttungen und Anzahl (Handrechnung)", () => {
    const jan = jahre[0].monate[1].summe;
    // gekauft: Sparplan 50,00 + Kauf 200,00 = 250,00 €; verkauft 123,45 €; keine Ausschüttung; 3 Buchungen
    expect(jan).toEqual({ gekauftCent: 25_000, verkauftCent: 12_345, ausschuettungenCent: 0, anzahl: 3 });
    const dez = jahre[1].monate[0].summe;
    expect(dez).toEqual({ gekauftCent: 5_000, verkauftCent: 0, ausschuettungenCent: 312, anzahl: 2 });
  });

  it("summiert je Jahr über alle Monate", () => {
    expect(jahre[0].summe).toEqual({ gekauftCent: 30_000, verkauftCent: 12_345, ausschuettungenCent: 0, anzahl: 4 });
    expect(jahre[1].summe).toEqual({ gekauftCent: 10_000, verkauftCent: 0, ausschuettungenCent: 312, anzahl: 3 });
  });

  it("Summe aller Gruppen gleich Summe aller Buchungen", () => {
    const alle = jahre.reduce((s, j) => s + j.summe.anzahl, 0);
    expect(alle).toBe(BUCHUNGEN.length);
  });

  it("gibt bei leerer Liste nichts zurück", () => {
    expect(aktivitaetenGruppieren([])).toEqual([]);
  });

  it("verändert die Eingabe nicht", () => {
    const kopie = BUCHUNGEN.map((x) => x.datum);
    aktivitaetenGruppieren(BUCHUNGEN);
    expect(BUCHUNGEN.map((x) => x.datum)).toEqual(kopie);
  });
});

describe("aktivitaetenFiltern", () => {
  it("filtert nach Art, Sparplanrate getrennt von Kauf", () => {
    expect(aktivitaetenFiltern(BUCHUNGEN, { arten: ["sparplanrate"], isin: null })).toHaveLength(4);
    expect(aktivitaetenFiltern(BUCHUNGEN, { arten: ["kauf"], isin: null })).toHaveLength(1);
    expect(aktivitaetenFiltern(BUCHUNGEN, { arten: ["kauf", "verkauf"], isin: null })).toHaveLength(2);
  });

  it("filtert nach Position", () => {
    expect(aktivitaetenFiltern(BUCHUNGEN, { arten: [], isin: "DE0000000002" })).toHaveLength(2);
  });

  it("verbindet Art und Position mit und", () => {
    expect(aktivitaetenFiltern(BUCHUNGEN, { arten: ["verkauf"], isin: "IE0000000001" })).toHaveLength(0);
    expect(aktivitaetenFiltern(BUCHUNGEN, { arten: ["ausschuettung"], isin: "IE0000000001" })).toHaveLength(1);
  });

  it("lässt ohne Filter alles durch", () => {
    expect(aktivitaetenFiltern(BUCHUNGEN, { arten: [], isin: null })).toHaveLength(BUCHUNGEN.length);
  });
});

describe("filterAusAdresse und filterAdresse", () => {
  it("liest Arten mit Komma und ISIN, verwirft Unbekanntes", () => {
    expect(filterAusAdresse({ art: "kauf,verkauf,unsinn", isin: "de0000000002" })).toEqual({ arten: ["kauf", "verkauf"], isin: "DE0000000002" });
  });

  it("nimmt mehrere Arten aus dem Formular und ignoriert eine kaputte ISIN", () => {
    expect(filterAusAdresse({ art: ["ausschuettung", "kauf"], isin: "kaputt" })).toEqual({ arten: ["kauf", "ausschuettung"], isin: null });
  });

  it("ordnet Arten fest und ohne Doppelte", () => {
    expect(filterAusAdresse({ art: "verkauf,kauf,verkauf" }).arten).toEqual(["kauf", "verkauf"]);
  });

  it("baut die Adresse zurück, ohne leere Teile", () => {
    expect(filterAdresse({ arten: [], isin: null })).toBe("/aktivitaeten");
    expect(filterAdresse({ arten: ["kauf", "verkauf"], isin: "DE0000000002" })).toBe("/aktivitaeten?art=kauf,verkauf&isin=DE0000000002");
    expect(filterAusAdresse({ art: "kauf,verkauf", isin: "DE0000000002" })).toEqual(filterAusAdresse(Object.fromEntries(new URLSearchParams(filterAdresse({ arten: ["kauf", "verkauf"], isin: "DE0000000002" }).split("?")[1]))));
  });
});

describe("letzteAktivitaeten", () => {
  it("liefert die neuesten n nach Zeitpunkt", () => {
    const l = letzteAktivitaeten(BUCHUNGEN, 2);
    expect(l.map((x) => x.datum)).toEqual(["2026-02-02", "2026-01-20"]);
    expect(l[1].zeitpunkt).toBe("2026-01-20T14:00:00.000Z");
  });

  it("liefert alle, wenn es weniger gibt", () => {
    expect(letzteAktivitaeten(BUCHUNGEN.slice(0, 2), 6)).toHaveLength(2);
  });
});

describe("artenZaehlen", () => {
  it("zählt je Art, Sparplanraten getrennt von Käufen", () => {
    expect(artenZaehlen(BUCHUNGEN)).toEqual({ kauf: 1, sparplanrate: 4, verkauf: 1, ausschuettung: 1 });
  });

  it("zählt null für fehlende Arten", () => {
    expect(artenZaehlen([])).toEqual({ kauf: 0, sparplanrate: 0, verkauf: 0, ausschuettung: 0 });
  });
});

describe("summieren", () => {
  it("summiert gekauft, verkauft und Ausschüttungen ab dem Beginn", () => {
    expect(summieren(BUCHUNGEN, "2025-12-15")).toEqual({ gekauftCent: 30_000, verkauftCent: 12_345, ausschuettungenCent: 312, anzahl: 5 });
    expect(summieren(BUCHUNGEN, "2025-11-01")).toEqual({ gekauftCent: 40_000, verkauftCent: 12_345, ausschuettungenCent: 312, anzahl: 7 });
    expect(summieren(BUCHUNGEN, "2026-03-01")).toEqual({ gekauftCent: 0, verkauftCent: 0, ausschuettungenCent: 0, anzahl: 0 });
  });

  it("stimmt über den ganzen Verlauf mit den Jahressummen überein", () => {
    const jahre = aktivitaetenGruppieren(BUCHUNGEN);
    const s = summieren(BUCHUNGEN, "0000-01-01");
    expect(s.gekauftCent).toBe(jahre.reduce((x, j) => x + j.summe.gekauftCent, 0));
    expect(s.anzahl).toBe(BUCHUNGEN.length);
  });
});
