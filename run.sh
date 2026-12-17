#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if ! test -x .venv/bin/python || ! test -s data/events.json; then bash prepare.sh; fi
exec .venv/bin/python -u supervise.py "$@"
