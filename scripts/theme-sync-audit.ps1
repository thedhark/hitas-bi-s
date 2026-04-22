$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$targets = Get-ChildItem -Path (Join-Path $root 'src') -Recurse -File -Include *.tsx,*.ts,*.css

$rows = foreach ($file in $targets) {
    $text = Get-Content $file.FullName -Raw

    $primary = ([regex]::Matches($text, '\b(bg-primary|text-primary|border-primary|ui-btn-primary|--color-primary)\b')).Count
    $accent = ([regex]::Matches($text, '\b(bg-accent|text-accent|border-accent|ui-btn-accent|--color-accent|accentColor)\b')).Count
    $hardcoded = ([regex]::Matches($text, '\b(emerald|green|blue|red|rose|pink|purple|indigo|cyan|amber|orange|teal|sky|lime|fuchsia|violet|yellow|slate|gray)-(50|100|200|300|400|500|600|700|800|900)\b')).Count
    $hex = ([regex]::Matches($text, '#[0-9A-Fa-f]{3,8}\b')).Count

    [PSCustomObject]@{
        File = $file.FullName.Replace($root + '\', '')
        PrimaryRefs = $primary
        AccentRefs = $accent
        HardcodedColorRefs = $hardcoded
        HexColorRefs = $hex
    }
}

$rows |
    Sort-Object HardcodedColorRefs -Descending |
    Format-Table -AutoSize
