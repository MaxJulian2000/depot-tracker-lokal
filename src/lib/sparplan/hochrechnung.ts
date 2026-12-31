/**
 * Hochrechnung: aus heutigem Wert, Sparrate und Zulage wird ein Korridor.
 *
 * Bewusst drei Szenarien statt einer Zahl. Eine einzelne Prognose würde
 * Genauigkeit vortäuschen, die es nicht gibt — und die bisherige Rendite
 * hochzurechnen wäre grob irreführend: Ein paar gute Monate sind kein Massstab
 * für dreissig Jahre.
 */

export type Szenario = {
  name: string;
  /** Erwartete Rendite pro Jahr in Prozent. */
  proJahr: number;
};

/**
 * Die Spanne orientiert sich an dem, was breit gestreute Aktienmärkte über
 * lange Zeiträume gebracht haben — nach Inflation deutlich weniger.
 */
export const SZENARIEN: Szenario[] = [
  { name: "Vorsichtig", proJahr: 4 },
  { name: "Mittel", proJahr: 7 },
  { name: "Gut", proJahr: 9 },
];

/**
 * Besteuerung eines ganz normalen Wertpapierdepots in Deutschland.
 *
 * Auch wer nichts verkauft, zahlt: Für thesaurierende Fonds setzt der Staat
 * jedes Jahr eine Vorabpauschale an. Sie beträgt den Wert zum Jahresanfang mal
 * 70 % des Basiszinses, höchstens aber den tatsächlichen Jahresertrag. Davon
 * bleiben bei Aktienfonds 30 % frei (Teilfreistellung), vom Rest geht der
 * Sparer-Pauschbetrag ab, und was dann bleibt, wird mit Abgeltungsteuer plus
 * Solidaritätszuschlag belastet. Beim späteren Verkauf wird das bereits
 * Versteuerte angerechnet — doppelt besteuert wird nichts.
 *
 * Die Werte sind der Stand 2026 für eine ledige Person ohne Kirchensteuer.
 *
 * Vereinfacht: Im Kaufjahr wird nicht gezwölftelt, der Deckel auf den Jahresertrag gilt für das ganze Depot statt
 * je Anteil, und der Pauschbetrag steht voll zur Verfügung.
 */
export type Steuerannahmen = {
  /** Basiszins für die Vorabpauschale, Prozent im Jahr. */
  basiszins: number;
  /** Anteil der Erträge, der bei Aktienfonds steuerfrei bleibt. */
  teilfreistellung: number;
  /** Abgeltungsteuer samt Solidaritätszuschlag. */
  satz: number;
  /** Sparer-Pauschbetrag pro Jahr. */
  pauschbetrag: number;
};

/**
 * Basiszins 3,20 % — vom Bundesfinanzministerium am 13.01.2026 für den
 * 02.01.2026 bekannt gegeben. Er wird jedes Jahr neu festgesetzt; hier wird er
 * über die ganze Laufzeit konstant angenommen, weil niemand weiß, wo er in
 * zwanzig Jahren steht. 2025 lag er bei 2,53 %.
 */
export const STEUER: Steuerannahmen = {
  basiszins: 3.2,
  teilfreistellung: 0.3,
  satz: 0.26375,
  pauschbetrag: 1000,
};

export type Einzahlungsplan = {
  /** Monatliche Rate zu Beginn. */
  monatlich: number;
  /**
   * Monate, die vergehen, bis die erste Rate fließt. Die Hochrechnung startet
   * beim heutigen Wert, ein Sparplan kann aber später anfangen.
   */
  startetNach?: number;
  /** Einmal im Jahr, etwa eine staatliche Zulage. */
  jaehrlich?: number;
  /** Monate bis zur ersten Jahreszahlung — Zulagen kommen erst Jahre später. */
  jaehrlichNach?: number;
  /** Um diesen Betrag wächst die Monatsrate mit jedem Jahr. */
  steigerung?: number;
  /** Oberhalb dieses Betrags wächst die Rate nicht weiter. */
  deckel?: number;
  /** Ohne Angabe wird vor Steuern gerechnet. */
  steuer?: Steuerannahmen;
};

export type Hochrechnung = {
  jahre: number;
  eingezahlt: number;
  wert: number;
  gewinn: number;
  /** Monatsrate im letzten Jahr — bei Steigerung interessant. */
  letzteRate: number;
  /** Jahr, in dem der Deckel erreicht wurde. Null, wenn nie. */
  deckelErreicht: number | null;
  /** Summe der Vorabpauschalen-Steuer über die Laufzeit, schon aus `wert` abgezogen. */
  steuerGezahlt: number;
  /** Gewinn, der bisher nicht über die Vorabpauschale versteuert wurde. */
  unversteuerterGewinn: number;
};

/**
 * Monatliche Verzinsung aus dem Jahreswert, geometrisch — nicht `proJahr/12`,
 * das überschätzt den Zinseszins.
 */
function monatsrate(proJahr: number): number {
  return Math.pow(1 + proJahr / 100, 1 / 12) - 1;
}

/**
 * Monat für Monat durchgerechnet statt über eine geschlossene Formel: Mit
 * wachsender, gedeckelter Rate und einer Jahreszahlung wird die Formel
 * unübersichtlich, und bei 480 Monaten kostet die Schleife nichts.
 */
export function hochrechnen(
  startwert: number,
  bisherEingezahlt: number,
  plan: Einzahlungsplan,
  jahre: number,
  proJahr: number,
): Hochrechnung {
  const r = monatsrate(proJahr);
  const monate = Math.round(jahre * 12);
  const deckel = plan.deckel ?? Number.POSITIVE_INFINITY;

  let wert = startwert;
  let eingezahlt = bisherEingezahlt;
  let rate = Math.min(plan.monatlich, deckel);
  let deckelErreicht: number | null = null;

  // Für die Vorabpauschale: Stand zum Jahresanfang und der Ertrag, den das Jahr
  // tatsächlich gebracht hat — nur der Zuwachs aus Rendite, nicht die Einzahlungen.
  let wertJahresanfang = wert;
  let ertragImJahr = 0;
  let steuerGezahlt = 0;
  let vorabVersteuert = 0;

  const jahresabschluss = () => {
    if (!plan.steuer) return;
    const { basiszins, teilfreistellung, satz, pauschbetrag } = plan.steuer;
    // Basisertrag, gedeckelt auf den tatsächlichen Ertrag des Jahres, nie negativ.
    const basisertrag = wertJahresanfang * (basiszins / 100) * 0.7;
    const vorabpauschale = Math.max(0, Math.min(basisertrag, ertragImJahr));
    const steuerpflichtig = vorabpauschale * (1 - teilfreistellung);
    const nachFreibetrag = Math.max(0, steuerpflichtig - pauschbetrag);
    const steuer = nachFreibetrag * satz;
    // Die Bank bucht sie vom Verrechnungskonto ab; hier geht sie vom Depot ab.
    wert -= steuer;
    steuerGezahlt += steuer;
    vorabVersteuert += vorabpauschale;
  };

  for (let monat = 0; monat < monate; monat += 1) {
    // Zum Jahreswechsel: Steuer des abgelaufenen Jahres buchen, Rate anheben,
    // Zulage gutschreiben.
    if (monat > 0 && monat % 12 === 0) {
      jahresabschluss();
      wertJahresanfang = wert;
      ertragImJahr = 0;

      const vorher = rate;
      rate = Math.min(rate + (plan.steigerung ?? 0), deckel);
      if (deckelErreicht === null && rate === deckel && vorher < deckel) {
        deckelErreicht = monat / 12;
      }
      if (plan.jaehrlich && monat >= (plan.jaehrlichNach ?? 0)) {
        wert += plan.jaehrlich;
        eingezahlt += plan.jaehrlich;
      }
    }
    // Solange der Sparplan noch nicht läuft, wächst nur das, was schon da ist.
    const faellig = monat >= (plan.startetNach ?? 0) ? rate : 0;
    const ertrag = (wert + faellig) * r;
    wert = wert + faellig + ertrag;
    ertragImJahr += ertrag;
    eingezahlt += faellig;
  }

  // Das letzte volle Jahr. Die Vorabpauschale wird erst Anfang des Folgejahres fällig; hier zählt sie schon mit.
  if (monate > 0 && monate % 12 === 0) jahresabschluss();

  const gewinn = wert - eingezahlt;
  return {
    jahre,
    eingezahlt,
    wert,
    gewinn,
    letzteRate: rate,
    deckelErreicht,
    steuerGezahlt,
    // Die gezahlte Steuer ist dem Depot entnommen und steckt nicht mehr im Gewinn.
    unversteuerterGewinn: Math.max(0, gewinn - vorabVersteuert),
  };
}

/** Wertverlauf Jahr für Jahr — für die Vorschaukurve. */
export function hochrechnungsVerlauf(
  startwert: number,
  bisherEingezahlt: number,
  plan: Einzahlungsplan,
  jahre: number,
  proJahr: number,
): Hochrechnung[] {
  const punkte: Hochrechnung[] = [];
  for (let jahr = 0; jahr <= jahre; jahr += 1) {
    punkte.push(hochrechnen(startwert, bisherEingezahlt, plan, jahr, proJahr));
  }
  return punkte;
}

