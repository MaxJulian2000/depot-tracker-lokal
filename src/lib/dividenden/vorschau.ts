/**
 * Dividendenkalender für die nächsten 12 Monate. Eine Schätzung nur aus den Buchungen:
 * Jede Ausschüttung der letzten 12 Monate wiederholt sich ein Jahr später, umgerechnet auf die Stücke, die heute
 * im Depot liegen. Keine fremde Quelle, keine angekündigten Termine; die Seite sagt das dazu.
 */

import { monateZwischen } from "../analyse/raster";
import type { Buchung } from "../import/parser";

export type Erwartung = { datum: string; isin: string; name: string; cent: number };
export type Erwartungsmonat = { monat: string; summeCent: number; posten: Erwartung[] };
export type Dividendenvorschau = { monate: Erwartungsmonat[]; summeCent: number };

/** Ein Jahr später; der 29. Februar wird zum 28. */
function einJahrSpaeter(datum: string): string {
  const jahr = Number(datum.slice(0, 4)) + 1;
  const rest = datum.slice(4) === "-02-29" ? "-02-28" : datum.slice(4);
  return `${jahr}${rest}`;
}

/** Stück je ISIN nach allen Käufen und Verkäufen vor `tag` (ohne den Tag selbst). */
function stueckVor(buchungen: Buchung[], isin: string, tag: string | null): number {
  let s = 0;
  for (const b of buchungen) {
    if (b.isin !== isin || b.art === "ausschuettung" || (tag !== null && b.datum >= tag)) continue;
    s += b.art === "kauf" ? b.stueckMikro : -b.stueckMikro;
  }
  return Math.max(0, s);
}

/** Die zwölf vollen Monate nach dem Stichtag, je Monat die erwarteten Zahlungen. */
export function dividendenVorschau(buchungen: Buchung[], stichtag: string): Dividendenvorschau {
  const liste = monateZwischen(stichtag.slice(0, 7), einJahrSpaeter(stichtag).slice(0, 7)).slice(1, 13);
  const [erster, letzter] = [liste[0], liste.at(-1)!];
  const posten: Erwartung[] = [];
  const heute = new Map<string, number>();
  for (const b of buchungen) {
    if (b.art !== "ausschuettung" || b.datum > stichtag) continue;
    const datum = einJahrSpaeter(b.datum);
    if (datum.slice(0, 7) < erster || datum.slice(0, 7) > letzter) continue;
    if (!heute.has(b.isin)) heute.set(b.isin, stueckVor(buchungen, b.isin, null));
    const jetzt = heute.get(b.isin)!;
    if (jetzt === 0) continue;
    const netto = b.betragCent - b.gebuehrCent - b.steuerCent;
    if (netto <= 0) continue;
    const damals = stueckVor(buchungen, b.isin, b.datum);
    // Ohne Stück am Zahltag (Kauf am selben Tag gebucht) bleibt der Betrag, wie er war.
    const cent = damals > 0 ? Math.round((netto * jetzt) / damals) : netto;
    posten.push({ datum, isin: b.isin, name: b.name, cent });
  }
  posten.sort((a, b) => a.datum.localeCompare(b.datum) || a.name.localeCompare(b.name));
  const monate = liste.map((monat) => {
    const darin = posten.filter((p) => p.datum.startsWith(monat));
    return { monat, posten: darin, summeCent: darin.reduce((s, p) => s + p.cent, 0) };
  });
  return { monate, summeCent: monate.reduce((s, m) => s + m.summeCent, 0) };
}
