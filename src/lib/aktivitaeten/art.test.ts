import { describe, expect, it } from "vitest";

import type { Buchung } from "../import/parser";
import { AKTIVITAETSARTEN, aktivitaetsart, ARTNAME } from "./art";

const b = (art: Buchung["art"], sparplan = false) => ({ art, sparplan }) as Pick<Buchung, "art" | "sparplan">;

describe("aktivitaetsart", () => {
  it("trennt Sparplanraten von anderen Käufen", () => {
    expect(aktivitaetsart(b("kauf", true))).toBe("sparplanrate");
    expect(aktivitaetsart(b("kauf"))).toBe("kauf");
  });

  it("übernimmt Verkauf und Ausschüttung, auch mit gesetzter Sparplan-Marke", () => {
    expect(aktivitaetsart(b("verkauf", true))).toBe("verkauf");
    expect(aktivitaetsart(b("ausschuettung"))).toBe("ausschuettung");
  });

  it("hat für jede Art einen Namen", () => {
    expect(AKTIVITAETSARTEN.map((a) => ARTNAME[a])).toEqual(["Kauf", "Sparplanrate", "Verkauf", "Ausschüttung"]);
  });
});
