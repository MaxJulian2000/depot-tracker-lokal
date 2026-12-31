/**
 * Woher der Gewinn kommt: je ETF und je Kalenderjahr, in Cent.
 *
 * Beide Zerlegungen nutzen dieselben Rechnungen wie das Depot. Der Depotwert ist
 * die Summe der gerundeten Werte je ISIN und Zahlungen addieren sich je Tag, also
 * ergeben die Beiträge auf den Cent den Depotgewinn.
 */

import type { Buchung } from "../import/parser";
import { verlaufRechnen, type Kurspunkt, type Verlaufspunkt } from "../bestand/verlauf";
import { zeitraumRechnen } from "./izf";
import { zahlungenRechnen, type Zahlung } from "./zahlungen";

export type Einzelreihe = { isin: string; name: string; verlauf: Verlaufspunkt[]; zahlungen: Zahlung[] };

export type Beitrag = {
  isin: string;
  name: string;
  gewinnCent: number;
  endwertCent: number;
  /** Zeitgewichtete Rendite des ETFs im Zeitraum. */
  twr: number;
  /** Anteil am Depotgewinn; `null`, wenn der Depotgewinn null ist. */
  anteil: number | null;
};

export type Jahresbilanz = {
  jahr: number;
  anfangCent: number;
  /** Käufe minus Verkäufe und Ausschüttungen, wie „eingezahlt“ auf der Seite. */
  eingezahltCent: number;
  gewinnCent: number;
  endeCent: number;
  /** Laufendes Jahr, bis zum Stichtag. */
  teil: boolean;
};

/** Tagesverlauf und Zahlungen je ISIN; der Name aus der jüngsten Buchung. */
export function einzelreihen(buchungen: Buchung[], kurse: Record<string, Kurspunkt[]>, bis: string): Einzelreihe[] {
  const isins = [...new Set(buchungen.map((x) => x.isin))].sort();
  return isins.map((isin) => {
    const eigene = buchungen.filter((x) => x.isin === isin);
    const name = [...eigene].sort((a, c) => a.zeitpunkt.localeCompare(c.zeitpunkt)).at(-1)!.name;
    return { isin, name, verlauf: verlaufRechnen(eigene, kurse, bis), zahlungen: zahlungenRechnen(eigene) };
  });
}

/** Beitrag je ETF von `von` bis `bis`, größter zuerst. ETFs ohne Bestand und Bewegung fehlen. */
export function beitraegeRechnen(reihen: Einzelreihe[], von: string, bis: string, depotGewinnCent: number): Beitrag[] {
  return reihen
    .map((r) => ({ r, w: zeitraumRechnen(r.verlauf, r.zahlungen, von, bis) }))
    .filter(({ w }) => w.zahlungen.length > 0 || w.endwertCent !== 0)
    .map(({ r, w }) => ({
      isin: r.isin,
      name: r.name,
      gewinnCent: w.gewinnCent,
      endwertCent: w.endwertCent,
      twr: w.twr,
      anteil: depotGewinnCent === 0 ? null : w.gewinnCent / depotGewinnCent,
    }))
    .sort((a, c) => c.gewinnCent - a.gewinnCent);
}

/** Je Kalenderjahr vom ersten Kauf bis zum Stichtag. */
export function jahresbilanzRechnen(verlauf: Verlaufspunkt[], zahlungen: Zahlung[], stichtag: string): Jahresbilanz[] {
  if (verlauf.length === 0) return [];
  const erstes = Number(verlauf[0].datum.slice(0, 4));
  const letztes = Number(stichtag.slice(0, 4));
  const jahre: Jahresbilanz[] = [];
  for (let jahr = erstes; jahr <= letztes; jahr += 1) {
    const teil = jahr === letztes && stichtag < `${jahr}-12-31`;
    const w = zeitraumRechnen(verlauf, zahlungen, `${jahr}-01-01`, teil ? stichtag : `${jahr}-12-31`);
    jahre.push({
      jahr,
      anfangCent: w.anfangswertCent,
      eingezahltCent: w.nettozuflussCent,
      gewinnCent: w.gewinnCent,
      endeCent: w.endwertCent,
      teil,
    });
  }
  return jahre;
}

export type Einheit = "jahr" | "monat" | "woche";

export type Periode = {
  /** „2026“, „2026-11“ oder „2026-W48“ (Kalenderwoche nach ISO). */
  schluessel: string;
  von: string;
  bis: string;
  anfangCent: number;
  eingezahltCent: number;
  gewinnCent: number;
  endeCent: number;
  /** Laufende Periode, bis zum Stichtag. */
  teil: boolean;
};

const TAG_MS = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (tag: string) => Date.parse(`${tag}T00:00:00Z`);

/** Erster Tag der Periode, die `tag` enthält. Wochen beginnen montags. */
function periodenBeginn(tag: string, einheit: Einheit): string {
  if (einheit === "jahr") return `${tag.slice(0, 4)}-01-01`;
  if (einheit === "monat") return `${tag.slice(0, 7)}-01`;
  const wochentag = (new Date(ms(tag)).getUTCDay() + 6) % 7; // Montag 0
  return iso(ms(tag) - wochentag * TAG_MS);
}

function naechsterBeginn(von: string, einheit: Einheit): string {
  const d = new Date(ms(von));
  if (einheit === "jahr") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else if (einheit === "monat") d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10);
}

/** ISO-Kalenderwoche: Die Woche gehört zum Jahr ihres Donnerstags. */
function kalenderwoche(montag: string): string {
  const donnerstag = new Date(ms(montag) + 3 * TAG_MS);
  const jahr = donnerstag.getUTCFullYear();
  const nr = Math.floor((donnerstag.getTime() - Date.UTC(jahr, 0, 1)) / (7 * TAG_MS)) + 1;
  return `${jahr}-W${String(nr).padStart(2, "0")}`;
}

/**
 * Eingezahlt und gewachsen je Jahr, Monat oder Woche, vom ersten Kauf bis zum Stichtag.
 * Gleiche Bedeutung wie `jahresbilanzRechnen`, aber in einem Durchlauf statt je Periode.
 */
export function periodenRechnen(verlauf: Verlaufspunkt[], zahlungen: Zahlung[], stichtag: string, einheit: Einheit): Periode[] {
  if (verlauf.length === 0) return [];
  const wert = new Map(verlauf.map((p) => [p.datum, p.wertCent]));
  const erster = verlauf[0].datum;
  /** Wert am letzten Tag ≤ `tag` mit Verlaufspunkt; vor dem ersten Kauf 0. */
  const wertAm = (tag: string) => {
    if (tag < erster) return 0;
    const letzter = verlauf.at(-1)!.datum;
    return wert.get(tag > letzter ? letzter : tag) ?? 0;
  };

  const perioden: Periode[] = [];
  let z = 0;
  const sortiert = [...zahlungen].sort((a, b) => a.datum.localeCompare(b.datum));
  for (let von = periodenBeginn(erster, einheit); von <= stichtag; von = naechsterBeginn(von, einheit)) {
    const ende = iso(ms(naechsterBeginn(von, einheit)) - TAG_MS);
    const teil = ende > stichtag;
    const bis = teil ? stichtag : ende;
    let eingezahlt = 0;
    while (z < sortiert.length && sortiert[z].datum <= bis) {
      if (sortiert[z].datum >= erster) eingezahlt += sortiert[z].cent;
      z += 1;
    }
    const anfang = wertAm(iso(ms(von) - TAG_MS));
    const endeCent = wertAm(bis);
    perioden.push({
      schluessel: einheit === "jahr" ? von.slice(0, 4) : einheit === "monat" ? von.slice(0, 7) : kalenderwoche(von),
      von,
      bis,
      anfangCent: anfang,
      eingezahltCent: eingezahlt,
      gewinnCent: endeCent - anfang - eingezahlt,
      endeCent,
      teil,
    });
  }
  return perioden;
}
