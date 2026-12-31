/**
 * Schattendepot: Jede Zahlung fließt am selben Tag in einen Vergleichs-ETF,
 * ohne Ordergebühr. Anteile in Mikrostück, Werte in Cent.
 */

import { tageVon, type Kurspunkt } from "../bestand/verlauf";
import { STUECK_EINHEIT } from "../zahlen";
import type { Zahlung } from "./zahlungen";

export type Schattenpunkt = { datum: string; wertCent: number };
export type Schattendepot = {
  punkte: Schattenpunkt[];
  /** Summe der Abflüsse, die das Schattendepot nicht mehr decken konnte. */
  fehlbetragCent: number;
  /** Zahlungen, wie das Schattendepot sie wirklich geleistet hat; Grundlage seines IZF. */
  zahlungen: Zahlung[];
};

export function schattendepotRechnen(zahlungen: Zahlung[], kurse: Kurspunkt[], bis: string): Schattendepot {
  if (zahlungen.length === 0 || kurse.length === 0) return { punkte: [], fehlbetragCent: 0, zahlungen: [] };
  const fluss = new Map(zahlungen.map((z) => [z.datum, z.cent]));
  let k = 0;
  let mikro = 0;
  let fehlbetragCent = 0;
  const punkte: Schattenpunkt[] = [];
  const geleistet: Zahlung[] = [];

  for (const tag of tageVon(zahlungen[0].datum, bis)) {
    while (k + 1 < kurse.length && kurse[k + 1][0] <= tag) k += 1;
    // Vor dem Beginn der Reihe gilt ihr erster Kurs.
    const kurs = kurse[k][1];
    const cent = fluss.get(tag) ?? 0;
    if (cent > 0) mikro += Math.round((cent * STUECK_EINHEIT) / (kurs * 100));
    else if (cent < 0) {
      const noetig = Math.round((-cent * STUECK_EINHEIT) / (kurs * 100));
      if (noetig > mikro) {
        const rest = Math.round((mikro * kurs * 100) / STUECK_EINHEIT);
        fehlbetragCent += -cent - rest;
        if (rest > 0) geleistet.push({ datum: tag, cent: -rest });
        mikro = 0;
      } else {
        mikro -= noetig;
        geleistet.push({ datum: tag, cent });
      }
    }
    if (cent > 0) geleistet.push({ datum: tag, cent });
    punkte.push({ datum: tag, wertCent: Math.round((mikro * kurs * 100) / STUECK_EINHEIT) });
  }
  return { punkte, fehlbetragCent, zahlungen: geleistet };
}
