"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const SEITEN = [
  ["/", "Übersicht"],
  ["/positionen", "Positionen"],
  ["/aktivitaeten", "Aktivitäten"],
  ["/dividenden", "Dividenden"],
  ["/rendite", "Rendite"],
  ["/steuern", "Steuern"],
  ["/sparplan", "Sparplan"],
  ["/ziele", "Ziele"],
  ["/rueckblick", "Rückblick"],
] as const;

export function Navigation() {
  const adresse = usePathname();
  // Die Seite eines Wertpapiers gehört zu den Positionen.
  const pfad = adresse.startsWith("/position/") ? "/positionen" : adresse;
  const leiste = useRef<HTMLElement>(null);
  // Auf schmalen Bildschirmen ist die Leiste breiter als das Fenster; der aktive Punkt soll zu sehen sein.
  useEffect(() => {
    const punkt = leiste.current?.querySelector<HTMLElement>("[aria-current]");
    if (punkt && leiste.current) leiste.current.scrollLeft = punkt.offsetLeft - (leiste.current.clientWidth - punkt.offsetWidth) / 2;
  }, [pfad]);
  return (
    <header className="border-b border-linie">
      <nav ref={leiste} aria-label="Seiten" className="relative mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 sm:px-4">
        {SEITEN.map(([ziel, name]) => (
          <Link
            key={ziel}
            href={ziel}
            aria-current={pfad === ziel ? "page" : undefined}
            className={`grid min-h-12 place-items-center whitespace-nowrap border-b-2 px-3 text-sm ${pfad === ziel ? "border-akzent font-medium" : "border-transparent text-leise hover:text-text"}`}
          >
            {name}
          </Link>
        ))}
      </nav>
    </header>
  );
}
