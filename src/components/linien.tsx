"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";

import { datum, euro, euroKompakt } from "@/lib/formate";

export type Linie = { name: string; farbe: string; gestrichelt?: boolean; werte: number[] };

const B = 1000;
const H = 320;
const RAND = { links: 8, rechts: 8, oben: 12, unten: 28 };

/** Runde Achsenschritte: 1, 2 oder 5 mal Zehnerpotenz. */
function achse(min: number, max: number): number[] {
  const roh = (max - min || 1) / 4;
  const zehner = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 5, 10].map((x) => x * zehner).find((x) => x >= roh)!;
  const marken = [];
  for (let x = Math.floor(min / schritt) * schritt; x < max + schritt; x += schritt) marken.push(x);
  return marken;
}

/** Tageswerte in Cent als Linien auf einer Achse, mit Fadenkreuz für Maus, Finger und Pfeiltasten. */
export function Linien({ tage, linien, beschreibung }: { tage: string[]; linien: Linie[]; beschreibung: string }) {
  const [ort, setOrt] = useState<number | null>(null);
  const id = useId();
  if (tage.length < 2) return <p className="mt-4 text-sm text-leise">Für ein Diagramm braucht es mindestens zwei Tage.</p>;

  let min = Infinity;
  let max = -Infinity;
  for (const l of linien) for (const w of l.werte) [min, max] = [Math.min(min, w), Math.max(max, w)];
  const marken = achse(min, max);
  const [unten, oben] = [marken[0], marken.at(-1)!];
  // Nach Datum, nicht nach Nummer: Fehlende Tage und angebrochene Jahre behalten so ihre Breite.
  const zeit = tage.map((t) => Date.parse(`${t}T00:00:00Z`));
  const [erste, dauer] = [zeit[0], zeit.at(-1)! - zeit[0] || 1];
  const x = (i: number) => RAND.links + ((zeit[i] - erste) / dauer) * (B - RAND.links - RAND.rechts);
  const y = (w: number) => H - RAND.unten - ((w - unten) / (oben - unten)) * (H - RAND.oben - RAND.unten);
  const pfad = (werte: number[]) => werte.map((w, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(w).toFixed(1)}`).join("");

  const zeigen = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const anteil = (((e.clientX - r.left) / r.width) * B - RAND.links) / (B - RAND.links - RAND.rechts);
    const ziel = erste + anteil * dauer;
    const danach = zeit.findIndex((t) => t >= ziel);
    setOrt(danach < 0 ? zeit.length - 1 : danach > 0 && ziel - zeit[danach - 1] < zeit[danach] - ziel ? danach - 1 : danach);
  };
  const taste = (e: KeyboardEvent) => {
    const weite = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!weite) return;
    e.preventDefault();
    setOrt((o) => Math.max(0, Math.min(tage.length - 1, (o ?? tage.length - 1) + weite * (e.shiftKey ? 30 : 1))));
  };
  const i = ort ?? tage.length - 1;

  return (
    <figure className="mt-4">
      {/* Die Legende zeigt zugleich die Werte des gewählten Tages; so verdeckt kein Kasten die Linien. */}
      <figcaption id={id} className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
        <span className="min-w-24 text-leise">{datum(tage[i])}</span>
        {linien.map((l) => (
          <span key={l.name} className="inline-flex items-center gap-2">
            <svg aria-hidden width="18" height="8">
              <line x1="0" x2="18" y1="4" y2="4" stroke={l.farbe} strokeWidth="2.5" strokeDasharray={l.gestrichelt ? "4 3" : undefined} />
            </svg>
            {l.name} <strong className="font-semibold">{euro(l.werte[i])}</strong>
          </span>
        ))}
      </figcaption>
      <div className="relative mt-3 pl-14">
        <div
          className="relative touch-pan-y"
          role="img"
          aria-label={beschreibung}
          aria-describedby={id}
          tabIndex={0}
          onPointerMove={zeigen}
          onPointerDown={zeigen}
          onPointerLeave={() => setOrt(null)}
          onKeyDown={taste}
        >
          <svg viewBox={`0 0 ${B} ${H}`} preserveAspectRatio="none" className="h-64 w-full sm:h-80">
            {marken.map((m) => (
              <line key={m} x1="0" x2={B} y1={y(m)} y2={y(m)} stroke="var(--linie)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            {linien.toReversed().map((l) => (
              <path key={l.name} d={pfad(l.werte)} fill="none" stroke={l.farbe} strokeWidth="2" strokeLinejoin="round" strokeDasharray={l.gestrichelt ? "6 4" : undefined} vectorEffect="non-scaling-stroke" />
            ))}
            {ort !== null && <line x1={x(i)} x2={x(i)} y1={RAND.oben} y2={H - RAND.unten} stroke="var(--leise)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
          </svg>
          {/* Schrift und Punkte liegen als HTML darüber, damit das gestreckte SVG sie nicht verzerrt. */}
          {ort !== null &&
            linien.map((l) => (
              <span key={l.name} aria-hidden className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-karte" style={{ left: `${(x(i) / B) * 100}%`, top: `${(y(l.werte[i]) / H) * 100}%`, background: l.farbe }} />
            ))}
          <span aria-hidden className="pointer-events-none absolute bottom-0 left-0 text-xs text-leise">{datum(tage[0])}</span>
          <span aria-hidden className="pointer-events-none absolute bottom-0 right-0 text-xs text-leise">{datum(tage.at(-1)!)}</span>
        </div>
        {marken.slice(0, -1).map((m) => (
          <span key={m} aria-hidden className="pointer-events-none absolute left-0 -translate-y-1/2 text-xs text-leise" style={{ top: `${(y(m) / H) * 100}%` }}>
            {euroKompakt(m)}
          </span>
        ))}
      </div>
    </figure>
  );
}
