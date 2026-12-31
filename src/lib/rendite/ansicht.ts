/**
 * Alles, was der Tab „Rendite“ zeigt. Gerechnet wird nur der globale Zeitraum; Monatsraster,
 * Jahresbilanzen und Risiko gelten über die ganze Zeit.
 */

import type { Kurspunkt, Verlaufspunkt } from "../bestand/verlauf";
import { spanne, type Spanne, type Zeitraumname } from "../zeitraum/zeitraum";
import { drawdownRechnen } from "./drawdown";
import { tagesfaktorRechnen, zeitraumRechnen, type Zeitraumwerte } from "./izf";
import { monatsrasterRechnen, type Jahreszeile } from "./monate";
import { risikoRechnen, volleMonate, type Risiko } from "./risiko";
import { schattendepotRechnen } from "./schatten";
import { twrIndex, type Indexpunkt, type Zahlung } from "./zahlungen";
import { beitraegeRechnen, jahresbilanzRechnen, type Beitrag, type Einzelreihe, type Jahresbilanz } from "./zerlegung";

/** Wertpapier, mit dem das Depot verglichen wird. Die Liste kommt aus den Einstellungen. */
export type Vergleich = { name: string; isin: string };

export type Vergleichswerte = {
  name: string;
  isin: string;
  /** Tageswerte in Cent, auf denselben Tagen wie das Depot; leer ohne Kursreihe. */
  punkte: number[];
  endwertCent: number | null;
  rendite: number | null;
  /** Depot minus Schattendepot. */
  abstandCent: number | null;
  /** Zeitgewichtete Rendite des Vergleichs-ETFs auf den investierten Tagen des Zeitraums. */
  twr: number | null;
  /** TWR Depot minus TWR Vergleich. Nicht aus dem IZF: Der schlägt bei „rein, raus, wieder rein“ extrem aus. */
  abstandPunkte: number | null;
  fehlbetragCent: number;
  fehler: string | null;
};

export type Zeitraumansicht = {
  spanne: Spanne;
  verfuegbar: boolean;
  werte: Zeitraumwerte | null;
  /** Rendite, die angezeigt wird: unter 365 Tagen im Zeitraum, sonst p.a. */
  rendite: number | null;
  hochgerechnet: boolean;
  tage: string[];
  depot: number[];
  eingezahlt: number[];
  vergleiche: Vergleichswerte[];
  drawdown: { maximal: number; hoch: string | null; tief: string | null; aktuell: number; reihe: number[] };
  /** Gewinn je ETF im Zeitraum; zusammen der Gewinn des Depots. */
  beitraege: Beitrag[];
};

export type Renditeansicht = {
  stichtag: string;
  zeitraum: Zeitraumansicht;
  monate: Jahreszeile[];
  /** Jahresrendite der Vergleiche je ISIN, auf denselben Tagen wie das Depot. */
  vergleichJahre: Record<string, Record<number, number>>;
  /** Kennzahlen aus vollen Monaten, Depot und Vergleiche auf denselben investierten Tagen. */
  risiko: { name: string; risiko: Risiko | null }[];
  /** Eingezahlt und gewachsen je Kalenderjahr. */
  jahre: Jahresbilanz[];
};

export type Vergleichskurse = Record<string, { punkte: Kurspunkt[]; fehler?: string }>;

export function renditeansichtRechnen(
  verlauf: Verlaufspunkt[],
  zahlungen: Zahlung[],
  vergleichskurse: Vergleichskurse,
  stichtag: string,
  einzeln: Einzelreihe[] = [],
  name: Zeitraumname = "Max",
  vergleichsliste: Vergleich[] = [],
): Renditeansicht {
  const index = twrIndex(verlauf, zahlungen);
  const s = spanne(name, stichtag, verlauf[0]?.datum ?? null);

  const zeitraum = ((): Zeitraumansicht => {
    const von = s.von;
    if (verlauf.length === 0) return leer(s);
    const werte = zeitraumRechnen(verlauf, zahlungen, von, stichtag);
    const start = werte.zahlungen[0]?.datum ?? werte.von;
    const ausschnitt = verlauf.filter((p) => p.datum >= start && p.datum <= stichtag);
    const tage = ausschnitt.map((p) => p.datum);

    const fluss = new Map(werte.zahlungen.map((z) => [z.datum, z.cent]));
    let summe = 0;
    const eingezahlt = tage.map((t) => (summe += fluss.get(t) ?? 0));

    const hochgerechnet = werte.tage >= 365;
    const rendite = hochgerechnet ? werte.izfPa : werte.izfZeitraum;

    const vergleiche = vergleichsliste.map((v): Vergleichswerte => {
      const kurse = vergleichskurse[v.isin];
      const basis = { name: v.name, isin: v.isin, fehlbetragCent: 0 };
      if (!kurse || kurse.punkte.length === 0) {
        return { ...basis, punkte: [], endwertCent: null, rendite: null, abstandCent: null, twr: null, abstandPunkte: null, fehler: kurse?.fehler ?? "keine Kursreihe" };
      }
      const schatten = schattendepotRechnen(werte.zahlungen, kurse.punkte, stichtag);
      const nachTag = new Map(schatten.punkte.map((p) => [p.datum, p.wertCent]));
      const punkte = tage.map((t) => nachTag.get(t) ?? 0);
      const endwertCent = punkte.at(-1) ?? 0;
      const g = tagesfaktorRechnen(schatten.zahlungen, endwertCent, stichtag);
      const vergleichsrendite = g === null ? null : hochgerechnet ? endlich(g ** 365 - 1) : g ** werte.tage - 1;
      const kursindex = investierterKursindex(kurse.punkte, verlauf);
      const am = (datum: string) => [...kursindex].reverse().find((x) => x.datum <= datum)?.index ?? 1;
      const vergleichsTwr = am(stichtag) / am(tage[0]) - 1;
      return {
        ...basis,
        punkte,
        endwertCent,
        rendite: vergleichsrendite,
        abstandCent: werte.endwertCent - endwertCent,
        twr: vergleichsTwr,
        abstandPunkte: werte.twr - vergleichsTwr,
        fehlbetragCent: schatten.fehlbetragCent,
        fehler: null,
      };
    });

    const d = drawdownRechnen(index.filter((x) => x.datum >= start && x.datum <= stichtag));
    return {
      spanne: s,
      verfuegbar: true,
      werte,
      rendite,
      hochgerechnet,
      tage,
      depot: ausschnitt.map((p) => p.wertCent),
      eingezahlt,
      vergleiche,
      drawdown: { maximal: d.maximal, hoch: d.hoch, tief: d.tief, aktuell: d.aktuell, reihe: d.reihe.map((x) => x.abstand) },
      beitraege: beitraegeRechnen(einzeln, von, stichtag, werte.gewinnCent),
    };
  })();

  // Tage, an denen Geld im Depot lag. Leere Strecken sind keine Nullmonate.
  const investiert = new Set(verlauf.filter((p) => p.wertCent > 0).map((p) => p.datum));
  const vergleichRaster = vergleichsliste.map((v) => {
    const kurse = vergleichskurse[v.isin]?.punkte ?? [];
    const reihe = kurse.length === 0 ? [] : investierterKursindex(kurse, verlauf);
    return { v, jahre: monatsrasterRechnen(reihe.filter((x) => investiert.has(x.datum))) };
  });
  const vergleichJahre = Object.fromEntries(
    vergleichRaster.map(({ v, jahre }) => [v.isin, Object.fromEntries(jahre.map((j) => [j.jahr, j.jahrRendite]))]),
  ) as Record<string, Record<number, number>>;

  const monate = monatsrasterRechnen(index.filter((x) => investiert.has(x.datum)));
  const risiko = [
    { name: "Depot", risiko: risikoRechnen(volleMonate(monate)) },
    ...vergleichRaster.map(({ v, jahre }) => ({ name: v.name, risiko: risikoRechnen(volleMonate(jahre)) })),
  ];
  return { stichtag, zeitraum, monate, vergleichJahre, risiko, jahre: jahresbilanzRechnen(verlauf, zahlungen, stichtag) };
}

/**
 * Kursindex des Vergleichs-ETFs auf den Tagen des Depots, verkettet nur über
 * Tage, an deren Vortag Geld im Depot lag. Vor Beginn der Reihe gilt ihr erster Kurs.
 */
function investierterKursindex(kurse: Kurspunkt[], verlauf: Verlaufspunkt[]): Indexpunkt[] {
  let k = 0;
  let index = 1;
  let vorkurs: number | null = null;
  return verlauf.map((p, i) => {
    while (k + 1 < kurse.length && kurse[k + 1][0] <= p.datum) k += 1;
    const kurs = kurse[k][1];
    if (vorkurs !== null && verlauf[i - 1].wertCent > 0) index *= kurs / vorkurs;
    vorkurs = kurs;
    return { datum: p.datum, index };
  });
}

const endlich = (x: number) => (Number.isFinite(x) ? x : null);

function leer(spanne: Spanne): Zeitraumansicht {
  return {
    spanne,
    verfuegbar: false,
    werte: null,
    rendite: null,
    hochgerechnet: false,
    tage: [],
    depot: [],
    eingezahlt: [],
    vergleiche: [],
    drawdown: { maximal: 0, hoch: null, tief: null, aktuell: 0, reihe: [] },
    beitraege: [],
  };
}
