import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";

import { Anteil, Betrag, Hinweise, Karte, Kennzahl, Lesefehler, Tabelle, Zeitraumwahl } from "@/components/bausteine";
import { Linien } from "@/components/linien";
import { depotVersuchen } from "@/daten/laden";
import { aktivitaetsart, ARTNAME } from "@/lib/aktivitaeten/art";
import { datum, euro, kurs, stueck } from "@/lib/formate";
import { KLASSE_NAME } from "@/lib/import/parser";
import { isinAusAdresse, positionImZeitraum, positionKennzahlen } from "@/lib/position/kennzahlen";
import { spanne, zeitraumAusWahl } from "@/lib/zeitraum/zeitraum";

export const metadata: Metadata = { title: "Wertpapier" };

export default async function Wertpapierseite({ params, searchParams }: PageProps<"/position/[isin]">) {
  await connection();
  const isin = isinAusAdresse((await params).isin);
  const wahl = zeitraumAusWahl((await searchParams).z);
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const k = isin && positionKennzahlen(isin, d.buchungen, d.kurse, d.stichtag);
  if (!k) notFound();

  const s = spanne(wahl, k.bis, k.von);
  const imZeitraum = positionImZeitraum(k, s.von);
  const tage = k.verlauf.filter((p) => p.datum >= s.von);
  const reihe = (d.kurse[k.isin] ?? []).filter(([tag]) => tag >= s.von && tag <= k.bis);

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-2xl font-semibold tracking-tight">{k.name}</h1>
      <p className="mt-1 text-sm text-leise">
        {KLASSE_NAME[k.klasse]} · {k.isin}
        {k.offen ? "" : ` · verkauft, zuletzt gebucht am ${datum(k.bis)}`}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {k.offen ? (
          <Kennzahl titel="Wert" text={`${stueck(k.stueckMikro)} Stück${k.kurs ? ` zu ${kurs(k.kurs.kurs)}` : ""}`}>
            {euro(k.wertCent)}
          </Kennzahl>
        ) : (
          <Kennzahl titel="Gewinn aus Verkäufen" text="Nach Gebühren, vor Steuern">
            <Betrag cent={k.realisiertCent} />
          </Kennzahl>
        )}
        <Kennzahl titel="Kursgewinn" text={k.einstiegKurs ? `Einstieg im Schnitt zu ${kurs(k.einstiegKurs)}` : "Keine Stücke mehr im Depot"}>
          <Betrag cent={k.kursgewinnCent} /> <span className="text-base">{k.kursgewinnAnteil !== null && <Anteil wert={k.kursgewinnAnteil} />}</span>
        </Kennzahl>
        <Kennzahl titel="Rendite pro Jahr (IZF)" text={k.tage < 365 ? "Kürzer als ein Jahr gehalten, daher nicht hochgerechnet" : "Mit Ausschüttungen, Gebühren und Steuern"}>
          <Anteil wert={k.tage < 365 ? null : k.izfPa} />
        </Kennzahl>
        <Kennzahl titel="Zeitgewichtet (TWR)" text="Seit dem ersten Kauf">
          <Anteil wert={k.twr} />
        </Kennzahl>
      </div>

      <Karte titel="Verlauf">
        <div className="mt-2">
          <Zeitraumwahl pfad={`/position/${k.isin}`} aktiv={wahl} />
        </div>
        {imZeitraum && (
          <p className="mt-2 text-sm text-leise">
            Gewinn seit {datum(imZeitraum.von)}: <Betrag cent={imZeitraum.gewinnCent} />, zeitgewichtet <Anteil wert={imZeitraum.twr} />
          </p>
        )}
        <Linien
          tage={tage.map((p) => p.datum)}
          beschreibung={`Wert und Einstand von ${k.name} je Tag`}
          linien={[
            { name: "Wert", farbe: "var(--reihe-1)", werte: tage.map((p) => p.wertCent) },
            { name: "Einstand", farbe: "var(--leise)", gestrichelt: true, werte: tage.map((p) => p.einstandCent) },
          ]}
        />
      </Karte>

      {reihe.length > 1 && (
        <Karte titel="Kurs">
          <Linien tage={reihe.map(([tag]) => tag)} beschreibung={`Kurs von ${k.name} je Tag`} linien={[{ name: "Kurs", farbe: "var(--reihe-1)", werte: reihe.map(([, x]) => x * 100) }]} />
        </Karte>
      )}

      <Karte titel="Summen seit dem ersten Kauf">
        <Tabelle
          beschreibung="Summen der Position"
          kopf={["Investiert", "Aus Verkäufen gewonnen", "Ausschüttungen netto", "Gebühren", "Steuern"]}
          zeilen={[{ schluessel: k.isin, zellen: [euro(k.investiertCent), <Betrag key="r" cent={k.realisiertCent} />, euro(k.ausschuettungenCent), euro(k.gebuehrenCent), euro(k.steuernCent)] }]}
        />
      </Karte>

      <Karte titel="Buchungen">
        <Tabelle
          beschreibung={`Buchungen von ${k.name}`}
          kopf={["Datum", "Art", "Stück", "Kurs", "Betrag", "Gebühr", "Steuer"]}
          zeilen={k.buchungen.map((b) => ({
            schluessel: b.transaktionId,
            zellen: [datum(b.datum), ARTNAME[aktivitaetsart(b)], b.art === "ausschuettung" ? "–" : stueck(b.stueckMikro), b.art === "ausschuettung" ? "–" : kurs(b.kurs), euro(b.betragCent), euro(b.gebuehrCent), euro(b.steuerCent)],
          }))}
        />
      </Karte>
    </>
  );
}
