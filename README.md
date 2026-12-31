# Depot-Tracker lokal

Ein Depot-Tracker, der nur auf deinem Rechner läuft. Er zeigt Positionen, Rendite, Dividenden, Hochrechnungen und eine Steuerschätzung für Deutschland. Kein Konto, keine Cloud, keine Datenbank: Er liest Dateien aus einem Ordner und schickt nichts davon weg. Die anonymen Nutzungsmeldungen von Next.js sind in den Befehlen unten abgeschaltet.

Kurse sind nicht dabei. Du legst sie als Datei ab oder bindest deine eigene Quelle an.

## Starten

Du brauchst [Node.js](https://nodejs.org) ab Version 22.

```bash
npm install
npm run build
npm start
```

Dann <http://127.0.0.1:3000> öffnen. Zuerst siehst du ein erfundenes Beispieldepot.

## Eigenes Depot

1. Transaktionsexport von Trade Republic oder eine einfache Tabelle als `daten/buchungen.csv` ablegen.
2. Kurse als `daten/kurse/ISIN.csv` ablegen.
3. Seite neu laden.

Alle Formate stehen in [daten/LIESMICH.md](daten/LIESMICH.md). Git ignoriert deine Dateien.

## Was er rechnet

- **Positionen:** Stück, Einstand als gleitender Durchschnitt, Gewinn, Verkäufe mit Haltedauer, erkannte Sparpläne, dazu eine Seite je Wertpapier
- **Aktivitäten:** alle Buchungen mit Filter und Jahressummen
- **Dividenden:** Ausschüttungen je Monat und Wertpapier, dazu eine Schätzung aus dem Vorjahr
- **Rendite:** interner Zinsfuß, zeitgewichtete Rendite, größter Rückgang, Monate, Jahre, Schwankung, Sharpe-Quote
- **Vergleich:** dieselben Zahlungen am selben Tag in einem anderen Wertpapier
- **Sparplan und Ziele:** Hochrechnung mit drei Renditen, nötige Rate, gewürfelte Verläufe
- **Rückblick:** jedes Jahr in Zahlen
- **Steuern:** FIFO, Teilfreistellung, Vorabpauschale, Verlusttöpfe, Sparer-Pauschbetrag, Steuer bei einem Verkauf heute

## Grenzen

- Nur Euro. Krypto und Derivate erscheinen nicht als Position. Aktiensplits musst du in den Stückzahlen selbst berücksichtigen.
- Gewinne aus ETCs und Anleihen fehlen in der Steuer, ausländische Quellensteuer wird nicht angerechnet.
- Der Basiszins für die Vorabpauschale steht bis 2026 in `src/lib/steuern/annahmen.ts` und muss jedes Jahr ergänzt werden.
- Der Export von Trade Republic unterscheidet ETCs (etwa Gold) nicht von Fonds. Trage deine unter `etcs` in den Einstellungen ein, sonst werden sie wie Fonds besteuert.
- Rechnung ohne Gewähr. Das ist keine Anlage- und keine Steuerberatung.

## Entwickeln

```bash
npm run dev
npm test
npm run typecheck
```

Das Beispieldepot erzeugt `node scripts/beispiel.mjs`. Die Wertpapiere darin gibt es nicht.

## Lizenz

[MIT](LICENSE): Du darfst den Code nutzen, ändern und weitergeben, auch kommerziell. Der Lizenztext muss dabei bleiben, eine Gewähr gibt es nicht.
