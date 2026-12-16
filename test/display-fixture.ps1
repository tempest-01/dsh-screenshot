param(
    [int]$HoldMs = 20000,
    [int]$Width = 360,
    [int]$Height = 240,
    [int]$OffsetX = 180,
    [int]$OffsetY = 160
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

# Per-monitor DPI aware so fixture coordinates and captured pixels share the
# physical virtual-desktop coordinate space even under mixed DPI scaling.
$dpiSource = @'
using System;
using System.Runtime.InteropServices;
public static class DshFixtureDpi {
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
try {
    Add-Type -TypeDefinition $dpiSource -ErrorAction Stop
    try { if (-not [DshFixtureDpi]::SetProcessDpiAwarenessContext([IntPtr](-4))) { [void][DshFixtureDpi]::SetProcessDPIAware() } }
    catch { [void][DshFixtureDpi]::SetProcessDPIAware() }
} catch {
    # Coordinates fall back to the process defaults when DPI init is unavailable.
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$screens = [System.Windows.Forms.Screen]::AllScreens
$forms = New-Object System.Collections.ArrayList
$descriptors = @()
$palette = @(@(232, 36, 36), @(36, 196, 72), @(40, 96, 232), @(240, 196, 40))

for ($i = 0; $i -lt $screens.Count; $i++) {
    $screen = $screens[$i]
    $color = $palette[$i % $palette.Count]
    $form = New-Object System.Windows.Forms.Form
    $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
    $form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
    $form.ShowInTaskbar = $false
    $form.TopMost = $true
    $form.BackColor = [System.Drawing.Color]::FromArgb($color[0], $color[1], $color[2])
    $x = $screen.Bounds.X + $OffsetX
    $y = $screen.Bounds.Y + $OffsetY
    $form.Location = New-Object System.Drawing.Point($x, $y)
    $form.Size = New-Object System.Drawing.Size($Width, $Height)
    $form.Text = "DSH screenshot fixture $i"
    [void]$forms.Add($form)
    $descriptors += [pscustomobject]@{
        index = $i
        device = $screen.DeviceName
        primary = $screen.Primary
        screenX = $screen.Bounds.X
        screenY = $screen.Bounds.Y
        screenWidth = $screen.Bounds.Width
        screenHeight = $screen.Bounds.Height
        formLeft = $x
        formTop = $y
        formWidth = $Width
        formHeight = $Height
        centerX = $x + [int]($Width / 2)
        centerY = $y + [int]($Height / 2)
        r = $color[0]
        g = $color[1]
        b = $color[2]
    }
}

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = [Math]::Max(500, $HoldMs)
$timer.Add_Tick({
    $timer.Stop()
    foreach ($f in $forms) { $f.Close() }
    [System.Windows.Forms.Application]::ExitThread()
})
$timer.Start()

foreach ($f in $forms) { $f.Show() }
[System.Windows.Forms.Application]::DoEvents()

Write-Output (@{ ok = $true; screens = $descriptors; holdMs = $HoldMs } | ConvertTo-Json -Compress -Depth 6)
[Console]::Out.Flush()
[System.Windows.Forms.Application]::Run()

foreach ($f in $forms) { $f.Dispose() }
