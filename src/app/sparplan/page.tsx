import type { Metadata } from "next";
import { connection } from "next/server";

import { Eingabe, Formular, Hinweise, Karte, Lesefehler, Tabelle } from "@/components/bausteine";
import { Linien } from "@/components/linien";
import { depotVersuchen } from "@/daten/laden";
import { sparplaeneErkennen } from "@/lib/bestand/sparplaene";
import { datum, euro } from "@/lib/formate";
import { feldLesen } from "@/lib/formular";
import { hochrechnungsVerlauf, STEUER, SZENARIEN } from "@/lib/sparplan/hochrechnung";
import { steuerregel } from "@/lib/steuern/annahmen";

export const metadata: Metadata = { title: "Sparplan" };

export default async function Sparplan({ searchParams }: PageProps<"/sparplan">) {
  await connection();
  const adresse = await searchParams;
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const plaene = sparplaeneErkennen(d.buchungen, d.stichtag).filter((s) => s.aktiv);
  const rate = feldLesen(adresse, { name: "rate", vorgabe: plaene.reduce((s, p) => s + p.rateCent, 0) / 100, von: 0, bis: 100_000 });
  const mehr = feldLesen(adresse, { name: "mehr", vorgabe: 0, von: 0, bis: 10_000 });
  const jahre = feldLesen(adresse, { name: "jahre", vorgabe: 20, von: 1, bis: 50, ganz: true });

  const regel = steuerregel(d.einstellungen.steuerprofil);
  const steuer = { ...STEUER, satz: regel.satz, pauschbetrag: regel.pauschbetragCent / 100 };
  const plan = { monatlich: rate.wert, steigerung: mehr.wert, steuer };
  const reihen = SZENARIEN.map((s) => ({ ...s, punkte: hochrechnungsVerlauf(d.wertCent / 100, d.einstandCent / 100, plan, jahre.wert, s.proJahr) }));
  const cent = (x: number) => Math.round(x * 100);
  const jahr0 = Number(d.stichtag.slice(0, 4));
  const tage = reihen[0].punkte.map((_, i) => `${jahr0 + i}${d.stichtag.slice(4).replace("-02-29", "-02-28")}`);
  const schritt = jahre.wert > 10 ? 5 : 1;
  const zeilen = reihen[0].punkte.map((_, i) => i).filter((i) => i > 0 && (i % schritt === 0 || i === jahre.wert));

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-2xl font-semibold tracking-tight">Sparplan</h1>
      {plaene.length > 0 && (
        <Karte titel="Läuft gerade" text="Erkannt aus den letzten Ausführungen.">
          <Tabelle
            beschreibung="Aktive Sparpläne"
            kopf={["Name", "Rate im Monat", "Voraussichtlich wieder"]}
            zeilen={plaene.map((s) => ({ schluessel: s.isin, zellen: [s.name, euro(s.rateCent), datum(s.naechsteAusfuehrung)] }))}
          />
        </Karte>
      )}
      <Karte titel="Was daraus werden könnte" text={`Ausgehend von heute ${euro(d.wertCent)}. Drei angenommene Renditen, keine Prognose.`}>
        <Formular ziel="/sparplan" fehler={rate.ungueltig || mehr.ungueltig || jahre.ungueltig}>
          <Eingabe name="rate" titel="Rate im Monat in €" wert={rate.wert} />
          <Eingabe name="mehr" titel="Jedes Jahr mehr, in € im Monat" wert={mehr.wert} />
          <Eingabe name="jahre" titel="Jahre (1 bis 50)" wert={jahre.wert} />
        </Formular>
        <Linien
          tage={tage}
          beschreibung="Hochgerechneter Depotwert je Jahr in drei Szenarien"
          linien={[
            ...reihen.map((r, i) => ({ name: `${r.name} (${r.proJahr} %)`, farbe: `var(--reihe-${[2, 1, 3][i]})`, werte: r.punkte.map((p) => cent(p.wert)) })),
            { name: "Eingezahlt", farbe: "var(--leise)", gestrichelt: true, werte: reihen[0].punkte.map((p) => cent(p.eingezahlt)) },
          ]}
        />
        <Tabelle
          beschreibung="Hochgerechneter Depotwert"
          kopf={["Nach", "Eingezahlt", ...reihen.map((r) => `${r.name} (${r.proJahr} %)`)]}
          zeilen={zeilen.map((i) => ({ schluessel: String(i), zellen: [`${i} ${i === 1 ? "Jahr" : "Jahren"}`, euro(cent(reihen[0].punkte[i].eingezahlt)), ...reihen.map((r) => euro(cent(r.punkte[i].wert)))] }))}
        />
        <p className="mt-3 text-sm text-leise">
          Die Steuer auf die Vorabpauschale ist abgezogen, die Steuer beim Verkauf nicht. Angenommen sind 3,2 % Basiszins und Aktienfonds mit 30 % Teilfreistellung. Die Beträge sind nicht um die Inflation bereinigt.
        </p>
      </Karte>
    </>
  );
}
