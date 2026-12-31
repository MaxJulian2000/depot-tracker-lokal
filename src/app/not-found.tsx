import Link from "next/link";

export default function NichtGefunden() {
  return (
    <div className="rounded-2xl border border-linie bg-karte p-6">
      <h1 className="text-xl font-semibold">Das gibt es hier nicht</h1>
      <p className="mt-2">Die Seite fehlt, oder das Wertpapier steht nicht in deinen Buchungen.</p>
      <Link href="/positionen" className="mt-2 inline-grid min-h-11 place-items-center text-akzent underline underline-offset-4">
        Zu den Positionen
      </Link>
    </div>
  );
}
