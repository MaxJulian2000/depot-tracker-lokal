/**
 * Steuer je Jahr fürs ganze Konto: Töpfe, Pauschbetrag, Steuer, Abgleich mit dem
 * Export. Dazu, was ein Verkauf heute kostet und wie viel Gewinn noch steuerfrei ist.
 *
 * Vereinfachung: Die Bank verrechnet über das Jahr laufend und erstattet. Hier wird
 * das Jahr als Ganzes verrechnet; das Ergebnis am Jahresende ist dasselbe.
 * Quellensteuer auf ausländische Dividenden wird nicht angerechnet.
 */

import type { Steuerjahr } from "@/lib/import/steuerjahre";
import { nachTeilfreistellung, STEUERREGEL_VORGABE, type Steuerregel } from "./annahmen";
import type { Etfjahr, Tranche } from "./etf";
import { STUECK_EINHEIT } from "@/lib/zahlen";

export type Etfeingabe = { isin: string; name: string; tfBp: number; jahre: Etfjahr[]; tranchen: Tranche[]; wertCent: number };

/** Steuerpflichtige ETF-Beträge eines Jahres, nach Teilfreistellung. */
export type Etfanteil = { ertraegeCent: number; verlusteCent: number };

export function etfAnteil(etfs: Etfeingabe[], jahr: number): Etfanteil {
  let ertraegeCent = 0;
  let verlusteCent = 0;
  for (const e of etfs) {
    const j = e.jahre.find((x) => x.jahr === jahr);
    const vorjahr = e.jahre.find((x) => x.jahr === jahr - 1);
    // Die Vorabpauschale des Vorjahres fließt am 2. Januar zu, nur wenn sie fertig gerechnet ist.
    const vorab = vorjahr && !vorjahr.vorabGeschaetzt ? vorjahr.vorabCent : 0;
    ertraegeCent += nachTeilfreistellung((j?.gewinnCent ?? 0) + (j?.ausschuettungCent ?? 0) + vorab, e.tfBp);
    verlusteCent += nachTeilfreistellung(j?.verlustCent ?? 0, e.tfBp);
  }
  return { ertraegeCent, verlusteCent };
}

export type Jahresrechnung = {
  jahr: number;
  aktienSaldoCent: number;
  sonstigeSaldoCent: number;
  verlustvortragAktienCent: number;
  verlustvortragSonstigeCent: number;
  steuerpflichtigCent: number;
  pauschbetragGenutztCent: number;
  steuerGerechnetCent: number;
  steuerExportCent: number;
  /** Weitere Erträge im allgemeinen Topf, die dieses Jahr noch steuerfrei bleiben. */
  spielraumCent: number;
};

type Topfstand = { aktien: number; sonstige: number };

/** Ein Jahr verrechnen. `vortrag` sind offene Verluste aus dem Vorjahr (positiv). */
export function jahrVerrechnen(
  konto: Pick<Steuerjahr, "aktienGewinnCent" | "aktienVerlustCent" | "sonstigeErtraegeCent" | "sonstigeVerlusteCent">,
  etf: Etfanteil,
  vortrag: Topfstand,
  regel: Steuerregel = STEUERREGEL_VORGABE,
) {
  let aktien = konto.aktienGewinnCent - konto.aktienVerlustCent - vortrag.aktien;
  let sonstige = konto.sonstigeErtraegeCent + etf.ertraegeCent - konto.sonstigeVerlusteCent - etf.verlusteCent - vortrag.sonstige;
  // Aktienverluste nur gegen Aktiengewinne (§ 20 Abs. 6 Satz 4 EStG).
  const neuAktien = aktien < 0 ? -aktien : 0;
  if (aktien < 0) aktien = 0;
  // Allgemeine Verluste dürfen auch Aktiengewinne mindern.
  if (sonstige < 0) {
    const ausgleich = Math.min(-sonstige, aktien);
    aktien -= ausgleich;
    sonstige += ausgleich;
  }
  const neuSonstige = sonstige < 0 ? -sonstige : 0;
  const steuerpflichtig = Math.max(0, sonstige) + aktien;
  const genutzt = Math.min(regel.pauschbetragCent, steuerpflichtig);
  return {
    aktienSaldo: aktien,
    sonstigeSaldo: Math.max(0, sonstige),
    vortrag: { aktien: neuAktien, sonstige: neuSonstige },
    steuerpflichtig,
    genutzt,
    steuer: Math.round((steuerpflichtig - genutzt) * regel.satz),
    spielraum: regel.pauschbetragCent - genutzt + neuSonstige,
  };
}

export function jahreRechnen(
  konto: Steuerjahr[],
  etfs: Etfeingabe[],
  bisJahr: number,
  regel: Steuerregel = STEUERREGEL_VORGABE,
): Jahresrechnung[] {
  const jahre = new Set<number>(konto.map((k) => k.jahr));
  for (const e of etfs) for (const j of e.jahre) jahre.add(j.jahr);
  jahre.add(bisJahr);
  const liste = [...jahre].filter((j) => j <= bisJahr).sort((a, b) => a - b);

  let vortrag: Topfstand = { aktien: 0, sonstige: 0 };
  return liste.map((jahr) => {
    const k = konto.find((x) => x.jahr === jahr) ?? {
      aktienGewinnCent: 0,
      aktienVerlustCent: 0,
      sonstigeErtraegeCent: 0,
      sonstigeVerlusteCent: 0,
      steuerCent: 0,
    };
    const r = jahrVerrechnen(k, etfAnteil(etfs, jahr), vortrag, regel);
    vortrag = r.vortrag;
    return {
      jahr,
      aktienSaldoCent: r.aktienSaldo,
      sonstigeSaldoCent: r.sonstigeSaldo,
      verlustvortragAktienCent: r.vortrag.aktien,
      verlustvortragSonstigeCent: r.vortrag.sonstige,
      steuerpflichtigCent: r.steuerpflichtig,
      pauschbetragGenutztCent: r.genutzt,
      steuerGerechnetCent: r.steuer,
      steuerExportCent: "steuerCent" in k ? k.steuerCent : 0,
      spielraumCent: r.spielraum,
    };
  });
}

export type Verkaufssteuer = {
  isin: string;
  /** Gewinn vor Teilfreistellung, nach Abzug versteuerter Vorabpauschalen. */
  gewinnCent: number;
  /** Mehrsteuer im laufenden Jahr, wenn heute alles verkauft würde. */
  steuerCent: number;
};

/** Gewinn eines Verkaufs aus den ältesten Tranchen; `stueckMikro` null = alles. */
function trancheGewinn(tranchen: Tranche[], wertJeStueckCent: number, stueckMikro: number | null): { gewinn: number; stueck: number } {
  let offen = stueckMikro ?? Number.POSITIVE_INFINITY;
  let gewinn = 0;
  let stueck = 0;
  for (const t of tranchen) {
    if (offen <= 0) break;
    const nimm = Math.min(offen, t.stueckMikro);
    const anteil = nimm / t.stueckMikro;
    gewinn += Math.round((wertJeStueckCent * nimm) / STUECK_EINHEIT - t.einstandCent * anteil - t.vorabCent * anteil);
    stueck += nimm;
    offen -= nimm;
  }
  return { gewinn, stueck };
}

const wertJeStueck = (e: Etfeingabe) => {
  const stueck = e.tranchen.reduce((s, t) => s + t.stueckMikro, 0);
  return stueck > 0 ? (e.wertCent * STUECK_EINHEIT) / stueck : 0;
};

/** Mehrsteuer im laufenden Jahr, wenn ein ETF heute ganz verkauft würde. */
export function verkaufssteuerRechnen(
  konto: Steuerjahr[],
  etfs: Etfeingabe[],
  jahr: number,
  regel: Steuerregel = STEUERREGEL_VORGABE,
): Verkaufssteuer[] {
  const basis = jahreRechnen(konto, etfs, jahr, regel);
  const ohne = basis.at(-1)!.steuerGerechnetCent;
  return etfs
    .filter((e) => e.tranchen.length > 0)
    .map((e) => {
      const { gewinn } = trancheGewinn(e.tranchen, wertJeStueck(e), null);
      const mit = etfs.map((x) => (x === e ? mitVerkauf(x, jahr, gewinn) : x));
      const steuer = jahreRechnen(konto, mit, jahr, regel).at(-1)!.steuerGerechnetCent - ohne;
      return { isin: e.isin, gewinnCent: gewinn, steuerCent: steuer };
    });
}

function mitVerkauf(e: Etfeingabe, jahr: number, gewinn: number): Etfeingabe {
  const jahre = e.jahre.some((j) => j.jahr === jahr)
    ? e.jahre.map((j) => (j.jahr === jahr ? { ...j } : j))
    : [...e.jahre, { jahr, gewinnCent: 0, verlustCent: 0, ausschuettungCent: 0, vorabCent: 0, vorabGeschaetzt: false, vorabFehlt: null }];
  const j = jahre.find((x) => x.jahr === jahr)!;
  if (gewinn >= 0) j.gewinnCent += gewinn;
  else j.verlustCent += -gewinn;
  return { ...e, jahre };
}

export type Ausschoepfung = {
  isin: string;
  name: string;
  /** Verkaufen und sofort zurückkaufen, Verkaufswert in Cent. */
  verkaufCent: number;
  stueckMikro: number;
  gewinnCent: number;
};

/**
 * Wie viel je ETF verkauft und zurückgekauft werden kann, ohne dass Steuer anfällt.
 * Tranchen vom ältesten an, bis der steuerpflichtige Gewinn den Spielraum füllt.
 */
export function ausschoepfenRechnen(spielraumCent: number, etfs: Etfeingabe[]): Ausschoepfung[] {
  if (spielraumCent <= 0) return [];
  const vorschlaege: Ausschoepfung[] = [];
  for (const e of etfs) {
    const kurs = wertJeStueck(e);
    if (kurs <= 0) continue;
    // Brutto-Gewinn, der nach Teilfreistellung genau den Spielraum ergibt.
    // Zwei Cent Abstand fangen die Rundung je Tranche ab.
    const ziel = Math.floor((spielraumCent * 10_000) / (10_000 - e.tfBp)) - 2;
    let stueck = 0;
    let gewinn = 0;
    for (const t of e.tranchen) {
      const gewinnTranche = (kurs * t.stueckMikro) / STUECK_EINHEIT - t.einstandCent - t.vorabCent;
      if (gewinnTranche <= 0) break; // FIFO: Eine Verlusttranche vorne verhindert den Weg.
      const ganz = gewinn + gewinnTranche;
      if (ganz <= ziel) {
        gewinn = ganz;
        stueck += t.stueckMikro;
        continue;
      }
      const teil = Math.floor(((ziel - gewinn) / gewinnTranche) * t.stueckMikro);
      stueck += teil;
      gewinn += (gewinnTranche * teil) / t.stueckMikro;
      break;
    }
    if (stueck <= 0) continue;
    const pruef = trancheGewinn(e.tranchen, kurs, stueck);
    vorschlaege.push({
      isin: e.isin,
      name: e.name,
      verkaufCent: Math.round((kurs * stueck) / STUECK_EINHEIT),
      stueckMikro: stueck,
      gewinnCent: pruef.gewinn,
    });
  }
  return vorschlaege.sort((a, b) => b.gewinnCent - a.gewinnCent);
}
