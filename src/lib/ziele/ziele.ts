/** Zielrechnung auf der Hochrechnung, vor Steuern. Beträge in Euro als Gleitkomma: eine Schätzung, keine Buchung. */

import type { Einzahlungsplan } from "../sparplan/hochrechnung";

/** Ausgangslage: heutiger Wert, bisher Eingezahltes und was noch kommt. */
export type Topf = { startwert: number; eingezahlt: number; plan: Einzahlungsplan };

/** Annahme für „heutige Kaufkraft“: 2 % im Jahr. */
export const INFLATION_PA = 0.02;
/** Länger rechnet keiner der Rechner. */
export const MAX_MONATE = 75 * 12;

const monatszins = (proJahr: number) => Math.pow(1 + proJahr / 100, 1 / 12) - 1;

/**
 * Wert nach jedem Monat, Index 0 ist heute. Dieselben Regeln wie `hochrechnen` ohne Steuer: Rate am
 * Monatsanfang, Steigerung und Zulage zum Jahreswechsel, Deckel auf die Rate.
 */
export function topfVerlauf(topf: Topf, monate: number, proJahr: number): { wert: number[]; eingezahlt: number[] } {
  const r = monatszins(proJahr);
  const plan = topf.plan;
  const deckel = plan.deckel ?? Number.POSITIVE_INFINITY;
  let wert = topf.startwert;
  let eingezahlt = topf.eingezahlt;
  let rate = Math.min(plan.monatlich, deckel);
  const werte = [wert];
  const einzahlungen = [eingezahlt];
  for (let monat = 0; monat < monate; monat += 1) {
    if (monat > 0 && monat % 12 === 0) {
      rate = Math.min(rate + (plan.steigerung ?? 0), deckel);
      if (plan.jaehrlich && monat >= (plan.jaehrlichNach ?? 0)) {
        wert += plan.jaehrlich;
        eingezahlt += plan.jaehrlich;
      }
    }
    const faellig = monat >= (plan.startetNach ?? 0) ? rate : 0;
    wert = (wert + faellig) * (1 + r);
    eingezahlt += faellig;
    werte.push(wert);
    einzahlungen.push(eingezahlt);
  }
  return { wert: werte, eingezahlt: einzahlungen };
}

/** Nominalwert nach `monate` Monaten in Kaufkraft von heute. */
export const inKaufkraft = (euro: number, monate: number, inflation = INFLATION_PA) => euro / Math.pow(1 + inflation, monate / 12);

/** Erster Monat ab heute, in dem der Wert das Ziel erreicht; `null`, wenn nicht innerhalb von MAX_MONATE. */
export function wannErreicht(topf: Topf, zielEuro: number, proJahr: number, real: boolean): number | null {
  const verlauf = topfVerlauf(topf, MAX_MONATE, proJahr).wert;
  const i = verlauf.findIndex((w, m) => (real ? inKaufkraft(w, m) : w) >= zielEuro);
  return i < 0 ? null : i;
}

/**
 * Monatsrate ohne Steigerung, mit der das Ziel nach `monate` Monaten erreicht ist. 0, wenn es
 * schon ohne Rate reicht. Bisektion, auf den Cent genau.
 */
export function rateFuer(topf: Topf, zielEuro: number, monate: number, proJahr: number, real: boolean): number {
  const endwert = (rate: number) => {
    const t: Topf = { ...topf, plan: { ...topf.plan, monatlich: rate, steigerung: 0, deckel: undefined } };
    const w = topfVerlauf(t, monate, proJahr).wert[monate];
    return real ? inKaufkraft(w, monate) : w;
  };
  if (monate <= 0 || endwert(0) >= zielEuro) return 0;
  let unten = 0;
  let oben = Math.max(1, zielEuro);
  while (endwert(oben) < zielEuro) oben *= 2;
  for (let i = 0; i < 80 && oben - unten > 0.001; i += 1) {
    const mitte = (unten + oben) / 2;
    if (endwert(mitte) >= zielEuro) oben = mitte;
    else unten = mitte;
  }
  return Math.ceil(oben * 100) / 100;
}
