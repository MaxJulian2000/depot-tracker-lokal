/**
 * Jeder Verkauf mit realisiertem Gewinn und Haltedauer (Tab „Verkäufe“).
 *
 * Gewinn wie `positionenRechnen`: Erlös nach Gebühr minus anteiliger Einstand nach gleitendem Durchschnitt,
 * vor Steuer. So ergeben die Verkäufe einer ISIN zusammen ihren realisierten Gewinn.
 * Haltedauer nach FIFO: Tage zwischen Kauf und Verkauf der verkauften Stücke, gewichtet mit der Stückzahl.
 */

import type { Buchung } from "../import/parser";

export type Verkauf = {
  transaktionId: string;
  datum: string;
  isin: string;
  name: string;
  stueckMikro: number;
  erloesCent: number;
  einstandCent: number;
  gewinnCent: number;
  steuerCent: number;
  /** Gewinn durch Einstand; `null` bei Einstand 0. */
  rendite: number | null;
  haltetage: number;
};

const TAG_MS = 86_400_000;
const tage = (von: string, bis: string) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / TAG_MS);

export function verkaeufeRechnen(buchungen: Buchung[]): Verkauf[] {
  const sortiert = [...buchungen].sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt) || a.transaktionId.localeCompare(b.transaktionId));
  const stand = new Map<string, { stueckMikro: number; einstandCent: number; posten: { datum: string; stueckMikro: number }[] }>();
  const verkaeufe: Verkauf[] = [];

  for (const b of sortiert) {
    if (b.art === "ausschuettung") continue;
    const s = stand.get(b.isin) ?? { stueckMikro: 0, einstandCent: 0, posten: [] };
    stand.set(b.isin, s);
    if (b.art === "kauf") {
      s.stueckMikro += b.stueckMikro;
      s.einstandCent += b.betragCent + b.gebuehrCent;
      s.posten.push({ datum: b.datum, stueckMikro: b.stueckMikro });
      continue;
    }
    if (s.stueckMikro === 0) continue;
    const menge = Math.min(b.stueckMikro, s.stueckMikro);
    const abgang = menge === s.stueckMikro ? s.einstandCent : Math.round((s.einstandCent * menge) / s.stueckMikro);
    s.stueckMikro -= menge;
    s.einstandCent -= abgang;

    // FIFO: älteste Posten zuerst, Tage gewichtet mit den Stück daraus.
    let rest = menge;
    let tageMalStueck = 0;
    while (rest > 0 && s.posten.length > 0) {
      const p = s.posten[0];
      const teil = Math.min(rest, p.stueckMikro);
      tageMalStueck += tage(p.datum, b.datum) * teil;
      p.stueckMikro -= teil;
      rest -= teil;
      if (p.stueckMikro === 0) s.posten.shift();
    }

    const erloesCent = b.betragCent - b.gebuehrCent;
    const gewinnCent = erloesCent - abgang;
    verkaeufe.push({
      transaktionId: b.transaktionId,
      datum: b.datum,
      isin: b.isin,
      name: b.name,
      stueckMikro: menge,
      erloesCent,
      einstandCent: abgang,
      gewinnCent,
      steuerCent: b.steuerCent,
      rendite: abgang === 0 ? null : gewinnCent / abgang,
      haltetage: Math.round(tageMalStueck / menge),
    });
  }
  return verkaeufe;
}

/** Verkäufe ab dem Beginn des Zeitraums; der Gewinn bleibt aus dem ganzen Verlauf gerechnet. */
export function verkaeufeImZeitraum(verkaeufe: Verkauf[], von: string): Verkauf[] {
  return verkaeufe.filter((v) => v.datum >= von);
}

/** Beste und schlechteste Verkäufe nach Gewinn in Euro; keine Buchung steht in beiden Listen. */
export function besteUndSchlechteste(verkaeufe: Verkauf[], n = 5): { beste: Verkauf[]; schlechteste: Verkauf[] } {
  const sortiert = [...verkaeufe].sort((a, b) => b.gewinnCent - a.gewinnCent || a.datum.localeCompare(b.datum));
  const k = Math.min(n, Math.ceil(sortiert.length / 2));
  const beste = sortiert.slice(0, k);
  const schlechteste = sortiert.slice(k).slice(-Math.min(n, sortiert.length - k)).reverse();
  return { beste, schlechteste };
}

const JAHRE = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Haltedauer lesbar: Tage bis 30, Monate unter einem Jahr, ab 365 Tagen Jahre mit einer Nachkommastelle. */
export function haltedauerText(tage: number): string {
  if (tage < 1) return "unter 1 Tag";
  if (tage <= 30) return tage === 1 ? "1 Tag" : `${tage} Tage`;
  if (tage < 365) {
    const monate = Math.round(tage / 30.44);
    return monate === 1 ? "1 Monat" : `${monate} Monate`;
  }
  return `${JAHRE.format(tage / 365.25)} Jahre`;
}
