import { describe, expect, it } from "vitest";

import { feldLesen } from "./formular";

const f = { name: "x", vorgabe: 5, von: 0, bis: 1_000_000 };

describe("feldLesen", () => {
  it.each([["250,50", 250.5], ["10.000", 10_000], ["1.250,5", 1250.5], ["7.5", 7.5], ["", 5]])("liest %s", (text, wert) => {
    expect(feldLesen({ x: text }, f)).toEqual({ wert, ungueltig: false });
  });
  it.each(["abc", "-1", "1e9", "99999999"])("meldet %s und nimmt die Vorgabe", (text) => {
    expect(feldLesen({ x: text }, f)).toEqual({ wert: 5, ungueltig: true });
  });
  it("verlangt ganze Zahlen, wo nötig", () => {
    expect(feldLesen({ x: "2,5" }, { ...f, ganz: true }).ungueltig).toBe(true);
    expect(feldLesen({}, f).wert).toBe(5);
  });
});
