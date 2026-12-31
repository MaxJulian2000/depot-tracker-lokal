import { describe, expect, it } from "vitest";

import { gekuerztText, spanne, ZEITRAEUME, zeitraumAusWahl, zeitraumBeginn } from "./zeitraum";

describe("zeitraumBeginn", () => {
  it("beginnt am Tag nach demselben Datum vor n Monaten", () => {
    expect(zeitraumBeginn("1M", "2026-11-12", "2020-01-01")).toBe("2026-10-13");
    expect(zeitraumBeginn("3M", "2026-11-12", "2020-01-01")).toBe("2026-08-13");
    expect(zeitraumBeginn("1J", "2026-11-12", "2020-01-01")).toBe("2025-11-13");
    expect(zeitraumBeginn("3J", "2026-11-12", "2020-01-01")).toBe("2023-11-13");
  });

  it("kürzt am Monatsende auf den letzten Tag des Zielmonats", () => {
    // 31.05. minus 3 Monate = 28.02. (kein 31.02.), Beginn am Tag danach.
    expect(zeitraumBeginn("3M", "2026-05-31", "2020-01-01")).toBe("2026-03-01");
    expect(zeitraumBeginn("1M", "2026-03-31", "2020-01-01")).toBe("2026-03-01");
    // Schaltjahr: 29.02.2028 minus 1 Jahr = 28.02.2027.
    expect(zeitraumBeginn("1J", "2028-02-29", "2020-01-01")).toBe("2027-03-01");
  });

  it("rechnet über den Jahreswechsel", () => {
    expect(zeitraumBeginn("1M", "2027-01-15", "2020-01-01")).toBe("2026-12-16");
    expect(zeitraumBeginn("3M", "2027-01-15", "2020-01-01")).toBe("2026-10-16");
    expect(zeitraumBeginn("YTD", "2027-01-01", "2020-01-01")).toBe("2027-01-01");
    expect(zeitraumBeginn("YTD", "2026-12-31", "2020-01-01")).toBe("2026-01-01");
  });

  it("fehlt, wenn das Depot jünger ist; Max beginnt am ersten Tag", () => {
    expect(zeitraumBeginn("3J", "2026-11-12", "2025-03-17")).toBeNull();
    expect(zeitraumBeginn("1M", "2026-11-12", "2026-11-01")).toBeNull();
    expect(zeitraumBeginn("YTD", "2026-11-12", "2026-04-11")).toBeNull();
    expect(zeitraumBeginn("Max", "2026-11-12", "2025-03-17")).toBe("2025-03-17");
    // Genau gleich alt: der Zeitraum ist voll da.
    expect(zeitraumBeginn("1M", "2026-11-12", "2026-10-13")).toBe("2026-10-13");
    expect(zeitraumBeginn("YTD", "2026-11-12", "2026-01-01")).toBe("2026-01-01");
  });
});

describe("spanne", () => {
  it("gibt Beginn und Ende und ist ungekürzt, wenn das Depot alt genug ist", () => {
    expect(spanne("1J", "2026-11-12", "2020-01-01")).toEqual({ name: "1J", von: "2025-11-13", bis: "2026-11-12", gekuerzt: false });
    expect(spanne("Max", "2026-11-12", "2025-03-17")).toEqual({ name: "Max", von: "2025-03-17", bis: "2026-11-12", gekuerzt: false });
  });

  it("beginnt bei jüngerem Depot am ersten Tag und sagt das", () => {
    expect(spanne("3J", "2026-11-12", "2025-03-17")).toEqual({ name: "3J", von: "2025-03-17", bis: "2026-11-12", gekuerzt: true });
    expect(spanne("YTD", "2026-11-12", "2026-04-11")).toMatchObject({ von: "2026-04-11", gekuerzt: true });
  });

  it("ist ohne Depot (erster Tag null) nicht gekürzt und beginnt am Stichtag", () => {
    expect(spanne("1J", "2026-12-07", null)).toEqual({ name: "1J", von: "2026-12-07", bis: "2026-12-07", gekuerzt: false });
    expect(gekuerztText(spanne("3J", "2026-12-07", null), "Das Depot")).toBeNull();
    // Ein Depot, das heute beginnt, ist dagegen gekürzt.
    expect(spanne("1J", "2026-12-07", "2026-12-07").gekuerzt).toBe(true);
  });

  it("gekuerztText nennt den ersten Tag nur bei gekürzter Spanne", () => {
    expect(gekuerztText(spanne("3J", "2026-11-12", "2025-03-17"), "Das Depot")).toBe(
      "Das Depot beginnt erst am 17.03.2025, gezeigt ab dann.",
    );
    expect(gekuerztText(spanne("1J", "2026-11-12", "2020-01-01"), "Das Depot")).toBeNull();
  });
});

describe("zeitraumAusWahl", () => {
  it("nimmt nur bekannte Namen, sonst Max", () => {
    for (const z of ZEITRAEUME) expect(zeitraumAusWahl(z)).toBe(z);
    expect(zeitraumAusWahl(undefined)).toBe("Max");
    expect(zeitraumAusWahl("6M")).toBe("Max");
    expect(zeitraumAusWahl("1j")).toBe("Max");
    expect(zeitraumAusWahl("")).toBe("Max");
  });

  it("hat für jeden Zeitraum einen Text", () => {
    expect(ZEITRAEUME).toEqual(["1M", "3M", "YTD", "1J", "3J", "Max"]);
  });
});
