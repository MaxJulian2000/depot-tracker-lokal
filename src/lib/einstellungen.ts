/** Persönliche Angaben aus `daten/einstellungen.json`. Alles ist freiwillig; Fehler nennen das Feld. */

import { ISIN } from "./import/parser";
import type { Vergleich } from "./rendite/ansicht";
import { steuerprofilFehler, STEUERPROFIL_VORGABE, type Steuerprofil } from "./steuern/annahmen";

export type Fondsangabe = { teilfreistellungProzent?: number; thesaurierend?: boolean };
/** Vorgabe für die Zielseite. */
export type Ziel = { betragEuro: number; jahr: number };
export type Einstellungen = { steuerprofil: Steuerprofil; vergleiche: Vergleich[]; fonds: Record<string, Fondsangabe>; ziel: Ziel | null; etcs: string[] };
export const EINSTELLUNGEN_VORGABE: Einstellungen = { steuerprofil: STEUERPROFIL_VORGABE, vergleiche: [], fonds: {}, ziel: null, etcs: [] };

const objekt = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

export function einstellungenLesen(text: string): Einstellungen {
  const roh: unknown = JSON.parse(text);
  if (!objekt(roh)) throw new Error("Erwartet wird ein Objekt in geschweiften Klammern.");
  const euro = roh.freistellungsauftragEuro ?? STEUERPROFIL_VORGABE.freistellungCent / 100;
  const kirche = roh.kirchensteuerProzent ?? 0;
  if (typeof euro !== "number" || typeof kirche !== "number") throw new Error("freistellungsauftragEuro und kirchensteuerProzent müssen Zahlen sein.");
  const steuerprofil = { freistellungCent: Math.round(euro * 100), kirchensteuerBp: Math.round(kirche * 100) } as Steuerprofil;
  const fehler = steuerprofilFehler(steuerprofil);
  if (fehler) throw new Error(fehler);

  const vergleiche = roh.vergleiche ?? [];
  if (!Array.isArray(vergleiche) || vergleiche.length > 3) throw new Error("vergleiche: eine Liste mit höchstens drei Einträgen.");
  const liste = vergleiche.map((v: unknown): Vergleich => {
    if (!objekt(v) || typeof v.name !== "string" || typeof v.isin !== "string" || !ISIN.test(v.isin)) throw new Error("vergleiche: Jeder Eintrag braucht name und isin.");
    return { name: v.name, isin: v.isin };
  });

  const fondsRoh = roh.fonds ?? {};
  if (!objekt(fondsRoh)) throw new Error("fonds: erwartet wird ein Objekt je ISIN.");
  const fonds: Record<string, Fondsangabe> = {};
  for (const [isin, f] of Object.entries(fondsRoh)) {
    if (!ISIN.test(isin) || !objekt(f)) throw new Error(`fonds: „${isin}“ ist keine ISIN mit Angaben.`);
    const tf = f.teilfreistellungProzent;
    if (tf !== undefined && (typeof tf !== "number" || tf < 0 || tf > 80)) throw new Error(`fonds ${isin}: teilfreistellungProzent zwischen 0 und 80.`);
    if (f.thesaurierend !== undefined && typeof f.thesaurierend !== "boolean") throw new Error(`fonds ${isin}: thesaurierend ist true oder false.`);
    fonds[isin] = { teilfreistellungProzent: tf, thesaurierend: f.thesaurierend };
  }
  let ziel: Ziel | null = null;
  if (roh.ziel !== undefined) {
    const z = roh.ziel;
    if (!objekt(z) || typeof z.betragEuro !== "number" || !(z.betragEuro > 0) || !Number.isInteger(z.jahr) || (z.jahr as number) < 2000 || (z.jahr as number) > 2150) {
      throw new Error("ziel: braucht betragEuro (größer als null) und jahr (vierstellig).");
    }
    ziel = { betragEuro: z.betragEuro, jahr: z.jahr as number };
  }
  const etcs = roh.etcs ?? [];
  if (!Array.isArray(etcs) || !etcs.every((x: unknown) => typeof x === "string" && ISIN.test(x))) throw new Error("etcs: eine Liste aus ISINs.");
  return { steuerprofil, vergleiche: liste, fonds, ziel, etcs };
}
