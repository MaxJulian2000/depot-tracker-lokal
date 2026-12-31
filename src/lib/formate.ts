/**
 * Formatierer ohne Server-Importe: Client-Komponenten dürfen diese Datei laden,
 * ohne `cacheLife` über die Importkette mitzuziehen.
 */

const EURO = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const PROZENT = new Intl.NumberFormat("de-DE", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STUECK = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: 6 });
const KURS = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const DATUM = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

export const euro = (cent: number) => EURO.format(cent / 100);
/** Mit Vorzeichen, auch bei Gewinn: „+12,30 €". Null ohne Vorzeichen. */
export const euroMitVorzeichen = (cent: number) => (cent > 0 ? "+" : "") + EURO.format(cent / 100);
export const prozentMitVorzeichen = (anteil: number) => (anteil > 0 ? "+" : "") + PROZENT.format(anteil);
export const prozent = (anteil: number) => PROZENT.format(anteil);
export const stueck = (mikro: number) => STUECK.format(mikro / 1_000_000);
export const kurs = (eur: number) => `${KURS.format(eur)} €`;
export const datum = (iso: string) => DATUM.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
const MONAT_JAHR = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });
/** „November 2026“ aus „2026-11“. */
export const monatJahr = (schluessel: string) => MONAT_JAHR.format(new Date(`${schluessel.slice(0, 7)}-01T00:00:00Z`));

/**
 * Kurz für Achsen. `Intl` mit `notation: "compact"` kürzt im Deutschen unter
 * einer Million nicht und lässt dafür eine Nachkommastelle stehen.
 */
export function euroKompakt(cent: number): string {
  const eur = cent / 100;
  const betrag = Math.abs(eur);
  if (betrag >= 1_000_000) return `${(eur / 1_000_000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} Mio. €`;
  if (betrag >= 10_000) return `${Math.round(eur / 1000).toLocaleString("de-DE")} Tsd. €`;
  return `${Math.round(eur).toLocaleString("de-DE")} €`;
}

export type Richtung = "plus" | "minus" | "null";
export const richtung = (wert: number): Richtung => (wert > 0 ? "plus" : wert < 0 ? "minus" : "null");

const PUNKTE = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Differenz zweier Renditen in Prozentpunkten, mit Vorzeichen: „+1,23 Pp.“ */
export const prozentpunkte = (anteil: number) => {
  const wert = Math.round(anteil * 10_000) / 100;
  return `${wert > 0 ? "+" : wert < 0 ? "−" : ""}${PUNKTE.format(Math.abs(wert))} Pp.`;
};
/** Rendite kurz für das Monatsraster: „+1,2“ ohne Prozentzeichen. */
export const renditeKurz = (anteil: number) => {
  const wert = Math.round(anteil * 1000) / 10;
  return `${wert > 0 ? "+" : wert < 0 ? "−" : ""}${Math.abs(wert).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
};
