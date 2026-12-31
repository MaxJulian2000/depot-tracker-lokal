# Deine Daten

In diesen Ordner kommen deine eigenen Dateien. Git ignoriert alles hier außer dieser Anleitung, sie landen also nicht im Repo.

## 1. `buchungen.csv` (nötig)

**Trade Republic:** den Transaktionsexport als CSV hierher legen und in `buchungen.csv` umbenennen. Kartenzahlungen, Überweisungen, Krypto und Derivate zeigt der Tracker nicht an.

**Andere Banken:** eine Tabelle mit diesen Spalten, zum Beispiel aus Excel als CSV gespeichert:

```csv
datum;art;isin;name;klasse;stueck;betrag;gebuehr;steuer;sparplan
02.01.2026;kauf;XX00000WELT1;Beispiel Welt ETF;fonds;2,5;250,00;1,00;;ja
15.06.2026;ausschuettung;XX00000WELT1;Beispiel Welt ETF;fonds;;12,40;;;
01.12.2026;verkauf;XX00000WELT1;Beispiel Welt ETF;fonds;1;108,00;1,00;0,35;
```

- `art`: `kauf`, `verkauf` oder `ausschuettung`
- `klasse`: `fonds` (auch ETFs), `aktie`, `etc` oder `anleihe`
- `betrag`: in Euro, ohne Gebühr und vor Steuer
- `steuer`: gezahlte Steuer positiv, Erstattung mit Minus
- `gebuehr`, `steuer` und `sparplan` dürfen fehlen
- Zahlen mit Komma (`1.234,56`) oder ohne Tausendertrennung mit Punkt (`1234.56`). Ein Punkt ohne Komma gilt immer als Dezimalpunkt: `1.234` ist 1,234.

## 2. `kurse/ISIN.csv` (für Wert und Rendite)

Eine Datei je Wertpapier, benannt nach der ISIN, zum Beispiel `kurse/XX00000WELT1.csv`:

```csv
datum;kurs
2026-01-02;100,00
2026-01-05;101,25
```

Kurse in Euro. Am besten beginnt die Reihe im Dezember vor deinem ersten Kauf, das braucht die Vorabpauschale. Ohne Datei rechnet der Tracker mit deinem letzten Kauf- oder Verkaufskurs und weist darauf hin.

## 3. `quelle.mjs` (freiwillig)

Wer Kurse automatisch holen will, schreibt seine eigene Anbindung und startet sie mit `npm run kurse`:

```js
// Liefert [["JJJJ-MM-TT", Kurs in Euro], …]. `von` ist der letzte vorhandene Tag oder null.
export async function kurse(isin, von, bis) {
  const antwort = await fetch(`https://example.com/kurse/${isin}?von=${von ?? "2020-01-01"}&bis=${bis}`);
  if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
  const daten = await antwort.json();
  return daten.map((d) => [d.datum, d.schluss]);
}
```

Prüfe vorher, ob dein Anbieter automatische Abfragen erlaubt. Der Tracker selbst fragt nirgends Kurse ab.

## 4. `einstellungen.json` (freiwillig)

```json
{
  "freistellungsauftragEuro": 1000,
  "kirchensteuerProzent": 0,
  "vergleiche": [{ "name": "Mein Vergleich", "isin": "XX0000INDEX1" }],
  "fonds": {
    "XX00000WELT1": { "teilfreistellungProzent": 30, "thesaurierend": true }
  },
  "ziel": { "betragEuro": 100000, "jahr": 2040 },
  "etcs": ["XX00000GOLD1"]
}
```

- `kirchensteuerProzent`: 0, 8 oder 9
- `vergleiche`: bis zu drei Wertpapiere, für die es eine Kursdatei gibt
- `fonds`: Aktienfonds haben 30 % Teilfreistellung, Mischfonds 15 %, andere meist 0 %. Steht im Factsheet.
- `ziel`: Vorgabe für die Seite „Ziele“, dort jederzeit änderbar
- `etcs`: ISINs deiner ETCs (etwa Gold), nur nötig beim Export von Trade Republic
