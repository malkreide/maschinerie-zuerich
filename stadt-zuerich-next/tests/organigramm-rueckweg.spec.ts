import { test, expect, type Page } from '@playwright/test';
import de from '../messages/de.json' with { type: 'json' };
import ls from '../messages/ls.json' with { type: 'json' };

// Organigramm der Startseite: Nach «Gruppiert» und zurück auf «Radial»
// erscheint wieder genau das Startbild – gleicher Zoom, gleiche
// Verschiebung, jeder Knoten an derselben Stelle.
//
// Vor #366 hing der Ring davon ab, mit welchem Zoom man «Radial» wieder
// wählte: breadthfirst nahm ohne boundingBox den aktuellen Bildausschnitt
// (cy.extent()) als Rahmen. Nach «Gruppiert» (weit herausgezoomt) wurde der
// Ring darum riesig und das Bild klein, bei 640×1024 etwa Zoom 0,62 statt
// 0,90. Seither bildet radialFrame in components/GraphView.tsx den Rahmen
// vom Start nach, auf jedem Weg gleich.
//
// Je eine Fenstergrösse pro Fall der Messreihe von 2026-11/12: schmal (die
// Breite bestimmt den Ring), breit (die Höhe), sehr niedrig (die
// Mindestabstände im Ring: er wird nicht enger, nur der Zoom kleiner), dazu
// ein verbreiteter Bildschirm. ls hat die längsten Beschriftungen.
const GROESSEN: [number, number][] = [[640, 1024], [1024, 600], [640, 480], [1920, 1080]];

// Was der Test von Cytoscape braucht (die Instanz lebt nur im Browser).
type CyLite = {
  zoom(): number;
  pan(): { x: number; y: number };
  nodes(): { map<T>(f: (n: { id(): string; position(): { x: number; y: number } }) => T): T[] };
};
type Ansicht = {
  zoom: number;
  pan: { x: number; y: number };
  pos: Record<string, { x: number; y: number }>;
};

/**
 * Wartet, bis der Graph ruht: Zoom, Verschiebung und alle Positionen zweimal
 * hintereinander gleich und anders als `vorher` (so zählt der Stand vor dem
 * Klick nicht als «schon ruhig»). Cytoscape hängt seine Instanz als
 * _cyreg.cy an den Container (cytoscape: core/index.js).
 */
async function ruhig(page: Page, vorher: Ansicht | null): Promise<Ansicht> {
  const handle = await page.waitForFunction((vorherJson) => {
    const cy = (document.querySelector('.cy-host') as unknown as { _cyreg?: { cy?: CyLite } } | null)?._cyreg?.cy;
    if (!cy) return false;
    const jetzt = JSON.stringify({
      zoom: cy.zoom(),
      pan: cy.pan(),
      pos: Object.fromEntries(cy.nodes().map((n) => [n.id(), n.position()])),
    });
    const w = window as unknown as { __rueckweg?: string };
    const gleich = w.__rueckweg === jetzt;
    w.__rueckweg = jetzt;
    return gleich && jetzt !== vorherJson ? jetzt : false;
  }, vorher && JSON.stringify(vorher), { polling: 250, timeout: 20_000 });
  return JSON.parse((await handle.jsonValue()) as string) as Ansicht;
}

/** Knoten, die nicht mehr (auf 0,05 genau) an derselben Stelle stehen. */
function verschoben(a: Ansicht, b: Ansicht): string[] {
  return Object.keys(a.pos).filter((id) => {
    const p = a.pos[id];
    const q = b.pos[id];
    return !q || Math.abs(p.x - q.x) >= 0.05 || Math.abs(p.y - q.y) >= 0.05;
  });
}

for (const [locale, m] of Object.entries({ de, ls })) {
  for (const [width, height] of GROESSEN) {
    test.describe(`Organigramm ${width}×${height} /${locale}`, () => {
      test.use({ viewport: { width, height } });

      test('nach «Gruppiert» zurück auf «Radial» kommt das Startbild wieder', async ({ page }) => {
        // Einführungstour aus: Ihr Beacon und Backdrop lägen sonst über den Knöpfen.
        await page.addInitScript(() => {
          try { localStorage.setItem('mog-tour-seen', 'true'); } catch { /* privat */ }
        });
        await page.goto(`/${locale}`);
        const leiste = page.getByRole('toolbar', { name: m.GraphToolbar.label, exact: true });
        const radial = leiste.getByRole('button', { name: m.GraphToolbar.radial, exact: true });
        const gruppiert = leiste.getByRole('button', { name: m.GraphToolbar.force, exact: true });
        // Der Graph lädt erst nach der Hydration (GraphLoader, ssr:false).
        await expect(radial).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
        const start = await ruhig(page, null);

        await gruppiert.click();
        await expect(gruppiert).toHaveAttribute('aria-pressed', 'true');
        const dazwischen = await ruhig(page, start);

        await radial.click();
        await expect(radial).toHaveAttribute('aria-pressed', 'true');
        const zurueck = await ruhig(page, dazwischen);

        expect(zurueck.zoom, 'Zoom').toBeCloseTo(start.zoom, 3);
        expect(zurueck.pan.x, 'Verschiebung waagrecht').toBeCloseTo(start.pan.x, 1);
        expect(zurueck.pan.y, 'Verschiebung senkrecht').toBeCloseTo(start.pan.y, 1);
        expect(Object.keys(zurueck.pos).sort(), 'dieselben Knoten wie beim Start').toEqual(Object.keys(start.pos).sort());
        expect(verschoben(start, zurueck), 'Knoten nicht mehr an der Stelle vom Start').toEqual([]);
      });
    });
  }
}
