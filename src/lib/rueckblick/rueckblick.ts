/**
 * Jahresrückblick je Kalenderjahr. Rechnet nur
 * zusammen, was es schon gibt: Zeitraum, Beiträge je Wertpapier, Monatsraster.
 */

import type { Kurspunkt, Verlaufspunkt } from "../bestand/verlauf";
import type { Buchung } from "../import/parser";
import { zeitraumRechnen } from "../rendite/izf";
import { monatsrasterRechnen } from "../rendite/monate";
import { twrIndex, zahlungenRechnen } from "../rendite/zahlungen";
import { beitraegeRechnen, einzelreihen, type Beitrag } from "../rendite/zerlegung";

export type Rueckblickmonat = { monat: string; rendite: number; teil: boolean };

export type Rueckblick = {
  jahr: number;
  /** Laufendes Jahr, bis zum Stichtag. */
  teil: boolean;
  von: string;
  bis: string;
  anfangCent: number;
  /** Käufe mit Gebühr minus Verkaufserlöse und Ausschüttungen, wie auf `/analyse/rendite`. */
  eingezahltCent: number;
  gewinnCent: number;
  endeCent: number;
  twr: number;
  beste: Beitrag | null;
  /** Nur mit mindestens zwei Wertpapieren, sonst wäre es dasselbe wie `beste`. */
  schlechteste: Beitrag | null;
  besterMonat: Rueckblickmonat | null;
  /** Nur mit mindestens zwei Monaten. */
  schlechtesterMonat: Rueckblickmonat | null;
  kaeufe: number;
  sparplanRaten: number;
  verkaeufe: number;
  /** Monate mit mindestens einem Kauf. */
  kaufmonate: number;
  /** Längste Folge aufeinanderfolgender Monate mit Kauf. */
  kaufmonateFolge: number;
  ausschuettungCent: number;
  gebuehrenCent: number;
  vergleich: { name: string; twr: number; abstandPunkte: number } | null;
};

export type Rueckblickeingabe = {
  buchungen: Buchung[];
  kurse: Record<string, Kurspunkt[]>;
  verlauf: Verlaufspunkt[];
  stichtag: string;
  jahr: number;
  vergleich: { name: string; kurse: Kurspunkt[] } | null;
};

/** Kalenderjahre vom ersten Kauf bis zum Stichtag, älteste zuerst. */
export function rueckblickJahre(buchungen: Buchung[], stichtag: string): number[] {
  if (buchungen.length === 0) return [];
  const erstes = Math.min(...buchungen.map((b) => Number(b.datum.slice(0, 4))));
  const letztes = Number(stichtag.slice(0, 4));
  return Array.from({ length: Math.max(0, letztes - erstes + 1) }, (_, i) => erstes + i);
}

export function rueckblickRechnen({ buchungen, kurse, verlauf, stichtag, jahr, vergleich }: Rueckblickeingabe): Rueckblick | null {
  const von = `${jahr}-01-01`;
  const jahresende = `${jahr}-12-31`;
  const teil = stichtag < jahresende;
  const bis = teil ? stichtag : jahresende;
  if (von > stichtag || !verlauf.some((p) => p.datum <= bis)) return null;

  const zahlungen = zahlungenRechnen(buchungen);
  const w = zeitraumRechnen(verlauf, zahlungen, von, bis);
  // Mit Vortag beginnt die TWR am Vortag des Jahres, sonst am ersten Tag des Depots.
  const start = [...verlauf].reverse().find((p) => p.datum < von)?.datum ?? w.von;

  const beitraege = beitraegeRechnen(einzelreihen(buchungen, kurse, stichtag), w.von, bis, w.gewinnCent);
  const monate = (monatsrasterRechnen(twrIndex(verlauf, zahlungen)).find((z) => z.jahr === jahr)?.monate ?? [])
    .map((m, i) => (m ? { monat: `${jahr}-${String(i + 1).padStart(2, "0")}`, rendite: m.rendite, teil: m.teil } : null))
    .filter((m): m is Rueckblickmonat => m !== null)
    .sort((a, c) => c.rendite - a.rendite);

  const imJahr = buchungen.filter((b) => b.datum >= von && b.datum <= bis);
  const kaeufe = imJahr.filter((b) => b.art === "kauf");
  const monateMitKauf = new Set(kaeufe.map((b) => Number(b.datum.slice(5, 7))));

  return {
    jahr,
    teil,
    von: w.von,
    bis,
    anfangCent: w.anfangswertCent,
    eingezahltCent: w.nettozuflussCent,
    gewinnCent: w.gewinnCent,
    endeCent: w.endwertCent,
    twr: w.twr,
    beste: beitraege[0] ?? null,
    schlechteste: beitraege.length >= 2 ? beitraege.at(-1)! : null,
    besterMonat: monate[0] ?? null,
    schlechtesterMonat: monate.length >= 2 ? monate.at(-1)! : null,
    kaeufe: kaeufe.length,
    sparplanRaten: kaeufe.filter((b) => b.sparplan).length,
    verkaeufe: imJahr.filter((b) => b.art === "verkauf").length,
    kaufmonate: monateMitKauf.size,
    kaufmonateFolge: laengsteFolge(monateMitKauf),
    ausschuettungCent: imJahr.filter((b) => b.art === "ausschuettung").reduce((s, b) => s + b.betragCent, 0),
    gebuehrenCent: imJahr.reduce((s, b) => s + b.gebuehrCent, 0),
    vergleich: vergleichRechnen(vergleich, start, bis, w.twr),
  };
}

function laengsteFolge(monate: Set<number>): number {
  let beste = 0;
  let lauf = 0;
  for (let m = 1; m <= 12; m += 1) {
    lauf = monate.has(m) ? lauf + 1 : 0;
    beste = Math.max(beste, lauf);
  }
  return beste;
}

/** Kursrendite des Vergleichs vom TWR-Start bis zum Ende; vor dem Beginn der Reihe gilt ihr erster Kurs. */
function vergleichRechnen(vergleich: Rueckblickeingabe["vergleich"], start: string, bis: string, twr: number): Rueckblick["vergleich"] {
  if (!vergleich || vergleich.kurse.length === 0) return null;
  const kursAm = (tag: string) => [...vergleich.kurse].reverse().find(([d]) => d <= tag)?.[1] ?? vergleich.kurse[0][1];
  const a = kursAm(start);
  if (!(a > 0)) return null;
  const v = kursAm(bis) / a - 1;
  return { name: vergleich.name, twr: v, abstandPunkte: twr - v };
}
