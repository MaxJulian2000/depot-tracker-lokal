import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { Anteil, Betrag, Hinweise, Kennzahl, Lesefehler } from "@/components/bausteine";
import { depotVersuchen } from "@/daten/laden";
import { datum, euro, monatJahr, prozentMitVorzeichen, prozentpunkte } from "@/lib/formate";
import { rueckblickJahre, rueckblickRechnen } from "@/lib/rueckblick/rueckblick";

export const metadata: Metadata = { title: "Rückblick" };

export default async function Rueckblick({ searchParams }: PageProps<"/rueckblick">) {
  await connection();
  const gewaehlt = Number((await searchParams).jahr);
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const jahre = rueckblickJahre(d.buchungen, d.stichtag);
  const jahr = jahre.includes(gewaehlt) ? gewaehlt : jahre.at(-1);
  const v = d.einstellungen.vergleiche[0];
  const r = jahr === undefined ? null : rueckblickRechnen({ buchungen: d.buchungen, kurse: d.kurse, verlauf: d.verlauf, stichtag: d.stichtag, jahr, vergleich: v ? { name: v.name, kurse: d.kurse[v.isin] ?? [] } : null });

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-2xl font-semibold tracking-tight">Rückblick{r ? ` ${r.jahr}` : ""}</h1>
      {jahre.length > 1 && (
        <nav aria-label="Jahr" className="mt-3 flex flex-wrap gap-1">
          {jahre.toReversed().map((j) => (
            <Link key={j} href={`/rueckblick?jahr=${j}`} aria-current={j === jahr ? "true" : undefined} className={`grid min-h-11 place-items-center rounded-full px-4 text-sm ${j === jahr ? "bg-akzent font-medium text-auf-akzent" : "text-leise hover:text-text"}`}>
              {j}
            </Link>
          ))}
        </nav>
      )}
      {!r ? (
        <p className="mt-6">Noch keine Buchungen.</p>
      ) : (
        <>
          <p className="mt-3 text-sm text-leise">
            {datum(r.von)} bis {datum(r.bis)}
            {r.teil ? ", das Jahr läuft noch" : ""}
          </p>
          <p className="mt-4 text-4xl font-semibold tracking-tight">
            <Betrag cent={r.gewinnCent} />
          </p>
          <p className="mt-1">
            Gewinn im Jahr, zeitgewichtet <Anteil wert={r.twr} />. Aus {euro(r.anfangCent)} wurden mit netto {euro(r.eingezahltCent)} Einzahlungen {euro(r.endeCent)}.
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {r.beste && (
              <Kennzahl titel="Am meisten beigetragen" text={r.beste.name}>
                <Betrag cent={r.beste.gewinnCent} />
              </Kennzahl>
            )}
            {r.schlechteste && (
              <Kennzahl titel="Am wenigsten beigetragen" text={r.schlechteste.name}>
                <Betrag cent={r.schlechteste.gewinnCent} />
              </Kennzahl>
            )}
            {r.vergleich && (
              <Kennzahl titel={`Gegen ${r.vergleich.name}`} text={`Dort waren es ${prozentMitVorzeichen(r.vergleich.twr)}`}>
                {prozentpunkte(r.vergleich.abstandPunkte)}
              </Kennzahl>
            )}
            {r.besterMonat && (
              <Kennzahl titel="Bester Monat" text={`${monatJahr(r.besterMonat.monat)}${r.besterMonat.teil ? ", nur teilweise dabei" : ""}`}>
                <Anteil wert={r.besterMonat.rendite} />
              </Kennzahl>
            )}
            {r.schlechtesterMonat && (
              <Kennzahl titel="Schwächster Monat" text={`${monatJahr(r.schlechtesterMonat.monat)}${r.schlechtesterMonat.teil ? ", nur teilweise dabei" : ""}`}>
                <Anteil wert={r.schlechtesterMonat.rendite} />
              </Kennzahl>
            )}
            <Kennzahl titel="Käufe" text={`Davon ${r.sparplanRaten} Sparplanraten, ${r.verkaeufe} ${r.verkaeufe === 1 ? "Verkauf" : "Verkäufe"}`}>
              {r.kaeufe}
            </Kennzahl>
            <Kennzahl titel="Monate mit Kauf" text={`Am Stück: ${r.kaufmonateFolge}`}>
              {r.kaufmonate}
            </Kennzahl>
            <Kennzahl titel="Ausschüttungen" text="Vor Gebühren und Steuern">
              {euro(r.ausschuettungCent)}
            </Kennzahl>
            <Kennzahl titel="Gebühren">{euro(r.gebuehrenCent)}</Kennzahl>
          </div>
        </>
      )}
    </>
  );
}
