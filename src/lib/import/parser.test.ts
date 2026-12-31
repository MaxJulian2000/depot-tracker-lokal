import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { csvZeilen } from "./csv";
import { exportLesen, ImportFehler, PFLICHTSPALTEN } from "./parser";
import { steuerjahreLesen } from "./steuerjahre";
import { steuernJeJahr } from "../analyse/steuerjahre";
import { dezimalZuGanzzahl } from "../zahlen";

const beispiel = readFileSync(path.join(__dirname, "../../../tests/daten/export-beispiel.csv"), "utf8");

describe("csvZeilen", () => {
  it("hält Kommas, Zeilenumbrüche und verdoppelte Anführungszeichen in Feldern zusammen", () => {
    expect(csvZeilen('"a,b","c ""d""","e\nf"\n"g","h","i"\n')).toEqual([
      ["a,b", 'c "d"', "e\nf"],
      ["g", "h", "i"],
    ]);
  });

  it("ignoriert das Byte-Order-Mark und Windows-Zeilenenden", () => {
    expect(csvZeilen('﻿"x","y"\r\n"1","2"\r\n')).toEqual([
      ["x", "y"],
      ["1", "2"],
    ]);
  });
});

describe("dezimalZuGanzzahl", () => {
  it("rechnet ohne Gleitkomma und rundet die überzählige Stelle", () => {
    expect(dezimalZuGanzzahl("0.1160730000", 6)).toBe(116073);
    expect(dezimalZuGanzzahl("-194.40", 2)).toBe(-19440);
    expect(dezimalZuGanzzahl("0.1234565", 6)).toBe(123457);
    expect(dezimalZuGanzzahl("0.1234564", 6)).toBe(123456);
    expect(dezimalZuGanzzahl("", 2)).toBe(0);
  });

  it("lehnt Text ab, der keine Dezimalzahl ist", () => {
    expect(() => dezimalZuGanzzahl("1,5", 2)).toThrow();
  });
});

describe("exportLesen", () => {
  const ergebnis = exportLesen(beispiel, new Set(["XX00000GOLD1"]));

  it("behält Fonds, ETCs, Aktien und Anleihen und zählt den Rest als verworfen", () => {
    expect(ergebnis.zeilenGesamt).toBe(13);
    // Nach Zeitpunkt sortiert, nicht nach Dateireihenfolge.
    expect(ergebnis.buchungen.map((b) => b.transaktionId)).toEqual([
      "test-0001",
      "test-0002",
      "test-0004",
      "test-0006",
      "test-0009",
      "test-0012",
      "test-0003",
      "test-0005",
    ]);
    // Saveback-Gutschrift, Karte, Krypto, Überweisung, Derivat.
    expect(ergebnis.zeilenVerworfen).toBe(5);
  });

  it("merkt sich die Klasse: Fonds, Gold-ETC trotz FUND, Aktie, Anleihe", () => {
    const klasse = Object.fromEntries(ergebnis.buchungen.map((b) => [b.transaktionId, b.klasse]));
    expect(klasse["test-0001"]).toBe("fonds");
    expect(klasse["test-0006"]).toBe("etc");
    expect(klasse["test-0009"]).toBe("aktie");
    expect(klasse["test-0012"]).toBe("anleihe");
  });

  it("verwirft Krypto und Derivate", () => {
    expect(ergebnis.buchungen.some((b) => b.isin === "BTC" || b.isin === "DE000BSP0002")).toBe(false);
  });

  it("verwirft Saveback-Gutschriften ohne Stückzahl", () => {
    expect(ergebnis.buchungen.some((b) => b.transaktionId === "test-0007")).toBe(false);
  });

  it("übernimmt keine Gegenpartei, IBAN, Verwendungszweck oder Beschreibung", () => {
    const alles = JSON.stringify(ergebnis);
    expect(alles).not.toContain("DE0012345678");
    expect(alles).not.toContain("Beispielhändler");
    expect(alles).not.toContain("Geheimnis");
    expect(alles).not.toContain("Mustermann");
    for (const buchung of ergebnis.buchungen) {
      expect(Object.keys(buchung).sort()).toEqual(
        [
          "art",
          "betragCent",
          "datum",
          "gebuehrCent",
          "isin",
          "klasse",
          "kurs",
          "name",
          "sparplan",
          "steuerCent",
          "stueckMikro",
          "transaktionId",
          "zeitpunkt",
        ].sort(),
      );
    }
  });

  it("erkennt Sparplan-Ausführungen an der Beschreibung", () => {
    const sparplan = ergebnis.buchungen.filter((b) => b.sparplan).map((b) => b.transaktionId);
    expect(sparplan).toEqual(["test-0001", "test-0003"]);
  });

  it("macht Beträge, Gebühren und Stück positiv und dreht das Vorzeichen der Steuer", () => {
    const verkauf = ergebnis.buchungen.find((b) => b.transaktionId === "test-0005")!;
    expect(verkauf).toMatchObject({
      art: "verkauf",
      stueckMikro: 1_500_000,
      betragCent: 18000,
      gebuehrCent: 100,
      steuerCent: 725,
    });
  });

  it("bricht ab und nennt die Spalte, wenn eine Pflichtspalte fehlt", () => {
    const ohneSymbol = beispiel.replace('"symbol"', '"isin_alt"');
    expect(() => exportLesen(ohneSymbol)).toThrow(ImportFehler);
    expect(() => exportLesen(ohneSymbol)).toThrow(/symbol/);
  });

  it("kennt jede Pflichtspalte aus dem echten Exportkopf", () => {
    const kopf = csvZeilen(beispiel)[0];
    for (const spalte of PFLICHTSPALTEN) expect(kopf).toContain(spalte);
  });

  it("nimmt nur echte ISINs an, weil daraus Dateinamen werden", () => {
    expect(() => exportLesen(beispiel.replaceAll('"XX00000GOLD1"', '"../../geheim"'))).toThrow(/keine ISIN/);
  });

  it("bricht bei einer ETF-Zeile ohne Stückzahl ab", () => {
    const ohneStueck = beispiel.replace('"0.4000000000","150.000000"', '"","150.000000"');
    expect(() => exportLesen(ohneStueck)).toThrow(/Stückzahl/);
  });
});

describe("Storno einer Ausschüttung", () => {
  const kopf = csvZeilen(beispiel)[0];
  let nr = 0;
  const zeile = (z: { zeit: string; typ?: string; isin?: string; betrag: string; steuer?: string; stueck?: string; klasse?: string }) => {
    const werte: Record<string, string> = {
      datetime: `${z.zeit}T10:00:00.000Z`,
      date: z.zeit,
      account_type: "DEFAULT",
      category: "TRADING",
      type: z.typ ?? "DIVIDEND",
      asset_class: z.klasse ?? "STOCK",
      name: "Testaktie",
      symbol: z.isin ?? "DE000TEST001",
      shares: z.stueck ?? "",
      price: "",
      amount: z.betrag,
      fee: "",
      tax: z.steuer ?? "",
      currency: "EUR",
      description: "",
      transaction_id: `st-${++nr}`,
    };
    return kopf.map((k) => `"${werte[k] ?? ""}"`).join(",");
  };
  const text = (...zeilen: string[]) => [kopf.map((k) => `"${k}"`).join(","), ...zeilen].join("\n") + "\n";
  const lesen = (...zeilen: string[]) => exportLesen(text(...zeilen));
  const kauf = zeile({ zeit: "2025-01-02", typ: "BUY", betrag: "-100.00", stueck: "1.0" });

  it("hebt eine Ausschüttung samt Steuer auf, wenn der Export sie storniert", () => {
    const e = lesen(kauf, zeile({ zeit: "2025-09-01", betrag: "30.00", steuer: "-7.91" }), zeile({ zeit: "2025-09-05", betrag: "-30.00", steuer: "7.91" }));
    expect(e.buchungen.filter((b) => b.art === "ausschuettung")).toEqual([]);
    expect(e.buchungen).toHaveLength(1);
    expect(e.zeilenVerworfen).toBe(2);
  });

  it("lässt die neu gebuchte Ausschüttung nach dem Storno stehen", () => {
    const e = lesen(
      kauf,
      zeile({ zeit: "2025-09-01", betrag: "30.00" }),
      zeile({ zeit: "2025-09-05", betrag: "-30.00" }),
      zeile({ zeit: "2025-09-06", betrag: "28.00" }),
    );
    expect(e.buchungen.filter((b) => b.art === "ausschuettung").map((b) => [b.datum, b.betragCent])).toEqual([["2025-09-06", 2800]]);
  });

  it("zieht einen Teilstorno ab, Steuer eingeschlossen", () => {
    const e = lesen(kauf, zeile({ zeit: "2025-09-01", betrag: "30.00", steuer: "-7.91" }), zeile({ zeit: "2025-09-05", betrag: "-10.00", steuer: "2.64" }));
    expect(e.buchungen.filter((b) => b.art === "ausschuettung").map((b) => [b.betragCent, b.steuerCent])).toEqual([[2000, 527]]);
    expect(e.zeilenVerworfen).toBe(1);
  });

  it("nimmt die jüngste frühere Ausschüttung derselben ISIN mit gleichem Betrag", () => {
    const e = lesen(
      kauf,
      zeile({ zeit: "2025-03-01", betrag: "25.00" }),
      zeile({ zeit: "2025-06-01", betrag: "25.00" }),
      zeile({ zeit: "2025-06-02", betrag: "40.00" }),
      zeile({ zeit: "2025-06-02", isin: "DE000TEST002", betrag: "25.00" }),
      zeile({ zeit: "2025-06-03", betrag: "-25.00" }),
    );
    expect(e.buchungen.filter((b) => b.art === "ausschuettung").map((b) => [b.datum, b.isin, b.betragCent])).toEqual([
      ["2025-03-01", "DE000TEST001", 2500],
      ["2025-06-02", "DE000TEST001", 4000],
      ["2025-06-02", "DE000TEST002", 2500],
    ]);
  });

  it("ohne passenden Betrag die jüngste frühere Ausschüttung, die groß genug ist", () => {
    const e = lesen(kauf, zeile({ zeit: "2025-03-01", betrag: "50.00" }), zeile({ zeit: "2025-06-01", betrag: "5.00" }), zeile({ zeit: "2025-06-03", betrag: "-20.00" }));
    expect(e.buchungen.filter((b) => b.art === "ausschuettung").map((b) => [b.datum, b.betragCent])).toEqual([
      ["2025-03-01", 3000],
      ["2025-06-01", 500],
    ]);
  });

  it("ohne passenden Betrag die jüngste der größeren, nicht die älteste", () => {
    const e = lesen(kauf, zeile({ zeit: "2025-03-01", betrag: "50.00" }), zeile({ zeit: "2025-05-01", betrag: "40.00" }), zeile({ zeit: "2025-06-03", betrag: "-20.00" }));
    expect(e.buchungen.filter((b) => b.art === "ausschuettung").map((b) => [b.datum, b.betragCent])).toEqual([
      ["2025-03-01", 5000],
      ["2025-05-01", 2000],
    ]);
  });

  it("behält eine aufgehobene Ausschüttung, solange Steuer übrig bleibt", () => {
    const e = lesen(kauf, zeile({ zeit: "2025-09-01", betrag: "30.00", steuer: "-7.91" }), zeile({ zeit: "2025-09-05", betrag: "-30.00", steuer: "7.00" }));
    expect(e.buchungen.filter((b) => b.art === "ausschuettung").map((b) => [b.betragCent, b.steuerCent])).toEqual([[0, 91]]);
  });

  it("nur Ausschüttungen gelten als Storno; ein Verkauf mit negativem Betrag bleibt ein Verkauf", () => {
    const e = lesen(kauf, zeile({ zeit: "2025-09-01", typ: "SELL", betrag: "-50.00", stueck: "-1.0" }));
    expect(e.buchungen.map((b) => [b.art, b.betragCent])).toEqual([
      ["kauf", 10000],
      ["verkauf", 5000],
    ]);
  });

  it("über den Jahreswechsel bleibt die Steuer in ihrem Jahr: Betrag weg, Erstattung als eigene Buchung", () => {
    const zeilen = [
      zeile({ zeit: "2024-11-02", typ: "BUY", klasse: "FUND", betrag: "-100.00", stueck: "1.0" }),
      zeile({ zeit: "2024-12-20", klasse: "FUND", betrag: "30.00", steuer: "-7.91" }),
      zeile({ zeit: "2025-01-10", klasse: "FUND", betrag: "-30.00", steuer: "7.91" }),
      zeile({ zeit: "2025-01-11", klasse: "FUND", betrag: "28.00", steuer: "-7.38" }),
    ];
    const e = lesen(...zeilen);
    expect(e.buchungen.filter((b) => b.art === "ausschuettung").map((b) => [b.datum, b.betragCent, b.steuerCent])).toEqual([
      ["2024-12-20", 0, 791],
      ["2025-01-10", 0, -791],
      ["2025-01-11", 2800, 738],
    ]);
    expect(e.buchungen.find((b) => b.datum === "2025-01-10")!.transaktionId).toBe(`st-${nr - 1}`);
    expect(e.zeilenVerworfen).toBe(0);
    // Steuer je Jahr nach Art wie im Export, nichts unter „Sonstiges“.
    const jahre = steuernJeJahr(e.buchungen, steuerjahreLesen(text(...zeilen)).jahre);
    expect(jahre.map((j) => [j.jahr, j.ausschuettungenCent, j.sonstigesCent])).toEqual([
      [2024, 791, 0],
      [2025, -53, 0],
    ]);
    // Über beide Jahre netto nur die neue Zahlung.
    expect(e.buchungen.filter((b) => b.art === "ausschuettung").reduce((s, b) => s + b.betragCent - b.gebuehrCent - b.steuerCent, 0)).toBe(2800 - 738);
  });

  it("über den Jahreswechsel ohne Steuer keine zusätzliche Buchung", () => {
    const e = lesen(kauf, zeile({ zeit: "2024-12-20", betrag: "30.00" }), zeile({ zeit: "2025-01-10", betrag: "-30.00" }));
    expect(e.buchungen.filter((b) => b.art === "ausschuettung")).toEqual([]);
    expect(e.zeilenVerworfen).toBe(2);
  });

  it("verwirft einen Storno ohne frühere Ausschüttung, statt ihn als Zahlung zu zählen", () => {
    const e = lesen(kauf, zeile({ zeit: "2025-06-03", betrag: "-20.00" }), zeile({ zeit: "2025-06-04", betrag: "20.00" }));
    expect(e.buchungen.filter((b) => b.art === "ausschuettung").map((b) => [b.datum, b.betragCent])).toEqual([["2025-06-04", 2000]]);
    expect(e.zeilenVerworfen).toBe(1);
  });
});
