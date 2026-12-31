import { describe, expect, it } from "vitest";

import type { Kurspunkt } from "@/lib/bestand/verlauf";
import type { Buchung } from "@/lib/import/parser";
import type { Steuerjahr } from "@/lib/import/steuerjahre";
import { nachTeilfreistellung, steuerprofilFehler, STEUERPROFIL_VORGABE, steuerregel, steuersatz, teilfreistellungBp, type Steuerprofil } from "./annahmen";
import { etfSteuerRechnen, fondsBuchungen, kursAm } from "./etf";
import { ausschoepfenRechnen, jahreRechnen, jahrVerrechnen, verkaufssteuerRechnen, type Etfeingabe } from "./jahre";

// Erfundener ETF und erfundene Kurse.
const ISIN = "XX00000WLDB1";
let nr = 0;
const buchung = (datum: string, art: Buchung["art"], stueck: number, betragEuro: number, gebuehrEuro = 0): Buchung => ({
  transaktionId: `t${(nr += 1)}`,
  zeitpunkt: `${datum}T10:00:00Z`,
  datum,
  art,
  isin: ISIN,
  name: "Test-ETF",
  klasse: "fonds",
  stueckMikro: stueck * 1_000_000,
  kurs: 0,
  betragCent: Math.round(betragEuro * 100),
  gebuehrCent: Math.round(gebuehrEuro * 100),
  steuerCent: 0,
  sparplan: false,
});
const kurse: Kurspunkt[] = [
  ["2024-12-31", 100],
  ["2025-07-15", 105],
  ["2025-12-31", 110],
  ["2026-11-15", 120],
];
const ZINS = { 2025: 2.53, 2026: 3.2 };

describe("Vorabpauschale", () => {
  it("ganzes Jahr: Kurs 1.1. · Basiszins · 0,7 je Stück", () => {
    const r = etfSteuerRechnen([buchung("2024-12-10", "kauf", 10, 1000, 1)], kurse, ZINS, true, "2026-11-15");
    // 100 € · 2,53 % · 0,7 = 1,771 € je Stück, 10 Stück.
    expect(r.jahre.find((j) => j.jahr === 2025)?.vorabCent).toBe(1771);
    expect(r.tranchen[0].vorabCent).toBe(1771);
  });

  it("Kauf im Juli: sechs Zwölftel", () => {
    const r = etfSteuerRechnen([buchung("2025-07-15", "kauf", 10, 1050)], kurse, ZINS, true, "2026-11-15");
    expect(r.jahre.find((j) => j.jahr === 2025)?.vorabCent).toBe(886);
  });

  it("Verlustjahr ergibt 0, Ausschüttung über dem Basisertrag auch", () => {
    const fallend: Kurspunkt[] = [["2024-12-31", 100], ["2025-12-31", 95], ["2026-11-15", 95]];
    expect(etfSteuerRechnen([buchung("2024-12-10", "kauf", 10, 1000)], fallend, ZINS, true, "2026-11-15").jahre[1].vorabCent).toBe(0);
    const mitAusschuettung = etfSteuerRechnen(
      [buchung("2024-12-10", "kauf", 10, 1000), buchung("2025-06-01", "ausschuettung", 0, 20)],
      kurse,
      ZINS,
      true,
      "2026-11-15",
    );
    expect(mitAusschuettung.jahre.find((j) => j.jahr === 2025)).toMatchObject({ vorabCent: 0, ausschuettungCent: 2000 });
  });

  it("Ausschüttende ETFs ohne Vorabpauschale, fehlender Anfangskurs wird genannt", () => {
    expect(etfSteuerRechnen([buchung("2024-12-10", "kauf", 10, 1000)], kurse, ZINS, false, "2026-11-15").jahre[1]?.vorabCent ?? 0).toBe(0);
    const ohneKurs = etfSteuerRechnen([buchung("2025-03-01", "kauf", 1, 100)], [["2025-03-01", 100]], ZINS, true, "2025-12-31");
    expect(ohneKurs.jahre[0].vorabFehlt).toBe("Kurs zum Jahresanfang fehlt");
  });

  it("laufendes Jahr geschätzt und nicht auf die Tranche gebucht", () => {
    const r = etfSteuerRechnen([buchung("2024-12-10", "kauf", 10, 1000)], kurse, ZINS, true, "2026-11-15");
    const j2026 = r.jahre.find((j) => j.jahr === 2026)!;
    // 110 € · 3,2 % · 0,7 = 2,464 € je Stück.
    expect(j2026).toMatchObject({ vorabCent: 2464, vorabGeschaetzt: true });
    expect(r.tranchen[0].vorabCent).toBe(1771);
  });

  it("versteuerte Vorabpauschale mindert den Gewinn beim Verkauf", () => {
    const r = etfSteuerRechnen(
      [buchung("2024-12-10", "kauf", 10, 1000, 1), buchung("2026-02-01", "verkauf", 10, 1200, 1)],
      kurse,
      ZINS,
      true,
      "2026-11-15",
    );
    // 1199 € Erlös − 1001 € Einstand − 17,71 € Vorabpauschale.
    expect(r.jahre.find((j) => j.jahr === 2026)?.gewinnCent).toBe(18_029);
    expect(r.tranchen).toHaveLength(0);
  });

  it("Kurs am Stichtag: letzter Wert davor", () => {
    expect(kursAm(kurse, "2025-12-30")).toBe(105);
    expect(kursAm(kurse, "2024-01-01")).toBeNull();
  });
});

describe("Teilfreistellung", () => {
  it("aus dem Anlageschwerpunkt", () => {
    expect(teilfreistellungBp("Aktien, Welt")).toEqual({ bp: 3000, geschaetzt: false });
    expect(teilfreistellungBp("Anleihen, Euro")).toEqual({ bp: 0, geschaetzt: false });
    expect(teilfreistellungBp("Multi-Asset, Welt")).toEqual({ bp: 1500, geschaetzt: false });
    expect(teilfreistellungBp(null)).toEqual({ bp: 3000, geschaetzt: true });
    expect(nachTeilfreistellung(10_000, 3000)).toBe(7000);
  });
});

const leer = { aktienGewinnCent: 0, aktienVerlustCent: 0, sonstigeErtraegeCent: 0, sonstigeVerlusteCent: 0 };
const kein = { ertraegeCent: 0, verlusteCent: 0 };
const nichts = { aktien: 0, sonstige: 0 };

describe("Töpfe und Pauschbetrag", () => {
  it("Aktienverluste mindern keine Zinsen", () => {
    const r = jahrVerrechnen({ ...leer, aktienVerlustCent: 50_000, sonstigeErtraegeCent: 30_000 }, kein, nichts);
    expect(r).toMatchObject({ steuerpflichtig: 30_000, steuer: 0, vortrag: { aktien: 50_000, sonstige: 0 }, spielraum: 70_000 });
  });

  it("allgemeine Verluste mindern Aktiengewinne", () => {
    const r = jahrVerrechnen({ ...leer, aktienGewinnCent: 200_000, sonstigeVerlusteCent: 50_000 }, kein, nichts);
    // (2000 − 500 − 1000) · 26,375 % = 131,875 €.
    expect(r).toMatchObject({ steuerpflichtig: 150_000, genutzt: 100_000, steuer: 13_188, spielraum: 0 });
  });

  it("Verlustvortrag aus dem Vorjahr, offener allgemeiner Verlust vergrößert den Spielraum", () => {
    const r = jahrVerrechnen({ ...leer, sonstigeErtraegeCent: 10_000 }, kein, { aktien: 0, sonstige: 40_000 });
    expect(r).toMatchObject({ steuerpflichtig: 0, vortrag: { aktien: 0, sonstige: 30_000 }, spielraum: 130_000 });
  });

  it("ETF-Erträge nach Teilfreistellung, Vorabpauschale im Folgejahr", () => {
    const etf = etfSteuerRechnen([buchung("2024-12-10", "kauf", 10, 1000)], kurse, ZINS, true, "2026-11-15");
    const eingabe: Etfeingabe = { isin: ISIN, name: "Test-ETF", tfBp: 3000, ...etf, wertCent: 120_000 };
    const konto: Steuerjahr[] = [{ jahr: 2025, ...leer, sonstigeErtraegeCent: 100_000, steuerCent: 0 }];
    const jahre = jahreRechnen(konto, [eingabe], 2026);
    const j2025 = jahre.find((j) => j.jahr === 2025)!;
    const j2026 = jahre.find((j) => j.jahr === 2026)!;
    expect(j2025.steuerpflichtigCent).toBe(100_000);
    // 17,71 € Vorabpauschale 2025 fließt 2026 zu, davon 70 %.
    expect(j2026.steuerpflichtigCent).toBe(1240);
  });
});

describe("Verkauf heute und Freibetrag ausschöpfen", () => {
  const etf = etfSteuerRechnen([buchung("2024-12-10", "kauf", 10, 1000), buchung("2025-03-01", "kauf", 10, 1000)], kurse, ZINS, true, "2026-11-15");
  // Wert heute 20 · 200 €: großer Gewinn, damit der Freibetrag nicht reicht.
  const e: Etfeingabe = { isin: ISIN, name: "Test-ETF", tfBp: 3000, ...etf, wertCent: 400_000 };

  it("Verkaufssteuer: Gewinn über dem Rest des Pauschbetrags wird versteuert", () => {
    const [v] = verkaufssteuerRechnen([], [e], 2026);
    const vorab = etf.tranchen.reduce((s, t) => s + t.vorabCent, 0);
    expect(v.gewinnCent).toBe(400_000 - 200_000 - vorab);
    const vorabZufluss = nachTeilfreistellung(etf.jahre.find((j) => j.jahr === 2025)!.vorabCent, 3000);
    const pflichtig = nachTeilfreistellung(v.gewinnCent, 3000) + vorabZufluss;
    expect(v.steuerCent).toBe(Math.round((pflichtig - 100_000) * 0.26375));
  });

  it("Verkaufssteuer 0, solange der Gewinn in den Pauschbetrag passt", () => {
    const [v] = verkaufssteuerRechnen([], [{ ...e, wertCent: 210_000 }], 2026);
    expect(v.steuerCent).toBe(0);
  });

  it("Ausschöpfen füllt den Spielraum, ohne ihn zu überschreiten", () => {
    for (const spielraum of [10_000, 50_000, 99_000]) {
      const [a] = ausschoepfenRechnen(spielraum, [e]);
      const pflichtig = nachTeilfreistellung(a.gewinnCent, 3000);
      expect(pflichtig).toBeLessThanOrEqual(spielraum);
      expect(pflichtig).toBeGreaterThan(spielraum - 100);
    }
    expect(ausschoepfenRechnen(0, [e])).toEqual([]);
  });

  it("Verlust in der ältesten Tranche: kein Vorschlag", () => {
    expect(ausschoepfenRechnen(50_000, [{ ...e, wertCent: 150_000 }])).toEqual([]);
  });
});

describe("Steuerprofil je Depot", () => {
  const leerJahr = { aktienGewinnCent: 0, aktienVerlustCent: 0, sonstigeErtraegeCent: 0, sonstigeVerlusteCent: 0 };
  const keinEtf = { ertraegeCent: 0, verlusteCent: 0 };
  const ohneVortrag = { aktien: 0, sonstige: 0 };

  it("Satz mit und ohne Kirchensteuer wie § 32d Abs. 1 EStG", () => {
    // Handrechnung auf 100 € Ertrag: 100/4 = 25 + 1,375 Soli; 100/4,08 = 24,5098 · 1,135; 100/4,09 = 24,4499 · 1,145.
    expect(steuersatz(0)).toBeCloseTo(0.26375, 10);
    expect(steuersatz(800)).toBeCloseTo(27.81863 / 100, 6);
    expect(steuersatz(900)).toBeCloseTo(27.99511 / 100, 6);
  });

  it("rechnet mit dem Freistellungsauftrag und dem Satz des Profils", () => {
    const regel = steuerregel({ freistellungCent: 50_000, kirchensteuerBp: 900 });
    const r = jahrVerrechnen({ ...leerJahr, sonstigeErtraegeCent: 150_000 }, keinEtf, ohneVortrag, regel);
    expect(r).toMatchObject({ genutzt: 50_000, steuer: Math.round(100_000 * steuersatz(900)), spielraum: 0 });
    // Ohne Profil wie bisher: 1.000 €, 26,375 %.
    const vorgabe = jahrVerrechnen({ ...leerJahr, sonstigeErtraegeCent: 150_000 }, keinEtf, ohneVortrag);
    expect(vorgabe).toMatchObject({ genutzt: 100_000, steuer: Math.round(50_000 * 0.26375) });
  });

  it("Verkaufssteuer und Spielraum folgen dem Profil", () => {
    const etf = etfSteuerRechnen([buchung("2024-12-10", "kauf", 10, 1000)], kurse, ZINS, true, "2026-11-15");
    const e: Etfeingabe = { isin: ISIN, name: "Test-ETF", tfBp: 3000, ...etf, wertCent: 400_000 };
    const [mit] = verkaufssteuerRechnen([], [e], 2026, steuerregel({ freistellungCent: 0, kirchensteuerBp: 800 }));
    const [ohne] = verkaufssteuerRechnen([], [e], 2026);
    expect(mit.steuerCent).toBeGreaterThan(ohne.steuerCent);
    expect(jahreRechnen([], [e], 2026, steuerregel({ freistellungCent: 0, kirchensteuerBp: 0 })).at(-1)!.spielraumCent).toBe(0);
  });

  it("lehnt Profile außerhalb der Grenzen ab", () => {
    expect(steuerprofilFehler(STEUERPROFIL_VORGABE)).toBeNull();
    expect(steuerprofilFehler({ freistellungCent: 200_000, kirchensteuerBp: 800 })).toBeNull();
    for (const kaputt of [
      { freistellungCent: -1, kirchensteuerBp: 0 },
      { freistellungCent: 200_001, kirchensteuerBp: 0 },
      { freistellungCent: 0.5, kirchensteuerBp: 0 },
      { freistellungCent: 0, kirchensteuerBp: 700 },
    ]) {
      expect(steuerprofilFehler(kaputt as Steuerprofil)).not.toBeNull();
    }
  });
});

describe("Klassen in der Fonds-Rechnung", () => {
  it("ein Aktienverkauf, ein ETC und eine Anleihe ändern die Fonds-Rechnung nicht", () => {
    const fonds = [buchung("2025-01-02", "kauf", 10, 1_000), buchung("2026-03-02", "verkauf", 5, 600)];
    const andere: Buchung[] = [
      { ...buchung("2025-02-03", "kauf", 3, 300), isin: "DE0000000001", klasse: "aktie" },
      { ...buchung("2026-04-01", "verkauf", 3, 900), isin: "DE0000000001", klasse: "aktie" },
      { ...buchung("2025-02-03", "kauf", 1, 200), isin: "XX00000GOLD1", klasse: "etc" },
      { ...buchung("2025-02-03", "kauf", 1, 100), isin: "DE000BSP0001", klasse: "anleihe" },
    ];
    expect(fondsBuchungen([...fonds, ...andere])).toEqual(fonds);
  });
});
