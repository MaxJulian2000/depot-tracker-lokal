/**
 * Zahlungsströme aus Sicht des ETF-Depots und die zeitgewichtete Rendite.
 * Positiv fließt Geld hinein, negativ hinaus.
 */

import type { Buchung } from "../import/parser";
import type { Verlaufspunkt } from "../bestand/verlauf";

export type Zahlung = { datum: string; cent: number };
export type Indexpunkt = { datum: string; index: number };

/**
 * Kauf: Betrag plus Gebühr hinein. Verkauf: Erlös minus Gebühr minus Steuer
 * hinaus. Ausschüttung: Betrag minus Gebühr minus Steuer hinaus, denn Trade
 * Republic zahlt sie aufs Konto, also aus dem ETF-Depot heraus.
 */
export function zahlungenRechnen(buchungen: Buchung[]): Zahlung[] {
  const tage = new Map<string, number>();
  for (const b of buchungen) {
    const cent =
      b.art === "kauf" ? b.betragCent + b.gebuehrCent : -(b.betragCent - b.gebuehrCent - b.steuerCent);
    tage.set(b.datum, (tage.get(b.datum) ?? 0) + cent);
  }
  return [...tage.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([datum, cent]) => ({ datum, cent }));
}

/**
 * Verkettete Tagesrenditen. Einzahlungen zählen zum Tagesbeginn, Auszahlungen
 * zum Tagesende:
 *   Einzahlung F > 0:  r = W_t / (W_{t−1} + F) − 1
 *   Auszahlung F < 0:  r = (W_t − F) / W_{t−1} − 1
 * Mit „alles am Tagesende" kann der Index ins Negative kippen: Ein
 * Kauf, viel größer als der Vortageswert, teilt seinen Kursunterschied
 * durch den winzigen Vortag. So mindert auch die Gebühr eines ersten Kaufs die
 * Rendite. Ohne Kapital ist r = 0. Der Index beginnt vor dem ersten Tag bei 1.
 */
export function twrIndex(verlauf: Verlaufspunkt[], zahlungen: Zahlung[]): Indexpunkt[] {
  const fluss = new Map(zahlungen.map((z) => [z.datum, z.cent]));
  const reihe: Indexpunkt[] = [];
  let index = 1;
  let vortag = 0;
  for (const p of verlauf) {
    const f = fluss.get(p.datum) ?? 0;
    const basis = f > 0 ? vortag + f : vortag;
    const ende = f < 0 ? p.wertCent - f : p.wertCent;
    if (basis > 0) index *= ende / basis;
    reihe.push({ datum: p.datum, index });
    vortag = p.wertCent;
  }
  return reihe;
}
