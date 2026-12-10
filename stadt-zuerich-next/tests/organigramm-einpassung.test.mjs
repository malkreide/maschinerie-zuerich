// Unit-Tests für lib/organigramm-einpassung.ts (Einpassung des Organigramms
// zwischen schwebenden Bedienelementen).
//
// Lauf: node --experimental-strip-types --test tests/organigramm-einpassung.test.mjs
// (npm run test:unit). Das Modul hat keine Imports, Type-Stripping genügt.
//
// Kernanspruch: Ist die gewohnte Einpassung frei, bleibt sie exakt gleich.
// Sonst liegt kein Knoten unter einem Bedienelement, der Graph bleibt
// waagrecht mittig, und der Zoom wird nie grösser als gewohnt.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  einpassenUmBedienelemente,
  standardAnsicht,
  aufBildschirm,
  ueberschneiden,
  RAND_ABSTAND,
} from '../lib/organigramm-einpassung.ts';

const GRENZEN = { min: 0.15, max: 4 };
const PADDING = 40;

const box = (cx, cy, w, h) => ({ x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 });

/** Ring wie im Organigramm: Zentrum und zehn Departemente im Kreis. */
function ring(r = 230) {
  const knoten = [box(0, 0, 64, 64)];
  for (let i = 0; i < 10; i++) {
    const a = ((-90 + 18 + 36 * i) * Math.PI) / 180;
    knoten.push(box(r * Math.cos(a), r * Math.sin(a), 120, 52));
  }
  const bb = {
    x1: Math.min(...knoten.map((k) => k.x1)),
    y1: Math.min(...knoten.map((k) => k.y1)),
    x2: Math.max(...knoten.map((k) => k.x2)),
    y2: Math.max(...knoten.map((k) => k.y2)),
  };
  return { knoten, bb };
}

function verdeckte(knoten, ansicht, sperren) {
  return knoten.filter((k) => sperren.some((s) => ueberschneiden(aufBildschirm(k, ansicht), s)));
}

test('ohne Bedienelemente: gewohnte Einpassung, unverändert', () => {
  const { knoten, bb } = ring();
  const flaeche = { w: 1200, h: 800 };
  const a = einpassenUmBedienelemente({ knoten, bb, flaeche, sperren: [], padding: PADDING, zoomGrenzen: GRENZEN });
  assert.equal(a.angepasst, false);
  assert.deepEqual({ zoom: a.zoom, pan: a.pan }, standardAnsicht(bb, flaeche, PADDING, GRENZEN));
});

test('Bedienelemente in leeren Ecken: gewohnte Einpassung, unverändert', () => {
  const { knoten, bb } = ring();
  const flaeche = { w: 1600, h: 800 };
  // Breites Fenster: Der Ring steht mittig, links und rechts ist Platz.
  const sperren = [box(150, 30, 280, 46), box(1450, 30, 280, 46), box(150, 700, 280, 160)];
  const a = einpassenUmBedienelemente({ knoten, bb, flaeche, sperren, padding: PADDING, zoomGrenzen: GRENZEN });
  assert.equal(a.angepasst, false);
  assert.deepEqual({ zoom: a.zoom, pan: a.pan }, standardAnsicht(bb, flaeche, PADDING, GRENZEN));
});

test('Balken oben und unten: kein Knoten verdeckt, Abstand eingehalten, waagrecht mittig', () => {
  const { knoten, bb } = ring();
  const flaeche = { w: 640, h: 544 };
  const oben = { x1: 0, y1: 0, x2: 640, y2: 60 };
  const unten = { x1: 0, y1: 490, x2: 640, y2: 544 };
  const sperren = [oben, unten];
  const std = standardAnsicht(bb, flaeche, PADDING, GRENZEN);
  assert.ok(verdeckte(knoten, std, sperren).length > 0, 'Fixture: gewohnte Einpassung verdeckt');

  const a = einpassenUmBedienelemente({ knoten, bb, flaeche, sperren, padding: PADDING, zoomGrenzen: GRENZEN });
  assert.equal(a.angepasst, true);
  assert.deepEqual(verdeckte(knoten, a, sperren), []);
  assert.ok(a.zoom <= std.zoom);
  const bild = knoten.map((k) => aufBildschirm(k, a));
  assert.ok(Math.min(...bild.map((r) => r.y1)) >= oben.y2 + RAND_ABSTAND - 1e-9);
  assert.ok(Math.max(...bild.map((r) => r.y2)) <= unten.y1 - RAND_ABSTAND + 1e-9);
  const links = Math.min(...bild.map((r) => r.x1));
  const rechts = Math.max(...bild.map((r) => r.x2));
  assert.ok(Math.abs(links - (flaeche.w - rechts)) < 1e-6, 'waagrecht mittig');
});

test('Platz durch Verschieben: Zoom bleibt, nur senkrecht verschoben', () => {
  const { knoten, bb } = ring();
  // Hohe, schmale Fläche: Der Ring ist durch die Breite begrenzt, oben und
  // unten bleibt Luft. Ein Balken oben verdeckt die obersten Departemente.
  const flaeche = { w: 640, h: 900 };
  const sperren = [{ x1: 0, y1: 0, x2: 640, y2: 250 }];
  const std = standardAnsicht(bb, flaeche, PADDING, GRENZEN);
  const a = einpassenUmBedienelemente({ knoten, bb, flaeche, sperren, padding: PADDING, zoomGrenzen: GRENZEN });
  assert.equal(a.angepasst, true);
  assert.equal(a.zoom, std.zoom);
  assert.equal(a.pan.x, std.pan.x);
  assert.ok(a.pan.y > std.pan.y);
  assert.deepEqual(verdeckte(knoten, a, sperren), []);
});

test('Ring wie bei 640×600: Suchfeld, Werkzeugleiste, Legende und Budget frei', () => {
  const { knoten, bb } = ring();
  // Zeichenfläche ab y=56 (Header). Suchfeld 64–110, Werkzeugleiste oben
  // rechts, Legenden-Knopf und Budget unten links (gerundete Messwerte).
  const flaeche = { w: 640, h: 544 };
  const sperren = [
    { x1: 12, y1: 8, x2: 332, y2: 54 },
    { x1: 400, y1: 8, x2: 628, y2: 50 },
    { x1: 12, y1: 498, x2: 110, y2: 532 },
    { x1: 118, y1: 500, x2: 500, y2: 532 },
  ];
  const a = einpassenUmBedienelemente({ knoten, bb, flaeche, sperren, padding: PADDING, zoomGrenzen: GRENZEN });
  assert.equal(a.angepasst, true);
  assert.deepEqual(verdeckte(knoten, a, sperren), []);
  const std = standardAnsicht(bb, flaeche, PADDING, GRENZEN);
  assert.ok(a.zoom > 0.7 * std.zoom, `Ring bleibt gross genug (${a.zoom} von ${std.zoom})`);
});

test('keine freie Lage möglich: gewohnte Einpassung statt eines Zwergs', () => {
  const { knoten, bb } = ring();
  const flaeche = { w: 640, h: 544 };
  // Ein Bedienelement über der ganzen Fläche lässt keine Lage frei.
  const sperren = [{ x1: 0, y1: 0, x2: 640, y2: 544 }];
  const a = einpassenUmBedienelemente({ knoten, bb, flaeche, sperren, padding: PADDING, zoomGrenzen: GRENZEN });
  assert.equal(a.angepasst, false);
  assert.deepEqual({ zoom: a.zoom, pan: a.pan }, standardAnsicht(bb, flaeche, PADDING, GRENZEN));
});

test('standardAnsicht rechnet wie cy.fit (Zoom begrenzt, Graph mittig)', () => {
  const bb = { x1: -100, y1: -50, x2: 300, y2: 150 };
  const a = standardAnsicht(bb, { w: 880, h: 480 }, 40, GRENZEN);
  assert.equal(a.zoom, 2); // min(800/400, 400/200)
  assert.deepEqual(a.pan, { x: (880 - 2 * 200) / 2, y: (480 - 2 * 100) / 2 });
  const klein = standardAnsicht(bb, { w: 100, h: 100 }, 40, GRENZEN);
  assert.equal(klein.zoom, GRENZEN.min);
});
