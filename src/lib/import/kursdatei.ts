/** Kursdatei: eine Zeile je Tag mit Datum und Kurs in Euro, Trenner Semikolon oder Komma, mit oder ohne Kopfzeile. */

import type { Kurspunkt } from "../bestand/verlauf";
import { ImportFehler } from "./parser";
import { datumNormieren, zahlNormieren } from "./tabelle";

export function kursdateiLesen(text: string): Kurspunkt[] {
  const tage = new Map<string, number>();
  const zeilen = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  zeilen.forEach((zeile, i) => {
    if (zeile.trim() === "" || (i === 0 && !/\d/.test(zeile))) return;
    // Nur am ersten Trenner teilen: „31.12.2026,101,5“ wäre sonst mehrdeutig und ist ein Fehler.
    const felder = zeile.includes(";") ? zeile.split(";") : zeile.split(",");
    if (felder.length < 2 || (!zeile.includes(";") && felder.length > 2)) throw new ImportFehler(`Zeile ${i + 1}: erwartet werden Datum und Kurs.`);
    try {
      const kurs = Number(zahlNormieren(felder[1].replace(/"/g, "")));
      if (!(kurs > 0)) throw new ImportFehler("Der Kurs muss größer als null sein.");
      tage.set(datumNormieren(felder[0].replace(/"/g, "")), kurs);
    } catch (e) {
      throw new ImportFehler(`Zeile ${i + 1}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  return [...tage].sort((a, b) => a[0].localeCompare(b[0]));
}
