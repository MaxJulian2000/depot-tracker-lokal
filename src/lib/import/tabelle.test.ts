import { describe, expect, it } from "vitest";

import { positionenRechnen } from "../bestand/positionen";
import { kursdateiLesen } from "./kursdatei";
import { buchungenLesen, datumNormieren, zahlNormieren } from "./tabelle";

const KOPF = "datum;art;isin;name;klasse;stueck;betrag;gebuehr;steuer;sparplan";
const mit = (...zeilen: string[]) => [KOPF, ...zeilen].join("\n");

describe("einfache Tabelle", () => {
  it("liest deutsches Format und rechnet Bestand und Einstand", () => {
    const { buchungen } = buchungenLesen(mit("02.01.2026;Kauf;XX00000WELT1;Welt;fonds;2,5;1.250,00;1,00;;ja", "2026-02-02;verkauf;XX00000WELT1;Welt;fonds;1;600;1;13,19;"));
    expect(buchungen[0]).toMatchObject({ datum: "2026-01-02", art: "kauf", klasse: "fonds", stueckMikro: 2_500_000, betragCent: 125_000, gebuehrCent: 100, kurs: 500, sparplan: true });
    expect(buchungen[1]).toMatchObject({ art: "verkauf", steuerCent: 1_319, sparplan: false });
    // Einstand 1.251 €, davon 40 % verkauft.
    expect(positionenRechnen(buchungen)[0]).toMatchObject({ stueckMikro: 1_500_000, einstandCent: 75_060, realisiertCent: 9_860 });
  });

  it("nimmt auch Kommas als Trenner und Punkte in Zahlen", () => {
    const text = mit("2026-01-02;kauf;XX00000WELT1;Welt;fonds;2.5;1250.00;1;;").replaceAll(";", ",");
    expect(buchungenLesen(text).buchungen[0]).toMatchObject({ stueckMikro: 2_500_000, betragCent: 125_000 });
  });

  it("führt Aktiengewinne, Dividenden und Steuer je Jahr", () => {
    const { konto } = buchungenLesen(mit("2025-01-02;kauf;XX0000AKTIE1;A;aktie;10;1000;1;;", "2025-06-02;ausschuettung;XX0000AKTIE1;A;aktie;;30;;7,91;", "2026-02-02;verkauf;XX0000AKTIE1;A;aktie;4;500;1;-2;"));
    expect(konto).toEqual([
      { jahr: 2025, aktienGewinnCent: 0, aktienVerlustCent: 0, sonstigeErtraegeCent: 3_000, sonstigeVerlusteCent: 0, steuerCent: 791 },
      { jahr: 2026, aktienGewinnCent: 9_860, aktienVerlustCent: 0, sonstigeErtraegeCent: 0, sonstigeVerlusteCent: 0, steuerCent: -200 },
    ]);
  });

  it("behält ETCs als eigene Klasse und Zeilen eines Tages in ihrer Reihenfolge", () => {
    const { buchungen } = buchungenLesen(mit("2026-01-02;kauf;XX00000GOLD1;Gold;etc;1;50;;;", "2026-01-02;verkauf;XX00000GOLD1;Gold;etc;1;51;;;"));
    expect(buchungen.map((b) => [b.art, b.klasse])).toEqual([["kauf", "etc"], ["verkauf", "etc"]]);
  });

  it.each([
    ["2026-02-30;kauf;XX00000WELT1;W;fonds;1;1;;;", /Zeile 2: .*kein Datum/],
    ["2026-01-02;tausch;XX00000WELT1;W;fonds;1;1;;;", /Zeile 2: Art „tausch“/],
    ["2026-01-02;kauf;../../geheim;W;fonds;1;1;;;", /Zeile 2: .*keine ISIN/],
    ["2026-01-02;kauf;XX00000WELT1;W;krypto;1;1;;;", /Zeile 2: Klasse „krypto“/],
    ["2026-01-02;kauf;XX00000WELT1;W;fonds;eins;1;;;", /Zeile 2: .*keine Zahl/],
    ["2026-01-02;kauf;XX00000WELT1;W;fonds;1;;;;", /Zeile 2: Der Betrag fehlt/],
    ["2026-01-02;kauf;XX00000WELT1;W;fonds;;5;;;", /Zeile 2: Stückzahl fehlt/],
  ])("nennt Zeile und Fehler: %s", (zeile, meldung) => {
    expect(() => buchungenLesen(mit(zeile))).toThrow(meldung);
  });

  it("nennt fehlende Spalten", () => {
    expect(() => buchungenLesen("datum;art\n2026-01-02;kauf")).toThrow("isin, name, klasse, stueck, betrag");
  });
});

describe("Zahlen und Tage", () => {
  it("normiert beide Schreibweisen", () => {
    expect(["1.234,56", "1234.56", "-3,5", "12 €", ""].map(zahlNormieren)).toEqual(["1234.56", "1234.56", "-3.5", "12", ""]);
    expect(datumNormieren("1.2.2026")).toBe("2026-02-01");
  });
});

describe("Kursdatei", () => {
  it("liest beide Trenner, mit und ohne Kopfzeile, sortiert, letzter Eintrag je Tag gilt", () => {
    expect(kursdateiLesen("datum;kurs\n02.01.2026;101,50\n2026-01-01;100\n2026-01-01;99")).toEqual([["2026-01-01", 99], ["2026-01-02", 101.5]]);
    expect(kursdateiLesen("2026-01-01,100.25\n")).toEqual([["2026-01-01", 100.25]]);
  });
  it("lehnt Null, Text und mehrdeutige Kommas ab", () => {
    expect(() => kursdateiLesen("2026-01-01;0")).toThrow("Zeile 1: Der Kurs muss");
    expect(() => kursdateiLesen("datum;kurs\n2026-01-01;n/a")).toThrow("Zeile 2");
    expect(() => kursdateiLesen("2026-01-01,100,25")).toThrow("Zeile 1");
  });
});
