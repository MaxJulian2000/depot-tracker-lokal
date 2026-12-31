/**
 * Kennzahlen einer einzelnen Position für die Positionsseite `/position/<isin>`.
 *
 * Rechnet mit denselben Bausteinen wie das ganze Depot (gleitender Einstand aus `positionenRechnen`,
 * Tagesverlauf aus `verlaufRechnen`, IZF aus `zeitraumRechnen`, TWR mit getrennten Zu- und Abflüssen), nur auf die Buchungen einer ISIN
 * beschränkt. So stimmen die Zahlen mit der Übersicht überein.
 */

import { positionenRechnen } from "../bestand/positionen";
import { kursstand, verlaufRechnen, type Kursstand, type Kurspunkt } from "../bestand/verlauf";
import type { Buchung, Klasse } from "../import/parser";
import { izfRechnen, zeitraumRechnen } from "../rendite/izf";
import { zahlungenRechnen, type Indexpunkt, type Zahlung } from "../rendite/zahlungen";
import { STUECK_EINHEIT } from "../zahlen";

export type Positionspunkt = { datum: string; wertCent: number; einstandCent: number };
export type Marker = { datum: string; art: "kauf" | "verkauf" };

export type Positionskennzahlen = {
  isin: string;
  name: string;
  klasse: Klasse;
  offen: boolean;
  stueckMikro: number;
  kurs: Kursstand | null;
  wertCent: number;
  /** Einstand der gehaltenen Stücke inklusive Kaufgebühren (gleitender Durchschnitt wie Trade Republic). */
  einstandCent: number;
  /** Wert minus Einstand der gehaltenen Stücke. */
  kursgewinnCent: number;
  /** Kursgewinn durch Einstand; null ohne Einstand. */
  kursgewinnAnteil: number | null;
  /** Ø Einstieg in Euro je Stück; null ohne Bestand. */
  einstiegKurs: number | null;
  /** Summe aller Käufe mit Gebühr. */
  investiertCent: number;
  /** Erlös der Verkäufe nach Gebühr minus abgegangenem Einstand, vor Steuer. */
  realisiertCent: number;
  /** Ausschüttungen nach Gebühr und Steuer, so wie sie aufs Konto gingen. */
  ausschuettungenCent: number;
  gebuehrenCent: number;
  /** Steuer aus Verkäufen und Ausschüttungen. */
  steuernCent: number;
  /** Erster Tag mit Bestand. */
  von: string;
  /** Stichtag, bei verkauften Positionen der letzte Verkaufstag. */
  bis: string;
  /** Tage von `von` bis `bis`; unter 365 zeigt die Seite den IZF für den Zeitraum statt hochgerechnet. */
  tage: number;
  izfPa: number | null;
  /** Zeitgewichtete Rendite; null, wenn die Position nie über Nacht Bestand hatte und kein Tag rechenbar ist. */
  twr: number | null;
  verlauf: Positionspunkt[];
  /** TWR-Index der Position je Tag (Zu- und Abflüsse getrennt), Grundlage für Performance und Drawdown. */
  index: Indexpunkt[];
  /** Zahlungen wie im Depot (Kauf hinein, Verkauf und Ausschüttung heraus), für Kennzahlen im Zeitraum. */
  zahlungen: Zahlung[];
  marker: Marker[];
  /** Neueste zuerst. */
  buchungen: Buchung[];
};

export function positionKennzahlen(
  isin: string,
  alleBuchungen: Buchung[],
  kurse: Record<string, Kurspunkt[]>,
  stichtag: string,
): Positionskennzahlen | null {
  const eigene = alleBuchungen.filter((b) => b.isin === isin).sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt));
  const position = positionenRechnen(eigene)[0];
  if (!position) return null;

  const nurKurse = { [isin]: kurse[isin] ?? [] };
  const kurs = kursstand(isin, eigene, nurKurse);
  const wertCent = position.offen && kurs ? Math.round((position.stueckMikro * kurs.kurs * 100) / STUECK_EINHEIT) : 0;
  const kursgewinnCent = wertCent - position.einstandCent;

  const handel = eigene.filter((b) => b.art !== "ausschuettung");
  // Verkaufte Position: bis zur letzten Buchung, damit eine nach dem Verkauf gezahlte Ausschüttung mitzählt.
  const bis = position.offen ? stichtag : (eigene.at(-1)?.datum ?? stichtag);
  const tagesverlauf = verlaufRechnen(eigene, nurKurse, bis);
  const zahlungen = zahlungenRechnen(eigene).filter((z) => z.datum <= bis);
  const von = tagesverlauf[0]?.datum ?? bis;
  const zeitraum = zeitraumRechnen(tagesverlauf, zahlungen, von, bis);

  const reihe = positionsIndex(tagesverlauf, eigene.filter((b) => b.datum <= bis));
  let izfPa = zeitraum.izfPa;
  if (!position.offen) {
    // Ohne Endwert hat der IZF keine Lösung. Der Erlös am letzten Tag ist dann der Endwert.
    const letzte = zahlungen.at(-1);
    if (letzte && letzte.datum === bis && letzte.cent < 0) izfPa = izfRechnen(zahlungen.slice(0, -1), -letzte.cent, bis);
  }

  const summe = (art: Buchung["art"] | null, wert: (b: Buchung) => number) =>
    eigene.filter((b) => art === null || b.art === art).reduce((s, b) => s + wert(b), 0);

  return {
    isin,
    name: position.name,
    klasse: position.klasse,
    offen: position.offen,
    stueckMikro: position.stueckMikro,
    kurs,
    wertCent,
    einstandCent: position.einstandCent,
    kursgewinnCent,
    kursgewinnAnteil: position.einstandCent > 0 ? kursgewinnCent / position.einstandCent : null,
    einstiegKurs: position.stueckMikro > 0 ? position.einstandCent / 100 / (position.stueckMikro / STUECK_EINHEIT) : null,
    investiertCent: summe("kauf", (b) => b.betragCent + b.gebuehrCent),
    realisiertCent: position.realisiertCent,
    ausschuettungenCent: summe("ausschuettung", (b) => b.betragCent - b.gebuehrCent - b.steuerCent),
    gebuehrenCent: summe(null, (b) => b.gebuehrCent),
    steuernCent: summe("verkauf", (b) => b.steuerCent) + summe("ausschuettung", (b) => b.steuerCent),
    von,
    bis,
    tage: zeitraum.tage,
    izfPa,
    twr: reihe.gerechnet ? (reihe.index.at(-1)?.index ?? 1) - 1 : null,
    verlauf: einstandAnlegen(tagesverlauf, handel),
    index: reihe.index,
    zahlungen,
    marker: handel.map((b) => ({ datum: b.datum, art: b.art as Marker["art"] })),
    buchungen: [...eigene].reverse(),
  };
}

/**
 * Zeitgewichtete Rendite einer Position. Wie `twrIndex`, aber Zu- und Abflüsse eines Tages getrennt:
 * r = (Wert_t + Abfluss) / (Wert_{t−1} + Zufluss). Zusammengefasst wie in `zahlungenRechnen` würde ein Kauf
 * und Vollverkauf am selben Tag zu Wert 0 bei positivem Netto-Zufluss, also −100 %.
 * Eine Ausschüttung, die ohne Bestand am Vortag gezahlt wird (nach dem Verkauf, in einer Bestandslücke),
 * zählt am Tag, an dem der Bestand endete; sonst fiele sie aus der Rendite.
 */
function positionsIndex(
  verlauf: { datum: string; wertCent: number }[],
  buchungen: Buchung[],
): { index: Indexpunkt[]; gerechnet: boolean } {
  const stelle = new Map(verlauf.map((p, i) => [p.datum, i]));
  const zu = new Map<string, number>();
  const ab = new Map<string, number>();
  for (const b of buchungen) {
    let tag = b.datum;
    const i = stelle.get(tag);
    if (b.art === "ausschuettung" && i !== undefined && (i === 0 || verlauf[i - 1].wertCent <= 0)) {
      const letzterMitBestand = verlauf.findLastIndex((p, j) => j < i && p.wertCent > 0);
      if (letzterMitBestand >= 0) tag = verlauf[letzterMitBestand + 1].datum;
    }
    if (b.art === "kauf") zu.set(tag, (zu.get(tag) ?? 0) + b.betragCent + b.gebuehrCent);
    else ab.set(tag, (ab.get(tag) ?? 0) + b.betragCent - b.gebuehrCent - b.steuerCent);
  }
  let index = 1;
  let vortag = 0;
  let gerechnet = false;
  const reihe: Indexpunkt[] = [];
  for (const p of verlauf) {
    const basis = vortag + (zu.get(p.datum) ?? 0);
    if (basis > 0) {
      index *= (p.wertCent + (ab.get(p.datum) ?? 0)) / basis;
      gerechnet = true;
    }
    reihe.push({ datum: p.datum, index });
    vortag = p.wertCent;
  }
  return { index: reihe, gerechnet };
}

/**
 * Gewinn und zeitgewichtete Rendite der Position im Zeitraum, ab dem Tag vor `von` bis zum
 * letzten Tag der Position. `null`, wenn die Position in diesem Zeitraum nicht im Depot lag.
 */
export function positionImZeitraum(
  k: Positionskennzahlen,
  von: string,
): { von: string; bis: string; gewinnCent: number; twr: number | null } | null {
  if (!k.verlauf.some((p) => p.datum >= von && p.datum <= k.bis)) return null;
  const verlauf = k.verlauf.map((p) => ({ datum: p.datum, wertCent: p.wertCent, eingezahltCent: p.einstandCent }));
  const w = zeitraumRechnen(verlauf, k.zahlungen, von, k.bis);
  const vortag = k.index.findLast((x) => x.datum < von);
  const ende = k.index.findLast((x) => x.datum <= k.bis);
  // Ohne Bestand im Zeitraum (nur eine Ausschüttung nach dem Verkauf) gibt es keine zeitgewichtete Rendite.
  const mitBestand = k.verlauf.some((p) => p.datum >= (vortag?.datum ?? von) && p.datum <= k.bis && p.wertCent > 0);
  const twr = mitBestand ? (ende?.index ?? 1) / (vortag?.index ?? 1) - 1 : null;
  return { von: w.von, bis: k.bis, gewinnCent: w.gewinnCent, twr };
}

/** Einstand der gehaltenen Stücke an jedem Tag des Verlaufs, mit derselben Regel wie `positionenRechnen`. */
function einstandAnlegen(verlauf: { datum: string; wertCent: number }[], handel: Buchung[]): Positionspunkt[] {
  let i = 0;
  let stueck = 0;
  let einstand = 0;
  return verlauf.map((p) => {
    while (i < handel.length && handel[i].datum <= p.datum) {
      const b = handel[i];
      if (b.art === "kauf") {
        stueck += b.stueckMikro;
        einstand += b.betragCent + b.gebuehrCent;
      } else {
        const abgang = b.stueckMikro >= stueck ? einstand : Math.round((einstand * b.stueckMikro) / stueck);
        stueck -= b.stueckMikro;
        einstand -= abgang;
      }
      i += 1;
    }
    return { datum: p.datum, wertCent: p.wertCent, einstandCent: einstand };
  });
}

/**
 * Reihenfolge zum Blättern, wie auf der Übersicht: offene Positionen nach Wert absteigend,
 * danach verkaufte, zuletzt verkaufte zuerst.
 */
/** Reihenfolge der verkauften Positionen, auf der Übersicht und beim Blättern gleich. */
export const zuletztVerkauftZuerst = (a: { letzteBuchung: string }, b: { letzteBuchung: string }) => b.letzteBuchung.localeCompare(a.letzteBuchung);

export function positionsfolge(positionen: { isin: string; offen: boolean; wertCent: number; letzteBuchung: string }[]): string[] {
  const offen = positionen.filter((p) => p.offen).sort((a, b) => b.wertCent - a.wertCent);
  const zu = positionen.filter((p) => !p.offen).sort(zuletztVerkauftZuerst);
  return [...offen, ...zu].map((p) => p.isin);
}

export type Blaetterstand = { nummer: number; anzahl: number; vorher: string | null; nachher: string | null };

/** Stelle in der Folge zum Blättern ‹ n / m ›, ohne Umlauf am Anfang und Ende. */
export function blaettern(folge: string[], isin: string): Blaetterstand | null {
  const i = folge.indexOf(isin);
  if (i < 0) return null;
  return { nummer: i + 1, anzahl: folge.length, vorher: i > 0 ? folge[i - 1] : null, nachher: i < folge.length - 1 ? folge[i + 1] : null };
}

/** Adresse der Positionsseite; jede Zeile mit einer Position im Depot verlinkt hierhin. */
export const positionAdresse = (isin: string) => `/position/${isin}`;

const ISIN_MUSTER = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
/** ISIN aus der Adresse, großgeschrieben; null, wenn sie keine ISIN sein kann. */
export function isinAusAdresse(wert: string): string | null {
  let isin: string;
  try {
    isin = decodeURIComponent(wert).trim().toUpperCase();
  } catch {
    return null;
  }
  return ISIN_MUSTER.test(isin) ? isin : null;
}
