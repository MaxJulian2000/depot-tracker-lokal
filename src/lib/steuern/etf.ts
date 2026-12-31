/**
 * Steuerlicher Verlauf eines ETF: realisierte Gewinne nach FIFO, Ausschüttungen und
 * Vorabpauschale je Jahr, alles vor Teilfreistellung. Kauftranchen tragen die schon
 * versteuerten Vorabpauschalen mit, sie mindern den Gewinn beim Verkauf
 * (§ 19 Abs. 1 InvStG).
 */

import type { Kurspunkt } from "@/lib/bestand/verlauf";
import type { Buchung } from "@/lib/import/parser";
import { STUECK_EINHEIT } from "@/lib/zahlen";

export type Tranche = { datum: string; stueckMikro: number; einstandCent: number; vorabCent: number };

export type Etfjahr = {
  jahr: number;
  gewinnCent: number;
  verlustCent: number;
  ausschuettungCent: number;
  /** Vorabpauschale dieses Jahres. Fließt am 2. Januar des Folgejahres zu. */
  vorabCent: number;
  /** Laufendes Jahr: mit dem heutigen Kurs statt dem Jahresendkurs gerechnet. */
  vorabGeschaetzt: boolean;
  /** Grund, falls die Vorabpauschale nicht gerechnet werden konnte. */
  vorabFehlt: string | null;
};

export type Etfsteuer = { jahre: Etfjahr[]; tranchen: Tranche[] };

/** Letzter Kurs am oder vor `datum`; null, wenn die Reihe später beginnt. */
export function kursAm(kurse: Kurspunkt[], datum: string): number | null {
  let wert: number | null = null;
  for (const [d, k] of kurse) {
    if (d > datum) break;
    wert = k;
  }
  return wert;
}

/**
 * Auf Cent runden, nachdem Gleitkommareste unter einem Millionstel Cent entfernt sind:
 * 100 · 2,53 % · 0,7 ergibt sonst 1,77099999… statt 1,771 und kippt eine halbe Cent-Rundung.
 */
const rundeCent = (x: number) => Math.round(Number(x.toFixed(6)));

/** Volle Monate vor dem Erwerbsmonat (§ 18 Abs. 2 InvStG): Kauf im Juli → 6. */
const monateVorKauf = (datum: string, jahr: number) => (Number(datum.slice(0, 4)) < jahr ? 0 : Number(datum.slice(5, 7)) - 1);

export function etfSteuerRechnen(
  buchungen: Buchung[],
  kurse: Kurspunkt[],
  basiszins: Record<number, number>,
  thesaurierend: boolean | null,
  stichtag: string,
): Etfsteuer {
  const sortiert = [...buchungen].sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt));
  const tranchen: Tranche[] = [];
  const jahre = new Map<number, Etfjahr>();
  const jahrVon = (jahr: number) => {
    let j = jahre.get(jahr);
    if (!j) {
      j = { jahr, gewinnCent: 0, verlustCent: 0, ausschuettungCent: 0, vorabCent: 0, vorabGeschaetzt: false, vorabFehlt: null };
      jahre.set(jahr, j);
    }
    return j;
  };
  const bestand = () => tranchen.reduce((s, t) => s + t.stueckMikro, 0);
  /** Ausschüttung je Stück im Jahr, in Cent je Mikro-Anteil · Einheit, für den Deckel. */
  const ausschuettungJeStueck = new Map<number, number>();

  const ersterJahr = sortiert.length ? Number(sortiert[0].datum.slice(0, 4)) : Number(stichtag.slice(0, 4));
  const letztesJahr = Number(stichtag.slice(0, 4));
  let i = 0;

  for (let jahr = ersterJahr; jahr <= letztesJahr; jahr += 1) {
    for (; i < sortiert.length && Number(sortiert[i].datum.slice(0, 4)) === jahr; i += 1) {
      const b = sortiert[i];
      if (b.art === "kauf") {
        tranchen.push({ datum: b.datum, stueckMikro: b.stueckMikro, einstandCent: b.betragCent + b.gebuehrCent, vorabCent: 0 });
      } else if (b.art === "verkauf") {
        let offen = b.stueckMikro;
        let einstand = 0;
        let vorab = 0;
        while (offen > 0 && tranchen.length > 0) {
          const t = tranchen[0];
          const nimm = Math.min(offen, t.stueckMikro);
          const e = Math.round((t.einstandCent * nimm) / t.stueckMikro);
          const v = Math.round((t.vorabCent * nimm) / t.stueckMikro);
          einstand += e;
          vorab += v;
          t.einstandCent -= e;
          t.vorabCent -= v;
          t.stueckMikro -= nimm;
          offen -= nimm;
          if (t.stueckMikro === 0) tranchen.shift();
        }
        const ergebnis = b.betragCent - b.gebuehrCent - einstand - vorab;
        if (ergebnis >= 0) jahrVon(jahr).gewinnCent += ergebnis;
        else jahrVon(jahr).verlustCent += -ergebnis;
      } else {
        jahrVon(jahr).ausschuettungCent += b.betragCent;
        const stueck = bestand();
        if (stueck > 0) {
          ausschuettungJeStueck.set(jahr, (ausschuettungJeStueck.get(jahr) ?? 0) + (b.betragCent * STUECK_EINHEIT) / stueck);
        }
      }
    }

    // Vorabpauschale für die Anteile, die am Jahresende noch da sind.
    if (tranchen.length === 0 || thesaurierend === false) continue;
    const j = jahrVon(jahr);
    const zins = basiszins[jahr];
    const laufend = jahr === letztesJahr;
    const anfang = kursAm(kurse, `${jahr - 1}-12-31`);
    const ende = kursAm(kurse, laufend ? stichtag : `${jahr}-12-31`);
    if (zins === undefined) {
      j.vorabFehlt = `Basiszins ${jahr} fehlt`;
      continue;
    }
    if (anfang === null || ende === null) {
      j.vorabFehlt = "Kurs zum Jahresanfang fehlt";
      continue;
    }
    // Je ganzes Stück in Cent: Basisertrag, gedeckelt auf Mehrbetrag plus Ausschüttungen, minus Ausschüttungen.
    const aus = (ausschuettungJeStueck.get(jahr) ?? 0) / 100;
    const basis = anfang * (zins / 100) * 0.7;
    const jeStueckEuro = Math.max(0, Math.min(basis, ende - anfang + aus) - aus);
    j.vorabGeschaetzt = laufend;
    for (const t of tranchen) {
      const zwoelftel = 12 - monateVorKauf(t.datum, jahr);
      const cent = rundeCent((jeStueckEuro * 100 * t.stueckMikro * zwoelftel) / (STUECK_EINHEIT * 12));
      j.vorabCent += cent;
      // Nur abgeschlossene Jahre sind versteuert und mindern später den Gewinn.
      if (!laufend) t.vorabCent += cent;
    }
  }

  return { jahre: [...jahre.values()].sort((a, b) => a.jahr - b.jahr), tranchen };
}

/**
 * Buchungen für die Fonds-Rechnung (Vorabpauschale, Teilfreistellung). Aktien und Derivate stehen
 * schon im Aktientopf aus den Kontozeilen (`steuerjahre`), ETCs und Anleihen sind keine Fonds.
 */
export const fondsBuchungen = (buchungen: Buchung[]): Buchung[] => buchungen.filter((b) => b.klasse === "fonds");
