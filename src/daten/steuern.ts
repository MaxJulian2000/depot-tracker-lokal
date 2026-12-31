/** Steuerseite aus den geladenen Dateien. Fehlende Angaben zu einem Fonds werden angenommen und so gekennzeichnet. */

import { steuernJeJahr, type Steuerzeile } from "@/lib/analyse/steuerjahre";
import { BASISZINS, steuerregel } from "@/lib/steuern/annahmen";
import { etfSteuerRechnen, fondsBuchungen } from "@/lib/steuern/etf";
import { jahreRechnen, verkaufssteuerRechnen, type Jahresrechnung } from "@/lib/steuern/jahre";
import type { Depot } from "./laden";

const TEILFREISTELLUNG_VORGABE = 30;

export type Fondssteuer = {
  isin: string;
  name: string;
  teilfreistellung: number;
  angenommen: boolean;
  vorabVorjahrCent: number;
  vorabLaufendCent: number;
  vorabFehlt: string | null;
  gewinnCent: number;
  verkaufssteuerCent: number;
};

export type Steuerseite = {
  jahr: number;
  jahre: Jahresrechnung[];
  pauschbetragCent: number;
  satz: number;
  fonds: Fondssteuer[];
  jeJahr: Steuerzeile[];
  /** Jahre mit Fonds im Bestand, für die kein Basiszins hinterlegt ist. */
  ohneBasiszins: number[];
};

export function steuernRechnen(d: Depot): Steuerseite {
  const jahr = Number(d.stichtag.slice(0, 4));
  const regel = steuerregel(d.einstellungen.steuerprofil);
  const buchungen = fondsBuchungen(d.buchungen);
  const eingaben = [...new Set(buchungen.map((b) => b.isin))].map((isin) => {
    const angabe = d.einstellungen.fonds[isin] ?? {};
    const eigene = buchungen.filter((b) => b.isin === isin);
    return {
      isin,
      name: d.positionen.find((p) => p.isin === isin)?.name ?? isin,
      wertCent: d.offen.find((p) => p.isin === isin)?.wertCent ?? 0,
      tfBp: Math.round((angabe.teilfreistellungProzent ?? TEILFREISTELLUNG_VORGABE) * 100),
      angenommen: angabe.teilfreistellungProzent === undefined || angabe.thesaurierend === undefined,
      ...etfSteuerRechnen(eigene, d.kurse[isin] ?? [], BASISZINS, angabe.thesaurierend ?? null, d.stichtag),
    };
  });
  const jahre = jahreRechnen(d.konto, eingaben, jahr, regel);
  const verkauf = new Map(verkaufssteuerRechnen(d.konto, eingaben, jahr, regel).map((v) => [v.isin, v]));
  const offen = eingaben.filter((e) => e.tranchen.length > 0);
  const mitFonds = [...new Set(eingaben.flatMap((e) => e.jahre.map((j) => j.jahr)))];
  return {
    jahr,
    jahre,
    pauschbetragCent: regel.pauschbetragCent,
    satz: regel.satz,
    fonds: offen
      .map((e) => {
        const laufend = e.jahre.find((j) => j.jahr === jahr);
        return {
          isin: e.isin,
          name: e.name,
          teilfreistellung: e.tfBp / 10_000,
          angenommen: e.angenommen,
          vorabVorjahrCent: e.jahre.find((j) => j.jahr === jahr - 1)?.vorabCent ?? 0,
          vorabLaufendCent: laufend?.vorabCent ?? 0,
          vorabFehlt: laufend?.vorabFehlt ?? null,
          gewinnCent: verkauf.get(e.isin)?.gewinnCent ?? 0,
          verkaufssteuerCent: verkauf.get(e.isin)?.steuerCent ?? 0,
        };
      })
      .sort((a, b) => b.gewinnCent - a.gewinnCent),
    jeJahr: steuernJeJahr(d.buchungen, d.konto),
    ohneBasiszins: mitFonds.filter((j) => BASISZINS[j] === undefined).sort(),
  };
}
