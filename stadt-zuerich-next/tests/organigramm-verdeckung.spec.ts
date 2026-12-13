import { test, expect, type Page } from '@playwright/test';
import de from '../messages/de.json' with { type: 'json' };
import en from '../messages/en.json' with { type: 'json' };
import fr from '../messages/fr.json' with { type: 'json' };
import it from '../messages/it.json' with { type: 'json' };
import ls from '../messages/ls.json' with { type: 'json' };

// Organigramm der Startseite (Layout «Radial»): Kein Departement liegt unter
// einem Bedienelement.
//
// Bis 2026-12 schwebten Legende, Budget-Box und die Knopfspalte rechts über
// den Departementen, denn cy.fit kennt die Bedienelemente nicht: Bei 640×600
// waren nur zwei der zehn Departemente frei, bei 1024×600 lag die Legende
// über dem Präsidial- und dem Hochbaudepartement, bei 1280×800 noch über dem
// Präsidialdepartement. Jetzt stehen die Bedienelemente in jeder Breite
// kompakt oben und unten (Menü «Mehr», Legende als Knopf), und die
// Einpassung hält sie frei (lib/organigramm-einpassung.ts).
//
// Die Einpassung weicht von der gewohnten (cy.fit mit 40 px Rand, Startbild
// von #366) nur ab, wenn sonst ein Knoten verdeckt wäre: Dann wird der Ring
// etwas kleiner und bleibt waagrecht mittig. Bei 1920 px Breite liegt nichts
// im Weg, dort bleibt das Startbild unverändert.
//
// Sprachen: Der Graph ist in de, en, fr und it gleich (die Departementsnamen
// bleiben als Eigennamen deutsch), nur die Bedienelemente sind je Sprache
// verschieden gross. fr braucht davon am meisten Platz und wird bei 1366×768
// und 1440×900 stärker eingepasst als de (gemessen 2026-12: Zoom 1,197 statt
// 1,221 bzw. 1,364 statt 1,384). ls hat einen eigenen Graphen mit grösserer
// Schrift. Darum de, fr und ls.

type Box = { name: string; x1: number; y1: number; x2: number; y2: number };
type M = typeof de;

const KLEIN: [number, number][] = [[640, 600], [640, 720], [640, 800], [640, 1024], [1024, 600]];
const BREIT: [number, number][] = [
  [1200, 600], [1200, 1080], [1280, 720], [1280, 800], [1366, 768], [1440, 900], [1600, 1080], [1920, 1080],
];
// Hier bleibt das Startbild genau das gewohnte.
const UNVERAENDERT: [number, number][] = [[1920, 1080], [1920, 800]];
const RAND = 40; // RADIAL_PADDING in components/GraphView.tsx
// Höchstens so viel kleiner als gewohnt (gemessen 2026-12: mindestens 0.89,
// ls bei 640×600).
const MIN_ANTEIL = 0.85;

const ueberschneiden = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/** Startseite laden, bis der Ring steht. */
async function startbild(page: Page, locale: string) {
  // Einführungstour aus: Ihr Beacon und Backdrop lägen sonst über allem.
  await page.addInitScript(() => {
    try { localStorage.setItem('mog-tour-seen', 'true'); } catch { /* privat */ }
  });
  await page.goto(`/${locale}`);
  // Der Graph lädt nach der Hydration (GraphLoader, ssr:false), dann
  // animiert das Layout 600 ms. Warten, bis Zoom, Verschiebung und alle
  // Positionen zweimal hintereinander gleich sind. Cytoscape hängt seine
  // Instanz als _cyreg.cy an den Container (cytoscape: core/index.js).
  await page.waitForFunction(() => {
    const cy = (document.querySelector('.cy-host') as unknown as { _cyreg?: { cy?: CyLite } } | null)?._cyreg?.cy;
    if (!cy) return false;
    const jetzt = JSON.stringify([cy.zoom(), cy.pan(), cy.nodes().map((n) => n.position())]);
    const w = window as unknown as { __organigramm?: string };
    const ruhig = w.__organigramm === jetzt;
    w.__organigramm = jetzt;
    return ruhig;
  }, null, { polling: 250, timeout: 20_000 });
}

// Was der Test von Cytoscape braucht (die Instanz lebt nur im Browser).
type CyLite = {
  zoom(): number;
  pan(): { x: number; y: number };
  width(): number;
  height(): number;
  minZoom(): number;
  maxZoom(): number;
  nodes(sel?: string): { map<T>(f: (n: NodeLite) => T): T[] };
  elements(): { boundingBox(): { x1: number; y1: number; x2: number; y2: number; w: number; h: number } };
};
type NodeLite = {
  id(): string;
  data(k: string): string;
  position(): { x: number; y: number };
  renderedBoundingBox(): { x1: number; y1: number; x2: number; y2: number };
};

/** Departement-Knoten in Fensterkoordinaten, je mit Treffer in ihrer Mitte. */
async function departemente(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector('.cy-host') as HTMLElement & { _cyreg: { cy: CyLite } };
    const h = host.getBoundingClientRect();
    return host._cyreg.cy.nodes('[type = "department"]').map((n) => {
      const b = n.renderedBoundingBox();
      const box = { name: n.data('fullName'), x1: b.x1 + h.left, y1: b.y1 + h.top, x2: b.x2 + h.left, y2: b.y2 + h.top };
      // Anklickbar: In der Mitte des Knotens liegt die Zeichenfläche, kein
      // anderes Element (auch keines, das unten nicht einzeln geprüft wird).
      const mitte = document.elementFromPoint((box.x1 + box.x2) / 2, (box.y1 + box.y2) / 2);
      const imBild = box.x1 >= h.left && box.y1 >= h.top && box.x2 <= h.right && box.y2 <= h.bottom;
      return { ...box, anklickbar: !!mitte && host.contains(mitte), imBild };
    });
  });
}

/** Jetzige Ansicht und die gewohnte (cy.fit mit RAND) für dieselben Positionen. */
async function ansicht(page: Page) {
  return page.evaluate((rand) => {
    const cy = (document.querySelector('.cy-host') as unknown as { _cyreg: { cy: CyLite } })._cyreg.cy;
    // Gleiche Rechnung wie cy.fit / cy.getFitViewport.
    const bb = cy.elements().boundingBox();
    const w = cy.width();
    const h = cy.height();
    const roh = Math.min((w - 2 * rand) / bb.w, (h - 2 * rand) / bb.h);
    const zoom = Math.min(Math.max(roh, cy.minZoom()), cy.maxZoom());
    const ist = { zoom: cy.zoom(), pan: cy.pan() };
    return {
      ist,
      soll: { zoom, pan: { x: (w - zoom * (bb.x1 + bb.x2)) / 2, y: (h - zoom * (bb.y1 + bb.y2)) / 2 } },
      // Waagrecht mittig: dieselbe Verschiebung wie cy.fit sie beim jetzigen Zoom wählte.
      mitteX: (w - ist.zoom * (bb.x1 + bb.x2)) / 2,
    };
  }, RAND);
}

/** Sichtbare Bedienelemente über dem Graphen, in Fensterkoordinaten. */
async function bedienelemente(page: Page, m: M): Promise<Box[]> {
  return page.evaluate((namen) => {
    const boxen: Box[] = [];
    const dazu = (name: string, el: Element | null | undefined) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') return;
      boxen.push({ name, x1: r.left, y1: r.top, x2: r.right, y2: r.bottom });
    };
    dazu('Suchleiste', document.querySelector('[role="search"]'));
    for (const a of document.querySelectorAll('aside')) {
      const label = a.getAttribute('aria-label');
      if (label === namen.legende) dazu('Legende', a);
      if (label === namen.budget) dazu('Budget-Box', a);
    }
    const leiste = document.querySelector('[role="toolbar"]');
    dazu('Werkzeugleiste', leiste);
    // Einzeln auch jede Gruppe und jeder Knopf darin (Knopfspalte).
    leiste?.querySelectorAll('[role="group"], button').forEach((el) =>
      dazu(`Werkzeugleiste: ${el.getAttribute('aria-label') ?? el.textContent?.trim()}`, el));
    return boxen;
  }, { legende: m.Legend.headingTop, budget: m.BudgetSummary.ariaLabel });
}

for (const [locale, m] of Object.entries({ de, fr, ls })) {
  for (const [width, height] of [...KLEIN, ...BREIT]) {
    test.describe(`Organigramm ${width}×${height} /${locale}`, () => {
      test.use({ viewport: { width, height } });

      test('alle Departemente frei sichtbar und anklickbar', async ({ page }) => {
        await startbild(page, locale);
        const deps = await departemente(page);
        const boxen = await bedienelemente(page, m);
        expect(deps.length, 'Departemente im Graphen').toBeGreaterThan(0);
        expect(boxen.map((b) => b.name), 'Bedienelemente gemessen').toEqual(
          expect.arrayContaining(['Suchleiste', 'Legende', 'Budget-Box', 'Werkzeugleiste']));

        const verdeckt = deps.flatMap((d) =>
          boxen.filter((b) => ueberschneiden(d, b)).map((b) => `${d.name} unter ${b.name}`));
        expect(verdeckt, 'Departemente unter Bedienelementen').toEqual([]);
        expect(deps.filter((d) => !d.imBild).map((d) => d.name), 'ausserhalb der Zeichenfläche').toEqual([]);
        expect(deps.filter((d) => !d.anklickbar).map((d) => d.name), 'nicht anklickbar').toEqual([]);

        // Nie grösser als gewohnt, höchstens wenig kleiner, waagrecht mittig.
        const { ist, soll, mitteX } = await ansicht(page);
        expect(ist.zoom, 'Zoom höchstens der gewohnte').toBeLessThanOrEqual(soll.zoom * (1 + 1e-9));
        expect(ist.zoom / soll.zoom, 'Anteil am gewohnten Zoom').toBeGreaterThanOrEqual(MIN_ANTEIL);
        expect(ist.pan.x, 'waagrecht mittig').toBeCloseTo(mitteX, 3);
      });
    });
  }

  for (const [width, height] of UNVERAENDERT) {
    test.describe(`Organigramm ${width}×${height} /${locale}`, () => {
      test.use({ viewport: { width, height } });

      test('Startbild: gewohnte Einpassung (cy.fit, 40 px Rand)', async ({ page }) => {
        await startbild(page, locale);
        const { ist, soll } = await ansicht(page);
        expect(ist.zoom).toBeCloseTo(soll.zoom, 6);
        expect(ist.pan.x).toBeCloseTo(soll.pan.x, 3);
        expect(ist.pan.y).toBeCloseTo(soll.pan.y, 3);
      });
    });
  }
}

// Die kompakte Werkzeugleiste steht neben dem Suchfeld: Layout, ab 1024 px
// Ansicht, und «Mehr». Die Texte sind je Sprache verschieden lang; in
// Leichter Sprache blieben mit «Mehr Knöpfe» nur 1–2 px Luft. Geprüft an
// den engsten Stellen: 640 px (Layout + Mehr) und 1024 px (mit Ansicht),
// dazu 1200 px, wo bis 2026-12 die Spalte begann.
for (const [locale, m] of Object.entries({ de, en, fr, it, ls })) {
  test(`Werkzeugleiste und Suchfeld überschneiden sich nicht: /${locale}`, async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem('mog-tour-seen', 'true'); } catch { /* privat */ }
    });
    await page.goto(`/${locale}`);
    const leiste = page.getByRole('toolbar', { name: m.GraphToolbar.label, exact: true });
    await expect(leiste).toBeVisible({ timeout: 15_000 });
    const suche = page.getByRole('search').first();
    for (const [width, height] of [[640, 800], [1023, 800], [1024, 800], [1200, 800]]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(async () => {
          const [s, l] = [await suche.boundingBox(), await leiste.boundingBox()];
          if (!s || !l) return 'nicht messbar';
          // Mindestens 8 px Luft, damit es nicht klebt.
          return l.x - (s.x + s.width) >= 8 ? 'frei' : `Abstand ${Math.round(l.x - s.x - s.width)} px`;
        }, { message: `/${locale} ${width}×${height}`, timeout: 5_000 })
        .toBe('frei');
    }
  });
}

// Menü «Mehr» und Legenden-Knopf: sichtbarer Name = zugänglicher Name
// (WCAG 2.5.3), aria-expanded zeigt den Zustand, Escape schliesst. Unter
// 1024 px steht auch die Ansicht im Menü, darüber direkt in der Leiste.
for (const [width, height, ansichtImMenue] of [[800, 600, true], [1440, 900, false]] as const) {
  test.describe(`Kompakte Bedienelemente (${width}×${height})`, () => {
    test.use({ viewport: { width, height } });

    for (const [locale, m] of Object.entries({ de, ls })) {
      test(`Menü «Mehr» und Legende klappen auf und zu: /${locale}`, async ({ page }) => {
        await startbild(page, locale);
        const leiste = page.getByRole('toolbar', { name: m.GraphToolbar.label, exact: true });
        const mehr = leiste.getByRole('button', { name: m.GraphToolbar.more, exact: true });
        await expect(mehr).toHaveAttribute('aria-expanded', 'false');
        // Zu: Klima, Diversity und Export sind nicht erreichbar.
        await expect(leiste.getByRole('group', { name: m.GraphToolbar.groupExport, exact: true })).toBeHidden();

        // «Alles zeigen» steht genau einmal sichtbar in der Leiste, je nach
        // Breite im Menü oder davor.
        const fit = leiste.getByRole('button', { name: m.GraphToolbar.fitLabel, exact: true });
        if (ansichtImMenue) await expect(fit).toBeHidden();
        else await expect(fit).toBeVisible();

        await mehr.click();
        await expect(mehr).toHaveAttribute('aria-expanded', 'true');
        const csv = leiste.getByRole('button', { name: m.Export.csvButton, exact: true });
        await expect(csv).toBeVisible();
        await expect(fit).toBeVisible();
        await csv.focus();
        await page.keyboard.press('Escape');
        await expect(mehr).toHaveAttribute('aria-expanded', 'false');
        await expect(mehr).toBeFocused();

        const legende = page.getByRole('complementary', { name: m.Legend.headingTop, exact: true });
        const knopf = legende.getByRole('button', { name: m.Legend.toggle, exact: true });
        await expect(knopf).toHaveAttribute('aria-expanded', 'false');
        await expect(legende.getByRole('heading', { name: m.Legend.headingUnits, exact: true })).toBeHidden();
        await knopf.click();
        await expect(knopf).toHaveAttribute('aria-expanded', 'true');
        await expect(legende.getByRole('heading', { name: m.Legend.headingUnits, exact: true })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(knopf).toHaveAttribute('aria-expanded', 'false');
        await expect(knopf).toBeFocused();
      });
    }
  });
}
