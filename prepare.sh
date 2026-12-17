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
.venv/bin/python tools/cache_match.py
.venv/bin/python tools/matchday.py
.venv/bin/python tools/practice.py
temporal --version
echo "Setup finished. Keep this folder for the demo."
