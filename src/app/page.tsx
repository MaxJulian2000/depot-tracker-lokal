import Link from "next/link";
import { connection } from "next/server";

import { Anteil, Betrag, Hinweise, Karte, Kennzahl, Lesefehler, Tabelle, Wertpapier, Zeitraumwahl } from "@/components/bausteine";
import { Linien } from "@/components/linien";
import { depotVersuchen } from "@/daten/laden";
import { renditeansichtRechnen } from "@/lib/rendite/ansicht";
import { zahlungenRechnen } from "@/lib/rendite/zahlungen";
import { datum, euro, prozent } from "@/lib/formate";
import { gekuerztText, zeitraumAusWahl } from "@/lib/zeitraum/zeitraum";

export default async function Uebersicht({ searchParams }: PageProps<"/">) {
  await connection();
  const wahl = zeitraumAusWahl((await searchParams).z);
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const { zeitraum: z } = renditeansichtRechnen(d.verlauf, zahlungenRechnen(d.buchungen), {}, d.stichtag, [], wahl);
  const gewinn = d.wertCent - d.einstandCent;
  const zuletzt = d.offen.reduce((s, p) => s + (p.zuletztCent ?? 0), 0);
  const gekuerzt = gekuerztText(z.spanne, "Das Depot");

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-sm text-leise">Depotwert am {datum(d.stichtag)}</h1>
      <p className="text-4xl font-semibold tracking-tight">{euro(d.wertCent)}</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Kennzahl titel="Gewinn seit Kauf" text="Offene Positionen, vor Steuern">
          <Betrag cent={gewinn} /> {d.einstandCent > 0 && <span className="text-base"><Anteil wert={gewinn / d.einstandCent} /></span>}
        </Kennzahl>
        <Kennzahl titel="Letzter Kurstag" text="Veränderung zum Kurs davor">
          <Betrag cent={zuletzt} />
        </Kennzahl>
        <Kennzahl titel="Einstand" text="Was die offenen Positionen gekostet haben">
          {euro(d.einstandCent)}
        </Kennzahl>
      </div>

      <Karte titel="Verlauf">
        <div className="mt-2">
          <Zeitraumwahl pfad="/" aktiv={wahl} />
        </div>
        {gekuerzt && <p className="mt-2 text-sm text-leise">{gekuerzt}</p>}
        <Linien
          tage={z.tage}
          beschreibung="Depotwert und eingezahltes Geld je Tag"
          linien={[
            { name: "Depot", farbe: "var(--reihe-1)", werte: z.depot },
            { name: "Eingezahlt", farbe: "var(--leise)", gestrichelt: true, werte: z.eingezahlt },
          ]}
        />
      </Karte>

      <Karte titel="Größte Positionen">
        <Tabelle
          beschreibung="Größte Positionen"
          kopf={["Name", "Wert", "Anteil", "Gewinn"]}
          zeilen={d.offen.slice(0, 5).map((p) => ({ schluessel: p.isin, zellen: [<Wertpapier key="n" isin={p.isin} name={p.name} />, euro(p.wertCent), prozent(p.anteil), <Betrag key="g" cent={p.gewinnCent} />] }))}
        />
        <Link href="/positionen" className="mt-2 inline-grid min-h-11 place-items-center text-sm text-akzent underline underline-offset-4">
          Alle Positionen
        </Link>
      </Karte>
    </>
  );
}
