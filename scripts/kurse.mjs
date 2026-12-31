/**
 * Holt Kurse über deine eigene Quelle und legt sie als Dateien ab: `npm run kurse`.
 * Die Quelle ist `daten/quelle.mjs` mit einer Funktion `kurse(isin, von, bis)`, die eine Liste aus
 * [Datum JJJJ-MM-TT, Kurs in Euro] liefert. Ob du eine Quelle automatisch abfragen darfst, steht in deren Bedingungen.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ISIN = /\b[A-Z]{2}[A-Z0-9]{9}[0-9]\b/g;

/** Nur saubere Punkte; ein einziger falscher Eintrag verwirft die Antwort, damit keine halbe Datei entsteht. */
export function pruefen(punkte) {
  if (!Array.isArray(punkte) || punkte.length === 0) throw new Error("keine Kurse geliefert");
  for (const p of punkte) {
    const ok = Array.isArray(p) && /^\d{4}-\d{2}-\d{2}$/.test(p[0]) && !Number.isNaN(Date.parse(p[0])) && typeof p[1] === "number" && Number.isFinite(p[1]) && p[1] > 0;
    if (!ok) throw new Error(`ungültiger Kurs: ${JSON.stringify(p)}`);
  }
  return punkte;
}

/** Neue Kurse ergänzen und überschreiben alte Tage; ältere Tage bleiben erhalten. */
export function zusammenfuehren(alt, neu) {
  return [...new Map([...alt, ...neu])].sort((a, b) => a[0].localeCompare(b[0]));
}

const dateiLesen = (datei) =>
  existsSync(datei)
    ? readFileSync(datei, "utf8").split(/\r?\n/).filter((z, i) => z.trim() !== "" && (i > 0 || /\d/.test(z))).map((z) => {
        const [tag, kurs] = z.split(";");
        return [tag.includes(".") ? tag.split(".").reverse().map((x) => x.padStart(2, "0")).join("-") : tag, Number(kurs.includes(",") ? kurs.replaceAll(".", "").replace(",", ".") : kurs)];
      })
    : [];

export async function alleHolen(ordner, holen, bis = new Date().toISOString().slice(0, 10), melden = console.log) {
  const text = ["buchungen.csv", "einstellungen.json"].map((d) => path.join(ordner, d)).filter(existsSync).map((d) => readFileSync(d, "utf8")).join("\n");
  const isins = [...new Set(text.match(ISIN) ?? [])];
  mkdirSync(path.join(ordner, "kurse"), { recursive: true });
  let fehler = 0;
  for (const isin of isins) {
    const datei = path.join(ordner, "kurse", `${isin}.csv`);
    try {
      const alt = dateiLesen(datei);
      if (alt.length) pruefen(alt);
      const neu = pruefen(await holen(isin, alt.at(-1)?.[0] ?? null, bis));
      const zeilen = zusammenfuehren(alt, neu).map(([d, k]) => `${d};${k}`);
      writeFileSync(`${datei}.neu`, ["datum;kurs", ...zeilen, ""].join("\n"));
      renameSync(`${datei}.neu`, datei);
      melden(`${isin}: ${zeilen.length} Tage`);
    } catch (e) {
      fehler += 1;
      melden(`${isin}: ${e instanceof Error ? e.message : e}. Die alte Datei bleibt.`);
    }
  }
  return fehler;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ordner = path.join(process.cwd(), "daten");
  const quelle = path.join(ordner, "quelle.mjs");
  if (!existsSync(quelle) || !existsSync(path.join(ordner, "buchungen.csv"))) {
    console.error("Es fehlt daten/quelle.mjs oder daten/buchungen.csv. Wie beides aussieht, steht in daten/LIESMICH.md.");
    process.exit(1);
  }
  const { kurse } = await import(pathToFileURL(quelle).href);
  if (typeof kurse !== "function") throw new Error("daten/quelle.mjs braucht: export async function kurse(isin, von, bis)");
  process.exitCode = (await alleHolen(ordner, kurse)) > 0 ? 1 : 0;
}
