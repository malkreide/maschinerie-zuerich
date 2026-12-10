// Einpassung des Organigramms zwischen schwebenden Bedienelementen.
//
// Über der Zeichenfläche schweben Suchfeld, Werkzeugleiste, Legende und
// Budget-Box. cy.fit kennt sie nicht: Es passt den Graphen mit gleichem Rand
// in die ganze Fläche ein. In kleinen Fenstern lagen so Departemente unter
// den Bedienelementen (gemessen 2026-12 bei 640×600 bis 1024×600).
//
// Diese Funktion ändert die gewohnte Einpassung nur, wenn sie einen Knoten
// verdecken würde. Dann sucht sie den grössten Zoom bis zum gewohnten, bei dem
// der Graph waagrecht mittig bleibt und sich senkrecht so legen lässt, dass
// kein Knoten ein Bedienelement berührt. Der Ring selbst (Positionen im
// Modell) bleibt unberührt; es ändern sich nur Zoom und Verschiebung.
//
// Bewusst ohne Cytoscape-Typen: GraphView misst und übergibt Rechtecke, die
// Rechnung bleibt rein und lässt sich mit node:test prüfen
// (tests/organigramm-einpassung.test.mjs).

export type Rechteck = { x1: number; y1: number; x2: number; y2: number };
export type Ansicht = { zoom: number; pan: { x: number; y: number } };

/** Abstand zwischen Knoten und Bedienelement, wenn verschoben werden muss. */
export const RAND_ABSTAND = 8;

/** Schritt beim Verkleinern des Zooms (0.5 %). */
const SCHRITT = 0.995;

/**
 * Ansicht wie cy.fit(eles, padding): kleinerer der beiden Massstäbe, begrenzt
 * auf minZoom/maxZoom, Graph mittig. Gleiche Formel wie cy.getFitViewport.
 */
export function standardAnsicht(
  bb: Rechteck,
  flaeche: { w: number; h: number },
  padding: number,
  zoomGrenzen: { min: number; max: number },
): Ansicht {
  const bw = bb.x2 - bb.x1;
  const bh = bb.y2 - bb.y1;
  const roh = Math.min((flaeche.w - 2 * padding) / bw, (flaeche.h - 2 * padding) / bh);
  const zoom = Math.min(Math.max(roh, zoomGrenzen.min), zoomGrenzen.max);
  return {
    zoom,
    pan: {
      x: (flaeche.w - zoom * (bb.x1 + bb.x2)) / 2,
      y: (flaeche.h - zoom * (bb.y1 + bb.y2)) / 2,
    },
  };
}

/** Knoten-Rechteck (Modell) in Bildschirmkoordinaten bei dieser Ansicht. */
export function aufBildschirm(r: Rechteck, a: Ansicht): Rechteck {
  return {
    x1: a.pan.x + a.zoom * r.x1,
    y1: a.pan.y + a.zoom * r.y1,
    x2: a.pan.x + a.zoom * r.x2,
    y2: a.pan.y + a.zoom * r.y2,
  };
}

export function ueberschneiden(a: Rechteck, b: Rechteck): boolean {
  return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
}

export type EinpassungEingabe = {
  /** Rechtecke der Knoten im Modell (mit Beschriftung). */
  knoten: Rechteck[];
  /** Rechteck des ganzen Graphen im Modell, wie cy.elements().boundingBox(). */
  bb: Rechteck;
  /** Grösse der Zeichenfläche in Pixeln. */
  flaeche: { w: number; h: number };
  /** Bedienelemente in Koordinaten der Zeichenfläche. */
  sperren: Rechteck[];
  /** Rand zur Zeichenfläche, wie beim gewohnten Einpassen. */
  padding: number;
  zoomGrenzen: { min: number; max: number };
  abstand?: number;
};

/**
 * Ansicht, bei der kein Knoten unter einem Bedienelement liegt.
 *
 * `angepasst: false` heisst: Die gewohnte Einpassung ist schon frei (oder es
 * gibt keine freie Lage); dann soll der Aufrufer wie bisher einpassen, damit
 * sich am gewohnten Bild nichts ändert.
 *
 * Bedienelemente über der Mitte der Fläche gelten als «oben» (der Graph muss
 * darunter liegen), die übrigen als «unten» (der Graph muss darüber liegen).
 */
export function einpassenUmBedienelemente(e: EinpassungEingabe): Ansicht & { angepasst: boolean } {
  const { knoten, bb, flaeche, sperren, padding, zoomGrenzen } = e;
  const abstand = e.abstand ?? RAND_ABSTAND;
  const standard = standardAnsicht(bb, flaeche, padding, zoomGrenzen);

  const verdeckt = knoten.some((k) => {
    const r = aufBildschirm(k, standard);
    return sperren.some((s) => ueberschneiden(r, s));
  });
  if (!verdeckt) return { ...standard, angepasst: false };

  const oben = sperren.map((s) => (s.y1 + s.y2) / 2 < flaeche.h / 2);

  /** Senkrechte Verschiebung bei Zoom z, bei der alles frei ist, sonst null. */
  const freieLage = (z: number, panX: number): number | null => {
    let lo = padding - z * bb.y1;
    let hi = flaeche.h - padding - z * bb.y2;
    for (const k of knoten) {
      const x1 = panX + z * k.x1;
      const x2 = panX + z * k.x2;
      sperren.forEach((s, i) => {
        if (!(x1 < s.x2 + abstand && x2 > s.x1 - abstand)) return;
        if (oben[i]) lo = Math.max(lo, s.y2 + abstand - z * k.y1);
        else hi = Math.min(hi, s.y1 - abstand - z * k.y2);
      });
    }
    if (lo > hi) return null;
    // So nah an der Mitte wie möglich.
    const mitte = (flaeche.h - z * (bb.y1 + bb.y2)) / 2;
    return Math.min(Math.max(mitte, lo), hi);
  };

  for (let z = standard.zoom; z >= zoomGrenzen.min; z *= SCHRITT) {
    const panX = (flaeche.w - z * (bb.x1 + bb.x2)) / 2;
    const panY = freieLage(z, panX);
    if (panY !== null) return { zoom: z, pan: { x: panX, y: panY }, angepasst: true };
  }
  return { ...standard, angepasst: false };
}
