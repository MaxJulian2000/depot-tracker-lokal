/**
 * Interner Zinsfuß (geldgewichtete Rendite) und die Kennzahlen eines Zeitraums.
 */

import type { Verlaufspunkt } from "../bestand/verlauf";
import { twrIndex, type Zahlung } from "./zahlungen";

const TAG_MS = 86_400_000;
const tageZwischen = (von: string, bis: string) =>
  Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / TAG_MS);

/**
 * Zins, bei dem die aufgezinsten Einzahlungen den Endwert treffen:
 * Σ c_i · g^(T−t_i) = Endwert, mit dem Tagesfaktor g. Gelöst wird auf g, nicht
 * auf den Jahreszins: Kurze Zeiträume ergeben hochgerechnet Zahlen jenseits
 * jeder Schranke, der Tagesfaktor bleibt zwischen 0 und 2. Bisektion, weil sie
 * bei Totalverlust nicht abspringt wie Newton. `null` ohne Lösung.
 */
export function tagesfaktorRechnen(zahlungen: Zahlung[], endwertCent: number, endtag: string): number | null {
  if (zahlungen.length === 0 || endwertCent <= 0) return null;
  const teile = zahlungen.map((z) => ({ cent: z.cent, tage: tageZwischen(z.datum, endtag) }));
  const f = (g: number) => teile.reduce((s, t) => s + t.cent * g ** t.tage, 0) - endwertCent;

  let unten = 1e-9;
  // Bei langer Laufzeit sprengt 2^Tage die größte darstellbare Zahl (ab 1.024 Tagen); die Schranke sinkt dann mit.
  let oben = Math.min(2, 10 ** (280 / Math.max(1, ...teile.map((t) => t.tage))));
  let fu = f(unten);
  const fo = f(oben);
  if (!Number.isFinite(fu) || !Number.isFinite(fo) || fu * fo > 0) return null;
  for (let i = 0; i < 200 && oben - unten > 1e-15; i++) {
    const mitte = (unten + oben) / 2;
    const fm = f(mitte);
    if (fm === 0) return mitte;
    if (fu * fm < 0) oben = mitte;
    else {
      unten = mitte;
      fu = fm;
    }
  }
  return (unten + oben) / 2;
}

/** Jährlicher IZF; `null` ohne Lösung oder wenn die Hochrechnung keine endliche Zahl ergibt. */
export function izfRechnen(zahlungen: Zahlung[], endwertCent: number, endtag: string): number | null {
  const g = tagesfaktorRechnen(zahlungen, endwertCent, endtag);
  if (g === null) return null;
  const pa = g ** 365 - 1;
  return Number.isFinite(pa) ? pa : null;
}

export type Zeitraumwerte = {
  /** Erster Tag, dessen Ergebnis zählt. */
  von: string;
  bis: string;
  tage: number;
  /** Zahlungen im Zeitraum; der Wert am Vortag des Beginns steht als erste Einzahlung darin. */
  zahlungen: Zahlung[];
  anfangswertCent: number;
  endwertCent: number;
  /** Eingezahlt minus ausgezahlt im Zeitraum, ohne den Anfangswert. */
  nettozuflussCent: number;
  gewinnCent: number;
  twr: number;
  izfPa: number | null;
  /** IZF umgerechnet auf die Länge des Zeitraums. */
  izfZeitraum: number | null;
};

/**
 * Kennzahlen von `von` bis `bis`. Liegt `von` vor dem ersten Tag, beginnt der
 * Zeitraum am ersten Tag mit Anfangswert null.
 */
export function zeitraumRechnen(
  verlauf: Verlaufspunkt[],
  zahlungen: Zahlung[],
  von: string,
  bis: string,
): Zeitraumwerte {
  const bisPunkt = [...verlauf].reverse().find((p) => p.datum <= bis);
  const vortag = [...verlauf].reverse().find((p) => p.datum < von);
  const start = vortag?.datum ?? verlauf[0]?.datum ?? von;
  const anfangswertCent = vortag?.wertCent ?? 0;
  const endwertCent = bisPunkt?.wertCent ?? 0;

  const imZeitraum = zahlungen.filter((z) => (vortag ? z.datum > start : z.datum >= start) && z.datum <= bis);
  const mitAnfang = vortag && anfangswertCent > 0 ? [{ datum: start, cent: anfangswertCent }, ...imZeitraum] : imZeitraum;

  const index = twrIndex(verlauf, zahlungen);
  const indexAm = (datum: string) => [...index].reverse().find((x) => x.datum <= datum)?.index ?? 1;
  const twr = indexAm(bis) / (vortag ? indexAm(start) : 1) - 1;

  const nettozuflussCent = imZeitraum.reduce((s, z) => s + z.cent, 0);
  const tage = tageZwischen(start, bis);
  const g = tagesfaktorRechnen(mitAnfang, endwertCent, bis);
  const pa = g === null ? null : g ** 365 - 1;
  const izfPa = pa !== null && Number.isFinite(pa) ? pa : null;
  return {
    von: vortag ? von : start,
    bis,
    tage,
    zahlungen: mitAnfang,
    anfangswertCent,
    endwertCent,
    nettozuflussCent,
    gewinnCent: endwertCent - anfangswertCent - nettozuflussCent,
    twr,
    izfPa,
    izfZeitraum: g === null ? null : g ** tage - 1,
  };
}
