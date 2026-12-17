#!/bin/bash
# A separate local stack for rehearsing without stopping an existing match.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export OFFBALL_PREVIEW=1
echo 'OFFBALL · Local rehearsal'
echo 'Opening http://127.0.0.1:8797 once the worker recovery test passes.'
exec bash run.sh --open
