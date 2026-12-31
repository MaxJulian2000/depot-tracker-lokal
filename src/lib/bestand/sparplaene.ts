/**
 * Sparpläne aus Ausführungen. Der Export kennt keine Sparplan-Objekte, nur
 * Käufe mit der Beschreibung „Savings plan execution". Daraus wird je ISIN
 * geschlossen: Rate = Betrag der letzten Ausführung, Rhythmus monatlich.
 */

import type { Buchung } from "../import/parser";

export type Sparplan = {
  isin: string;
  name: string;
  rateCent: number;
  letzteAusfuehrung: string;
  naechsteAusfuehrung: string;
  /** Ganze Kalendertage vom Stichtag bis zur nächsten Ausführung. */
  inTagen: number;
  aktiv: boolean;
};

/**
 * So viele Tage darf eine fällige Ausführung ausbleiben (Wochenende, Feiertag),
 * bevor der Sparplan als beendet gilt. Eine feste Frist seit der letzten
 * Ausführung reicht nicht: Ein Plan, der am 02.10. zuletzt lief und im November
 * ersetzt wurde, wäre bei 45 Tagen am 12.11. noch aktiv.
 */
export const KULANZ_TAGE = 7;

const TAG_MS = 24 * 60 * 60 * 1000;

export function sparplaeneErkennen(buchungen: Buchung[], stichtag: string): Sparplan[] {
  const letzte = new Map<string, Buchung>();
  for (const b of buchungen) {
    if (!b.sparplan || b.art !== "kauf") continue;
    const bisher = letzte.get(b.isin);
    if (!bisher || b.zeitpunkt > bisher.zeitpunkt) letzte.set(b.isin, b);
  }

  const heute = tagesbeginn(stichtag);
  const plaene: Sparplan[] = [];

  for (const b of letzte.values()) {
    // `letzte Ausführung + 1 Monat` für die Kulanz, der angezeigte Termin folgt dem Plantag.
    const faellig = monatSpaeter(b.datum);
    const aktiv = heute <= tagesbeginn(faellig) + KULANZ_TAGE * TAG_MS;

    let naechste = monatSpaeter(geplanterTag(b, buchungen));
    while (tagesbeginn(naechste) < heute) naechste = monatSpaeter(naechste);

    plaene.push({
      isin: b.isin,
      name: b.name,
      rateCent: b.betragCent,
      letzteAusfuehrung: b.datum,
      naechsteAusfuehrung: naechste,
      inTagen: Math.round((tagesbeginn(naechste) - heute) / TAG_MS),
      aktiv,
    });
  }

  return plaene.sort((a, b) => b.rateCent - a.rateCent || a.isin.localeCompare(b.isin));
}

/** So viele Tage schiebt ein Wochenende mit Feiertag die Ausführung höchstens nach hinten. */
const VERSCHOBEN_MAX = 4;
/** So weit zurück zählen frühere Ausführungen für den Plantag. */
const PLANTAG_RUECKBLICK_TAGE = 190;

/**
 * Der Tag, an dem die letzte Ausführung geplant war: Lief der Plan sonst bis zu vier Tage früher im Monat,
 * war sie durch Wochenende oder Feiertag verschoben.
 */
function geplanterTag(letzte: Buchung, buchungen: Buchung[]): string {
  const tag = (datum: string) => Number(datum.slice(8, 10));
  const ausgefuehrt = tag(letzte.datum);
  const ab = tagesbeginn(letzte.datum) - PLANTAG_RUECKBLICK_TAGE * TAG_MS;
  const plantag = buchungen
    .filter((b) => b.sparplan && b.art === "kauf" && b.isin === letzte.isin && b.datum < letzte.datum && tagesbeginn(b.datum) >= ab)
    .map((b) => tag(b.datum))
    .filter((t) => t <= ausgefuehrt && ausgefuehrt - t <= VERSCHOBEN_MAX)
    .reduce((a, t) => Math.min(a, t), ausgefuehrt);
  return `${letzte.datum.slice(0, 8)}${String(plantag).padStart(2, "0")}`;
}

function tagesbeginn(datum: string): number {
  return Date.parse(`${datum.slice(0, 10)}T00:00:00Z`);
}

/**
 * Gleicher Kalendertag im Folgemonat, am Monatsende abgeschnitten:
 * 31.01. wird 28.02. (bzw. 29.02.), nicht 03.03.
 */
export function monatSpaeter(datum: string): string {
  const [j, m, t] = datum.slice(0, 10).split("-").map(Number);
  const zielJahr = m === 12 ? j + 1 : j;
  const zielMonat = m === 12 ? 1 : m + 1;
  const letzterTag = new Date(Date.UTC(zielJahr, zielMonat, 0)).getUTCDate();
  const tag = Math.min(t, letzterTag);
  return `${zielJahr}-${String(zielMonat).padStart(2, "0")}-${String(tag).padStart(2, "0")}`;
}
