/**
 * Risiko-Kennzahlen aus vollen Monaten des TWR-Index. Nicht aus Tagen: Die Tagesreihe schreibt
 * Wochenenden fort, Renditen von null würden die Schwankung kleiner machen, als sie war.
 */

import type { Jahreszeile } from "./monate";

/**
 * Risikofreier Zins für die Sharpe-Quote: Einlagesatz der EZB, 2,50 % seit 16.09.2026
 * (Beschluss vom 10.09.2026, bestätigt am 29.10.2026). Über die ganze Historie konstant angenommen.
 */
export const RISIKOFREI_PA = 0.025;
/** Unter so vielen vollen Monaten sind die Zahlen Zufall; die Seite zeigt dann keine. */
export const MINDEST_MONATE = 6;

export type Monatswert = { monat: string; rendite: number };

export type Risiko = {
  monate: number;
  /** Standardabweichung der Monatsrenditen (n − 1) mal Wurzel 12. */
  volatilitaetPa: number;
  /** Geometrisch aus denselben Monaten. */
  renditePa: number;
  sharpe: number | null;
  besterMonat: Monatswert;
  schlechtesterMonat: Monatswert;
  anteilPositiv: number;
};

/** Volle Monate aus dem Monatsraster, in Reihenfolge; Teilmonate fallen weg. */
export function volleMonate(jahre: Jahreszeile[]): Monatswert[] {
  return jahre.flatMap((j) =>
    j.monate.flatMap((m, i) => (m && !m.teil ? [{ monat: `${j.jahr}-${String(i + 1).padStart(2, "0")}`, rendite: m.rendite }] : [])),
  );
}

export function risikoRechnen(monate: Monatswert[], risikofreiPa = RISIKOFREI_PA): Risiko | null {
  const n = monate.length;
  if (n < MINDEST_MONATE) return null;
  const r = monate.map((m) => m.rendite);
  const mittel = r.reduce((s, x) => s + x, 0) / n;
  const varianz = r.reduce((s, x) => s + (x - mittel) ** 2, 0) / (n - 1);
  const volatilitaetPa = Math.sqrt(varianz) * Math.sqrt(12);
  const renditePa = r.reduce((p, x) => p * (1 + x), 1) ** (12 / n) - 1;
  const sortiert = [...monate].sort((a, b) => a.rendite - b.rendite);
  return {
    monate: n,
    volatilitaetPa,
    renditePa,
    sharpe: volatilitaetPa > 0 ? (renditePa - risikofreiPa) / volatilitaetPa : null,
    besterMonat: sortiert.at(-1)!,
    schlechtesterMonat: sortiert[0],
    anteilPositiv: r.filter((x) => x > 0).length / n,
  };
}
