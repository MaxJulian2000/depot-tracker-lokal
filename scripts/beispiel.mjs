/** Erzeugt das erfundene Beispieldepot in `beispiel/`. Kurse sind Zufall mit festem Startwert, keine echten Wertpapiere. */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ORDNER = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "beispiel");
let zustand = 20260;
const zufall = () => {
  zustand = (zustand * 48271) % 2147483647;
  return zustand / 2147483647;
};
const normal = () => Math.sqrt(-2 * Math.log(zufall())) * Math.cos(2 * Math.PI * zufall());

const tage = [];
for (let t = Date.UTC(2023, 11, 1); t <= Date.UTC(2026, 11, 30); t += 86_400_000) {
  const wochentag = new Date(t).getUTCDay();
  if (wochentag !== 0 && wochentag !== 6) tage.push(new Date(t).toISOString().slice(0, 10));
}

const WERTE = [
  { isin: "XX00000WELT1", name: "Beispiel Welt ETF", klasse: "fonds", start: 82, jahr: 0.09, schwankung: 0.13 },
  { isin: "XX0000EUROP1", name: "Beispiel Europa ETF", klasse: "fonds", start: 41, jahr: 0.06, schwankung: 0.14 },
  { isin: "XX0000ZINSE1", name: "Beispiel Anleihen ETF", klasse: "fonds", start: 105, jahr: 0.025, schwankung: 0.04 },
  { isin: "XX0000AKTIE1", name: "Muster Maschinen AG", klasse: "aktie", start: 56, jahr: 0.11, schwankung: 0.28 },
  { isin: "XX0000AKTIE2", name: "Muster Handel AG", klasse: "aktie", start: 33, jahr: -0.04, schwankung: 0.3 },
  { isin: "XX0000INDEX1", name: "Beispiel Vergleichsindex", klasse: null, start: 100, jahr: 0.085, schwankung: 0.12 },
];
const markt = tage.map(normal);
mkdirSync(path.join(ORDNER, "kurse"), { recursive: true });
const kurse = {};
for (const w of WERTE) {
  let k = w.start;
  kurse[w.isin] = new Map(
    tage.map((tag, i) => {
      const tagesbewegung = (0.7 * markt[i] + Math.sqrt(1 - 0.49) * normal()) * (w.schwankung / Math.sqrt(260));
      k *= Math.exp((w.jahr - w.schwankung ** 2 / 2) / 260 + tagesbewegung);
      return [tag, Math.round(k * 100) / 100];
    }),
  );
  writeFileSync(path.join(ORDNER, "kurse", `${w.isin}.csv`), ["datum;kurs", ...[...kurse[w.isin]].map(([d, x]) => `${d};${x.toFixed(2)}`), ""].join("\n"));
}

const de = (x, stellen = 2) => x.toFixed(stellen).replace(".", ",");
const zeilen = [];
const buchen = (tag, art, isin, stueck, extra = {}) => {
  const w = WERTE.find((x) => x.isin === isin);
  const betrag = extra.betrag ?? stueck * kurse[isin].get(tag);
  zeilen.push([tag, art, isin, w.name, w.klasse, stueck ? de(stueck, 6) : "", de(betrag), de(extra.gebuehr ?? 0), de(extra.steuer ?? 0), extra.sparplan ? "ja" : ""]);
};
const sparen = (isin, euro, ab, bis) => {
  for (let j = 2024; j <= 2026; j += 1) for (let m = 1; m <= 12; m += 1) {
    const monat = `${j}-${String(m).padStart(2, "0")}`;
    if (monat < ab || monat > bis) continue;
    const tag = tage.find((t) => t >= `${monat}-02`);
    buchen(tag, "kauf", isin, Math.round((euro / kurse[isin].get(tag)) * 1e6) / 1e6, { betrag: euro, sparplan: true });
  }
};
buchen("2024-01-15", "kauf", "XX00000WELT1", 40, { gebuehr: 1 });
sparen("XX00000WELT1", 200, "2024-02", "2026-12");
sparen("XX0000EUROP1", 75, "2024-02", "2026-12");
buchen("2024-03-11", "kauf", "XX0000AKTIE1", 20, { gebuehr: 1 });
buchen("2024-05-13", "kauf", "XX0000AKTIE2", 30, { gebuehr: 1 });
buchen("2024-09-16", "kauf", "XX0000ZINSE1", 15, { gebuehr: 1 });
for (const [tag, euro] of [["2025-06-16", 24.3], ["2026-06-15", 26.1]]) buchen(tag, "ausschuettung", "XX0000ZINSE1", 0, { betrag: euro });
buchen("2025-05-20", "ausschuettung", "XX0000AKTIE1", 0, { betrag: 28 });
buchen("2025-10-13", "verkauf", "XX0000AKTIE2", 30, { gebuehr: 1 });
buchen("2026-04-20", "verkauf", "XX0000AKTIE1", 8, { gebuehr: 1 });
zeilen.sort((a, b) => a[0].localeCompare(b[0]));
writeFileSync(path.join(ORDNER, "buchungen.csv"), ["datum;art;isin;name;klasse;stueck;betrag;gebuehr;steuer;sparplan", ...zeilen.map((z) => z.join(";")), ""].join("\n"));
writeFileSync(
  path.join(ORDNER, "einstellungen.json"),
  JSON.stringify(
    {
      freistellungsauftragEuro: 1000,
      kirchensteuerProzent: 0,
      vergleiche: [{ name: "Beispielindex", isin: "XX0000INDEX1" }],
      fonds: {
        XX00000WELT1: { teilfreistellungProzent: 30, thesaurierend: true },
        XX0000EUROP1: { teilfreistellungProzent: 30, thesaurierend: true },
        XX0000ZINSE1: { teilfreistellungProzent: 0, thesaurierend: false },
      },
      ziel: { betragEuro: 100000, jahr: 2040 },
    },
    null,
    2,
  ) + "\n",
);
