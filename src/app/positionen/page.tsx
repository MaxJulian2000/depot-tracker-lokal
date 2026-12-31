import type { Metadata } from "next";
import { connection } from "next/server";

import { Anteil, Betrag, Hinweise, Karte, Lesefehler, Tabelle, Wertpapier } from "@/components/bausteine";
import { depotVersuchen } from "@/daten/laden";
import { haltedauerText, verkaeufeRechnen } from "@/lib/analyse/verkaeufe";
import { sparplaeneErkennen } from "@/lib/bestand/sparplaene";
import { datum, euro, kurs, prozent, stueck } from "@/lib/formate";
import { KLASSE_NAME } from "@/lib/import/parser";

export const metadata: Metadata = { title: "Positionen" };

export default async function Positionen() {
  await connection();
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const sparplaene = sparplaeneErkennen(d.buchungen, d.stichtag).filter((s) => s.aktiv);
  const verkaeufe = verkaeufeRechnen(d.buchungen).toReversed();

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-2xl font-semibold tracking-tight">Positionen</h1>
      <Karte titel="Im Depot">
        <Tabelle
          beschreibung="Offene Positionen"
          kopf={["Name", "Stück", "Kurs", "Wert", "Anteil", "Einstand", "Gewinn", "in %"]}
          zeilen={d.offen.map((p) => ({
            schluessel: p.isin,
            zellen: [
              <span key="n">
                <Wertpapier isin={p.isin} name={p.name} />
                <span className="block text-xs font-normal text-leise">
                  {KLASSE_NAME[p.klasse]} · {p.isin}
                </span>
              </span>,
              stueck(p.stueckMikro),
              p.kurs ? kurs(p.kurs.kurs) : "–",
              euro(p.wertCent),
              prozent(p.anteil),
              euro(p.einstandCent),
              <Betrag key="g" cent={p.gewinnCent} />,
              <Anteil key="a" wert={p.einstandCent > 0 ? p.gewinnCent / p.einstandCent : null} />,
            ],
          }))}
        />
      </Karte>
      {sparplaene.length > 0 && (
        <Karte titel="Sparpläne" text="Erkannt aus den letzten Ausführungen.">
          <Tabelle
            beschreibung="Aktive Sparpläne"
            kopf={["Name", "Rate", "Zuletzt", "Voraussichtlich wieder"]}
            zeilen={sparplaene.map((s) => ({ schluessel: s.isin, zellen: [s.name, euro(s.rateCent), datum(s.letzteAusfuehrung), datum(s.naechsteAusfuehrung)] }))}
          />
        </Karte>
      )}
      {verkaeufe.length > 0 && (
        <Karte titel="Verkäufe" text="Gewinn nach Gebühren und vor Steuern, gegen den durchschnittlichen Einstand.">
          <Tabelle
            beschreibung="Verkäufe"
            kopf={["Name", "Datum", "Stück", "Erlös", "Gewinn", "in %", "Gehalten"]}
            zeilen={verkaeufe.map((v) => ({
              schluessel: v.transaktionId,
              zellen: [<Wertpapier key="n" isin={v.isin} name={v.name} />, datum(v.datum), stueck(v.stueckMikro), euro(v.erloesCent), <Betrag key="g" cent={v.gewinnCent} />, <Anteil key="a" wert={v.rendite} />, haltedauerText(v.haltetage)],
            }))}
          />
        </Karte>
      )}
    </>
  );
}
