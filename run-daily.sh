#!/usr/bin/env bash
# Run on your own computer (macOS / Linux): pulls, collects today's prices, pushes data to GitHub.
set -euo pipefail
cd "$(dirname "$0")"
git pull --rebase --quiet
npm install --no-audit --no-fund --silent
npm run scrape
git add data
git diff --cached --quiet || git commit -m "Prices $(date +%F)"
git push --quiet
