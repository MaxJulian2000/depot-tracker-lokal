import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { Hinweise, Lesefehler, Tabelle, Wertpapier } from "@/components/bausteine";
import { depotVersuchen } from "@/daten/laden";
import { aktivitaetsart, AKTIVITAETSARTEN, ARTNAME } from "@/lib/aktivitaeten/art";
import { aktivitaetenFiltern, aktivitaetenGruppieren, artenZaehlen, filterAusAdresse } from "@/lib/aktivitaeten/liste";
import { datum, euro, stueck } from "@/lib/formate";

export const metadata: Metadata = { title: "Aktivitäten" };

export default async function Aktivitaeten({ searchParams }: PageProps<"/aktivitaeten">) {
  await connection();
  const filter = filterAusAdresse(await searchParams);
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const jahre = aktivitaetenGruppieren(aktivitaetenFiltern(d.buchungen, filter));
  const zahl = artenZaehlen(d.buchungen);
  const gefiltert = filter.arten.length > 0 || filter.isin !== null;

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-2xl font-semibold tracking-tight">Aktivitäten</h1>
      {/* `key`: Nach „Zurücksetzen“ sollen auch die Felder wieder leer sein. */}
      <form key={JSON.stringify(filter)} action="/aktivitaeten" className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-3 rounded-2xl border border-linie bg-karte p-4 sm:p-6">
        <fieldset className="flex flex-wrap gap-x-5">
          <legend className="text-sm text-leise">Art</legend>
          {AKTIVITAETSARTEN.map((a) => (
            <label key={a} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="art" value={a} defaultChecked={filter.arten.includes(a)} className="size-4 accent-(--akzent)" />
              {ARTNAME[a]} <span className="text-leise">{zahl[a]}</span>
            </label>
          ))}
        </fieldset>
        <label className="min-w-0 text-sm">
          <span className="block text-leise">Wertpapier</span>
          <select name="isin" defaultValue={filter.isin ?? ""} className="mt-1 min-h-11 max-w-full rounded-lg border border-linie bg-grund px-3">
            <option value="">Alle</option>
            {d.positionen.map((p) => (
              <option key={p.isin} value={p.isin}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded-full bg-akzent px-5 text-sm font-medium text-auf-akzent">
          Filtern
        </button>
        {gefiltert && (
          <Link href="/aktivitaeten" className="grid min-h-11 place-items-center text-sm text-akzent underline underline-offset-4">
            Zurücksetzen
          </Link>
        )}
      </form>

      {jahre.length === 0 && <p className="mt-6">{gefiltert ? "Dazu gibt es keine Buchung." : "Noch keine Buchungen."}</p>}
      {jahre.map((j, i) => (
        <details key={j.jahr} open={i === 0} className="mt-6 rounded-2xl border border-linie bg-karte p-4 sm:p-6">
          <summary className="cursor-pointer">
            <h2 className="inline text-lg font-semibold">{j.jahr}</h2>
            <span className="ml-3 text-sm text-leise">
              {j.summe.anzahl} {j.summe.anzahl === 1 ? "Buchung" : "Buchungen"} · gekauft {euro(j.summe.gekauftCent)} · verkauft {euro(j.summe.verkauftCent)} · Ausschüttungen {euro(j.summe.ausschuettungenCent)}
            </span>
          </summary>
          <Tabelle
            beschreibung={`Buchungen ${j.jahr}`}
            kopf={["Datum", "Art", "Wertpapier", "Stück", "Betrag", "Gebühr", "Steuer"]}
            zeilen={j.monate.flatMap((m) =>
              m.buchungen.map((b) => ({
                schluessel: b.transaktionId,
                zellen: [datum(b.datum), ARTNAME[aktivitaetsart(b)], <Wertpapier key="w" isin={b.isin} name={b.name} />, b.art === "ausschuettung" ? "–" : stueck(b.stueckMikro), euro(b.betragCent), euro(b.gebuehrCent), euro(b.steuerCent)],
              })),
            )}
          />
        </details>
      ))}
    </>
  );
}
