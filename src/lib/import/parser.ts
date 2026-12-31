/**
 * Liest den Transaktionsexport von Trade Republic und behält die Wertpapier-
 * Buchungen: Fonds und ETFs, ETCs, Aktien, Anleihen.
 *
 * Der Export enthält das ganze Konto: Kartenzahlungen mit Händler und IBAN,
 * Überweisungen mit Gegenpartei, Krypto, Derivate. Alles außerhalb des Umfangs
 * wird hier verworfen, bevor es irgendwo gespeichert wird — und aus Wertpapier-
 * Zeilen werden nur die Felder übernommen, die `Buchung` kennt.
 */

import { csvZeilen } from "./csv";
import { zuCent, zuMikroStueck } from "../zahlen";

export type Buchungsart = "kauf" | "verkauf" | "ausschuettung";

/** Anlageklasse. Krypto und Derivate gehören nicht zum Umfang (keine Kursquelle). */
export const KLASSEN = ["fonds", "etc", "aktie", "anleihe"] as const;
export type Klasse = (typeof KLASSEN)[number];
export const KLASSE_NAME: Record<Klasse, string> = { fonds: "ETFs und Fonds", etc: "ETCs", aktie: "Aktien", anleihe: "Anleihen" };
export const istKlasse = (x: unknown): x is Klasse => typeof x === "string" && (KLASSEN as readonly string[]).includes(x);

export type Buchung = {
  transaktionId: string;
  /** ISO-Zeitpunkt in UTC, wie im Export. */
  zeitpunkt: string;
  /** Kalendertag JJJJ-MM-TT, wie im Export. */
  datum: string;
  art: Buchungsart;
  isin: string;
  name: string;
  klasse: Klasse;
  /** Stück in Millionsteln, immer positiv. */
  stueckMikro: number;
  /** Ausführungskurs in EUR, nur zur Anzeige. */
  kurs: number;
  /** Ausgeführter Betrag in Cent, immer positiv. Die Art sagt die Richtung; ein Storno ist schon verrechnet. */
  betragCent: number;
  /** Gebühr in Cent, immer positiv. */
  gebuehrCent: number;
  /** Steuer in Cent, positiv = gezahlt, negativ = erstattet. */
  steuerCent: number;
  sparplan: boolean;
};

export type Importergebnis = {
  buchungen: Buchung[];
  zeilenGesamt: number;
  /** Zeilen außerhalb des Umfangs, nie gespeichert. */
  zeilenVerworfen: number;
};

export const PFLICHTSPALTEN = [
  "datetime",
  "date",
  "category",
  "type",
  "asset_class",
  "name",
  "symbol",
  "shares",
  "price",
  "amount",
  "fee",
  "tax",
  "currency",
  "description",
  "transaction_id",
] as const;

/** Aus der ISIN werden Dateinamen und Adressen, deshalb zählt nur die genaue Form. */
export const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

const SPARPLAN_PRAEFIX = "Savings plan execution";

export class ImportFehler extends Error {}

/** `etcs`: ISINs, die im Export als `FUND` stehen, aber ETCs sind. Der Export unterscheidet beide nicht. */
export function exportLesen(text: string, etcs: ReadonlySet<string> = new Set()): Importergebnis {
  const zeilen = csvZeilen(text);
  if (zeilen.length === 0) throw new ImportFehler("Die Datei ist leer.");

  const kopf = zeilen[0].map((s) => s.trim());
  const fehlend = PFLICHTSPALTEN.filter((s) => !kopf.includes(s));
  if (fehlend.length > 0) {
    throw new ImportFehler(`Diese Spalten fehlen im Export: ${fehlend.join(", ")}.`);
  }
  const spalte = Object.fromEntries(kopf.map((name, i) => [name, i])) as Record<string, number>;

  const buchungen: Buchung[] = [];
  /** Ausschüttungen mit negativem Betrag: Storno einer früheren. */
  const stornos: Buchung[] = [];
  let zeilenVerworfen = 0;

  for (let nr = 1; nr < zeilen.length; nr += 1) {
    const roh = zeilen[nr];
    const feld = (name: (typeof PFLICHTSPALTEN)[number]) => (roh[spalte[name]] ?? "").trim();

    const klasse = klasseBestimmen(feld("asset_class"), feld("symbol"), etcs);
    const art = klasse && artBestimmen(feld("type"), feld("shares"));
    if (!klasse || !art) {
      zeilenVerworfen += 1;
      continue;
    }

    if (!ISIN.test(feld("symbol"))) throw new ImportFehler(`Zeile ${nr + 1}: „${feld("symbol")}“ ist keine ISIN.`);
    if (feld("currency") !== "EUR") {
      throw new ImportFehler(`Zeile ${nr + 1}: Währung "${feld("currency")}" wird nicht unterstützt.`);
    }
    const transaktionId = feld("transaction_id");
    if (!transaktionId) throw new ImportFehler(`Zeile ${nr + 1}: transaction_id fehlt.`);

    const stueckMikro = Math.abs(zuMikroStueck(feld("shares")));
    if (stueckMikro === 0 && art !== "ausschuettung") {
      throw new ImportFehler(`Zeile ${nr + 1}: Stückzahl fehlt.`);
    }

    const betrag = zuCent(feld("amount"));
    (art === "ausschuettung" && betrag < 0 ? stornos : buchungen).push({
      transaktionId,
      zeitpunkt: feld("datetime"),
      datum: feld("date"),
      art,
      isin: feld("symbol"),
      name: feld("name").trim(),
      klasse,
      stueckMikro,
      kurs: feld("price") === "" ? 0 : Number(feld("price")),
      betragCent: Math.abs(betrag),
      gebuehrCent: Math.abs(zuCent(feld("fee"))),
      // Im Export ist gezahlte Steuer negativ (Geld geht ab). Hier umgedreht.
      steuerCent: 0 - zuCent(feld("tax")), // nicht -x: aus 0 würde -0
      sparplan: feld("description").startsWith(SPARPLAN_PRAEFIX),
    });
  }

  buchungen.sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt));
  zeilenVerworfen += stornosVerrechnen(buchungen, stornos);
  return { buchungen, zeilenGesamt: zeilen.length - 1, zeilenVerworfen };
}

/**
 * Ein Storno steht im Export als Ausschüttung mit negativem Betrag (und erstatteter Steuer). Gespeichert werden
 * nur positive Beträge, deshalb wird er hier mit der Ausschüttung verrechnet, die er aufhebt: der jüngsten
 * früheren derselben ISIN mit gleichem Betrag, sonst der jüngsten früheren, die groß genug ist. Im selben
 * Kalenderjahr gehen Betrag und Steuer ab; geht sie ganz auf, fällt sie weg. Liegt sie in einem früheren Jahr,
 * geht nur der Betrag ab, und die Erstattung bleibt als eigene Buchung ohne Betrag am Tag des Stornos: Die
 * Steuer je Jahr muss zu den Kontodaten des Exports passen, die sie im Jahr des Stornos führen. Ein Storno ohne
 * solche Ausschüttung wird verworfen. Gibt die Zahl der so entfallenen Zeilen zurück. `buchungen` ist nach
 * Zeitpunkt sortiert und wird geändert.
 */
function stornosVerrechnen(buchungen: Buchung[], stornos: Buchung[]): number {
  let entfallen = 0;
  for (const s of [...stornos].sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt))) {
    const frueher = buchungen.filter((b) => b.art === "ausschuettung" && b.isin === s.isin && b.zeitpunkt <= s.zeitpunkt && b.betragCent >= s.betragCent);
    const ziel = frueher.findLast((b) => b.betragCent === s.betragCent) ?? frueher.at(-1);
    if (!ziel) {
      entfallen += 1;
      continue;
    }
    ziel.betragCent -= s.betragCent;
    if (ziel.datum.slice(0, 4) !== s.datum.slice(0, 4) && s.steuerCent !== 0) {
      // Bleibt als Buchung stehen, zählt also nicht als verworfen.
      buchungen.splice(buchungen.findLastIndex((b) => b.zeitpunkt <= s.zeitpunkt) + 1, 0, { ...s, betragCent: 0, gebuehrCent: 0 });
    } else {
      ziel.steuerCent += s.steuerCent;
      entfallen += 1;
    }
    if (ziel.betragCent === 0 && ziel.steuerCent === 0) {
      buchungen.splice(buchungen.indexOf(ziel), 1);
      entfallen += 1;
    }
  }
  return entfallen;
}

/** Klasse der Zeile; `null` heißt außerhalb des Umfangs. */
function klasseBestimmen(klasse: string, isin: string, etcs: ReadonlySet<string>): Klasse | null {
  if (!isin) return null;
  switch (klasse) {
    case "FUND":
      return etcs.has(isin) ? "etc" : "fonds";
    case "STOCK":
      return "aktie";
    case "BOND":
      return "anleihe";
    default:
      return null;
  }
}

/** Als welche Art zählt die Zeile? `null` heißt verwerfen. */
function artBestimmen(typ: string, stueck: string): Buchungsart | null {
  switch (typ) {
    case "BUY":
      return "kauf";
    case "SELL":
      return "verkauf";
    case "DIVIDEND":
      return "ausschuettung";
    case "BENEFITS_SAVEBACK":
      // Ohne Stückzahl ist es eine Gutschrift, der Kauf steht als eigene BUY-Zeile.
      return stueck === "" ? null : "kauf";
    default:
      return null;
  }
}
