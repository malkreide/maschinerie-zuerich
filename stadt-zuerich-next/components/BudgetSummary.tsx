// Kompakter, server-gerenderter Banner mit der wichtigsten Stadt-Zahl:
// Brutto-Aufwand · Pro-Kopf. Wird auf der Maschinerie-Startseite über dem
// Graphen platziert, damit Bürger:innen die Bezugsgrösse sehen, bevor sie
// in die Detail-Knoten klicken. Bewusst kein Stadt-Netto: das liegt nahe
// bei null (Steuern zählen als Ertrag) und wäre als Headline irreführend.
//
// Bewusst Server-Component: keine Interaktivität, alle Daten liegen schon
// auf dem Server. Spart Client-Bundle.

import type { StadtData } from '@/types/stadt';
import type { Locale } from '@/i18n/routing';
import {
  computeTotalAufwand,
  perCapitaCHF,
} from '@/lib/budget-context';
import { fmtMio } from '@/lib/search';
import { getT } from '@/lib/i18n-server';
import { city } from '@/config/city.config';

export default function BudgetSummary({
  data, locale,
}: {
  data: StadtData;
  locale: Locale;
}) {
  const t = getT(locale, 'BudgetSummary');
  const tE = getT(locale, 'Einheiten');
  const totalAufwand = computeTotalAufwand(data);
  const population   = city.population;

  // Wenn weder ein Budget-Total noch eine Bevölkerungszahl bekannt ist, gibt
  // es nichts Sinnvolles zu zeigen — Banner schweigt statt einer leeren Pille.
  if (totalAufwand <= 0) return null;

  const aufwandPerCapita = perCapitaCHF(totalAufwand, population);
  const sampleJahr = data.units.find((u) => u.budget?.jahr)?.budget?.jahr;

  // Pro-Kopf-Text je Sprache («(≈ {value}/Einw.)», «(≈ {value} per resident)»
  // …), an der Zahl geteilt: Nur die Zahl bekommt tabular-nums, wie vor der
  // Übersetzung. Auf dem ganzen Text änderte tabular-nums auch die Breite von
  // Satzzeichen, und das deutsche Banner verschob sich um Subpixel.
  const MARKE = '\u0000';
  const [vorZahl, nachZahl = ''] = t('proKopf', { value: MARKE }).split(MARKE);
  const proKopf = aufwandPerCapita ? { vor: vorZahl, wert: aufwandPerCapita, nach: nachZahl } : null;

  return (
    <aside
      // pointer-events-none verhindert, dass die Box Klicks auf den Graphen
      // schluckt; die Inhalte bleiben aber selektierbar (text-Auswahl).
      //
      // Position: Die Startseite rendert das Banner nur ab 640px (Container
      // «hidden sm:block» in page.tsx). Es steht unten links neben dem
      // Legenden-Knopf (Wrapper in page.tsx), statisch in dessen Zeile;
      // mehrzeilig, wenn der Platz nicht reicht. data-organigramm-rand: Die
      // Einpassung des Organigramms (GraphView) hält es frei.
      //
      // Früher stand es unter 1200px links unter dem Suchfeld (116–182px) und
      // lag in schmalen Fenstern über dem Schul- und Sportdepartement; ab
      // 1200px bis 2026-12 oben mittig zwischen Suchfeld und Werkzeugleiste.
      // Dort ist kein Platz mehr, seit die Werkzeugleiste in jeder Breite
      // eine Zeile oben rechts ist.
      role="complementary"
      aria-label={t('ariaLabel')}
      data-organigramm-rand=""
      className="relative min-w-0 flex flex-wrap items-center justify-start gap-x-3 gap-y-0.5 rounded-lg z-[8] pointer-events-none px-3.5 py-1.5 bg-[var(--color-panel)]/90 backdrop-blur-sm border border-[var(--color-line)] shadow text-[11px]"
    >
      <span className="text-[var(--color-mute)] uppercase tracking-wider font-semibold whitespace-nowrap">
        {sampleJahr ? t('eyebrowYear', { jahr: sampleJahr }) : t('eyebrow')}
      </span>
      <Stat
        label={t('aufwandLabel')}
        // Einheiten und Pro-Kopf-Text je Sprache: Bis 2026-11 standen
        // «Mrd» (aus fmtMio) und «/Einw.» fest auf Deutsch, auch in en/fr/it/ls.
        value={`${fmtMio(totalAufwand, { mrd: tE('mrd'), mio: tE('mio') })} CHF`}
        perCapita={proKopf}
        title={t('aufwandTitle')}
      />
    </aside>
  );
}

function Stat({
  label, value, perCapita, title,
}: {
  label: string;
  value: string;
  perCapita: { vor: string; wert: string; nach: string } | null;
  title: string;
}) {
  return (
    // flex-wrap: Reicht die Breite nicht, bricht die Pro-Kopf-Zahl
    // als Ganzes auf eine eigene Zeile um; die Teile selbst bleiben einzeilig.
    <span title={title} className="flex flex-wrap items-baseline gap-x-1.5 whitespace-nowrap">
      <span className="text-[var(--color-mute)]">{label}</span>
      <strong className="text-[var(--color-ink)] tabular-nums">{value}</strong>
      {perCapita && (
        <span className="text-[var(--color-mute)]">
          {perCapita.vor}<span className="tabular-nums">{perCapita.wert}</span>{perCapita.nach}
        </span>
      )}
    </span>
  );
}
