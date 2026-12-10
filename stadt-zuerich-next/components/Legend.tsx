import { getT } from '@/lib/i18n-server';
import type { Locale } from '@/i18n/routing';
import { city } from '@/config/city.config';
import InfoTip from './InfoTip';
import LegendeAufklappen from './LegendeAufklappen';

export default function Legend({ locale }: { locale: Locale }) {
  const t = getT(locale, 'Legend');
  const c = city.theme.nodeType;
  return (
    // Ab 1200px (min-[75rem], wie BudgetSummary und die Werkzeugleiste in
    // GraphView) wie gewohnt offen unten links: Sie wächst nach oben, auf das
    // Suchfeld zu. max-h: Sie beginnt nie über 7.25rem (= top-unter-suche in
    // app/globals.css; 8rem minus bottom-3), sonst verdeckt sie in niedrigen
    // Fenstern (1280×420) das Suchfeld; bei wenig Platz scrollt sie. dvh
    // statt vh: Auf Handys zählt die sichtbare Höhe.
    //
    // Darunter lag die offene Legende (rund 340px hoch) über den
    // Departementen links im Ring. Dort startet sie eingeklappt als Knopf
    // (LegendeAufklappen) und steht mit der Budget-Box in einer Zeile unten
    // links (Wrapper in app/[locale]/(main)/page.tsx). data-organigramm-rand:
    // Die Einpassung des Organigramms (GraphView) hält diesen Knopf frei.
    //
    // z-[8] statt z-[9]: Sie ist reine Information und liegt unter den
    // Bedienelementen (Suche, Werkzeugleiste, Detailpanel). Auf gleicher Ebene
    // gewann sie als späteres Element und verdeckte schon bei 1366×650 die
    // Hälfte der Suchvorschläge.
    <aside
      aria-label={t('headingTop')}
      data-organigramm-rand=""
      className="relative text-xs pointer-events-auto min-[75rem]:fixed min-[75rem]:left-3 min-[75rem]:bottom-3 min-[75rem]:z-[8] min-[75rem]:bg-[var(--color-panel)] min-[75rem]:rounded-lg min-[75rem]:shadow min-[75rem]:max-w-[320px] min-[75rem]:max-h-[calc(100dvh-8rem)] min-[75rem]:overflow-y-auto"
    >
      <div className="min-[75rem]:hidden">
        <LegendeAufklappen label={t('toggle')}>
          <LegendContent t={t} c={c} />
        </LegendeAufklappen>
      </div>
      <div className="hidden min-[75rem]:block px-3 py-2.5">
        <LegendContent t={t} c={c} />
      </div>
    </aside>
  );
}

function LegendContent({ t, c }: { t: ReturnType<typeof getT>; c: typeof city.theme.nodeType }) {
  return (
    <>
      <Heading mt={false}>{t('headingTop')}</Heading>
      <Row color={c.stadtpraesidium} round>{t('stadtpraesidium')}</Row>
      <Row color={c.stadtrat} round>{t('stadtrat')}</Row>
      <Row color={c.department} sq>{t('departement')}</Row>

      <Heading mt>{t('headingUnits')}</Heading>
      <Row color={c.unit} sq>{t('dienstabteilung')}</Row>
      <Row color={c.staff} sq>{t('stab')}</Row>
      <Row color={c.spezial} sq outlined>{t('spezial')}</Row>
      <Row color={c.committee} hex>{t('committee')}</Row>

      <Heading mt>{t('headingExtern')}</Heading>
      <Row color={c.extern} dia>{t('verselbst')}</Row>
      <Row color={c.beteiligung} dia>{t('beteiligung')}</Row>

      <Heading mt>{t('headingMarker')}</Heading>
      <Row dashed dashColor={city.theme.konflikt}>{t('konflikt')}{' '}<InfoTip label={t('markerInfoLabel')} text={t('konfliktInfo')} /></Row>
      <Row line dashColor={city.theme.konflikt}>{t('aufsicht')}{' '}<InfoTip label={t('markerInfoLabel')} text={t('aufsichtInfo')} /></Row>
    </>
  );
}

function Heading({ children, mt }: { children: React.ReactNode; mt?: boolean }) {
  // h2: Die Legende ist ein complementary-Landmark direkt unter dem Seiten-h1;
  // ihre Abschnittstitel sind daher Ebene 2. Vorher <h4> (nach Optik gewählt),
  // was die Überschriften-Outline für Screenreader mit einem Sprung h1->h4
  // durchbrach. Optik (11px uppercase) bleibt über die Utility-Klasse.
  // Siehe audit/findings/2026-07-15-A11Y-004.md.
  return (
    <h2 className={`m-0 text-[11px] uppercase text-[var(--color-mute)] tracking-wider font-semibold ${mt ? 'mt-2' : ''} mb-1`}>
      {children}
    </h2>
  );
}

function Row({
  color, sq, dia, round, hex, dashed, line, dashColor, outlined, children,
}: {
  color?: string; sq?: boolean; dia?: boolean; round?: boolean; hex?: boolean; dashed?: boolean;
  line?: boolean; dashColor?: string; outlined?: boolean;
  children: React.ReactNode;
}) {
  const style: React.CSSProperties = line
    ? { background: 'transparent', borderTop: `2px dashed ${dashColor ?? 'currentColor'}`, width: 14, height: 0, borderRadius: 0 }
    : dashed
    ? { background: 'transparent', border: `2px dashed ${dashColor ?? 'currentColor'}`, width: 14, height: 14, borderRadius: 3 }
    : hex
    ? {
        background: color,
        width: 14, height: 14,
        clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)',
      }
    : {
        background: color,
        width: dia ? 11 : 14,
        height: dia ? 11 : 14,
        borderRadius: round ? '50%' : (sq ? 3 : 0),
        transform: dia ? 'rotate(45deg)' : undefined,
        // outlined: weisse Swatches (Spezialverwaltungsbehörde) brauchen eine
        // kräftigere Kontur, sonst verschwinden sie auf hellem Panel.
        border: outlined ? '1.5px solid #475569' : '1px solid rgba(0,0,0,.1)',
      };
  return (
    <div className="flex items-center gap-2 py-0.5">
      <div style={style} />
      <span>{children}</span>
    </div>
  );
}
