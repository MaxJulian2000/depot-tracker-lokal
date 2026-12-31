import type { Metadata } from "next";
import { connection } from "next/server";

import { Betrag, Hinweise, Karte, Kennzahl, Lesefehler, Tabelle } from "@/components/bausteine";
import { depotVersuchen } from "@/daten/laden";
import { steuernRechnen } from "@/daten/steuern";
import { euro, prozent } from "@/lib/formate";

export const metadata: Metadata = { title: "Steuern" };

export default async function Steuern() {
  await connection();
  const gelesen = depotVersuchen();
  if ("fehler" in gelesen) return <Lesefehler text={gelesen.fehler} />;
  const d = gelesen.depot;
  const s = steuernRechnen(d);
  const aktuell = s.jahre.at(-1)!;

  return (
    <>
      <Hinweise depot={d} />
      <h1 className="text-2xl font-semibold tracking-tight">Steuern</h1>
      <p className="mt-1 text-sm text-leise">Schätzung für ein Privatdepot in Deutschland. Verbindlich ist die Bescheinigung deiner Bank.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Kennzahl titel={`Steuerpflichtig ${s.jahr}`} text="Nach Teilfreistellung und Verlusten, vor dem Pauschbetrag">
          {euro(aktuell.steuerpflichtigCent)}
        </Kennzahl>
        <Kennzahl titel={`Steuer ${s.jahr}`} text={`Gerechnet mit ${prozent(s.satz)}`}>
          {euro(aktuell.steuerGerechnetCent)}
        </Kennzahl>
        <Kennzahl titel="Noch steuerfrei" text={`Von ${euro(s.pauschbetragCent)} Freistellungsauftrag, samt offener Verluste`}>
          {euro(aktuell.spielraumCent)}
        </Kennzahl>
      </div>

      <Karte titel="Je Jahr">
        <Tabelle
          beschreibung="Steuer je Jahr"
          kopf={["Jahr", "Aktien", "Fonds und Sonstiges", "Steuerfrei genutzt", "Steuer gerechnet", "Steuer laut Datei", "Offene Verluste"]}
          zeilen={s.jahre.toReversed().map((j) => ({
            schluessel: String(j.jahr),
            zellen: [j.jahr, euro(j.aktienSaldoCent), euro(j.sonstigeSaldoCent), euro(j.pauschbetragGenutztCent), euro(j.steuerGerechnetCent), euro(j.steuerExportCent), euro(j.verlustvortragAktienCent + j.verlustvortragSonstigeCent)],
          }))}
        />
      </Karte>

      {s.fonds.length > 0 && (
        <Karte titel="Fonds" text="Was ein Verkauf heute kosten würde, und die Vorabpauschale. Sie gilt für das genannte Jahr und wird Anfang des nächsten fällig.">
          <Tabelle
            beschreibung="Steuer je Fonds"
            kopf={["Name", "Teilfreistellung", "Gewinn bei Verkauf", "Steuer darauf", `Vorab ${s.jahr - 1}`, `Vorab ${s.jahr}`]}
            zeilen={s.fonds.map((f) => ({
              schluessel: f.isin,
              zellen: [
                `${f.name}${f.angenommen ? " *" : ""}`,
                prozent(f.teilfreistellung),
                <Betrag key="g" cent={f.gewinnCent} />,
                euro(f.verkaufssteuerCent),
                euro(f.vorabVorjahrCent),
                f.vorabFehlt ? <span key="v" title={f.vorabFehlt}>fehlt</span> : euro(f.vorabLaufendCent),
              ],
            }))}
          />
          {s.fonds.some((f) => f.angenommen) && <p className="mt-3 text-sm text-leise">* Angaben fehlen in den Einstellungen. Angenommen sind 30 % Teilfreistellung und ein thesaurierender Fonds.</p>}
          {s.fonds.filter((f) => f.vorabFehlt).map((f) => (
            <p key={f.isin} className="mt-2 text-sm text-leise">
              {f.name}: {f.vorabFehlt}
            </p>
          ))}
        </Karte>
      )}
      {s.ohneBasiszins.length > 0 && <p className="mt-4 text-sm text-leise">Ohne Basiszins und deshalb ohne Vorabpauschale: {s.ohneBasiszins.join(", ")}.</p>}
      <p className="mt-4 text-sm text-leise">Nicht enthalten: Gewinne aus ETCs und Anleihen sowie die Anrechnung ausländischer Quellensteuer.</p>
    </>
  );
}
