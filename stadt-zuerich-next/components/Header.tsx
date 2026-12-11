'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { useT } from '@/lib/i18n-client';
import type { DataStandInfo } from '@/lib/data-meta';
import Brand from './Brand';
import LanguageSwitcher from './LanguageSwitcher';
import { city } from '@/config/city.config';

const ROUTES = [
  { href: '/',              key: 'graph' },
  { href: '/steuerfranken', key: 'tax' },
  { href: '/simulator',     key: 'simulator' },
  { href: '/territory',     key: 'territory' },
  { href: '/prozesse',      key: 'prozesse' },
  { href: '/portfolio',     key: 'portfolio' },
  { href: '/wirkung',       key: 'wirkung' },
  { href: '/roadmap',       key: 'roadmap' },
  { href: '/liste',         key: 'list' },
] as const;

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export default function Header({ dataStand }: { dataStand: DataStandInfo }) {
  // useT statt useTranslations, damit {cityName} in App.title automatisch
  // aus city.config aufgelöst wird — Nav-Strings haben keine Platzhalter,
  // dort reicht das schlanke useTranslations.
  const t = useT('App');
  const tNav = useTranslations('Nav');
  const pathname = usePathname();
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    // Sync mit der vom Server gesetzten <html class="dark">. Die Rule
    // react-hooks/set-state-in-effect warnt hier zu Recht im Allgemeinen,
    // aber bei reiner DOM-Hydration nach SSR ist das der empfohlene Weg.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDark(document.documentElement.classList.contains('dark'));
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    document.cookie =
      `mog-theme=${next ? 'dark' : 'light'}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax`;
  }

  // Alles auf der Akzent-Fläche nutzt --color-on-accent (app/globals.css)
  // statt Weiss — Schrift, halbtransparente Flächen und Rahmen. Im hellen
  // Modus ist das Weiss; im dunklen ist der Akzent selbst hell, dort wäre
  // Weiss unlesbar (≈ 2.4:1).
  return (
    <header className="fixed inset-x-0 top-0 h-14 z-10 flex items-center px-2 sm:px-4
                       bg-[var(--color-accent)] text-[var(--color-on-accent)] overflow-hidden">
      <div className="flex items-center shrink-0 min-w-0">
        <Link
          href="/"
          onClick={() => window.dispatchEvent(new Event('mog:graph:reset'))}
          className="flex items-center no-underline text-[var(--color-on-accent)] hover:opacity-85 transition-opacity"
        >
          <Brand className="mr-2 sm:mr-2.5 shrink-0" />
          <h1 className="text-sm sm:text-base font-semibold m-0 hidden xs:block sm:block truncate">{t('title')}</h1>
        </Link>
        <span className="ml-3 text-xs opacity-85 hidden sm:inline">{t('subtitle')}</span>
        {dataStand.jahr && (
          <span
            // role="status" macht die Freshness-Info für Screenreader auffindbar,
            // ohne sie in den Nav-Flow zu ziehen. title-Attribut liefert die
            // detaillierten Angaben (Phase + Stand-Datum) beim Hover.
            role="status"
            title={
              dataStand.phase
                ? t('dataStandTitle', {
                    jahr: dataStand.jahr,
                    phase: dataStand.phase,
                    stand: dataStand.stand,
                  })
                : t('dataStandTitleNoPhase', {
                    jahr: dataStand.jahr,
                    stand: dataStand.stand,
                  })
            }
            className="ml-2 sm:ml-3 text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full bg-[var(--color-on-accent)]/15 border border-[var(--color-on-accent)]/25 text-[var(--color-on-accent)] whitespace-nowrap shrink-0"
          >
            <span className="hidden md:inline">{t('dataStand', { jahr: dataStand.jahr })}</span>
            <span className="md:hidden">{t('dataStandShort', { jahr: dataStand.jahr })}</span>
          </span>
        )}
      </div>
      <span className="flex-1 min-w-2" />
      <div className="relative flex items-center shrink-0 min-w-0 max-w-full">
        <div className="flex items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-4 sm:pr-1 shrink-0 max-w-full">
          <nav aria-label={tNav('graph')} className="flex gap-1 mr-1 sm:mr-3 shrink-0">
            {city.parentOrganizationUrl && (
              <a
                href={city.parentOrganizationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 sm:px-3.5 py-1.5 rounded-md text-xs border border-[var(--color-on-accent)]/40 bg-[var(--color-on-accent)]/20 hover:bg-[var(--color-on-accent)]/30 text-[var(--color-on-accent)] no-underline whitespace-nowrap flex items-center mr-2 shrink-0"
                title={`Wechseln zu ${city.parentOrganizationId}`}
              >
                <span className="mr-1">↑</span> Übergeordnet
              </a>
            )}
            {ROUTES.map((r) => {
              // Sub-Routen (z.B. /prozesse/zh/...) aktivieren den übergeordneten
              // Link, damit der Navigationszustand auch in der Detail-Seite stimmt.
              const active =
                pathname === r.href ||
                (r.href !== '/' && pathname.startsWith(r.href + '/'));
              return (
                <Link
                  key={r.href}
                  href={r.href}
                  aria-current={active ? 'page' : undefined}
                  prefetch
                  className={
                    'px-2.5 sm:px-3.5 py-1.5 rounded-md text-xs border border-[var(--color-on-accent)]/20 no-underline whitespace-nowrap ' +
                    (active
                      ? 'bg-[var(--color-on-accent)] text-[var(--color-accent)] font-semibold '
                      : 'bg-[var(--color-on-accent)]/10 hover:bg-[var(--color-on-accent)]/20 text-[var(--color-on-accent)] ') +
                    (r.key === 'list' ? 'hidden sm:block' : '')
                  }
                >
                  {tNav(r.key)}
                </Link>
              );
            })}
          </nav>
          <LanguageSwitcher />
          <button
            type="button"
            aria-label={t('helpButton')}
            title={t('helpButton')}
            // CustomEvent statt globaler Store: Onboarding-Komponente lebt im
            // selben Tree, hört im useEffect mit. Hält den Header schlank.
            onClick={() => window.dispatchEvent(new Event('mog:onboarding:reopen'))}
            className="ml-1 mr-1 px-2.5 py-1.5 rounded-md text-xs border border-[var(--color-on-accent)]/20 bg-[var(--color-on-accent)]/10 hover:bg-[var(--color-on-accent)]/20 font-semibold shrink-0"
          >
            ?
            <span className="sr-only">{t('helpButtonLabel')}</span>
          </button>
          <button
            type="button"
            aria-pressed={dark ?? false}
            // Enthält in jeder Sprache den sichtbaren Text (WCAG 2.5.3). In de
            // und ls fehlte er bis 2026-12 («☾ Dunkel» hiess «Dunkles Theme
            // aktivieren»).
            aria-label={dark ? tNav('darkOff') : tNav('darkOn')}
            onClick={toggleTheme}
            className="px-2.5 py-1.5 rounded-md text-xs border border-[var(--color-on-accent)]/20 bg-[var(--color-on-accent)]/10 hover:bg-[var(--color-on-accent)]/20 shrink-0 whitespace-nowrap"
          >
            {dark === null ? tNav('darkLabelLoading') : dark ? tNav('darkLabelLight') : tNav('darkLabelDark')}
          </button>
        </div>
        <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[var(--color-accent)] to-transparent sm:hidden" aria-hidden="true" />
      </div>
    </header>
  );
}
