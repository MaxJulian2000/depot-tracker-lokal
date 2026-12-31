/**
 * Monatsrenditen aus einem Index. Ein Monat ist ein Teilmonat, wenn die Reihe
 * in ihm nach dem Ersten beginnt oder vor dem Monatsletzten endet.
 */

import type { Indexpunkt } from "./zahlungen";

export type Monatszelle = { rendite: number; teil: boolean } | null;
export type Jahreszeile = { jahr: number; monate: Monatszelle[]; jahrRendite: number };

const letzterTag = (jahr: number, monat: number) => new Date(Date.UTC(jahr, monat + 1, 0)).getUTCDate();

export function monatsrasterRechnen(index: Indexpunkt[]): Jahreszeile[] {
  if (index.length === 0) return [];
  // Letzter Indexwert je Monat, in Reihenfolge.
  const monatsende = new Map<string, Indexpunkt>();
  for (const p of index) monatsende.set(p.datum.slice(0, 7), p);

  const erster = index[0];
  const letzter = index.at(-1)!;
  const zeilen = new Map<number, Jahreszeile>();
  let basis = erster.index;

  for (const [schluessel, ende] of monatsende) {
    const jahr = Number(schluessel.slice(0, 4));
    const monat = Number(schluessel.slice(5, 7)) - 1;
    const beginntSpaeter = erster.datum.startsWith(schluessel) && Number(erster.datum.slice(8)) > 1;
    const endetFrueher = letzter.datum.startsWith(schluessel) && Number(letzter.datum.slice(8)) < letzterTag(jahr, monat);

    let zeile = zeilen.get(jahr);
    if (!zeile) {
      zeile = { jahr, monate: Array<Monatszelle>(12).fill(null), jahrRendite: 0 };
      zeilen.set(jahr, zeile);
    }
    const rendite = ende.index / basis - 1;
    zeile.monate[monat] = { rendite, teil: beginntSpaeter || endetFrueher };
    zeile.jahrRendite = (1 + zeile.jahrRendite) * (1 + rendite) - 1;
    basis = ende.index;
  }
  return [...zeilen.values()];
}
