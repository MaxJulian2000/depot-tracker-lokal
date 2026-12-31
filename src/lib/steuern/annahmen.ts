/**
 * Steuerwerte. Jeder mit Quelle; Basiszins wird jedes Jahr neu festgesetzt und hier
 * nachgetragen.
 */

/** Abgeltungsteuer 25 % plus Solidaritätszuschlag 5,5 % darauf (§ 32d EStG, SolZG), ohne Kirchensteuer. */
export const STEUERSATZ = 0.26375;

/** Sparer-Pauschbetrag einer ledigen Person (§ 20 Abs. 9 EStG), ganz bei diesem Konto. */
export const PAUSCHBETRAG_CENT = 100_000;

/**
 * Freistellungsauftrag und Kirchensteuer je Depot. Ohne
 * gespeichertes Profil gilt die Vorgabe: ganzer Pauschbetrag, keine Kirchensteuer.
 */
export type Steuerprofil = { freistellungCent: number; kirchensteuerBp: 0 | 800 | 900 };
export const STEUERPROFIL_VORGABE: Steuerprofil = { freistellungCent: PAUSCHBETRAG_CENT, kirchensteuerBp: 0 };
/** Über 1.000 € nur bei Zusammenveranlagung (§ 20 Abs. 9 Satz 2 EStG); geprüft wird nur die Obergrenze. */
export const FREISTELLUNG_MAX_CENT = 200_000;
export const KIRCHENSTEUER_BP = [0, 800, 900] as const;

/** Zulässige Grenzen. Gibt Fehler als Text zurück. */
export function steuerprofilFehler(p: Steuerprofil): string | null {
  if (!Number.isSafeInteger(p.freistellungCent) || p.freistellungCent < 0 || p.freistellungCent > FREISTELLUNG_MAX_CENT) {
    return "Freistellungsauftrag: 0 bis 2.000 €.";
  }
  if (!(KIRCHENSTEUER_BP as readonly number[]).includes(p.kirchensteuerBp)) return "Kirchensteuer: keine, 8 % oder 9 %.";
  return null;
}

/**
 * Gesamtsatz auf Kapitalerträge (§ 32d Abs. 1 EStG): Abgeltungsteuer e / (4 + k), darauf
 * Solidaritätszuschlag 5,5 % und Kirchensteuer k. Ohne Kirchensteuer 26,375 %.
 */
export function steuersatz(kirchensteuerBp: number): number {
  const k = kirchensteuerBp / 10_000;
  return (1 + 0.055 + k) / (4 + k);
}

/** Pauschbetrag und Satz, mit denen die Jahresrechnung arbeitet. */
export type Steuerregel = { pauschbetragCent: number; satz: number };
export const STEUERREGEL_VORGABE: Steuerregel = { pauschbetragCent: PAUSCHBETRAG_CENT, satz: STEUERSATZ };
export const steuerregel = (p: Steuerprofil): Steuerregel => ({ pauschbetragCent: p.freistellungCent, satz: steuersatz(p.kirchensteuerBp) });

/**
 * Basiszins für die Vorabpauschale in Prozent (§ 18 Abs. 4 InvStG, BMF-Schreiben jeweils im Januar).
 * 2024: 2,29 %, 2025: 2,53 %, 2026: 3,20 % (BMF vom 13.01.2026).
 */
export const BASISZINS: Record<number, number> = { 2024: 2.29, 2025: 2.53, 2026: 3.2 };

/**
 * Teilfreistellung in Basispunkten aus dem Anlageschwerpunkt (§ 20 InvStG):
 * Aktienfonds 30 %, Mischfonds 15 %, sonst 0. Unbekannt: 30 %, mit Hinweis.
 */
export function teilfreistellungBp(schwerpunkt: string | null | undefined): { bp: number; geschaetzt: boolean } {
  if (!schwerpunkt) return { bp: 3000, geschaetzt: true };
  const s = schwerpunkt.toLowerCase();
  if (s.startsWith("aktien")) return { bp: 3000, geschaetzt: false };
  if (s.startsWith("multi-asset") || s.startsWith("gemischt") || s.startsWith("mischfonds")) return { bp: 1500, geschaetzt: false };
  return { bp: 0, geschaetzt: false };
}

/** Steuerpflichtiger Teil nach Teilfreistellung, auf Cent gerundet. */
export const nachTeilfreistellung = (cent: number, tfBp: number) => Math.round((cent * (10_000 - tfBp)) / 10_000);
