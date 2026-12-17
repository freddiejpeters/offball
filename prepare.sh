#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .state data
if ! test -x .venv/bin/python; then
  if command -v uv >/dev/null; then uv venv --python python3 .venv; else python3 -m venv .venv; fi
fi
if command -v uv >/dev/null; then
  uv pip install --python .venv/bin/python -r requirements.txt
else
  .venv/bin/python -m pip install -r requirements.txt
fi
.venv/bin/python -c 'import temporalio, aiohttp; print("Temporal SDK",temporalio.__version__)'
for kind in events three-sixty; do
  path=data/$kind.json
  if ! test -s "$path"; then
    for repo in hudl statsbomb; do
      if curl -fLsS --retry 2 --max-time 45 "https://raw.githubusercontent.com/$repo/open-data/master/data/$kind/3943043.json" -o "$path.part" &&
        .venv/bin/python -c 'import json,sys; v=json.load(open(sys.argv[1])); assert len(v)>500;print(sys.argv[1], len(v), "records")' "$path.part"; then mv "$path.part" "$path"; break; fi
    done
  fi
done
if test -s data/events.json; then echo "Match cached."; else echo "Match unavailable. Run prepare.sh again when online."; fi
temporal --version
echo "Setup finished. Keep this folder for the demo."
