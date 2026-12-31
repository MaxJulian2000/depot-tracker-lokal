import type { Metadata } from "next";
import { connection } from "next/server";

import { Eingabe, Formular, Hinweise, Karte, Kennzahl, Lesefehler, Tabelle } from "@/components/bausteine";
import { Linien } from "@/components/linien";
import { depotVersuchen } from "@/daten/laden";
import { sparplaeneErkennen } from "@/lib/bestand/sparplaene";
import { euro } from "@/lib/formate";
import { feldLesen } from "@/lib/formular";
import { SZENARIEN } from "@/lib/sparplan/hochrechnung";
import { rateFuer, wannErreicht, type Topf } from "@/lib/ziele/ziele";
import { spanneRechnen } from "@/lib/ziele/zufall";

export const metadata: Metadata = { title: "Ziele" };

const SCHWANKUNG = 0.15;

/** Letzter Tag des Monats, der `n` Monate nach dem Stichtag liegt; so bleibt der Monat auch vom 31. aus richtig. */
function monatNach(stichtag: string, n: number): string {
  return new Date(Date.UTC(Number(stichtag.slice(0, 4)), Number(stichtag.slice(5, 7)) + n, 0)).toISOString().slice(0, 10);
}
const monatText = (iso: string) => new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default async function Ziele({ searchParams }: PageProps<"/ziele">) {
  await connection();
  const adresse = await searchParams;
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const jahr0 = Number(d.stichtag.slice(0, 4));
  const sparrate = sparplaeneErkennen(d.buchungen, d.stichtag).filter((s) => s.aktiv).reduce((s, p) => s + p.rateCent, 0) / 100;
  const vorgabe = d.einstellungen.ziel;
  const vorgabeJahr = Math.min(jahr0 + 60, Math.max(jahr0 + 1, vorgabe?.jahr ?? jahr0 + 15));

  const ziel = feldLesen(adresse, { name: "ziel", vorgabe: vorgabe?.betragEuro ?? 100_000, von: 1, bis: 100_000_000 });
  const jahr = feldLesen(adresse, { name: "jahr", vorgabe: vorgabeJahr, von: jahr0 + 1, bis: jahr0 + 60, ganz: true });
  const rate = feldLesen(adresse, { name: "rate", vorgabe: sparrate, von: 0, bis: 100_000 });
  const rendite = feldLesen(adresse, { name: "rendite", vorgabe: 7, von: 0, bis: 15 });
  const real = adresse.kaufkraft === "ja";

  const topf: Topf = { startwert: d.wertCent / 100, eingezahlt: d.einstandCent / 100, plan: { monatlich: rate.wert } };
  // Bis Ende des Zieljahrs.
  const monate = (jahr.wert - jahr0) * 12 + 12 - Number(d.stichtag.slice(5, 7));
  const wann = wannErreicht(topf, ziel.wert, rendite.wert, real);
  const noetig = rateFuer(topf, ziel.wert, monate, rendite.wert, real);
  const s = spanneRechnen({ topf, monate, proJahr: rendite.wert, schwankung: SCHWANKUNG, real }, ziel.wert);
  const wannText = (m: number | null) => (m === null ? "nicht in 75 Jahren" : m === 0 ? "schon erreicht" : monatText(monatNach(d.stichtag, m)));
  const reihe = (i: number) => s.punkte.map((p) => p.werte[i] * 100);

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-2xl font-semibold tracking-tight">Ziele</h1>
      <Karte titel="Dein Ziel" text={`Ausgehend von heute ${euro(d.wertCent)}. Annahmen, keine Prognose, alles vor Steuern.`}>
        <Formular ziel="/ziele" fehler={[ziel, jahr, rate, rendite].some((f) => f.ungueltig)}>
          <Eingabe name="ziel" titel="Zielbetrag in €" wert={ziel.wert} />
          <Eingabe name="jahr" titel="Bis Ende des Jahres" wert={jahr.wert} />
          <Eingabe name="rate" titel="Rate im Monat in €" wert={rate.wert} />
          <Eingabe name="rendite" titel="Rendite pro Jahr in %" wert={rendite.wert} />
          <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="kaufkraft" value="ja" defaultChecked={real} className="size-4 accent-(--akzent)" />
            In heutiger Kaufkraft rechnen (2 % Inflation)
          </label>
        </Formular>
      </Karte>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Kennzahl titel="Erreicht etwa" text={`Mit ${euro(Math.round(rate.wert * 100))} im Monat`}>
          {wannText(wann)}
        </Kennzahl>
        <Kennzahl titel={`Nötige Rate bis Ende ${jahr.wert}`} text={noetig === 0 ? "Es reicht schon ohne weitere Raten" : "Im Monat, gleichbleibend"}>
          {euro(Math.round(noetig * 100))}
        </Kennzahl>
        <Kennzahl titel={`Chance bis Ende ${jahr.wert}`} text="Anteil von 1.500 gewürfelten Verläufen, die das Ziel schaffen">
          {Math.round(s.chance * 100)} %
        </Kennzahl>
      </div>
      <Karte titel="Mögliche Verläufe" text="Gewürfelt mit 15 % Schwankung im Jahr. Schwach heißt: Nur jeder zwanzigste Verlauf lag darunter. Stark: Nur jeder zwanzigste lag darüber.">
        <Linien
          tage={s.punkte.map((p) => monatNach(d.stichtag, p.monat))}
          beschreibung="Mögliche Depotwerte bis zum Zieljahr"
          linien={[
            { name: "Stark", farbe: "var(--reihe-3)", werte: reihe(4) },
            { name: "Mitte", farbe: "var(--reihe-1)", werte: reihe(2) },
            { name: "Schwach", farbe: "var(--reihe-2)", werte: reihe(0) },
            { name: "Ziel", farbe: "var(--leise)", gestrichelt: true, werte: s.punkte.map(() => ziel.wert * 100) },
          ]}
        />
      </Karte>
      <Karte titel="Bei anderer Rendite">
        <Tabelle
          beschreibung="Zeitpunkt und nötige Rate bei anderer Rendite"
          kopf={["Annahme", "Erreicht etwa", `Nötige Rate bis Ende ${jahr.wert}`]}
          zeilen={SZENARIEN.map((x) => ({
            schluessel: x.name,
            zellen: [`${x.name} (${x.proJahr} %)`, wannText(wannErreicht(topf, ziel.wert, x.proJahr, real)), euro(Math.round(rateFuer(topf, ziel.wert, monate, x.proJahr, real) * 100))],
          }))}
        />
      </Karte>
    </>
  );
}
