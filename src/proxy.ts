import { NextResponse, type NextRequest } from "next/server";

/**
 * Nur Aufrufe über die lokale Adresse. Sonst könnte eine fremde Website ihren Namen auf 127.0.0.1 zeigen lassen
 * und die Depotseiten aus dem Browser auslesen (DNS-Rebinding).
 */
export function proxy(anfrage: NextRequest) {
  const name = (anfrage.headers.get("host") ?? "").replace(/:\d+$/, "");
  return name === "127.0.0.1" || name === "localhost" ? NextResponse.next() : new NextResponse("Nur lokal erreichbar.", { status: 403 });
}
