/**
 * Einfache Buchungstabelle für jede Bank: eine Zeile je Kauf, Verkauf oder Ausschüttung. Sie wird in die Spalten
 * des Trade-Republic-Exports übersetzt, damit Bestand und Steuer für beide Wege dieselbe Rechnung nutzen.
 */

import { csvZeilen } from "./csv";
import { exportLesen, ImportFehler, ISIN, KLASSEN, PFLICHTSPALTEN, type Importergebnis, type Klasse } from "./parser";
import { steuerjahreLesen, type Steuerjahr } from "./steuerjahre";

export const TABELLENSPALTEN = ["datum", "art", "isin", "name", "klasse", "stueck", "betrag"] as const;
const FREIWILLIG = ["gebuehr", "steuer", "sparplan"] as const;
type Spalte = (typeof TABELLENSPALTEN)[number] | (typeof FREIWILLIG)[number];

const ART: Record<string, string> = { kauf: "BUY", verkauf: "SELL", ausschuettung: "DIVIDEND" };
const KLASSE: Record<Klasse, string> = { fonds: "FUND", etc: "FUND", aktie: "STOCK", anleihe: "BOND" };

/** Trennzeichen aus der Kopfzeile: Semikolon (deutsches Excel) oder Komma. */
export function zeilenLesen(text: string): string[][] {
  const kopf = text.split(/\r?\n/, 1)[0] ?? "";
  if (!kopf.includes(";")) return csvZeilen(text);
  // Deutsches Format: Kommas gehören zu Zahlen, also vor dem Zerlegen in Anführungszeichen fassen.
  return text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((z) => z.trim() !== "")
    .map((z) => z.split(";").map((f) => f.trim().replace(/^"(.*)"$/, "$1").replaceAll('""', '"')));
}

/** „1.234,56“, „1234,56“ und „1234.56“ werden zu „1234.56“. Leer bleibt leer. */
export function zahlNormieren(text: string): string {
  const t = text.trim().replace(/[\s\u00a0€]/g, "");
  if (t === "") return "";
  const deutsch = t.includes(",") ? t.replaceAll(".", "").replace(",", ".") : t;
  if (!/^[+-]?\d+(\.\d+)?$/.test(deutsch)) throw new ImportFehler(`„${text}“ ist keine Zahl.`);
  return deutsch;
}

/** „31.12.2026“ oder „2026-12-31“; andere Schreibweisen und Tage, die es nicht gibt, sind ein Fehler. */
export function datumNormieren(text: string): string {
  const t = text.trim();
  const d = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t);
  const iso = d ? `${d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}` : t;
  const zeit = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(`${iso}T00:00:00Z`) : NaN;
  if (Number.isNaN(zeit) || new Date(zeit).toISOString().slice(0, 10) !== iso) throw new ImportFehler(`„${text}“ ist kein Datum.`);
  return iso;
}

export type Depotdatei = Importergebnis & { konto: Steuerjahr[] };

/** Erkennt an der Kopfzeile, ob es der Export von Trade Republic oder die einfache Tabelle ist. */
export function buchungenLesen(text: string, etcs?: ReadonlySet<string>): Depotdatei {
  const kopf = (text.split(/\r?\n/, 1)[0] ?? "").toLowerCase();
  if (kopf.includes("transaction_id")) return { ...exportLesen(text, etcs), konto: steuerjahreLesen(text).jahre };
  return tabelleLesen(text);
}

export function tabelleLesen(text: string): Depotdatei {
  const zeilen = zeilenLesen(text);
  if (zeilen.length === 0) throw new ImportFehler("Die Datei ist leer.");
  const kopf = zeilen[0].map((s) => s.trim().toLowerCase());
  const fehlend = TABELLENSPALTEN.filter((s) => !kopf.includes(s));
  if (fehlend.length > 0) throw new ImportFehler(`Diese Spalten fehlen: ${fehlend.join(", ")}.`);

  const etcs = new Set<string>();
  const uebersetzt = zeilen.slice(1).map((roh, i) => {
    const feld = (s: Spalte) => (kopf.includes(s) ? (roh[kopf.indexOf(s)] ?? "").trim() : "");
    try {
      const datum = datumNormieren(feld("datum"));
      const art = ART[feld("art").toLowerCase().replace("ü", "ue")];
      if (!art) throw new ImportFehler(`Art „${feld("art")}“ gibt es nicht. Erlaubt: kauf, verkauf, ausschuettung.`);
      const klasse = feld("klasse").toLowerCase() as Klasse;
      if (!KLASSEN.includes(klasse)) throw new ImportFehler(`Klasse „${feld("klasse")}“ gibt es nicht. Erlaubt: ${KLASSEN.join(", ")}.`);
      const isin = feld("isin").toUpperCase();
      if (!ISIN.test(isin)) throw new ImportFehler(`„${feld("isin")}“ ist keine ISIN.`);
      if (klasse === "etc") etcs.add(isin);
      const stueck = zahlNormieren(feld("stueck")).replace(/^-/, "");
      const betrag = zahlNormieren(feld("betrag")).replace(/^-/, "");
      if (betrag === "") throw new ImportFehler("Der Betrag fehlt.");
      const gebuehr = zahlNormieren(feld("gebuehr")).replace(/^-/, "");
      const steuer = zahlNormieren(feld("steuer"));
      const preis = art !== "DIVIDEND" && Number(stueck) > 0 ? String(Number(betrag) / Number(stueck)) : "";
      const werte: Record<(typeof PFLICHTSPALTEN)[number], string> = {
        // Reihenfolge am selben Tag wie in der Datei.
        datetime: `${datum}T12:00:00.${String(i).padStart(6, "0")}Z`,
        date: datum,
        category: "TRADING",
        type: art,
        asset_class: KLASSE[klasse],
        name: feld("name") || isin,
        symbol: isin,
        shares: stueck,
        price: preis,
        amount: art === "BUY" ? `-${betrag}` : betrag,
        fee: gebuehr && `-${gebuehr}`,
        // In der Tabelle ist gezahlte Steuer positiv, im Export negativ.
        tax: steuer === "" ? "" : steuer.startsWith("-") ? steuer.slice(1) : `-${steuer}`,
        currency: "EUR",
        description: /^(ja|x|1)$/i.test(feld("sparplan")) ? "Savings plan execution" : "",
        transaction_id: `tabelle-${i + 2}`,
      };
      return PFLICHTSPALTEN.map((s) => `"${werte[s].replaceAll('"', '""')}"`).join(",");
    } catch (e) {
      throw new ImportFehler(`Zeile ${i + 2}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });

  const alsExport = [PFLICHTSPALTEN.join(","), ...uebersetzt].join("\n");
  const ergebnis = exportLesen(alsExport);
  return {
    ...ergebnis,
    buchungen: ergebnis.buchungen.map((b) => (etcs.has(b.isin) ? { ...b, klasse: "etc" } : b)),
    konto: steuerjahreLesen(alsExport).jahre,
  };
}
