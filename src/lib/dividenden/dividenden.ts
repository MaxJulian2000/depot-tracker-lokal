/**
 * Ausschüttungen des Depots, nur aus den Buchungen des Exports. Beträge netto: Betrag minus Gebühr minus
 * Steuer, also was aufs Konto kam (wie Positionsseite und Rendite).
 */

import { monateZwischen, rasterRechnen, type Raster } from "../analyse/raster";
import type { Position } from "../bestand/positionen";
import type { Buchung, Klasse } from "../import/parser";
import { zeitraumBeginn } from "../zeitraum/zeitraum";

export type Auszahlung = {
  datum: string;
  isin: string;
  name: string;
  bruttoCent: number;
  gebuehrCent: number;
  steuerCent: number;
  nettoCent: number;
};

export type Einordnung = "ausschuettend" | "thesaurierend" | "ohne";

export type Dividendenzeile = {
  isin: string;
  name: string;
  klasse: Klasse;
  /** Heute noch im Depot. */
  offen: boolean;
  imZeitraumCent: number;
  letzte12Cent: number;
  /** Einstand der gehaltenen Stücke; 0 bei verkauften. */
  einstandCent: number;
  /** Letzte 12 Monate geteilt durch den Einstand; `null` bei verkauften. */
  rendite: number | null;
  /** Datum der letzten Ausschüttung. */
  letzte: string | null;
  anzahl: number;
};

export type Stapelteil = { schluessel: string; cent: number };
/** Eine Säule: Monat „JJJJ-MM“ oder Jahr „JJJJ“, Teile in der Reihenfolge von `stapel`, nur Teile über 0. */
export type Saeule = { schluessel: string; teile: Stapelteil[]; summeCent: number };
export type Stapelname = { schluessel: string; name: string };

export type Dividenden = {
  kopf: {
    imZeitraumCent: number;
    /** Zahl der Ausschüttungen im Zeitraum; 0 heißt: dort kam nichts. */
    imZeitraumAnzahl: number;
    letzte12Cent: number;
    mittelJeMonatCent: number;
    /** Durch so viele Monate geteilt: 12, bei jüngerem Depot die Kalendermonate seit dem ersten Kauf. */
    mittelMonate: number;
    renditeAufEinstand: number | null;
  };
  zeilen: Dividendenzeile[];
  /** Gehaltene Fonds, die laut Profil thesaurieren und nie ausgeschüttet haben. */
  thesaurierend: number;
  /** Gehaltene Positionen ohne Ausschüttung und ohne Angabe „ausschüttend“, etwa Aktien ohne Dividende. */
  ohne: number;
  /** Alle Ausschüttungen, die neueste zuerst. */
  auszahlungen: Auszahlung[];
  /** Reihenfolge und Namen der Stapel; höchstens sieben Positionen, dann „Weitere“. */
  stapel: Stapelname[];
  monatlich: Saeule[];
  jaehrlich: Saeule[];
  kumuliert: Saeule[];
  raster: Raster;
};

const EINZELN = 7;
const WEITERE = "weitere";

/** Beginn der letzten 12 Monate, wie der Zeitraum 1J. */
export function letzte12Beginn(stichtag: string): string {
  return zeitraumBeginn("1J", stichtag, "0000-01-01")!;
}

/**
 * Ausschüttend, wenn die Position je ausgeschüttet hat oder ein Fonds laut Profil ausschüttet. Thesaurierend nur
 * ein Fonds laut Profil, der nie ausgeschüttet hat. Alles andere ist „ohne“ (Aktie ohne Dividende, ETC, Fonds ohne Profil).
 */
export function einordnen(klasse: Klasse, hatAusschuettung: boolean, thesaurierend: boolean | null): Einordnung {
  if (hatAusschuettung) return "ausschuettend";
  if (klasse !== "fonds" || thesaurierend === null) return "ohne";
  return thesaurierend ? "thesaurierend" : "ausschuettend";
}

export function dividendenRechnen(e: {
  buchungen: Buchung[];
  positionen: Position[];
  stichtag: string;
  /** Beginn des Zeitraums. */
  von: string;
  /** Ertragsverwendung laut Fondsprofil: `true` thesaurierend, `false` ausschüttend, `null` unbekannt. */
  ertrag: Map<string, boolean | null>;
}): Dividenden {
  const { buchungen, positionen, stichtag, von, ertrag } = e;
  const auszahlungen: Auszahlung[] = buchungen
    .filter((b) => b.art === "ausschuettung" && b.datum <= stichtag)
    .map((b) => ({
      datum: b.datum,
      isin: b.isin,
      name: b.name,
      bruttoCent: b.betragCent,
      gebuehrCent: b.gebuehrCent,
      steuerCent: b.steuerCent,
      nettoCent: b.betragCent - b.gebuehrCent - b.steuerCent,
    }))
    .sort((a, b) => b.datum.localeCompare(a.datum) || a.name.localeCompare(b.name));
  const beginn12 = letzte12Beginn(stichtag);
  const imZeitraum = auszahlungen.filter((a) => a.datum >= von);
  const letzte12 = auszahlungen.filter((a) => a.datum >= beginn12);
  const summe = (liste: Auszahlung[]) => liste.reduce((s, a) => s + a.nettoCent, 0);
  const jeIsin = (liste: Auszahlung[]) => {
    const m = new Map<string, number>();
    for (const a of liste) m.set(a.isin, (m.get(a.isin) ?? 0) + a.nettoCent);
    return m;
  };
  const zeitraumVon = jeIsin(imZeitraum);
  const zwoelfVon = jeIsin(letzte12);

  // Positionen aus dem Bestand, dazu jede ISIN mit Ausschüttung (Name aus der neuesten Zahlung).
  const bestand = new Map(positionen.map((p) => [p.isin, p]));
  const alleIsins = [...new Set([...positionen.map((p) => p.isin), ...auszahlungen.map((a) => a.isin)])];
  const zeilen: Dividendenzeile[] = [];
  let thesaurierend = 0;
  let ohne = 0;
  for (const isin of alleIsins) {
    const p = bestand.get(isin);
    const eigene = auszahlungen.filter((a) => a.isin === isin);
    const offen = p?.offen ?? false;
    const klasse = p?.klasse ?? buchungen.find((b) => b.isin === isin)!.klasse;
    const art = einordnen(klasse, eigene.length > 0, ertrag.get(isin) ?? null);
    if (art !== "ausschuettend") {
      if (offen && art === "thesaurierend") thesaurierend++;
      if (offen && art === "ohne") ohne++;
      continue;
    }
    if (!offen && eigene.length === 0) continue;
    // Nach dem Verkauf aller Stücke ist der Einstand 0 (`positionenRechnen`).
    const einstandCent = p?.einstandCent ?? 0;
    const letzte12Cent = zwoelfVon.get(isin) ?? 0;
    zeilen.push({
      isin,
      name: eigene[0]?.name ?? p!.name,
      klasse,
      offen,
      imZeitraumCent: zeitraumVon.get(isin) ?? 0,
      letzte12Cent,
      einstandCent,
      rendite: offen && einstandCent > 0 ? letzte12Cent / einstandCent : null,
      letzte: eigene[0]?.datum ?? null,
      anzahl: eigene.length,
    });
  }
  zeilen.sort((a, b) => b.imZeitraumCent - a.imZeitraumCent || b.letzte12Cent - a.letzte12Cent || a.name.localeCompare(b.name));

  const gehalten = zeilen.filter((z) => z.offen);
  const einstand = gehalten.reduce((s, z) => s + z.einstandCent, 0);
  const ersterTag = buchungen.reduce<string | null>((m, b) => (m === null || b.datum < m ? b.datum : m), null);
  const mittelMonate = ersterTag === null ? 1 : Math.max(1, Math.min(12, monateZwischen(ersterTag.slice(0, 7), stichtag.slice(0, 7)).length));
  const letzte12Cent = summe(letzte12);

  // Stapel: die größten sieben mit Zahlungen im Zeitraum einzeln; sind es mehr als acht, der Rest zusammen. Auch
  // eine Position, deren Zahlungen sich im Zeitraum aufheben, bekommt ihren Stapel, sonst fehlte sie in den Säulen.
  const mitBetrag = zeilen.filter((z) => zeitraumVon.has(z.isin));
  const einzeln = mitBetrag.length <= EINZELN + 1 ? mitBetrag : mitBetrag.slice(0, EINZELN);
  const rest = mitBetrag.length - einzeln.length;
  const stapel: Stapelname[] = [
    ...einzeln.map((z) => ({ schluessel: z.isin, name: z.name })),
    ...(rest > 0 ? [{ schluessel: WEITERE, name: `Weitere (${rest})` }] : []),
  ];
  const stapelVon = (isin: string) => (einzeln.some((z) => z.isin === isin) ? isin : WEITERE);
  const reihenfolge = stapel.map((s) => s.schluessel);
  const saeule = (schluessel: string, teile: Map<string, number>): Saeule => {
    const liste = reihenfolge.filter((k) => (teile.get(k) ?? 0) !== 0).map((k) => ({ schluessel: k, cent: teile.get(k)! }));
    return { schluessel, teile: liste, summeCent: liste.reduce((s, t) => s + t.cent, 0) };
  };
  const gruppieren = (schluessel: (a: Auszahlung) => string) => {
    const m = new Map<string, Map<string, number>>();
    for (const a of imZeitraum) {
      const k = schluessel(a);
      const teile = m.get(k) ?? new Map<string, number>();
      const s = stapelVon(a.isin);
      teile.set(s, (teile.get(s) ?? 0) + a.nettoCent);
      m.set(k, teile);
    }
    return m;
  };
  const monate = monateZwischen(von.slice(0, 7), stichtag.slice(0, 7));
  const jeMonat = gruppieren((a) => a.datum.slice(0, 7));
  const jeJahr = gruppieren((a) => a.datum.slice(0, 4));
  const monatlich = monate.map((m) => saeule(m, jeMonat.get(m) ?? new Map()));
  const jahre: string[] = [];
  for (let j = Number(von.slice(0, 4)); j <= Number(stichtag.slice(0, 4)); j++) jahre.push(String(j));
  const jaehrlich = jahre.map((j) => saeule(j, jeJahr.get(j) ?? new Map()));
  const laufend = new Map<string, number>();
  const kumuliert = monatlich.map((s) => {
    for (const t of s.teile) laufend.set(t.schluessel, (laufend.get(t.schluessel) ?? 0) + t.cent);
    return saeule(s.schluessel, laufend);
  });

  return {
    kopf: {
      imZeitraumCent: summe(imZeitraum),
      imZeitraumAnzahl: imZeitraum.length,
      letzte12Cent,
      mittelJeMonatCent: Math.round(letzte12Cent / mittelMonate),
      mittelMonate,
      renditeAufEinstand: einstand > 0 ? gehalten.reduce((s, z) => s + z.letzte12Cent, 0) / einstand : null,
    },
    zeilen,
    thesaurierend,
    ohne,
    auszahlungen,
    stapel,
    monatlich,
    jaehrlich,
    kumuliert,
    raster: rasterRechnen(
      imZeitraum.map((a) => ({ datum: a.datum, cent: a.nettoCent })),
      von.slice(0, 7),
      stichtag.slice(0, 7),
    ),
  };
}
