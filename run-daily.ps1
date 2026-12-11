# Run on your own Windows computer: pulls, collects today's prices, pushes data to GitHub.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
git pull --rebase --quiet
npm install --no-audit --no-fund --silent
npm run scrape
git add data
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { git commit -m "Prices $(Get-Date -Format yyyy-MM-dd)"; git push --quiet }
