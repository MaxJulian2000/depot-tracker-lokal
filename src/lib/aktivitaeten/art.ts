import type { Buchung } from "../import/parser";

/** Arten in Listen und Filtern. Der Export kennt nur Kauf; eine Sparplanrate ist ein Kauf mit Sparplan-Marke. */
export const AKTIVITAETSARTEN = ["kauf", "sparplanrate", "verkauf", "ausschuettung"] as const;
export type Aktivitaetsart = (typeof AKTIVITAETSARTEN)[number];

export const ARTNAME: Record<Aktivitaetsart, string> = {
  kauf: "Kauf",
  sparplanrate: "Sparplanrate",
  verkauf: "Verkauf",
  ausschuettung: "Ausschüttung",
};

export function aktivitaetsart(b: Pick<Buchung, "art" | "sparplan">): Aktivitaetsart {
  if (b.art === "kauf") return b.sparplan ? "sparplanrate" : "kauf";
  return b.art;
}
