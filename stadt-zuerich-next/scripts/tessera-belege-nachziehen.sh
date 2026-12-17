#!/usr/bin/env bash
# Zieht das Belege-Aggregat (data/belege/<stadt>.json) auf tessera-Branches
# nach. Aufgerufen von .github/workflows/tessera-belege.yml.
#
# Warum: tessera-Abgleich-PRs frischen retrieved_at in data/prozesse/ auf.
# Das Aggregat leitet sich daraus ab (scripts/build-belege.mjs); ohne neu
# erzeugtes Aggregat wird check:belege rot. tessera baut im Ziel-Repo nichts,
# darum erledigt das dieser Lauf. Zudem halten alle tessera-PRs dasselbe
# Aggregat — nach jedem Merge auf main zieht der Lauf die übrigen offenen
# tessera-PRs nach (strict required checks) und löst einen Konflikt, der NUR
# das Aggregat betrifft, durch Neu-Erzeugen auf.
#
# Fasst nur Branches an, die ausschliesslich data/prozesse/** und
# data/belege/** ändern. Alles andere bleibt unberührt (Hinweis im Log).
#
# ENV:
#   EREIGNIS        pull_request | push | workflow_dispatch
#   PR_BRANCH       Head-Branch (nur bei pull_request)
#   REPO            owner/name
#   EIGENES_TOKEN   'true', wenn ein eigenes Token gesetzt ist (dann startet
#                   die CI auf dem neuen Commit von selbst)
#   GH_TOKEN        für gh api (PR-Liste, Hinweis-Kommentar)
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
ERLAUBT='^stadt-zuerich-next/data/(prozesse|belege)/.+\.json$'
AGGREGAT='^stadt-zuerich-next/data/belege/.+\.json$'
MARKER='<!-- tessera-belege-hinweis -->'

git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'

if [ "${EREIGNIS:-}" = "pull_request" ]; then
  BRANCHES="${PR_BRANCH:?PR_BRANCH fehlt}"
else
  BRANCHES=$(gh api "repos/$REPO/pulls?state=open&per_page=100" \
    --jq ".[] | select(.head.repo.full_name == \"$REPO\") | select(.head.ref | startswith(\"tessera/\")) | .head.ref")
fi
[ -z "$BRANCHES" ] && { echo "Keine offenen tessera-Branches."; exit 0; }

hinweis() {  # $1 = Branch — einmal pro PR, nur ohne eigenes Token
  [ "${EIGENES_TOKEN:-}" = "true" ] && return 0
  local nr
  nr=$(gh api "repos/$REPO/pulls?state=open&head=${REPO%%/*}:$1" --jq '.[0].number // empty')
  [ -z "$nr" ] && return 0
  if grep -qF "$MARKER" <<<"$(gh api "repos/$REPO/issues/$nr/comments?per_page=100" --jq '.[].body')"; then
    return 0
  fi
  gh api "repos/$REPO/issues/$nr/comments" -f body="$MARKER
Das Belege-Aggregat wurde automatisch nachgezogen (\`.github/workflows/tessera-belege.yml\`). Mit dem Standard-Token startet GitHub für diesen Commit **keine CI**. Bitte den PR einmal schliessen und wieder öffnen, dann laufen die Pflicht-Checks. Mit dem Secret \`TESSERA_BELEGE_TOKEN\` entfällt dieser Schritt." >/dev/null
}

# Ein Push kann abgewiesen werden, wenn ein anderer Lauf (PR-Lauf und Lauf
# nach main-Push haben getrennte Warteschlangen) denselben Branch gerade
# nachgezogen hat. Dann den Branch frisch holen und neu aufbauen, höchstens
# VERSUCHE Mal; scheitert es weiter, den Branch melden und mit den übrigen
# weitermachen. Erst am Ende schlägt der Lauf fehl, damit kein Branch hinter
# einem anderen liegen bleibt.
VERSUCHE=3
FEHLGESCHLAGEN=()

for BR in $BRANCHES; do
  echo "== $BR =="
  versuch=1
  while :; do
    if ! git fetch --no-tags -q origin main "$BR"; then
      echo "::warning::$BR: nicht abrufbar (PR inzwischen gemergt oder Branch gelöscht?) — übersprungen."
      continue 2
    fi
    git switch -q -C "$BR" "origin/$BR"

    GEAENDERT=$(git diff --name-only origin/main...HEAD)
    if [ -z "$GEAENDERT" ] || grep -qvE "$ERLAUBT" <<<"$GEAENDERT"; then
      echo "Übersprungen: Branch ändert nicht nur Prozess-/Belege-Daten."
      continue 2
    fi

    if ! git merge -q --no-edit origin/main; then
      KONFLIKTE=$(git diff --name-only --diff-filter=U)
      if grep -qvE "$AGGREGAT" <<<"$KONFLIKTE"; then
        git merge --abort
        echo "::warning::$BR: Merge-Konflikt ausserhalb des Belege-Aggregats — nicht angefasst."
        continue 2
      fi
      # Konflikt nur im Aggregat: Stand von main nehmen, gleich danach neu erzeugen.
      while IFS= read -r f; do git checkout --theirs -- "$f"; git add -- "$f"; done <<<"$KONFLIKTE"
      git commit -q --no-edit
    fi

    (cd stadt-zuerich-next && node --experimental-strip-types scripts/build-belege.mjs)
    if ! git diff --quiet; then
      ANDERE=$(git diff --name-only | grep -vE "$AGGREGAT" || true)
      if [ -n "$ANDERE" ]; then
        echo "::error::$BR: build:belege änderte unerwartete Dateien: $ANDERE"
        exit 1
      fi
      git add stadt-zuerich-next/data/belege
      git commit -q -m "chore(belege): Belege-Aggregat neu erzeugt (automatisch, tessera-belege.yml)"
    fi

    if [ "$(git rev-parse HEAD)" = "$(git rev-parse "origin/$BR")" ]; then
      echo "Aktuell, nichts zu tun."
      break
    fi
    if git push -q origin "HEAD:refs/heads/$BR"; then
      echo "Nachgezogen und gepusht."
      hinweis "$BR"
      break
    fi
    if [ "$versuch" -ge "$VERSUCHE" ]; then
      echo "::warning::$BR: Push nach $VERSUCHE Versuchen abgewiesen — Branch nicht nachgezogen."
      FEHLGESCHLAGEN+=("$BR")
      break
    fi
    echo "Push abgewiesen (Branch hat sich bewegt) — Versuch $((versuch + 1)) von $VERSUCHE."
    versuch=$((versuch + 1))
    sleep "$((versuch * 5))"
  done
done

if [ "${#FEHLGESCHLAGEN[@]}" -gt 0 ]; then
  echo "::error::Nicht nachgezogen: ${FEHLGESCHLAGEN[*]} — Workflow von Hand erneut starten («Run workflow»)."
  exit 1
fi
