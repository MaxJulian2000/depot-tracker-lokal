/**
 * Tagesreihe des Depots: Wert und eingezahltes Geld an jedem Kalendertag vom
 * ersten Kauf bis zum Stichtag.
 *
 * Eingezahlt heißt hier Nettozufluss in die ETFs: Käufe mit Gebühr erhöhen ihn,
 * Verkäufe senken ihn um den Erlös nach Gebühr und Steuer. Die Fläche zwischen
 * den beiden Linien ist der Gewinn.
 */

import type { Buchung } from "../import/parser";
import { STUECK_EINHEIT } from "../zahlen";

/** [JJJJ-MM-TT, Kurs in EUR], aufsteigend nach Datum. */
export type Kurspunkt = [datum: string, kurs: number];

export type Verlaufspunkt = { datum: string; wertCent: number; eingezahltCent: number };

export type Kursstand = {
  isin: string;
  kurs: number;
  /** Tag, von dem der Kurs stammt. Liegt er vor dem Stichtag, war die Quelle nicht aktuell. */
  datum: string;
  /** `buchung`, wenn keine Kursreihe kam und der letzte Ausführungskurs gilt. */
  quelle: "reihe" | "buchung";
};

export function verlaufRechnen(
  buchungen: Buchung[],
  kurse: Record<string, Kurspunkt[]>,
  bis: string,
): Verlaufspunkt[] {
  const sortiert = [...buchungen]
    .filter((b) => b.art !== "ausschuettung")
    .sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt));
  if (sortiert.length === 0) return [];

  const reihen = kursreihenMitAusfuehrungen(sortiert, kurse);
  const zeiger = new Map<string, number>();
  const stueck = new Map<string, number>();
  let eingezahlt = 0;
  let naechste = 0;

  const punkte: Verlaufspunkt[] = [];
  for (const tag of tageVon(sortiert[0].datum, bis)) {
    while (naechste < sortiert.length && sortiert[naechste].datum <= tag) {
      const b = sortiert[naechste];
      if (b.art === "kauf") {
        stueck.set(b.isin, (stueck.get(b.isin) ?? 0) + b.stueckMikro);
        eingezahlt += b.betragCent + b.gebuehrCent;
      } else {
        stueck.set(b.isin, (stueck.get(b.isin) ?? 0) - b.stueckMikro);
        eingezahlt -= b.betragCent - b.gebuehrCent - b.steuerCent;
      }
      naechste += 1;
    }

    let wert = 0;
    for (const [isin, mikro] of stueck) {
      if (mikro <= 0) continue;
      const reihe = reihen.get(isin)!;
      let i = zeiger.get(isin) ?? 0;
      while (i + 1 < reihe.length && reihe[i + 1][0] <= tag) i += 1;
      zeiger.set(isin, i);
      wert += Math.round((mikro * reihe[i][1] * 100) / STUECK_EINHEIT);
    }
    punkte.push({ datum: tag, wertCent: wert, eingezahltCent: eingezahlt });
  }
  return punkte;
}

/**
 * Aktueller Kurs je ISIN mit Herkunft. Ohne Kursreihe gilt der letzte
 * Ausführungskurs aus den Buchungen — die Seite bricht dann nicht, zeigt aber
 * das Datum, damit niemand einen alten Wert für den heutigen hält.
 */
export function kursstand(
  isin: string,
  buchungen: Buchung[],
  kurse: Record<string, Kurspunkt[]>,
): Kursstand | null {
  const reihe = kurse[isin];
  if (reihe && reihe.length > 0) {
    const [datum, kurs] = reihe[reihe.length - 1];
    return { isin, kurs, datum, quelle: "reihe" };
  }
  const letzte = buchungen
    .filter((b) => b.isin === isin && b.kurs > 0)
    .sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt))
    .at(-1);
  return letzte ? { isin, kurs: letzte.kurs, datum: letzte.datum, quelle: "buchung" } : null;
}

/**
 * Kursreihe je ISIN, ergänzt um die Ausführungskurse: Sie füllen Tage vor dem
 * Beginn der Reihe und ersetzen eine ganz fehlende Reihe.
 */
function kursreihenMitAusfuehrungen(
  buchungen: Buchung[],
  kurse: Record<string, Kurspunkt[]>,
): Map<string, Kurspunkt[]> {
  const ergebnis = new Map<string, Kurspunkt[]>();
  for (const isin of new Set(buchungen.map((b) => b.isin))) {
    const tage = new Map<string, number>();
    for (const b of buchungen) if (b.isin === isin && b.kurs > 0) tage.set(b.datum, b.kurs);
    // Reihe nach den Ausführungen eintragen: Wo beides da ist, gilt der Tageswert der Quelle.
    for (const [datum, kurs] of kurse[isin] ?? []) tage.set(datum, kurs);
    ergebnis.set(isin, [...tage.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  }
  return ergebnis;
}

/** Alle Kalendertage von … bis, als ISO-Datum. */
export function tageVon(von: string, bis: string): string[] {
  const tage: string[] = [];
  const lauf = new Date(`${von}T00:00:00Z`);
  const ende = new Date(`${bis}T00:00:00Z`);
  while (lauf <= ende) {
    tage.push(lauf.toISOString().slice(0, 10));
    lauf.setUTCDate(lauf.getUTCDate() + 1);
  }
  return tage;
}
