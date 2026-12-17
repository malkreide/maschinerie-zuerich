# Projektkontext: Maschinerie Zürich – Visualisierung von Verwaltungsprozessen

> Diese Datei gilt für das Repo `maschinerie-zuerich` (Next.js-Visualisierung +
> von Hand modellierte v0-Prozesse). Sie wird von Claude Code automatisch gelesen
> und ist in jeder Session verbindlich. Das Extraktions-Repo `tessera` hat eine
> eigene `CLAUDE.md`.

## Was die Maschinerie ist – und was nicht

Die Maschinerie ist die **Visualisierungs-Schicht**: eine Next.js-App, die
Verwaltungsstrukturen und Prozess-Graphen für Bürger:innen darstellt. Sie enthält
die **von Hand modellierten v0-Prozesse** und ist **Empfänger** der Pull Requests
aus `tessera`.

- Maschinerie = Next.js-Visualisierung + v0-Handdaten + PR-Empfänger.
- Tessera = Python-Pipeline, die Prozess-Struktur extrahiert und als PR liefert.
- Die Maschinerie **crawlt und extrahiert nicht** – das ist tessera.

Die App liegt im Unterverzeichnis `stadt-zuerich-next/`; npm-Skripte (z.B.
`npm run validate:prozesse`, `npm run check:regression`) werden von dort aus
ausgeführt.

## Baureihenfolge ist ein Gate

v0 = 2–3 von Hand modellierte Prozesse, die im Vercel-Preview beweisen, dass
Prozess-Graphen dem Bürger helfen. Erst wenn dieser Nutzen belegt ist, automatisiert
tessera (v1). Hier nichts bauen, das diesen Nachweis voraussetzt, bevor er steht.

**Stand:** Das Gate ist **passiert** (Abnahme 2026-06-29, siehe
`docs/v0-gate.md`) — tessera v1 ist freigegeben. Die Leitplanken bleiben:
kein Auto-Merge, Regression-Guard, Kardinalregel, Hochrisiko-Review.

## Cardinal Rule – «Link, don't assert»

Rechtlich bindende Werte (Fristen, Gebühren, Rekursfristen) werden **nie** als
eigenständiger, gerenderter Wert dargestellt – immer nur als `reference` mit
Deep-Link auf die exakte Originalseite. Eine falsche bindende Angabe, auf die sich
jemand verlässt, ist realer Schaden und ein Vertrauensverlust für die ganze
Maschinerie.

## Der Datenvertrag (hier kanonisch)

- **Kanonisch** ist `docs/process-data-contract.md` und das JSON Schema
  `stadt-zuerich-next/schemas/opengov-process-schema.json`. tessera gleicht sich
  darauf ab; bei Abweichung gilt **dieses** Repo.
- Prozess-JSONs liegen unter `stadt-zuerich-next/data/prozesse/<city>/<id>.json`
  (z.B. `stadt-zuerich-next/data/prozesse/zh/hund-anmelden.json`).
- Locale-Keys: `de` (Pflicht), `en`, `fr`, `it`, `ls` (= Leichte Sprache).
- `id == lebenslage_ref` (kebab-case); `disclaimer_key` = i18n-Key des Hinweises.

## Regression-Guard (Handdaten) – nicht verhandelbar

- `npm run check:regression`: ein PR darf an **bestehenden** Dateien belegte
  i18n-Locale- oder `description`-Texte **nicht** leeren/entfernen (Vergleich
  feldweise + Locale-Gesamtabdeckung gegen `origin/<base>`).
- Escape-Hatch `ALLOW_PROZESS_SHRINK=1` existiert nur für bewusste, begründete
  Ausnahmen – **nicht** benutzen, um den Guard zu umgehen.
- Bewusste Reduktion (z.B. Duplikate zusammenführen) läuft über einen Eintrag in
  `stadt-zuerich-next/config/regression-ausnahmen.json` (Datei, Locale, exakter
  Übergang «von → auf», Begründung, PR) – CODEOWNERS-Review, deckt nie
  Feld-Verluste oder Beleg-Erosion ab. Keine Fülltexte, um die Zählung zu retten.
- Nennt die Quelle einen belegten Wert nicht mehr (z.B. eine Gebührentabelle
  entfällt), darf die veraltete Reference nicht «verifiziert» stehen bleiben.
  Sie wird entfernt, und derselbe Ausnahme-Eintrag listet ihre ID(s) exakt in
  `entfernte_references` – samt Beleg in der Begründung, dass die Quelle den
  Wert nicht mehr führt. Ein Zitat leeren statt die Reference entfernen bleibt
  Beleg-Erosion und wird nie freigegeben.
- `npm run validate:prozesse`: Schema-/Vertrags-Validierung jeder Prozess-Datei.

## Eingehende tessera-PRs

Zwei Arten, am Titel erkennbar:

- **Neue Leistung** (`tessera v1: <Titel> (<id>)`): Die Datei gibt es noch
  nicht. tessera liefert **struktur-only**: `de` plus leere `en/fr/it`. Review:
  Zitate (`source_quote`) wörtlich gegen die Quelle prüfen, Kardinalregel im
  Label kontrollieren. Ein Folge-Commit setzt `meta.herkunft` auf `tessera` mit
  der PR-Nummer in `tessera_prs`; Label `quelle:tessera`.
- **Abgleich** (`tessera v1: Abgleich <Titel> (<id>)`): Die Handdatei gibt es
  schon, sie ist kanonisch. tessera mergt nichts hinein: Schritt- und
  Reference-Nummern der Extraktion werden bei jedem Lauf neu vergeben und
  taugen nicht als Schlüssel. Der PR ändert nur `retrieved_at` – für den
  Prozess und für jede Reference, deren Zitat tessera auf derselben Seite
  wörtlich wiedergefunden hat. Alles Weitere steht als Abgleich-Bericht im
  PR-Body: fehlende Schritte, neue Belegstellen, nicht wiedergefundene Belege.
  Review: Der Diff darf nur `retrieved_at` ändern; Vorschläge von Hand
  übernehmen oder verwerfen. `meta.herkunft` bleibt unverändert, kein Label
  `quelle:tessera`; wer Vorschläge übernimmt, führt die Herkunft nach.

Beide Arten ändern Prozessdaten, aus denen sich das Belege-Aggregat
(`data/belege/<stadt>.json`) ableitet. `.github/workflows/tessera-belege.yml`
erzeugt es auf `tessera/*`-Branches automatisch neu und zieht offene
tessera-PRs nach jedem Merge auf `main` nach. PR-Läufe warten nur auf Läufe
desselben Branches, damit gleichzeitig geöffnete tessera-PRs einander nicht
verdrängen. Fehlt das Aggregat trotzdem (`check:belege` rot), den Workflow
von Hand starten («Run workflow»): er zieht alle offenen tessera-PRs nach. Ohne das Secret
`TESSERA_BELEGE_TOKEN` startet die CI auf diesem Commit nicht von selbst: PR
einmal schliessen und wieder öffnen. Gemergt wird weiterhin nur von Hand.

## Hochrisiko-Rechtsfälle (erhöhter Review)

`baugesuch` (Baubewilligung), `sozialhilfe`, `veranstaltung` sind als reviewte
v0-Handdaten legitim, tragen aber das **höchste Reputationsrisiko**. Für diese:
jede bindende Reference wörtlich belegt (sonst raus), und ein **sichtbarer
Hochrisiko-Disclaimer** im UI.

## Human-in-the-Loop

Kein automatischer Merge nach `main`. Jede Änderung an Prozessdaten wird von einem
Menschen reviewt – besonders bindende Werte und die Hochrisiko-Fälle.

## Credentials-Grenze (nicht verhandelbar)

Tokens/API-Keys nie in Code, Commits oder Logs. Nur ENV-Variablen. Keine
personenbezogenen Daten in URLs, Query-Strings oder Logs.

## Arbeitsweise (jede Session)

- **Erst erkunden, dann bauen:** relevante Dateien lesen, kurzen Plan zeigen.
- Kleine Commits, früh ein Draft-PR. Conventional Commits (`feat`, `fix`, `docs`, …).
- Schweizer Rechtschreibung (kein ß; «Strasse», «dass»).
- Bei Unsicherheit über Schema, Recht oder öffentlich sichtbaren Inhalt: stoppen
  und fragen.
