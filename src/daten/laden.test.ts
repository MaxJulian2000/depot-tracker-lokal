import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { alleHolen, pruefen } from "../../scripts/kurse.mjs";
import { depotLaden } from "./laden";
import { steuernRechnen } from "./steuern";

const WURZEL = path.join(__dirname, "../..");
const KOPF = "datum;art;isin;name;klasse;stueck;betrag;gebuehr;steuer;sparplan";

function ordner(dateien: Record<string, string>): string {
  const wurzel = mkdtempSync(path.join(tmpdir(), "depot-"));
  cpSync(path.join(WURZEL, "beispiel"), path.join(wurzel, "beispiel"), { recursive: true });
  mkdirSync(path.join(wurzel, "daten/kurse"), { recursive: true });
  for (const [name, text] of Object.entries(dateien)) writeFileSync(path.join(wurzel, "daten", name), text);
  return wurzel;
}

describe("depotLaden", () => {
  it("zeigt ohne eigene Datei das Beispiel, bis zu dessen letztem Tag", () => {
    const d = depotLaden(ordner({}), "2031-01-01");
    expect(d).toMatchObject({ beispiel: true, stichtag: "2026-12-30", hinweise: [] });
    expect(d.verlauf.at(-1)!.wertCent).toBe(d.wertCent);
    expect(d.offen.reduce((s, p) => s + p.anteil, 0)).toBeCloseTo(1, 10);
  });

  it("rechnet mit der eigenen Datei und meldet fehlende und alte Kurse", () => {
    const wurzel = ordner({
      "buchungen.csv": [KOPF, "2026-01-02;kauf;XX00000WELT1;Welt;fonds;2;200;1;;", "2026-01-02;kauf;XX0000EUROP1;Europa;fonds;1;50;;;"].join("\n"),
      "kurse/XX00000WELT1.csv": "datum;kurs\n2026-01-02;100\n2026-01-05;110\n2099-01-01;999",
    });
    const d = depotLaden(wurzel, "2026-02-01");
    // Künftige Kurse zählen nicht: 2 · 110 € + 1 · 50 € aus dem Kauf.
    expect(d).toMatchObject({ beispiel: false, wertCent: 27_000, einstandCent: 25_100 });
    expect(d.offen[0]).toMatchObject({ gewinnCent: 1_900, zuletztCent: 2_000 });
    expect(d.hinweise).toEqual([expect.stringContaining("05.01.2026"), expect.stringContaining("keine Kursdatei")]);
  });

  it("führt ETCs aus den Einstellungen im Export nicht als Fonds", () => {
    const text = readFileSync(path.join(WURZEL, "tests/daten/export-beispiel.csv"), "utf8");
    const klasse = (dateien: Record<string, string>) => depotLaden(ordner({ "buchungen.csv": text, ...dateien }), "2026-12-31").positionen.find((p) => p.isin === "XX00000GOLD1")!.klasse;
    expect(klasse({})).toBe("fonds");
    expect(klasse({ "einstellungen.json": '{"etcs":["XX00000GOLD1"]}' })).toBe("etc");
  });

  it("nennt Datei und Zeile, wenn etwas nicht stimmt", () => {
    expect(() => depotLaden(ordner({ "buchungen.csv": `${KOPF}\n2026-01-02;kauf;XX00000WELT1;W;fonds;x;1;;;` }))).toThrow("daten/buchungen.csv: Zeile 2");
  });
});

describe("steuernRechnen", () => {
  it("nimmt für unbekannte Fonds 30 % an und sagt es", () => {
    const wurzel = ordner({
      "buchungen.csv": [KOPF, "2026-01-02;kauf;XX00000WELT1;Welt;fonds;10;1000;;;"].join("\n"),
      "kurse/XX00000WELT1.csv": "2025-12-31;100\n2026-06-01;300",
      "einstellungen.json": '{"freistellungsauftragEuro":0}',
    });
    const s = steuernRechnen(depotLaden(wurzel, "2026-06-01"));
    expect(s.fonds[0]).toMatchObject({ angenommen: true, teilfreistellung: 0.3, gewinnCent: 200_000 });
    // 2.000 € · 70 % · 26,375 %
    expect(s.fonds[0].verkaufssteuerCent).toBe(36_925);
  });
  it("rechnet das Beispiel ohne Lücken", () => {
    const s = steuernRechnen(depotLaden(WURZEL + "/beispiel/..", "2026-12-30"));
    expect(s.fonds.every((f) => !f.angenommen && f.vorabFehlt === null)).toBe(true);
    expect(s.ohneBasiszins).toEqual([]);
  });
});

describe("Kurse über eine eigene Quelle", () => {
  const buchungen = [KOPF, "2026-01-02;kauf;XX00000WELT1;Welt;fonds;1;100;;;", "2026-01-02;kauf;XX0000EUROP1;Europa;fonds;1;50;;;"].join("\n");

  it("ergänzt alte Kurse, fragt ab dem letzten Tag und lässt bei Fehlern die alte Datei stehen", async () => {
    const wurzel = ordner({ "buchungen.csv": buchungen, "kurse/XX00000WELT1.csv": "02.01.2026;1.100,5\n", "kurse/XX0000EUROP1.csv": "datum;kurs\n2026-01-02;50\n" });
    const fragen: unknown[] = [];
    const fehler = await alleHolen(
      path.join(wurzel, "daten"),
      async (isin: string, von: string | null, bis: string) => {
        fragen.push([isin, von, bis]);
        return isin === "XX00000WELT1" ? [["2026-01-05", 101]] : [["2026-01-05", -1]];
      },
      "2026-01-06",
      () => {},
    );
    expect(fehler).toBe(1);
    expect(fragen).toEqual([["XX00000WELT1", "2026-01-02", "2026-01-06"], ["XX0000EUROP1", "2026-01-02", "2026-01-06"]]);
    expect(readFileSync(path.join(wurzel, "daten/kurse/XX00000WELT1.csv"), "utf8")).toBe("datum;kurs\n2026-01-02;1100.5\n2026-01-05;101\n");
    expect(readFileSync(path.join(wurzel, "daten/kurse/XX0000EUROP1.csv"), "utf8")).toBe("datum;kurs\n2026-01-02;50\n");
  });

  it("nimmt nur saubere Punkte", () => {
    for (const falsch of [null, [], [["heute", 1]], [["2026-01-01", "1"]], [["2026-01-01", NaN]]]) expect(() => pruefen(falsch)).toThrow();
  });
});
