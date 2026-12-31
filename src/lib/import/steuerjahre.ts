/**
 * Jahressummen fürs ganze Konto, für Pauschbetrag und Verlusttöpfe. Gespeichert
 * werden nur Summen je Jahr, keine Einzelposten, keine Namen, keine Gegenparteien.
 * Wertpapierkennungen leben nur während des Lesens im Speicher (FIFO je Aktie).
 *
 * ETFs (`FUND`) stehen nicht hier, sie kommen aus den Buchungen. Krypto ist eine
 * private Veräußerung (§ 23 EStG) und zählt nicht zu den Kapitalerträgen.
 */

import { csvZeilen } from "./csv";
import { zuCent, zuMikroStueck } from "../zahlen";

export type Steuerjahr = {
  jahr: number;
  /** Aktientopf, § 20 Abs. 6 EStG: Verluste nur mit Aktiengewinnen verrechenbar. */
  aktienGewinnCent: number;
  aktienVerlustCent: number;
  /** Zinsen, Aktiendividenden, Gewinne aus Derivaten. */
  sonstigeErtraegeCent: number;
  sonstigeVerlusteCent: number;
  /** Summe der Spalte `tax`, positiv = gezahlt, inklusive Erstattungen und ETFs. */
  steuerCent: number;
};

export type Steuerlesung = {
  jahre: Steuerjahr[];
  /** Verkäufe, für die nicht genug Käufe im Export stehen. Einstand dort 0. */
  verkaeufeOhneKauf: number;
};

type Lot = { stueckMikro: number; einstandCent: number };

const TRADING = new Set(["STOCK", "DERIVATIVE"]);
const HANDEL = new Set(["BUY", "SELL", "BONUS_ISSUE"]);

export function steuerjahreLesen(text: string): Steuerlesung {
  const zeilen = csvZeilen(text);
  if (zeilen.length === 0) return { jahre: [], verkaeufeOhneKauf: 0 };
  const kopf = zeilen[0].map((s) => s.trim());
  const spalte = Object.fromEntries(kopf.map((name, i) => [name, i])) as Record<string, number>;

  const roh = zeilen.slice(1).map((z) => {
    const feld = (name: string) => (spalte[name] === undefined ? "" : (z[spalte[name]] ?? "").trim());
    return {
      zeitpunkt: feld("datetime"),
      jahr: Number(feld("date").slice(0, 4)),
      typ: feld("type"),
      klasse: feld("asset_class"),
      kennung: feld("symbol"),
      stueck: feld("shares"),
      betrag: feld("amount"),
      gebuehr: feld("fee"),
      steuer: feld("tax"),
      waehrung: feld("currency"),
    };
  });
  // FIFO braucht die zeitliche Reihenfolge, der Export ist absteigend sortiert.
  roh.sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt));

  const jahre = new Map<number, Steuerjahr>();
  const jahrVon = (jahr: number) => {
    let j = jahre.get(jahr);
    if (!j) {
      j = { jahr, aktienGewinnCent: 0, aktienVerlustCent: 0, sonstigeErtraegeCent: 0, sonstigeVerlusteCent: 0, steuerCent: 0 };
      jahre.set(jahr, j);
    }
    return j;
  };
  const lots = new Map<string, Lot[]>();
  let verkaeufeOhneKauf = 0;

  for (const r of roh) {
    if (!Number.isInteger(r.jahr) || r.jahr < 2000 || r.jahr > 2100) continue;
    if (r.waehrung && r.waehrung !== "EUR") continue;
    const cent = (s: string) => (s === "" ? 0 : zuCent(s));

    if (r.steuer !== "" && cent(r.steuer) !== 0) jahrVon(r.jahr).steuerCent += 0 - cent(r.steuer);

    if (TRADING.has(r.klasse) && r.kennung && HANDEL.has(r.typ)) {
      const stueck = r.stueck === "" ? 0 : Math.abs(zuMikroStueck(r.stueck));
      const liste = lots.get(r.kennung) ?? [];
      lots.set(r.kennung, liste);
      if ((r.typ === "BUY" || r.typ === "BONUS_ISSUE") && stueck > 0) {
        // Gratisaktien ohne Einstand: überzeichnet den Gewinn beim Verkauf leicht.
        liste.push({ stueckMikro: stueck, einstandCent: Math.abs(cent(r.betrag)) + Math.abs(cent(r.gebuehr)) });
      } else if (r.typ === "SELL" && stueck > 0) {
        const erloes = Math.abs(cent(r.betrag)) - Math.abs(cent(r.gebuehr));
        let offen = stueck;
        let einstand = 0;
        while (offen > 0 && liste.length > 0) {
          const lot = liste[0];
          const nimm = Math.min(offen, lot.stueckMikro);
          const anteil = Math.round((lot.einstandCent * nimm) / lot.stueckMikro);
          einstand += anteil;
          lot.einstandCent -= anteil;
          lot.stueckMikro -= nimm;
          offen -= nimm;
          if (lot.stueckMikro === 0) liste.shift();
        }
        if (offen > 0) verkaeufeOhneKauf += 1;
        const ergebnis = erloes - einstand;
        const j = jahrVon(r.jahr);
        if (r.klasse === "STOCK") {
          if (ergebnis >= 0) j.aktienGewinnCent += ergebnis;
          else j.aktienVerlustCent += -ergebnis;
        } else if (ergebnis >= 0) j.sonstigeErtraegeCent += ergebnis;
        else j.sonstigeVerlusteCent += -ergebnis;
      }
      continue;
    }

    if (r.typ === "INTEREST_PAYMENT" || (r.typ === "DIVIDEND" && r.klasse === "STOCK")) {
      const b = cent(r.betrag);
      // Negative Dividende = Storno einer früheren.
      if (b >= 0) jahrVon(r.jahr).sonstigeErtraegeCent += b;
      else jahrVon(r.jahr).sonstigeVerlusteCent += -b;
    }
  }

  return { jahre: [...jahre.values()].sort((a, b) => a.jahr - b.jahr), verkaeufeOhneKauf };
}
