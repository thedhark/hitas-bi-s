$ErrorActionPreference = 'Stop'

$stagedFiles = git diff --cached --name-only --diff-filter=ACMR

if (-not $stagedFiles) {
  exit 0
}

$patterns = @(
  '\.orig$',
  '\.bak$',
  '\.old$',
  '[ _-]copy\.[^\\/]+$',
  '[ _-]copy$',
  ' \(\d+\)\.[^\\/]+$'
)

$blockedFiles = @()

foreach ($file in $stagedFiles) {
  foreach ($pattern in $patterns) {
    if ($file -match $pattern) {
      $blockedFiles += $file
      break
    }
  }
}

if ($blockedFiles.Count -gt 0) {
  Write-Host 'Commit blocked: backup/old-version filenames found in staged changes:' -ForegroundColor Red
  $blockedFiles | ForEach-Object { Write-Host "- $_" -ForegroundColor Red }
  Write-Host 'Rename or remove these files before committing.' -ForegroundColor Yellow
  exit 1
}

exit 0
