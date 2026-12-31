/**
 * CSV nach RFC 4180: Felder in Anführungszeichen dürfen Kommas, Zeilenumbrüche
 * und verdoppelte Anführungszeichen enthalten. Der Trade-Republic-Export setzt
 * jedes Feld in Anführungszeichen, Beschreibungen enthalten Kommas.
 */
export function csvZeilen(text: string): string[][] {
  const zeilen: string[][] = [];
  let zeile: string[] = [];
  let feld = "";
  let inAnfuehrung = false;

  // Byte-Order-Mark am Dateianfang gehört nicht zum ersten Spaltennamen.
  const quelle = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < quelle.length; i += 1) {
    const zeichen = quelle[i];

    if (inAnfuehrung) {
      if (zeichen === '"') {
        if (quelle[i + 1] === '"') {
          feld += '"';
          i += 1;
        } else {
          inAnfuehrung = false;
        }
      } else {
        feld += zeichen;
      }
      continue;
    }

    if (zeichen === '"') inAnfuehrung = true;
    else if (zeichen === ",") {
      zeile.push(feld);
      feld = "";
    } else if (zeichen === "\n" || zeichen === "\r") {
      if (zeichen === "\r" && quelle[i + 1] === "\n") i += 1;
      zeile.push(feld);
      zeilen.push(zeile);
      zeile = [];
      feld = "";
    } else {
      feld += zeichen;
    }
  }

  if (feld !== "" || zeile.length > 0) {
    zeile.push(feld);
    zeilen.push(zeile);
  }

  return zeilen.filter((z) => !(z.length === 1 && z[0] === ""));
}
