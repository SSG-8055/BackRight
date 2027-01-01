#!/usr/bin/env bash
# Rebuild every result from the raw data. Needs about 40 GB of disk for the download.
#   ./run.sh           everything
#   ./run.sh analyse   skip the download and extraction
set -euo pipefail
cd "$(dirname "$0")"
if [ "${1:-all}" = all ]; then
  python pipeline/download.py --out data/raw
  python pipeline/extract.py --raw data/raw --out data/interim
fi
python pipeline/features.py
python pipeline/train.py
python pipeline/trend.py
python pipeline/audit.py
python pipeline/export.py

# Replays of other start dates, three random creator pools each. The models are not retrained.
replay() {
  for d in "$@"; do
    BACKRIGHT_TODAY=$d python pipeline/trend.py
    BACKRIGHT_TODAY=$d python pipeline/audit.py
    for w in 7 8 9; do BACKRIGHT_TODAY=$d BACKRIGHT_DRAW=$w python pipeline/export.py; done
  done
}
replay 2019-05-06 2019-05-20 2019-06-03 2019-06-17   # before "today": sets the range of a plan's total
replay 2019-07-01 2019-07-15 2019-08-01              # after "today": the plan test
(cd web && npm ci &&
  npm run plan-range -- ../data/work/2019-0[56]-*/app[789]/ &&
  npm run plan-test -- ../data/work/2019-0[78]-*/app[789]/)
python pipeline/export.py   # again, so the app carries the range correction and test results
(cd web && npm test)
