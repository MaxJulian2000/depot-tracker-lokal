/**
 * Geld in Cent, Stückzahlen in Millionsteln — beides als Ganzzahl. Gleitkomma-
 * Summen über Beträge verlieren Cent, und genau die sieht man im Vergleich mit
 * der Trade-Republic-App.
 */

export const STUECK_STELLEN = 6;
export const STUECK_EINHEIT = 10 ** STUECK_STELLEN;

/**
 * Wandelt eine Dezimalzahl als Text ohne Umweg über Gleitkomma in eine Ganzzahl
 * mit `stellen` Nachkommastellen. Überzählige Stellen werden kaufmännisch gerundet.
 * Leerer Text ergibt 0.
 */
export function dezimalZuGanzzahl(text: string, stellen: number): number {
  const roh = text.trim();
  if (roh === "") return 0;
  if (!/^[+-]?\d+(\.\d+)?$/.test(roh)) throw new Error(`Keine Dezimalzahl: "${text}"`);

  const negativ = roh.startsWith("-");
  const ohneVorzeichen = roh.replace(/^[+-]/, "");
  const [ganz, bruch = ""] = ohneVorzeichen.split(".");

  const vorne = bruch.slice(0, stellen).padEnd(stellen, "0");
  const naechste = bruch.charCodeAt(stellen);
  const aufrunden = naechste >= 53; // "5" bis "9"

  let wert = Number(ganz) * 10 ** stellen + Number(vorne);
  if (aufrunden) wert += 1;
  if (!Number.isSafeInteger(wert)) throw new Error(`Zahl zu groß: "${text}"`);
  return negativ ? -wert : wert;
}

export const zuCent = (text: string) => dezimalZuGanzzahl(text, 2);
export const zuMikroStueck = (text: string) => dezimalZuGanzzahl(text, STUECK_STELLEN);
