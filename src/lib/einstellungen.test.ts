import { describe, expect, it } from "vitest";

import { einstellungenLesen } from "./einstellungen";

describe("einstellungenLesen", () => {
  it("füllt fehlende Angaben auf", () => {
    expect(einstellungenLesen("{}")).toEqual({ steuerprofil: { freistellungCent: 100_000, kirchensteuerBp: 0 }, vergleiche: [], fonds: {}, ziel: null, etcs: [] });
  });
  it("übernimmt Profil, Vergleiche und Fonds", () => {
    const e = einstellungenLesen('{"freistellungsauftragEuro":500,"kirchensteuerProzent":9,"vergleiche":[{"name":"W","isin":"XX0000INDEX1"}],"fonds":{"XX00000WELT1":{"teilfreistellungProzent":15,"thesaurierend":false}}}');
    expect(e.steuerprofil).toEqual({ freistellungCent: 50_000, kirchensteuerBp: 900 });
    expect(e.fonds.XX00000WELT1).toEqual({ teilfreistellungProzent: 15, thesaurierend: false });
  });
  it("übernimmt das Ziel", () => {
    expect(einstellungenLesen('{"ziel":{"betragEuro":50000,"jahr":2040}}').ziel).toEqual({ betragEuro: 50_000, jahr: 2040 });
  });
  it.each(['{"kirchensteuerProzent":7}', '{"vergleiche":[{"name":"W","isin":"../x"}]}', '{"fonds":{"x":{}}}', "[]", '{"ziel":{"betragEuro":0,"jahr":2040}}', '{"ziel":{"betragEuro":5}}', '{"etcs":["gold"]}', '{"freistellungsauftragEuro":"1000"}'])("lehnt ab: %s", (text) => {
    expect(() => einstellungenLesen(text)).toThrow();
  });
});
