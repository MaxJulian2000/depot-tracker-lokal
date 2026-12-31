/**
 * Liest das Depot aus Dateien. Liegt `daten/buchungen.csv`, gilt der Ordner `daten`, sonst das erfundene Beispiel.
 * Gelesen wird bei jedem Aufruf neu, geschrieben wird nie, und nichts verlässt den Rechner.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { kursstand, verlaufRechnen, type Kurspunkt, type Kursstand, type Verlaufspunkt } from "@/lib/bestand/verlauf";
import { positionenRechnen, type Position } from "@/lib/bestand/positionen";
import { einstellungenLesen, EINSTELLUNGEN_VORGABE, type Einstellungen } from "@/lib/einstellungen";
import type { Buchung } from "@/lib/import/parser";
import { kursdateiLesen } from "@/lib/import/kursdatei";
import { buchungenLesen } from "@/lib/import/tabelle";
import type { Steuerjahr } from "@/lib/import/steuerjahre";
import { STUECK_EINHEIT } from "@/lib/zahlen";

export type OffenePosition = Position & {
  kurs: Kursstand | null;
  wertCent: number;
  gewinnCent: number;
  /** Veränderung zum Kurs davor; `null` ohne zwei Kurse. */
  zuletztCent: number | null;
  anteil: number;
};

export type Depot = {
  beispiel: boolean;
  stichtag: string;
  buchungen: Buchung[];
  konto: Steuerjahr[];
  positionen: Position[];
  offen: OffenePosition[];
  wertCent: number;
  einstandCent: number;
  verlauf: Verlaufspunkt[];
  kurse: Record<string, Kurspunkt[]>;
  einstellungen: Einstellungen;
  /** Was der Nutzer wissen muss: fehlende oder alte Kurse. */
  hinweise: string[];
};

const ALT_TAGE = 7;
const heute = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());

function lesen<T>(datei: string, was: string, zerlegen: (text: string) => T): T {
  try {
    return zerlegen(readFileSync(datei, "utf8"));
  } catch (e) {
    throw new Error(`${was}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export function depotLaden(wurzel = /* turbopackIgnore: true */ process.cwd(), jetzt = heute()): Depot {
  const eigen = existsSync(path.join(/* turbopackIgnore: true */ wurzel, "daten", "buchungen.csv"));
  const name = eigen ? "daten" : "beispiel";
  const ordner = path.join(/* turbopackIgnore: true */ wurzel, name);
  const einstellungsdatei = path.join(/* turbopackIgnore: true */ ordner, "einstellungen.json");
  const einstellungen = existsSync(einstellungsdatei) ? lesen(einstellungsdatei, `${name}/einstellungen.json`, einstellungenLesen) : EINSTELLUNGEN_VORGABE;
  const { buchungen, konto } = lesen(path.join(/* turbopackIgnore: true */ ordner, "buchungen.csv"), `${name}/buchungen.csv`, (text) => buchungenLesen(text, new Set(einstellungen.etcs)));

  const isins = [...new Set([...buchungen.map((b) => b.isin), ...einstellungen.vergleiche.map((v) => v.isin)])];
  const alleKurse: Record<string, Kurspunkt[]> = {};
  for (const isin of isins) {
    // Die ISIN wird zum Dateinamen; alles andere als Buchstaben und Ziffern bliebe sonst ein Weg aus dem Ordner.
    if (!/^[A-Z0-9]+$/.test(isin)) continue;
    const datei = path.join(/* turbopackIgnore: true */ ordner, "kurse", `${isin}.csv`);
    if (existsSync(datei)) alleKurse[isin] = lesen(datei, `${name}/kurse/${isin}.csv`, kursdateiLesen);
  }

  // Das Beispiel endet mit seinen Daten, sonst liefe es jeden Tag weiter ins Leere.
  const letzterTag = [...Object.values(alleKurse).map((r) => r.at(-1)?.[0] ?? ""), ...buchungen.map((b) => b.datum)].sort().at(-1);
  const stichtag = eigen ? jetzt : (letzterTag ?? jetzt);
  const kurse = Object.fromEntries(Object.entries(alleKurse).map(([isin, r]) => [isin, r.filter(([d]) => d <= stichtag)]));

  const positionen = positionenRechnen(buchungen);
  const hinweise: string[] = [];
  const offen = positionen
    .filter((p) => p.offen)
    .map((p): OffenePosition => {
      const kurs = kursstand(p.isin, buchungen, kurse);
      const wertCent = kurs ? Math.round((p.stueckMikro * kurs.kurs * 100) / STUECK_EINHEIT) : 0;
      const reihe = kurse[p.isin] ?? [];
      const davor = reihe.at(-2)?.[1];
      if (!kurs) hinweise.push(`${p.name}: kein Kurs, zählt mit 0 €.`);
      else if (kurs.quelle === "buchung") hinweise.push(`${p.name}: keine Kursdatei, gerechnet mit dem letzten Kauf- oder Verkaufskurs.`);
      else if (Date.parse(stichtag) - Date.parse(kurs.datum) > ALT_TAGE * 86_400_000) hinweise.push(`${p.name}: Der letzte Kurs ist vom ${kurs.datum.split("-").reverse().join(".")}.`);
      return {
        ...p,
        kurs,
        wertCent,
        gewinnCent: wertCent - p.einstandCent,
        zuletztCent: kurs?.quelle === "reihe" && davor !== undefined ? Math.round((p.stueckMikro * (kurs.kurs - davor) * 100) / STUECK_EINHEIT) : null,
        anteil: 0,
      };
    })
    .sort((a, b) => b.wertCent - a.wertCent);
  const wertCent = offen.reduce((s, p) => s + p.wertCent, 0);
  for (const p of offen) p.anteil = wertCent > 0 ? p.wertCent / wertCent : 0;

  return {
    beispiel: !eigen,
    stichtag,
    buchungen,
    konto,
    positionen,
    offen,
    wertCent,
    einstandCent: offen.reduce((s, p) => s + p.einstandCent, 0),
    verlauf: verlaufRechnen(buchungen, kurse, stichtag),
    kurse,
    einstellungen,
    hinweise,
  };
}

/** Für die Seiten: Im fertigen Build zeigt Next keine Fehlertexte vom Server, Datei und Zeile soll man aber sehen. */
export function depotVersuchen(): { depot: Depot } | { fehler: string } {
  try {
    return { depot: depotLaden() };
  } catch (e) {
    return { fehler: e instanceof Error ? e.message : String(e) };
  }
}
