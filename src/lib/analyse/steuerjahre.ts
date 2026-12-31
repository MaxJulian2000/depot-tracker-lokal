/**
 * Steuern je Jahr nach Art für den Tab „Steuern“.
 * Aus den Buchungen: Steuer auf Verkäufe und auf Ausschüttungen. Aus dem Export (Kontodaten), wenn vorhanden:
 * die gesamte Steuer des Jahres; der Rest daraus heißt „Sonstiges“ (Zinsen, Aktiendividenden außerhalb der
 * Buchungen, Erstattungen). Negative Beträge sind Erstattungen.
 */

import type { Buchung } from "../import/parser";

export type Steuerzeile = {
  jahr: number;
  verkaeufeCent: number;
  ausschuettungenCent: number;
  /** Gesamt laut Export minus Verkäufe und Ausschüttungen; `null` ohne Kontodaten für das Jahr. */
  sonstigesCent: number | null;
  summeCent: number;
};

/** Ältestes Jahr zuerst wie in „Steuer je Jahr“; Jahre ohne Steuer fallen weg. */
export function steuernJeJahr(buchungen: Buchung[], export_: { jahr: number; steuerCent: number }[]): Steuerzeile[] {
  const jahre = new Map<number, { verkaeufeCent: number; ausschuettungenCent: number }>();
  const holen = (jahr: number) => {
    let z = jahre.get(jahr);
    if (!z) jahre.set(jahr, (z = { verkaeufeCent: 0, ausschuettungenCent: 0 }));
    return z;
  };
  for (const b of buchungen) {
    if (b.steuerCent === 0 || b.art === "kauf") continue;
    const z = holen(Number(b.datum.slice(0, 4)));
    if (b.art === "verkauf") z.verkaeufeCent += b.steuerCent;
    else z.ausschuettungenCent += b.steuerCent;
  }
  const ausExport = new Map(export_.map((e) => [e.jahr, e.steuerCent]));
  for (const jahr of ausExport.keys()) holen(jahr);

  return [...jahre.entries()]
    .map(([jahr, z]) => {
      const gesamt = ausExport.get(jahr);
      const sonstigesCent = gesamt === undefined ? null : gesamt - z.verkaeufeCent - z.ausschuettungenCent;
      return { jahr, ...z, sonstigesCent, summeCent: gesamt ?? z.verkaeufeCent + z.ausschuettungenCent };
    })
    .filter((z) => z.summeCent !== 0 || z.verkaeufeCent !== 0 || z.ausschuettungenCent !== 0)
    .sort((a, b) => a.jahr - b.jahr);
}
