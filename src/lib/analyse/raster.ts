/**
 * Beträge je Monat als Raster Jahr × Monat, für Kapital und Verkäufe.
 * Ein Monat vor dem ersten oder nach dem letzten Monat des Bereichs ist `null` (leer, nicht 0).
 */

export type Rasterzeile = {
  jahr: number;
  /** Zwölf Monate; `null` außerhalb des Bereichs. */
  monate: (number | null)[];
  gesamtCent: number;
  /** Durchschnitt je Monat über die Monate im Bereich. */
  mittelCent: number;
};

export type Raster = { zeilen: Rasterzeile[]; summeCent: number; monate: number };

/** Summiert `cent` je Monat von `vonMonat` bis `bisMonat` (je „JJJJ-MM“), beide eingeschlossen. Einträge außerhalb fallen weg. */
export function rasterRechnen(eintraege: { datum: string; cent: number }[], vonMonat: string, bisMonat: string): Raster {
  if (vonMonat > bisMonat) return { zeilen: [], summeCent: 0, monate: 0 };
  const jeMonat = new Map<string, number>();
  for (const e of eintraege) {
    const m = e.datum.slice(0, 7);
    if (m < vonMonat || m > bisMonat) continue;
    jeMonat.set(m, (jeMonat.get(m) ?? 0) + e.cent);
  }
  const zeilen: Rasterzeile[] = [];
  let summeCent = 0;
  let anzahl = 0;
  for (let jahr = Number(vonMonat.slice(0, 4)); jahr <= Number(bisMonat.slice(0, 4)); jahr++) {
    const monate = Array.from({ length: 12 }, (_, i) => {
      const m = `${jahr}-${String(i + 1).padStart(2, "0")}`;
      return m < vonMonat || m > bisMonat ? null : (jeMonat.get(m) ?? 0);
    });
    const imBereich = monate.filter((x): x is number => x !== null);
    const gesamtCent = imBereich.reduce((s, x) => s + x, 0);
    zeilen.push({ jahr, monate, gesamtCent, mittelCent: Math.round(gesamtCent / imBereich.length) });
    summeCent += gesamtCent;
    anzahl += imBereich.length;
  }
  return { zeilen, summeCent, monate: anzahl };
}

/** Alle Monate „JJJJ-MM“ von `vonMonat` bis `bisMonat`, beide eingeschlossen; leer, wenn der Bereich rückwärts läuft. */
export function monateZwischen(vonMonat: string, bisMonat: string): string[] {
  const monate: string[] = [];
  let jahr = Number(vonMonat.slice(0, 4));
  let monat = Number(vonMonat.slice(5, 7));
  for (;;) {
    const m = `${jahr}-${String(monat).padStart(2, "0")}`;
    if (m > bisMonat) return monate;
    monate.push(m);
    monat = monat === 12 ? 1 : monat + 1;
    if (monat === 1) jahr++;
  }
}
