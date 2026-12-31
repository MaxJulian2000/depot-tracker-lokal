import type { Metadata } from "next";
import { connection } from "next/server";

import { Hinweise, Karte, Kennzahl, Lesefehler, Saeulen, Tabelle, Wertpapier, Zeitraumwahl } from "@/components/bausteine";
import { depotVersuchen } from "@/daten/laden";
import { dividendenRechnen } from "@/lib/dividenden/dividenden";
import { dividendenVorschau } from "@/lib/dividenden/vorschau";
import { datum, euro, monatJahr, prozent } from "@/lib/formate";
import { spanne, zeitraumAusWahl } from "@/lib/zeitraum/zeitraum";

export const metadata: Metadata = { title: "Dividenden" };

export default async function Dividenden({ searchParams }: PageProps<"/dividenden">) {
  await connection();
  const wahl = zeitraumAusWahl((await searchParams).z);
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const s = spanne(wahl, d.stichtag, d.verlauf[0]?.datum ?? null);
  const ertrag = new Map(Object.entries(d.einstellungen.fonds).map(([isin, f]) => [isin, f.thesaurierend ?? null]));
  const r = dividendenRechnen({ buchungen: d.buchungen, positionen: d.positionen, stichtag: d.stichtag, von: s.von, ertrag });
  const vorschau = dividendenVorschau(d.buchungen, d.stichtag);
  // Über drei Jahre werden Monatssäulen zu dünn.
  const jeJahr = r.monatlich.length > 37;
  const saeulen = jeJahr ? r.jaehrlich.map((x) => ({ name: x.schluessel, cent: x.summeCent })) : r.monatlich.map((x) => ({ name: monatJahr(x.schluessel), cent: x.summeCent }));

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-2xl font-semibold tracking-tight">Dividenden</h1>
      <p className="mt-1 text-sm text-leise">Alle Beträge netto, also nach Gebühren und Steuern.</p>
      <div className="mt-3">
        <Zeitraumwahl pfad="/dividenden" aktiv={wahl} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kennzahl titel="Im Zeitraum" text={`${r.kopf.imZeitraumAnzahl} ${r.kopf.imZeitraumAnzahl === 1 ? "Zahlung" : "Zahlungen"} seit ${datum(s.von)}`}>
          {euro(r.kopf.imZeitraumCent)}
        </Kennzahl>
        <Kennzahl titel="Letzte 12 Monate">{euro(r.kopf.letzte12Cent)}</Kennzahl>
        <Kennzahl titel="Im Schnitt je Monat" text={`Über ${r.kopf.mittelMonate} ${r.kopf.mittelMonate === 1 ? "Monat" : "Monate"}`}>
          {euro(r.kopf.mittelJeMonatCent)}
        </Kennzahl>
        <Kennzahl titel="Rendite auf den Einstand" text="Letzte 12 Monate, nur ausschüttende Positionen im Depot">
          {r.kopf.renditeAufEinstand === null ? "–" : prozent(r.kopf.renditeAufEinstand)}
        </Kennzahl>
      </div>

      {r.auszahlungen.length === 0 ? (
        <p className="mt-6">In den Buchungen steht noch keine Ausschüttung.</p>
      ) : (
        <>
          <Karte titel={jeJahr ? "Je Jahr" : "Je Monat"}>
            {r.kopf.imZeitraumAnzahl > 0 ? <Saeulen werte={saeulen} /> : <p className="mt-2 text-sm text-leise">In diesem Zeitraum kam nichts.</p>}
          </Karte>
          <Karte titel="Je Wertpapier">
            <Tabelle
              beschreibung="Ausschüttungen je Wertpapier"
              kopf={["Name", "Im Zeitraum", "Letzte 12 Monate", "Rendite auf Einstand", "Zahlungen", "Zuletzt"]}
              zeilen={r.zeilen.map((z) => ({
                schluessel: z.isin,
                zellen: [<Wertpapier key="w" isin={z.isin} name={z.name} />, euro(z.imZeitraumCent), euro(z.letzte12Cent), z.rendite === null ? "–" : prozent(z.rendite), z.anzahl, z.letzte ? datum(z.letzte) : "–"],
              }))}
            />
          </Karte>
          <Karte titel="Wenn es so weitergeht" text="Eine Schätzung, keine angekündigten Termine: Jede Zahlung der letzten 12 Monate wiederholt sich ein Jahr später, umgerechnet auf deine heutigen Stücke.">
            {vorschau.summeCent === 0 ? (
              <p className="mt-2 text-sm">Aus den letzten 12 Monaten lässt sich nichts ableiten.</p>
            ) : (
              <Tabelle
                beschreibung="Geschätzte Ausschüttungen der nächsten zwölf Monate"
                kopf={["Name", "Etwa am", "Etwa"]}
                zeilen={[
                  ...vorschau.monate.flatMap((m) => m.posten.map((p, i) => ({ schluessel: `${p.isin}-${p.datum}-${i}`, zellen: [p.name, datum(p.datum), euro(p.cent)] }))),
                  { schluessel: "summe", zellen: ["Zusammen", "", euro(vorschau.summeCent)] },
                ]}
              />
            )}
          </Karte>
          <Karte titel="Alle Zahlungen">
            <Tabelle
              beschreibung="Alle Ausschüttungen"
              kopf={["Datum", "Wertpapier", "Brutto", "Gebühr", "Steuer", "Netto"]}
              zeilen={r.auszahlungen.map((a, i) => ({ schluessel: `${a.isin}-${a.datum}-${i}`, zellen: [datum(a.datum), a.name, euro(a.bruttoCent), euro(a.gebuehrCent), euro(a.steuerCent), euro(a.nettoCent)] }))}
            />
          </Karte>
        </>
      )}
    </>
  );
}
