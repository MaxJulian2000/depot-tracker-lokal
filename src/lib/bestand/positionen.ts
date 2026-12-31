/**
 * Positionen aus Buchungen: Stück, Einstand und realisierter Gewinn je ISIN.
 *
 * Einstand als gleitender Durchschnitt, wie Trade Republic ihn anzeigt:
 * Ein Kauf erhöht den Einstand um Betrag plus Gebühr, ein Verkauf nimmt den
 * Anteil heraus, der den verkauften Stücken entspricht.
 */

import type { Buchung, Klasse } from "../import/parser";

export type Position = {
  isin: string;
  name: string;
  klasse: Klasse;
  stueckMikro: number;
  /** Einstand der noch gehaltenen Stücke in Cent, inklusive Kaufgebühren. */
  einstandCent: number;
  /** Summe aller Verkaufserlöse minus Gebühren minus abgegangenem Einstand, vor Steuer. */
  realisiertCent: number;
  /** Gezahlte Steuer aus Verkäufen in Cent. */
  steuerCent: number;
  ersterKauf: string;
  letzteBuchung: string;
  offen: boolean;
};

export class BestandFehler extends Error {}

export function positionenRechnen(buchungen: Buchung[]): Position[] {
  const sortiert = [...buchungen].sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt));
  const nachIsin = new Map<string, Position>();

  for (const b of sortiert) {
    if (b.art === "ausschuettung") continue;

    let p = nachIsin.get(b.isin);
    if (!p) {
      if (b.art === "verkauf") {
        throw new BestandFehler(`Verkauf von ${b.isin} am ${b.datum} ohne vorherigen Kauf.`);
      }
      p = {
        isin: b.isin,
        name: b.name,
        klasse: b.klasse,
        stueckMikro: 0,
        einstandCent: 0,
        realisiertCent: 0,
        steuerCent: 0,
        ersterKauf: b.datum,
        letzteBuchung: b.datum,
        offen: true,
      };
      nachIsin.set(b.isin, p);
    }

    p.name = b.name || p.name;
    p.letzteBuchung = b.datum;

    if (b.art === "kauf") {
      p.stueckMikro += b.stueckMikro;
      p.einstandCent += b.betragCent + b.gebuehrCent;
      continue;
    }

    if (b.stueckMikro > p.stueckMikro) {
      throw new BestandFehler(
        `Verkauf von ${b.isin} am ${b.datum}: mehr Stück verkauft als im Bestand.`,
      );
    }
    const abgang =
      b.stueckMikro === p.stueckMikro
        ? p.einstandCent
        : Math.round((p.einstandCent * b.stueckMikro) / p.stueckMikro);
    p.stueckMikro -= b.stueckMikro;
    p.einstandCent -= abgang;
    p.realisiertCent += b.betragCent - b.gebuehrCent - abgang;
    p.steuerCent += b.steuerCent;
  }

  for (const p of nachIsin.values()) p.offen = p.stueckMikro > 0;
  return [...nachIsin.values()];
}
