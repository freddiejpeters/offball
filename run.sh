#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if ! test -x .venv/bin/python || ! test -s data/events.json; then bash prepare.sh; fi
# A new team, camera file or label change must reach every offline view.
needs_update() {
  local target="$1" src
  shift
  if ! test -s "$target"; then return 0; fi
  for src in "$@"; do
    if test "$src" -nt "$target"; then return 0; fi
  done
  return 1
}
inputs=(data/*.json football.py model.py tools/matchday.py tools/insight_pack.py)
if needs_update web/fixtures.js "${inputs[@]}" || needs_update web/opening.js "${inputs[@]}"; then
  .venv/bin/python tools/matchday.py
fi
if needs_update web/drills.js tools/practice.py "${inputs[@]}"; then
  .venv/bin/python tools/practice.py
fi
exec .venv/bin/python -u supervise.py "$@"
