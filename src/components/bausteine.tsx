import Link from "next/link";
import type { ReactNode } from "react";

import type { Depot } from "@/daten/laden";
import { euro, euroMitVorzeichen, prozentMitVorzeichen } from "@/lib/formate";
import { ZEITRAEUME, type Zeitraumname } from "@/lib/zeitraum/zeitraum";

export function Karte({ titel, text, children }: { titel?: string; text?: string; children: ReactNode }) {
  return (
    <section className="mt-6 min-w-0 rounded-2xl border border-linie bg-karte p-4 sm:p-6">
      {titel && <h2 className="text-lg font-semibold">{titel}</h2>}
      {text && <p className="mt-1 text-sm text-leise">{text}</p>}
      {children}
    </section>
  );
}

export function Kennzahl({ titel, children, text }: { titel: string; children: ReactNode; text?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-linie bg-karte p-4">
      <p className="text-sm text-leise">{titel}</p>
      <p className="mt-1 text-xl font-semibold">{children}</p>
      {text && <p className="mt-1 text-xs text-leise">{text}</p>}
    </div>
  );
}

const ton = (x: number) => (x > 0 ? "text-gewinn" : x < 0 ? "text-verlust" : "");
export const Betrag = ({ cent }: { cent: number }) => <span className={`whitespace-nowrap ${ton(cent)}`}>{euroMitVorzeichen(cent)}</span>;
export const Anteil = ({ wert }: { wert: number | null }) => (wert === null ? <span className="text-leise">–</span> : <span className={`whitespace-nowrap ${ton(wert)}`}>{prozentMitVorzeichen(wert)}</span>);

/** Tabelle mit rechtsbündigen Zahlen; die erste Spalte ist die Beschriftung. */
export function Tabelle({ beschreibung, kopf, zeilen }: { beschreibung: string; kopf: string[]; zeilen: { schluessel: string; zellen: ReactNode[] }[] }) {
  return (
    <div className="-mx-4 mt-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6" tabIndex={0} role="region" aria-label={beschreibung}>
      <table className="w-full text-right text-sm">
        <caption className="sr-only">{beschreibung}</caption>
        <thead>
          <tr className="border-b border-linie text-leise">
            {kopf.map((k, i) => (
              <th key={k} scope="col" className={`px-2 py-2 font-normal ${i === 0 ? "text-left" : ""}`}>
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => (
            <tr key={z.schluessel} className="border-b border-linie last:border-0">
              {z.zellen.map((zelle, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="min-w-36 px-2 py-2.5 text-left font-medium">
                    {zelle}
                  </th>
                ) : (
                  <td key={i} className="whitespace-nowrap px-2 py-2.5">
                    {zelle}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Hinweise({ depot }: { depot: Depot }) {
  return (
    <>
      {depot.beispiel && (
        <p className="mb-4 rounded-2xl border border-linie bg-karte px-4 py-3 text-sm">
          Das ist ein erfundenes Beispieldepot. Dein eigenes erscheint, sobald <code>daten/buchungen.csv</code> da ist. Wie die Datei aussieht, steht in <code>daten/LIESMICH.md</code>.
        </p>
      )}
      {depot.hinweise.length > 0 && (
        <ul className="mb-4 rounded-2xl border border-linie bg-karte px-4 py-3 text-sm" aria-label="Hinweise zu den Kursen">
          {depot.hinweise.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Zeitraumwahl({ pfad, aktiv }: { pfad: string; aktiv: Zeitraumname }) {
  return (
    <nav aria-label="Zeitraum" className="flex flex-wrap gap-1">
      {ZEITRAEUME.map((z) => (
        <Link
          key={z}
          href={`${pfad}?z=${z}`}
          scroll={false}
          aria-current={z === aktiv ? "true" : undefined}
          className={`grid min-h-11 min-w-11 place-items-center rounded-full px-3 text-sm ${z === aktiv ? "bg-akzent font-medium text-auf-akzent" : "text-leise hover:text-text"}`}
        >
          {z}
        </Link>
      ))}
    </nav>
  );
}

/** Meist ein Tippfehler in einer Datei; die Meldung nennt Datei und Zeile. */
export function Lesefehler({ text }: { text: string }) {
  return (
    <div role="alert" className="rounded-2xl border border-linie bg-karte p-6">
      <h1 className="text-xl font-semibold">Das Depot konnte nicht gelesen werden</h1>
      <p className="mt-2 break-words">{text}</p>
      <p className="mt-2 text-sm text-leise">Datei berichtigen und die Seite neu laden.</p>
    </div>
  );
}

export const Wertpapier = ({ isin, name }: { isin: string; name: string }) => (
  <Link href={`/position/${isin}`} className="underline decoration-linie underline-offset-4 hover:decoration-current">
    {name}
  </Link>
);

/** Säulen je Monat oder Jahr. Die genauen Werte stehen in der Tabelle darunter, das Bild ist deshalb für Vorleseprogramme ausgeblendet. */
export function Saeulen({ werte }: { werte: { name: string; cent: number }[] }) {
  const max = Math.max(1, ...werte.map((w) => w.cent));
  return (
    <div aria-hidden className="mt-4">
      <p className="border-b border-linie text-xs text-leise">{euro(max)}</p>
      <div className="flex h-40 items-end gap-0.5 border-b border-linie">
        {werte.map((w) => (
          <div key={w.name} title={`${w.name}: ${euro(w.cent)}`} className="group flex h-full min-w-0 flex-1 items-end justify-center">
            <div className="w-full max-w-10 rounded-t bg-(--reihe-1) group-hover:opacity-80" style={{ height: `${(Math.max(0, w.cent) / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-leise">
        <span>{werte[0]?.name}</span>
        <span>{werte.length > 1 ? werte.at(-1)!.name : ""}</span>
      </div>
    </div>
  );
}

/** Formular, das seine Werte in die Adresse schreibt. Nichts wird gespeichert. */
export function Formular({ ziel, fehler, children }: { ziel: string; fehler: boolean; children: ReactNode }) {
  return (
    <form action={ziel} className="mt-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
      {fehler && (
        <p role="alert" className="mt-3 text-sm text-verlust">
          Eine Angabe war ungültig. Gerechnet ist dort mit der Vorgabe.
        </p>
      )}
      <button type="submit" className="mt-4 min-h-11 rounded-full bg-akzent px-5 font-medium text-auf-akzent">
        Rechnen
      </button>
    </form>
  );
}

export function Eingabe({ name, titel, wert }: { name: string; titel: string; wert: number }) {
  return (
    <label className="block text-sm">
      <span className="text-leise">{titel}</span>
      <input name={name} inputMode="decimal" autoComplete="off" defaultValue={String(wert).replace(".", ",")} className="mt-1 block min-h-11 w-full rounded-lg border border-linie bg-grund px-3 text-base" />
    </label>
  );
}
