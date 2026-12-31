/** Zeitraum für Übersicht und Rendite. Er steht in der Adresse (`?z=1J`). */

import { datum } from "../formate";

export const ZEITRAEUME = ["1M", "3M", "YTD", "1J", "3J", "Max"] as const;
export type Zeitraumname = (typeof ZEITRAEUME)[number];

/** Ohne Wahl: die ganze Zeit. */
export const ZEITRAUM_VORGABE: Zeitraumname = "Max";

const MONATE: Partial<Record<Zeitraumname, number>> = { "1M": 1, "3M": 3, "1J": 12, "3J": 36 };

export type Spanne = { name: Zeitraumname; von: string; bis: string; gekuerzt: boolean };

export function zeitraumAusWahl(wert: string | string[] | undefined): Zeitraumname {
  return (ZEITRAEUME as readonly string[]).includes(String(wert)) ? (wert as Zeitraumname) : ZEITRAUM_VORGABE;
}

/**
 * Erster Tag eines Zeitraums. 1M, 3M, 1J und 3J enden am Stichtag und beginnen am Tag nach demselben Datum
 * vor n Monaten (am Monatsende auf dessen letzten Tag gekürzt), YTD am 1. Januar. `null`, wenn das Depot
 * jünger ist als der Zeitraum; Max beginnt am ersten Tag.
 */
export function zeitraumBeginn(name: Zeitraumname, stichtag: string, erster: string): string | null {
  if (name === "Max") return erster;
  const von = name === "YTD" ? `${stichtag.slice(0, 4)}-01-01` : plusTage(minusMonate(stichtag, MONATE[name]!), 1);
  return von >= erster ? von : null;
}

/**
 * Beginn und Ende des Zeitraums; ist das Depot jünger, beginnt er am ersten Tag und gilt als gekürzt.
 * `erster` ist `null`, wenn es noch keine Buchungen gibt: dann nichts zu kürzen, die Spanne ist nur der Stichtag.
 */
export function spanne(name: Zeitraumname, stichtag: string, erster: string | null): Spanne {
  if (erster === null) return { name, von: stichtag, bis: stichtag, gekuerzt: false };
  const von = zeitraumBeginn(name, stichtag, erster);
  return { name, von: von ?? erster, bis: stichtag, gekuerzt: von === null };
}

/** Hinweis bei gekürzter Spanne, z. B. „Das Depot beginnt erst am 17.03.2025, gezeigt ab dann.“ */
export function gekuerztText(s: Spanne, wer: string): string | null {
  return s.gekuerzt ? `${wer} beginnt erst am ${datum(s.von)}, gezeigt ab dann.` : null;
}

function minusMonate(iso: string, n: number): string {
  const [j, m, t] = iso.split("-").map(Number);
  const ziel = new Date(Date.UTC(j, m - 1 - n, 1));
  const letzter = new Date(Date.UTC(ziel.getUTCFullYear(), ziel.getUTCMonth() + 1, 0)).getUTCDate();
  ziel.setUTCDate(Math.min(t, letzter));
  return ziel.toISOString().slice(0, 10);
}

function plusTage(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
