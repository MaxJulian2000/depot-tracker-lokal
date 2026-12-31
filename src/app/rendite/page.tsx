import type { Metadata } from "next";
import { connection } from "next/server";

import { Anteil, Betrag, Hinweise, Karte, Kennzahl, Lesefehler, Tabelle, Zeitraumwahl } from "@/components/bausteine";
import { Linien } from "@/components/linien";
import { depotVersuchen } from "@/daten/laden";
import { datum, euro, monatJahr, prozent, prozentpunkte, renditeKurz } from "@/lib/formate";
import { renditeansichtRechnen } from "@/lib/rendite/ansicht";
import { zahlungenRechnen } from "@/lib/rendite/zahlungen";
import { einzelreihen } from "@/lib/rendite/zerlegung";
import { gekuerztText, zeitraumAusWahl } from "@/lib/zeitraum/zeitraum";

export const metadata: Metadata = { title: "Rendite" };

const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

export default async function Rendite({ searchParams }: PageProps<"/rendite">) {
  await connection();
  const wahl = zeitraumAusWahl((await searchParams).z);
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const vergleichskurse = Object.fromEntries(d.einstellungen.vergleiche.map((v) => [v.isin, { punkte: d.kurse[v.isin] ?? [] }]));
  const r = renditeansichtRechnen(d.verlauf, zahlungenRechnen(d.buchungen), vergleichskurse, d.stichtag, einzelreihen(d.buchungen, d.kurse, d.stichtag), wahl, d.einstellungen.vergleiche);
  const z = r.zeitraum;
  const w = z.werte;
  const mitKurs = z.vergleiche.filter((v) => v.fehler === null);
  const gekuerzt = gekuerztText(z.spanne, "Das Depot");

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-2xl font-semibold tracking-tight">Rendite</h1>
      <div className="mt-3">
        <Zeitraumwahl pfad="/rendite" aktiv={wahl} />
      </div>
      {gekuerzt && <p className="mt-2 text-sm text-leise">{gekuerzt}</p>}
      {!w ? (
        <p className="mt-6">Noch keine Buchungen.</p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kennzahl titel="Gewinn im Zeitraum" text={`${datum(w.von)} bis ${datum(w.bis)}`}>
              <Betrag cent={w.gewinnCent} />
            </Kennzahl>
            <Kennzahl titel={z.hochgerechnet ? "Rendite pro Jahr (IZF)" : "Rendite im Zeitraum (IZF)"} text="Was dein Geld mit allen Ein- und Auszahlungen gebracht hat">
              <Anteil wert={z.rendite} />
            </Kennzahl>
            <Kennzahl titel="Zeitgewichtet (TWR)" text="Im ganzen Zeitraum, unabhängig davon, wann du eingezahlt hast">
              <Anteil wert={w.twr} />
            </Kennzahl>
            <Kennzahl titel="Größter Rückgang" text={z.drawdown.hoch && z.drawdown.tief ? `${datum(z.drawdown.hoch)} bis ${datum(z.drawdown.tief)}` : undefined}>
              {prozent(z.drawdown.maximal)}
            </Kennzahl>
          </div>

          <Karte titel="Depot und Vergleich" text={mitKurs.length > 0 ? "Der Vergleich legt jede deiner Zahlungen am selben Tag in das andere Wertpapier." : "Vergleiche trägst du in den Einstellungen ein."}>
            <Linien
              tage={z.tage}
              beschreibung="Depotwert, eingezahltes Geld und Vergleiche je Tag"
              linien={[
                { name: "Depot", farbe: "var(--reihe-1)", werte: z.depot },
                ...mitKurs.map((v, i) => ({ name: v.name, farbe: `var(--reihe-${i + 2})`, werte: v.punkte })),
                { name: "Eingezahlt", farbe: "var(--leise)", gestrichelt: true, werte: z.eingezahlt },
              ]}
            />
            {z.vergleiche.length > 0 && (
              <Tabelle
                beschreibung="Vergleiche im Zeitraum"
                kopf={["Vergleich", "Wäre heute wert", "Dein Depot liegt", "Zeitgewichtet", "Abstand"]}
                zeilen={z.vergleiche.map((v) => ({
                  schluessel: v.isin,
                  zellen: v.fehler !== null ? [v.name, "keine Kursdatei", "–", "–", "–"] : [v.name, euro(v.endwertCent!), <Betrag key="b" cent={v.abstandCent!} />, <Anteil key="t" wert={v.twr} />, prozentpunkte(v.abstandPunkte!)],
                }))}
              />
            )}
          </Karte>

          <Karte titel="Woher der Gewinn kommt">
            <Tabelle
              beschreibung="Gewinn je Position im Zeitraum"
              kopf={["Name", "Gewinn", "Zeitgewichtet", "Wert am Ende"]}
              zeilen={z.beitraege.map((b) => ({ schluessel: b.isin, zellen: [b.name, <Betrag key="b" cent={b.gewinnCent} />, <Anteil key="t" wert={b.twr} />, euro(b.endwertCent)] }))}
            />
          </Karte>
        </>
      )}

      <Karte titel="Monate" text="Zeitgewichtete Rendite in Prozent über die ganze Zeit. * steht für einen angefangenen Monat.">
        <Tabelle
          beschreibung="Rendite je Monat in Prozent"
          kopf={["Jahr", ...MONATE, "Gesamt"]}
          zeilen={r.monate.map((j) => ({
            schluessel: String(j.jahr),
            zellen: [
              j.jahr,
              ...j.monate.map((m, i) => (m ? <span key={i} className={m.rendite > 0 ? "text-gewinn" : m.rendite < 0 ? "text-verlust" : ""}>{renditeKurz(m.rendite)}{m.teil ? "*" : ""}</span> : "")),
              <Anteil key="j" wert={j.jahrRendite} />,
            ],
          }))}
        />
      </Karte>

      <Karte titel="Jahre">
        <Tabelle
          beschreibung="Eingezahlt und Gewinn je Jahr"
          kopf={["Jahr", "Anfang", "Eingezahlt", "Gewinn", "Ende"]}
          zeilen={r.jahre.map((j) => ({ schluessel: String(j.jahr), zellen: [`${j.jahr}${j.teil ? " (läuft)" : ""}`, euro(j.anfangCent), euro(j.eingezahltCent), <Betrag key="g" cent={j.gewinnCent} />, euro(j.endeCent)] }))}
        />
      </Karte>

      <Karte titel="Risiko" text="Aus vollen Monaten über die ganze Zeit; braucht mindestens sechs. Die Sharpe-Quote rechnet mit 2,5 % risikofreiem Zins.">
        <Tabelle
          beschreibung="Risikokennzahlen"
          kopf={["", "Rendite pro Jahr", "Schwankung pro Jahr", "Sharpe", "Bester Monat", "Schlechtester Monat"]}
          zeilen={r.risiko.map((x) => ({
            schluessel: x.name,
            zellen: x.risiko
              ? [x.name, <Anteil key="r" wert={x.risiko.renditePa} />, prozent(x.risiko.volatilitaetPa), x.risiko.sharpe?.toLocaleString("de-DE", { maximumFractionDigits: 2 }) ?? "–", `${prozent(x.risiko.besterMonat.rendite)} (${monatJahr(x.risiko.besterMonat.monat)})`, `${prozent(x.risiko.schlechtesterMonat.rendite)} (${monatJahr(x.risiko.schlechtesterMonat.monat)})`]
              : [x.name, "zu wenig Monate", "–", "–", "–", "–"],
          }))}
        />
      </Karte>
    </>
  );
}
