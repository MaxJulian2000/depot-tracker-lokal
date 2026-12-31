/**
 * Spanne möglicher Verläufe des Sparplans: viele Zufallsverläufe mit denselben Einzahlungsregeln wie
 * `topfVerlauf`. Der mittlere Verlauf liegt bei der gewählten Rendite, die Hochrechnung und die Spanne
 * widersprechen sich also nicht. Annahmen, keine Prognose.
 */

import { inKaufkraft, type Topf } from "./ziele";

export type Zufall = () => number;

/** Wiederholbare Zufallszahlen in [0, 1), damit derselbe Plan immer dieselbe Spanne zeigt. */
export function zufallAus(saat: number): Zufall {
  let z = saat | 0;
  return () => {
    z = (z + 0x6d2b79f5) | 0;
    let t = Math.imul(z ^ (z >>> 15), 1 | z);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const normal = (z: Zufall) => Math.sqrt(-2 * Math.log(1 - z())) * Math.cos(2 * Math.PI * z());

export type Zufallsplan = {
  topf: Topf;
  monate: number;
  /** Mittlere Rendite in Prozent im Jahr. */
  proJahr: number;
  /** Schwankung im Jahr als Anteil, 0,15 = 15 %. */
  schwankung: number;
  /** In heutiger Kaufkraft. */
  real: boolean;
};

/** Auch die mittlere Rendite selbst ist unsicher: so, als wäre sie aus 30 Jahren Geschichte geschätzt. */
const GESCHICHTE_JAHRE = 30;

/** Monatsfaktoren eines Verlaufs. */
function faktoren(p: Zufallsplan, z: Zufall): number[] {
  const mittel = Math.log(1 + p.proJahr / 100) / 12 + (normal(z) * p.schwankung) / Math.sqrt(GESCHICHTE_JAHRE) / 12;
  const s = p.schwankung / Math.sqrt(12);
  return Array.from({ length: p.monate }, () => Math.exp(mittel + s * normal(z)));
}

function topfMit(topf: Topf, f: number[]): number[] {
  const { plan } = topf;
  const deckel = plan.deckel ?? Number.POSITIVE_INFINITY;
  let wert = topf.startwert;
  let rate = Math.min(plan.monatlich, deckel);
  const werte = [wert];
  f.forEach((faktor, monat) => {
    if (monat > 0 && monat % 12 === 0) {
      rate = Math.min(rate + (plan.steigerung ?? 0), deckel);
      if (plan.jaehrlich && monat >= (plan.jaehrlichNach ?? 0)) wert += plan.jaehrlich;
    }
    wert = (wert + (monat >= (plan.startetNach ?? 0) ? rate : 0)) * faktor;
    werte.push(wert);
  });
  return werte;
}

/** Ein Verlauf, Wert in Euro nach jedem Monat, Index 0 ist heute. */
export function verlaufWuerfeln(p: Zufallsplan, z: Zufall): number[] {
  const werte = topfMit(p.topf, faktoren(p, z));
  return p.real ? werte.map((w, m) => inKaufkraft(w, m)) : werte;
}

/** Schwach, eher schwach, Mitte, eher stark, stark. */
export const QUANTILE = [0.05, 0.25, 0.5, 0.75, 0.95] as const;

export type Spanne = {
  /** Je Stützstelle (Monat) die Werte zu QUANTILE. */
  punkte: { monat: number; werte: number[] }[];
  /** Anteil der Verläufe, die am Ende mindestens beim Ziel liegen. */
  chance: number;
};

export function spanneRechnen(p: Zufallsplan, zielEuro: number, verlaeufe = 1500, saat = 77): Spanne {
  const z = zufallAus(saat);
  const schritt = p.monate > 24 ? 12 : 1;
  const monate = [...new Set([...Array.from({ length: Math.floor(p.monate / schritt) + 1 }, (_, i) => i * schritt), p.monate])];
  const je = monate.map(() => new Float64Array(verlaeufe));
  for (let k = 0; k < verlaeufe; k += 1) {
    const v = verlaufWuerfeln(p, z);
    monate.forEach((m, i) => (je[i][k] = v[m]));
  }
  const erreicht = je.at(-1)!.reduce((n, w) => n + (w >= zielEuro ? 1 : 0), 0);
  return {
    punkte: monate.map((monat, i) => {
      const sortiert = je[i].sort();
      // Ganze Euro: Node und Browser rechnen `cos` und `log` in der letzten Stelle verschieden, das gäbe sonst
      // unterschiedliches HTML auf Server und Seite.
      return { monat, werte: QUANTILE.map((q) => Math.round(sortiert[Math.floor(q * (verlaeufe - 1))])) };
    }),
    chance: erreicht / verlaeufe,
  };
}
