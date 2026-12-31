import type { Buchung } from "../import/parser";
import { isinAusAdresse } from "../position/kennzahlen";
import { aktivitaetsart, AKTIVITAETSARTEN, type Aktivitaetsart } from "./art";

/** Summenzeile einer Gruppe. Beträge wie in der Spalte „Betrag“: ausgeführter Betrag ohne Gebühr, Ausschüttungen brutto. */
export type Summen = { gekauftCent: number; verkauftCent: number; ausschuettungenCent: number; anzahl: number };
export type Monatsgruppe = { schluessel: string; jahr: string; monat: number; summe: Summen; buchungen: Buchung[] };
export type Jahresgruppe = { jahr: string; summe: Summen; monate: Monatsgruppe[] };

export type Aktivitaetsfilter = { arten: Aktivitaetsart[]; isin: string | null };

const leer = (): Summen => ({ gekauftCent: 0, verkauftCent: 0, ausschuettungenCent: 0, anzahl: 0 });

function zuzaehlen(s: Summen, b: Buchung) {
  if (b.art === "kauf") s.gekauftCent += b.betragCent;
  else if (b.art === "verkauf") s.verkauftCent += b.betragCent;
  else s.ausschuettungenCent += b.betragCent;
  s.anzahl += 1;
}

function addieren(ziel: Summen, quelle: Summen) {
  ziel.gekauftCent += quelle.gekauftCent;
  ziel.verkauftCent += quelle.verkauftCent;
  ziel.ausschuettungenCent += quelle.ausschuettungenCent;
  ziel.anzahl += quelle.anzahl;
}

/** Summen der Buchungen ab `von`, Beträge wie in den Gruppen. */
export function summieren(buchungen: Buchung[], von: string): Summen {
  const s = leer();
  for (const b of buchungen) if (b.datum >= von) zuzaehlen(s, b);
  return s;
}

/** Neueste zuerst: nach Zeitpunkt, bei Gleichstand nach Transaktion, damit die Reihenfolge fest ist. */
const neuesteZuerst = (a: Buchung, b: Buchung) => b.zeitpunkt.localeCompare(a.zeitpunkt) || b.transaktionId.localeCompare(a.transaktionId);

/** Buchungen nach Jahr → Monat, je Gruppe mit Summen; Jahre, Monate und Buchungen neueste zuerst. */
export function aktivitaetenGruppieren(buchungen: Buchung[]): Jahresgruppe[] {
  const monate = new Map<string, Monatsgruppe>();
  for (const b of [...buchungen].sort(neuesteZuerst)) {
    const schluessel = b.datum.slice(0, 7);
    let m = monate.get(schluessel);
    if (!m) {
      m = { schluessel, jahr: schluessel.slice(0, 4), monat: Number(schluessel.slice(5, 7)), summe: leer(), buchungen: [] };
      monate.set(schluessel, m);
    }
    m.buchungen.push(b);
    zuzaehlen(m.summe, b);
  }
  const jahre = new Map<string, Jahresgruppe>();
  for (const m of [...monate.values()].sort((a, b) => b.schluessel.localeCompare(a.schluessel))) {
    let j = jahre.get(m.jahr);
    if (!j) {
      j = { jahr: m.jahr, summe: leer(), monate: [] };
      jahre.set(m.jahr, j);
    }
    j.monate.push(m);
    addieren(j.summe, m.summe);
  }
  return [...jahre.values()];
}

/** Art und Position verbunden mit „und“; eine leere Artliste heißt alle Arten. */
export function aktivitaetenFiltern(buchungen: Buchung[], filter: Aktivitaetsfilter): Buchung[] {
  const arten = new Set(filter.arten);
  return buchungen.filter((b) => (arten.size === 0 || arten.has(aktivitaetsart(b))) && (filter.isin === null || b.isin === filter.isin));
}

const erster = (w: string | string[] | undefined) => (Array.isArray(w) ? w[0] : w);

/** Filter aus `?art=kauf,verkauf&isin=…`; Unbekanntes fällt weg, Arten in fester Reihenfolge. */
export function filterAusAdresse(parameter: Record<string, string | string[] | undefined>): Aktivitaetsfilter {
  const roh = new Set([parameter.art ?? ""].flat().flatMap((t) => t.split(",")).map((t) => t.trim()));
  const isin = erster(parameter.isin);
  return { arten: AKTIVITAETSARTEN.filter((a) => roh.has(a)), isin: isin ? isinAusAdresse(isin) : null };
}

/** Adresse zum Filter: `?art=kauf,verkauf&isin=…`. Arten und ISIN brauchen keine Kodierung. */
export function filterAdresse(filter: Aktivitaetsfilter): string {
  const teile = [];
  if (filter.arten.length) teile.push(`art=${filter.arten.join(",")}`);
  if (filter.isin) teile.push(`isin=${filter.isin}`);
  return teile.length ? `/aktivitaeten?${teile.join("&")}` : "/aktivitaeten";
}

/** Die neuesten n Buchungen .. */
export function letzteAktivitaeten(buchungen: Buchung[], n: number): Buchung[] {
  return [...buchungen].sort(neuesteZuerst).slice(0, n);
}

/** Zählzeile im Kopf: Anzahl je Art. */
export function artenZaehlen(buchungen: Buchung[]): Record<Aktivitaetsart, number> {
  const zahl = Object.fromEntries(AKTIVITAETSARTEN.map((a) => [a, 0])) as Record<Aktivitaetsart, number>;
  for (const b of buchungen) zahl[aktivitaetsart(b)] += 1;
  return zahl;
}
