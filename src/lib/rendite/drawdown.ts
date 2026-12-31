/**
 * Rückgang vom bisherigen Hoch, gerechnet auf dem TWR-Index. Auf dem Depotwert
 * würden Einzahlungen jeden Rückgang verdecken.
 */

import type { Indexpunkt } from "./zahlungen";

export type Drawdown = {
  /** Größter Rückgang als negativer Anteil, 0 ohne Rückgang. */
  maximal: number;
  hoch: string | null;
  tief: string | null;
  /** Abstand des letzten Tages zum Hoch davor. */
  aktuell: number;
  reihe: { datum: string; abstand: number }[];
};

export function drawdownRechnen(index: Indexpunkt[]): Drawdown {
  let gipfel = -Infinity;
  let gipfelTag: string | null = null;
  let maximal = 0;
  let hoch: string | null = null;
  let tief: string | null = null;
  const reihe = index.map((p) => {
    if (p.index > gipfel) {
      gipfel = p.index;
      gipfelTag = p.datum;
    }
    const abstand = p.index / gipfel - 1;
    if (abstand < maximal) {
      maximal = abstand;
      hoch = gipfelTag;
      tief = p.datum;
    }
    return { datum: p.datum, abstand };
  });
  return { maximal, hoch, tief, aktuell: reihe.at(-1)?.abstand ?? 0, reihe };
}
