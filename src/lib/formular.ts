/** Zahlen aus Formularfeldern in der Adresse. Ungültiges fällt auf die Vorgabe zurück und wird gemeldet. */

import { zahlNormieren } from "./import/tabelle";

export type Feld = { name: string; vorgabe: number; von: number; bis: number; ganz?: boolean };
export type Adressfelder = Record<string, string | string[] | undefined>;

export function feldLesen(adresse: Adressfelder, f: Feld): { wert: number; ungueltig: boolean } {
  const roh = [adresse[f.name] ?? ""].flat()[0].trim();
  if (roh === "") return { wert: f.vorgabe, ungueltig: false };
  // „10.000“ tippt man als zehntausend, nicht als zehn.
  const text = /^\d{1,3}(\.\d{3})+$/.test(roh) ? roh.replaceAll(".", "") : roh;
  try {
    const wert = Number(zahlNormieren(text));
    if (wert >= f.von && wert <= f.bis && (!f.ganz || Number.isInteger(wert))) return { wert, ungueltig: false };
  } catch {
    // unten gemeldet
  }
  return { wert: f.vorgabe, ungueltig: true };
}
