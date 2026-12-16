param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$PointsFile
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Drawing
$points = Get-Content -LiteralPath $PointsFile -Raw -Encoding UTF8 | ConvertFrom-Json
$bitmap = [System.Drawing.Bitmap]::FromFile($Path)
try {
    $results = @()
    foreach ($point in $points) {
        $x = [int]$point.x
        $y = [int]$point.y
        if ($x -lt 0 -or $y -lt 0 -or $x -ge $bitmap.Width -or $y -ge $bitmap.Height) {
            $results += [pscustomobject]@{ x = $x; y = $y; inBounds = $false }
            continue
        }
        $color = $bitmap.GetPixel($x, $y)
        $results += [pscustomobject]@{ x = $x; y = $y; inBounds = $true; r = $color.R; g = $color.G; b = $color.B; a = $color.A }
    }
    Write-Output (@{ ok = $true; width = $bitmap.Width; height = $bitmap.Height; pixels = $results } | ConvertTo-Json -Compress -Depth 6)
} finally {
    $bitmap.Dispose()
}
