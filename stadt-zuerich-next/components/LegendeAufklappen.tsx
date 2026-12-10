'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

// Legende des Organigramms unter 1200 px Breite (Legend.tsx): eingeklappt als
// Knopf unten links. Aufgeklappt war sie früher immer, rund 340 px hoch, und
// lag in kleinen Fenstern über den Departementen links im Ring.
//
// Aufgeklappt liegt der Inhalt absolut über dem Knopf. So misst die
// Einpassung des Organigramms (GraphView, data-organigramm-rand am <aside>)
// nur den Knopf; wer die Legende öffnet, verschiebt den Ring nicht.
//
// Höhe: oben bis unter das Suchfeld (7.25rem = top-unter-suche in
// app/globals.css), unten über dem Knopf (bottom-3 + Knopf 32px + mb-2 =
// 3.25rem). Bei wenig Platz scrollt der Inhalt.
export default function LegendeAufklappen({ label, children }: { label: string; children: ReactNode }) {
  const [offen, setOffen] = useState(false);
  const id = useId();
  const knopf = useRef<HTMLButtonElement>(null);
  const inhalt = useRef<HTMLDivElement>(null);

  // Escape schliesst, wenn der Fokus in der Legende liegt, und gibt ihn dem
  // Knopf zurück. Ein Klick daneben schliesst bewusst nicht: Die Legende ist
  // Nachschlagehilfe, man liest sie, während man im Graphen klickt.
  useEffect(() => {
    if (!offen) return;
    const taste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const a = document.activeElement;
      if (a !== knopf.current && !inhalt.current?.contains(a)) return;
      setOffen(false);
      knopf.current?.focus();
    };
    document.addEventListener('keydown', taste);
    return () => document.removeEventListener('keydown', taste);
  }, [offen]);

  return (
    <>
      <button
        ref={knopf}
        type="button"
        aria-expanded={offen}
        aria-controls={id}
        onClick={() => setOffen((o) => !o)}
        className="flex items-center gap-1.5 px-3 py-2 bg-[var(--color-panel)] text-[var(--color-ink)] rounded-lg shadow font-semibold whitespace-nowrap cursor-pointer hover:bg-[var(--color-bg)]"
      >
        {label}
        <span aria-hidden="true">{offen ? '▴' : '▾'}</span>
      </button>
      <div
        id={id}
        ref={inhalt}
        hidden={!offen}
        className="absolute left-0 bottom-full mb-2 w-[min(320px,calc(100vw-24px))] max-h-[calc(100dvh-10.5rem)] overflow-y-auto bg-[var(--color-panel)] rounded-lg shadow px-3 py-2.5"
      >
        {children}
      </div>
    </>
  );
}
