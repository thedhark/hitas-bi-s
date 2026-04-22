$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$files = Get-ChildItem -Path (Join-Path $root 'src') -Recurse -File -Include *.tsx

$violations = @()

foreach ($file in $files) {
    $lineNo = 0
    Get-Content $file.FullName | ForEach-Object {
        $lineNo++
        $line = $_

        $isInteractiveLine =
            $line -match '<button' -or
            $line -match '<a ' -or
            $line -match 'onClick='
        if (-not $isInteractiveLine) { return }

        $hasHardcodedBrandColor =
            $line -match 'bg-(emerald|blue|sky|green)-(400|500|600|700)' -or
            $line -match 'text-(emerald|blue|sky|green)-(500|600|700)' -or
            $line -match 'border-(emerald|blue|sky|green)-(400|500|600|700)'

        $isSemanticAllowed =
            $line -match '(bg|text|border)-(red|rose|amber|yellow|orange)-' -or
            $line -match 'WhatsApp|Delete|Discard|Cancel|warning|critical|handleUpdateLeaveStatus|handleSetOnDuty|handleSetLeave'

        if ($hasHardcodedBrandColor -and -not $isSemanticAllowed) {
            $violations += [PSCustomObject]@{
                File = $file.FullName.Replace($root + '\', '')
                Line = $lineNo
                Content = $line.Trim()
            }
        }
    }
}

if ($violations.Count -gt 0) {
    Write-Host "Theme sync check failed. Hardcoded brand-like button colors found:" -ForegroundColor Red
    $violations | Select-Object -First 100 | Format-Table -AutoSize
    exit 1
}

Write-Host "Theme sync check passed. No hardcoded brand-like colors in interactive elements." -ForegroundColor Green
