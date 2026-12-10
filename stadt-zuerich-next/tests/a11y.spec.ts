import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { Result } from 'axe-core';

// Accessibility-Smoke-Tests als Release-Gate (Strategie: Barrierefreiheit ist
// Grundbedingung, kein Feature). Wir prüfen die Hauptseiten mit axe-core gegen
// WCAG 2.0/2.1 A + AA — im hellen und im dunklen Farbmodus.
//
// Gate-Schwelle: 'serious' + 'critical' lassen den Test scheitern. 'moderate'
// und 'minor' werden nur geloggt — so ist der Gate von Anfang an durchsetzbar
// und kann später verschärft werden, ohne dass das Repo daran erstickt.

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const BLOCKING_IMPACTS = new Set(['serious', 'critical']);

// Regeln, die vorerst NUR berichtet (nicht blockiert) werden. Aktuell leer:
// color-contrast ist seit dem Theming-/Treemap-Fix blockierend. Die App-Tokens
// sind AA-konform; die Treemap nutzt ein Label-Band für sicheren Kontrast.
const ADVISORY_RULES = new Set<string>([]);

function isBlocking(v: Result): boolean {
  return BLOCKING_IMPACTS.has(v.impact ?? '') && !ADVISORY_RULES.has(v.id);
}

// Locale-präfixierte Routen (localePrefix: 'always'). '/' redirectet auf '/de'.
//
// Nicht nur Deutsch: die a11y-Zusage gilt für alle 5 Sprachen. Fehlende
// i18n-Keys liessen früher rohe Key-Strings im Screenreader-Fallback der
// Nicht-DE-Locales rendern — von den axe-Läufen unbemerkt, weil nur /de
// geprüft wurde. Deshalb decken /en und /ls (Leichte Sprache) die Haupt-
// ansicht mit ab, und die Hochrisiko-Prozesse (baugesuch, sozialhilfe)
// laufen zusätzlich zu parkplatz durch das Gate — auch in Leichter Sprache.
const ROUTES = [
  '/de',
  '/en',
  '/ls',
  '/de/liste',
  '/de/anliegen',
  '/de/steuerfranken',
  '/de/prozesse',
  '/de/prozesse/zh/parkplatz',
  '/de/prozesse/zh/baugesuch',
  '/ls/prozesse/zh/baugesuch',
  '/en/prozesse/zh/sozialhilfe',
  '/de/portfolio',
  '/de/roadmap',
  '/de/belege',
  '/ls/belege',
];

function summarize(route: string, violations: Result[]): string {
  const lines = [`a11y-Verstösse auf ${route}:`];
  for (const v of violations) {
    lines.push(`  [${v.impact}] ${v.id}: ${v.help}`);
    lines.push(`    → ${v.helpUrl}`);
    for (const node of v.nodes.slice(0, 5)) {
      lines.push(`    • ${node.target.join(' ')}`);
    }
  }
  return lines.join('\n');
}

// --- Prozess-Graph (React Flow) ---------------------------------------------
//
// Prozess-Detailseiten zeichnen ihren Graphen erst nach der Hydration: ist
// <main> im DOM, steht der Rahmen schon da, enthält aber noch 0 Knoten und
// 0 Kanten. Ohne zu warten prüft axe darum einen leeren Graphen.
const HAT_PROZESS_GRAPH = /\/prozesse\/[^/]+\/[^/]+$/;

/** Echte Schritt-Knoten — ohne die unsichtbaren Rand-Knoten, die nur den
 *  Bildausschnitt aufspannen (ProzessFlow.tsx, id «boundary-*»). */
const GRAPH_KNOTEN = '.react-flow__node:not([data-id^="boundary"])';

async function waitForProzessGraph(page: Page) {
  await page.locator(GRAPH_KNOTEN).first().waitFor({ state: 'visible', timeout: 15_000 });
  await page.locator('.react-flow__edge').first().waitFor({ state: 'attached', timeout: 15_000 });
}

// --- Treemap (Steuerfranken) ------------------------------------------------
//
// Die Treemap misst ihren Container erst nach der Hydration und zeichnet dann
// alle Kacheln in einem Durchgang. Ohne zu warten prüft axe ein leeres SVG:
// Verstösse an den Kacheln (z. B. WCAG 2.5.3 «Label in Name») fielen nur
// auf, wenn das Rendern zufällig schneller war als die Analyse.
const HAT_TREEMAP = /\/steuerfranken$/;

async function waitForTreemap(page: Page) {
  await page.locator('svg g[role="button"]').first().waitFor({ state: 'attached', timeout: 15_000 });
}

// --- Organigramm (Startseite) -----------------------------------------------
//
// Die Startseite lädt den Cytoscape-Graphen samt Werkzeugleiste erst nach der
// Hydration nach (GraphLoader, ssr:false). Gleiche Falle wie bei der Treemap:
// ohne zu warten blieb der Verstoss am Knopf «Alles zeigen» (WCAG 2.5.3)
// je nach Timing unentdeckt.
const HAT_ORGANIGRAMM = /^\/[a-z]{2}$/;

async function waitForOrganigramm(page: Page) {
  await page.locator('.cy-host').first().waitFor({ state: 'attached', timeout: 15_000 });
}

/** Wartet, bis ein eingeblendetes Element samt Eltern voll deckend ist.
 *
 *  Joyride blendet den Tour-Tooltip per Opacity-Animation ein. «Sichtbar»
 *  meldet Playwright schon im ersten Frame, axe misst die Farben aber so,
 *  wie sie gerade gemalt sind. Mitten im Einblenden (gemessen: 11–22 %
 *  Deckkraft) mischt sich der Text mit dem Hintergrund: Der Kontrast lag je
 *  nach Timing zwischen 3,6 und 4,3 statt beim Endwert, und der Test schlug
 *  zufällig fehl (lokal 19 von 20 Läufen). Erst prüfen, wenn nichts mehr
 *  durchscheint — ein echter Kontrastmangel im Endzustand fällt so weiter
 *  auf, und zwar jedes Mal. */
async function waitForFullyOpaque(page: Page, selector: string) {
  await expect
    .poll(
      () =>
        page.locator(selector).first().evaluate((el) => {
          let deckkraft = 1;
          for (let n: Element | null = el; n; n = n.parentElement) {
            deckkraft *= Number(getComputedStyle(n).opacity);
          }
          return deckkraft;
        }),
      { message: `${selector} wird nicht voll deckend`, timeout: 5_000 },
    )
    .toBe(1);
}

/** Mindestkontrast für normalen Text nach WCAG 2.x AA. */
const KONTRAST_AA = 4.5;

/** Kontrast von Texten auf Flächen, direkt aus den berechneten Farben.
 *
 *  Warum nicht axe: im Graphen liegen mehrere Ebenen übereinander (Kanten,
 *  Beschriftungen, Knoten, Übersichtskarte), über der Karte liegen Panels.
 *  axe kann den Hintergrund solcher Texte nicht bestimmen («bgOverlap») und
 *  stuft deren Kontrast als «nicht bestimmbar» ein — nie als Verstoss. So
 *  blieb weisse Schrift auf weissem Start-Knoten unbemerkt, auch nachdem der
 *  Graph gezeichnet war, und helle Schrift auf dem weissen Standorte-Panel
 *  im Dunkelmodus.
 *
 *  Geprüft wird jeder Text gegen die Fläche, auf der er steht (`selector`).
 *  Ohne `texte` zählt jedes Element der Fläche mit eigenem Text, sonst nur
 *  die per `texte` gewählten. Rein dekorative Zeichen (aria-hidden) zählen
 *  nicht. Liefert je Verstoss eine lesbare Zeile; leer = alles in Ordnung. */
async function kontrastVerstoesse(
  page: Page,
  flaechen: { selector: string; wo: string; texte?: string }[],
): Promise<string[]> {
  return page.evaluate(
    ({ flaechen, minimum }) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      // Beliebige CSS-Farbe (rgb, oklab, color-mix …) → deckende RGB-Werte.
      // Halbtransparente Farben werden über `unter` gelegt.
      const rgb = (farbe: string, unter = '#fff'): [number, number, number] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = unter;
        ctx.fillRect(0, 0, 1, 1);
        ctx.fillStyle = farbe;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b];
      };
      const leuchtdichte = ([r, g, b]: [number, number, number]) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const kontrast = (a: [number, number, number], b: [number, number, number]) => {
        const [hell, dunkel] = [leuchtdichte(a), leuchtdichte(b)].sort((x, y) => y - x);
        return (hell + 0.05) / (dunkel + 0.05);
      };
      const istTransparent = (c: string) => c === 'transparent' || c === 'rgba(0, 0, 0, 0)';
      const hatEigenenText = (el: Element) =>
        [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');

      const verstoesse: string[] = [];
      const pruefe = (flaeche: Element, wo: string, texte?: string) => {
        const flaechenFarbe = getComputedStyle(flaeche).backgroundColor;
        if (istTransparent(flaechenFarbe)) {
          verstoesse.push(`${wo}: Fläche ohne Hintergrundfarbe — Kontrast nicht prüfbar`);
          return;
        }
        const hintergrund = rgb(flaechenFarbe);
        const kandidaten = texte ? [...flaeche.querySelectorAll(texte)] : [flaeche, ...flaeche.querySelectorAll('*')];
        for (const el of kandidaten) {
          if (!hatEigenenText(el) || el.closest('[aria-hidden="true"]')) continue;
          const schrift = rgb(getComputedStyle(el).color, flaechenFarbe);
          const wert = kontrast(schrift, hintergrund);
          if (wert < minimum) {
            const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
            verstoesse.push(
              `${wo}: «${text}» hat Kontrast ${wert.toFixed(2)} ` +
                `(Schrift rgb(${schrift.join(', ')}) auf rgb(${hintergrund.join(', ')}))`
            );
          }
        }
      };

      for (const { selector, wo, texte } of flaechen) {
        for (const flaeche of document.querySelectorAll(selector)) {
          // Graph-Knoten: Meldung mit ID und Typ, wie vor der Verallgemeinerung.
          const knoten = flaeche.closest('.react-flow__node');
          const id = knoten?.getAttribute('data-id');
          const typ = knoten && [...knoten.classList].find((c) => c.startsWith('react-flow__node-'))?.replace('react-flow__node-', '');
          pruefe(flaeche, id ? `${wo} ${id} (${typ})` : wo, texte);
        }
      }
      return verstoesse;
    },
    { flaechen, minimum: KONTRAST_AA }
  );
}

/** Graph: je Knoten die Knoten-Fläche (role="group"), dazu jede
 *  Kanten-Beschriftung auf ihrem eigenen Hintergrund. */
function prozessGraphKontrastVerstoesse(page: Page): Promise<string[]> {
  return kontrastVerstoesse(page, [
    { selector: `${GRAPH_KNOTEN} > [role="group"]`, wo: 'Knoten' },
    { selector: '.react-flow__edgelabel-renderer > div', wo: 'Kanten-Beschriftung' },
  ]);
}

/** Lädt die Route, lässt axe laufen und erwartet keine blockierenden
 *  Verstösse. `name` erscheint in Log und Fehlermeldung (Route plus ggf.
 *  Farbmodus). */
async function expectRouteAccessible(page: Page, route: string, name = route) {
  await page.goto(route);
  // Auf den Haupt-Landmark warten, damit Client-Komponenten gerendert sind.
  await page.locator('main').first().waitFor({ state: 'attached', timeout: 15_000 });

  const hatGraph = HAT_PROZESS_GRAPH.test(route);
  if (hatGraph) await waitForProzessGraph(page);
  if (HAT_TREEMAP.test(route)) await waitForTreemap(page);
  if (HAT_ORGANIGRAMM.test(route)) await waitForOrganigramm(page);

  const results = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    // Drittanbieter-Wasserzeichen (React Flow), nicht unser Markup.
    .exclude('.react-flow__attribution')
    .analyze();

  const blocking = results.violations.filter(isBlocking);
  const advisory = results.violations.filter((v) => !isBlocking(v));

  if (advisory.length) {
    console.log(`ℹ︎ ${name}: ${advisory.length} nicht-blockierende Hinweise (moderate/minor): ` +
      advisory.map((v) => v.id).join(', '));
  }
  if (blocking.length) {
    console.log(summarize(name, blocking));
  }

  expect(blocking, `${blocking.length} serious/critical a11y-Verstösse auf ${name}`).toEqual([]);

  if (hatGraph) {
    expect(await prozessGraphKontrastVerstoesse(page), `Kontrast im Prozess-Graphen auf ${name}`).toEqual([]);
  }
}

for (const route of ROUTES) {
  test(`a11y: ${route}`, async ({ page }) => {
    await expectRouteAccessible(page, route);
  });
}

// Dunkelmodus: dieselben Routen noch einmal mit dunklem Farbschema.
//
// Die Farb-Tokens haben je Modus eigene Werte (app/globals.css, html.dark),
// und --color-accent ist im Dunkelmodus hell statt dunkel. Was im hellen
// Modus AA-konform ist, kann im dunklen durchfallen: weisse Schrift auf der
// Akzentfarbe hatte dort nur ≈ 2.4:1 — in der ganzen Kopfzeile, vom hellen
// Lauf unbemerkt.
//
// Aktiviert wird der Modus wie im echten Betrieb über das Cookie, das der
// Server beim Rendern liest (THEME_COOKIE in lib/theme.ts) — nicht über eine
// nachträglich gesetzte Klasse. So prüft der Test auch den Weg dorthin.
test.describe('Dunkelmodus', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([{ name: 'mog-theme', value: 'dark', url: baseURL! }]);
  });

  for (const route of ROUTES) {
    test(`a11y: ${route} (dunkel)`, async ({ page }) => {
      await expectRouteAccessible(page, route, `${route} (dunkel)`);
      // Wächter gegen einen stillen Fehlschlag: griffe das Cookie nicht, liefe
      // der Test im hellen Modus und wäre grün, ohne etwas zu prüfen.
      await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/);
    });
  }
});

// Territory-Karte (Leaflet): eigener Test, weil die Karte client-only via
// next/dynamic(ssr:false) lädt — wir warten daher explizit auf das Control-
// Panel und den Leaflet-Container, bevor axe läuft. Leaflet-eigene Chrome
// (Zoom-/Attribution-Controls) ist Drittanbieter-Markup und wird ausgeschlossen,
// analog zum React-Flow-Wasserzeichen.
// Hell und dunkel: Das Standorte-Panel lag lange unter der Kartenebene und
// war darum nie sichtbar — auch nicht, dass seine Schrift im Dunkelmodus hell
// auf weissem Grund stand (dark:-Variante statt html.dark).
for (const dunkel of [false, true]) {
  const label = `/de/territory${dunkel ? ' (dunkel)' : ''}`;
  test(`a11y: /de/territory (Karten-Layer${dunkel ? ', dunkel' : ''})`, async ({ page, context, baseURL }) => {
    if (dunkel) await context.addCookies([{ name: 'mog-theme', value: 'dark', url: baseURL! }]);
    await page.goto('/de/territory');
    await page.locator('input[type="checkbox"]').first().waitFor({ state: 'attached', timeout: 15_000 });
    await page.locator('.leaflet-container').first().waitFor({ state: 'attached', timeout: 15_000 });
    if (dunkel) await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/);

    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .exclude('.react-flow__attribution')
      .exclude('.leaflet-control-container')
      .analyze();

    const blocking = results.violations.filter(isBlocking);
    const advisory = results.violations.filter((v) => !isBlocking(v));
    if (advisory.length) {
      console.log(`ℹ︎ ${label}: ${advisory.length} nicht-blockierende Hinweise (moderate/minor): ` +
        advisory.map((v) => v.id).join(', '));
    }
    if (blocking.length) console.log(summarize(label, blocking));

    expect(blocking, `${blocking.length} serious/critical a11y-Verstösse auf ${label}`).toEqual([]);

    // Das Panel liegt über der Karte: axe stuft seinen Kontrast als «nicht
    // bestimmbar» ein (siehe kontrastVerstoesse).
    const kontrast = await kontrastVerstoesse(page, [
      { selector: 'section[aria-labelledby="territory-titel"]', wo: 'Standorte-Panel', texte: 'h2, p, label' },
    ]);
    expect(kontrast, `Kontrast im Standorte-Panel (${label})`).toEqual([]);
  });
}

// Einbetten-Dialog (/steuerfranken): erscheint erst nach einem Klick, die
// Routen-Läufe oben sehen ihn nie. Bis 2026-11 fehlte dem Codefeld die
// Beschriftung (axe «label», kritisch), und der Dialog stand im Dunkelmodus
// weiss auf dunkler Seite (feste Farben statt Tokens). Hell und dunkel:
// axe auf den offenen Dialog, dazu der Kontrast der Texte auf seiner Fläche.
for (const dunkel of [false, true]) {
  const label = `/de/steuerfranken Einbetten-Dialog${dunkel ? ' (dunkel)' : ''}`;
  test(`a11y: ${label}`, async ({ page, context, baseURL }) => {
    if (dunkel) await context.addCookies([{ name: 'mog-theme', value: 'dark', url: baseURL! }]);
    await page.goto('/de/steuerfranken');
    await waitForTreemap(page);
    if (dunkel) await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/);
    await page.getByRole('button', { name: 'Grafik einbetten', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'visible' });

    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .include('dialog[open]')
      .analyze();
    const blocking = results.violations.filter(isBlocking);
    if (blocking.length) console.log(summarize(label, blocking));
    expect(blocking, `${blocking.length} serious/critical a11y-Verstösse auf ${label}`).toEqual([]);

    const kontrast = await kontrastVerstoesse(page, [
      { selector: 'dialog[open]', wo: 'Einbetten-Dialog', texte: 'h2, p, label' },
    ]);
    expect(kontrast, `Kontrast im Einbetten-Dialog (${label})`).toEqual([]);
  });
}

// Einführungstour (/de, GuidedTour.tsx): erscheint erst nach dem Klick auf
// den Beacon, die Routen-Läufe oben sehen den Tooltip nie. Bis 2026-11 stand
// sein Text im Dunkelmodus hell auf weissem Grund (Farbe aus dem Theme,
// Fläche fest von Joyride). Hell und dunkel: axe auf den Tooltip, dazu der
// Kontrast seiner Texte auf seiner Fläche.
for (const dunkel of [false, true]) {
  const label = `/de Einführungstour${dunkel ? ' (dunkel)' : ''}`;
  test(`a11y: ${label}`, async ({ page, context, baseURL }) => {
    if (dunkel) await context.addCookies([{ name: 'mog-theme', value: 'dark', url: baseURL! }]);
    await page.goto('/de');
    await waitForOrganigramm(page);
    if (dunkel) await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/);
    await page.locator('.react-joyride__beacon').click({ timeout: 10_000 });
    await page.getByRole('alertdialog').waitFor({ state: 'visible' });
    await waitForFullyOpaque(page, '.react-joyride__tooltip');

    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .include('.react-joyride__tooltip')
      .analyze();
    const blocking = results.violations.filter(isBlocking);
    if (blocking.length) console.log(summarize(label, blocking));
    expect(blocking, `${blocking.length} serious/critical a11y-Verstösse auf ${label}`).toEqual([]);

    const kontrast = await kontrastVerstoesse(page, [
      { selector: '.react-joyride__tooltip', wo: 'Tour-Tooltip', texte: 'h4, p, button[data-action="skip"]' },
    ]);
    expect(kontrast, `Kontrast im Tour-Tooltip (${label})`).toEqual([]);
  });
}

// Mobile-Viewport: deckt den MobileExplorer auf der Hauptseite ab (auf Desktop
// ist er per sm:hidden ausgeblendet und würde von axe nicht gesehen).
test.describe('mobile viewport', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('a11y: /de (Mobile-Explorer)', async ({ page }) => {
    await page.goto('/de');
    await page.locator('[role="region"]').first().waitFor({ state: 'attached', timeout: 15_000 });
    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .exclude('.react-flow__attribution')
      .analyze();
    const blocking = results.violations.filter(isBlocking);
    if (blocking.length) console.log(summarize('/de (mobile)', blocking));
    expect(blocking, `${blocking.length} serious/critical a11y-Verstösse auf /de (mobile)`).toEqual([]);
  });
});

// Kompakte Bedienelemente des Organigramms: Werkzeugleiste mit Menü «Mehr»,
// Legende als Knopf. Aufgeklappt sind beide neu im DOM sichtbar und werden
// von den Routen-Läufen oben (1280×720, zugeklappt) nicht erfasst. Darum hier
// je einmal mit beiden offen, in Deutsch und Leichter Sprache, unter 1024 px
// (Ansicht im Menü) und breit (organigramm-verdeckung.spec.ts prüft
// Bedienung und Lage). Zuerst die Legende: Ein Klick ausserhalb schliesst
// das Menü, die Legende dagegen bleibt offen.
for (const [width, height] of [[800, 600], [1440, 900]] as const) {
  test.describe(`Organigramm, kompakte Bedienelemente (${width}×${height})`, () => {
    test.use({ viewport: { width, height } });

    for (const [route, mehr, legende] of [
      ['/de', 'Mehr', 'Legende'],
      ['/ls', 'Mehr', 'Erklärung zum Bild'],
    ] as const) {
      test(`a11y: ${route} (Menü «Mehr» und Legende offen)`, async ({ page }) => {
        await page.addInitScript(() => {
          try { localStorage.setItem('mog-tour-seen', 'true'); } catch { /* privat */ }
        });
        await page.goto(route);
        await waitForOrganigramm(page);
        const legendenKnopf = page.getByRole('button', { name: legende, exact: true });
        const mehrKnopf = page.getByRole('toolbar').getByRole('button', { name: mehr, exact: true });
        await legendenKnopf.click();
        await mehrKnopf.click();
        await expect(legendenKnopf).toHaveAttribute('aria-expanded', 'true');
        await expect(mehrKnopf).toHaveAttribute('aria-expanded', 'true');
        const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
        const blocking = results.violations.filter(isBlocking);
        if (blocking.length) console.log(summarize(`${route} (kompakt)`, blocking));
        expect(blocking, `${blocking.length} serious/critical a11y-Verstösse auf ${route} (kompakt)`).toEqual([]);
      });
    }
  });
}

// Dunkelmodus-Knopf der Kopfzeile (components/Header.tsx): Sein Name muss den
// sichtbaren Text enthalten (WCAG 2.5.3). In de und ls fehlte er bis 2026-12
// («☾ Dunkel» hiess «Dunkles Theme aktivieren»). Die Routen-Läufe oben sahen
// es nicht: Bei 1280 px liegt der Knopf je nach Schriftbreite ausserhalb des
// Bildes, und axe prüft die Regel nur für Sichtbares. Darum hier bei 2400 px,
// in jeder Sprache und in beiden Zuständen.
test.describe('Kopfzeile, Dunkelmodus-Knopf (2400×900)', () => {
  test.use({ viewport: { width: 2400, height: 900 } });

  for (const locale of ['de', 'en', 'fr', 'it', 'ls']) {
    test(`a11y: /${locale} sichtbarer Text im Namen, hell und dunkel`, async ({ page }) => {
      await page.addInitScript(() => {
        try { localStorage.setItem('mog-tour-seen', 'true'); } catch { /* privat */ }
      });
      await page.goto(`/${locale}`);
      const knopf = page.locator('header button[aria-pressed]');
      for (const gedrueckt of ['false', 'true']) {
        if (gedrueckt === 'true') await knopf.click();
        await expect(knopf).toHaveAttribute('aria-pressed', gedrueckt);
        await expect(knopf).toBeInViewport();
        const results = await new AxeBuilder({ page }).include('header').withRules(['label-content-name-mismatch']).analyze();
        const fundstellen = results.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' ')));
        expect(fundstellen, `/${locale}, aria-pressed=${gedrueckt}`).toEqual([]);
      }
    });
  }
});
