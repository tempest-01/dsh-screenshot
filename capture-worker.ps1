# Persistent capture worker: initialise PowerShell + WinForms + GDI+ once, then
# capture on demand from stdin commands {"id":N,"out":"path"}. One JSON result
# line is written per command; {"ready":true,...} is written after init.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$initWatch = [System.Diagnostics.Stopwatch]::StartNew()

try {
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
} catch {
    # Keep the console default encoding if the host does not allow changing it.
}

$dpiMode = 'unknown'
$dpiSource = @'
using System;
using System.Runtime.InteropServices;
public static class DshScreenshotDpiWorker {
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@

try {
    Add-Type -TypeDefinition $dpiSource -ErrorAction Stop
    try {
        if ([DshScreenshotDpiWorker]::SetProcessDpiAwarenessContext([IntPtr](-4))) { $dpiMode = 'per-monitor-v2' }
        else { $dpiMode = 'context-failed' }
    } catch {
        $dpiMode = 'context-error'
    }
    if ($dpiMode -ne 'per-monitor-v2') {
        try {
            if ([DshScreenshotDpiWorker]::SetProcessDPIAware()) { $dpiMode = $dpiMode + '+system-aware' }
        } catch { }
    }
} catch {
    $dpiMode = 'dpi-init-failed: ' + $_.Exception.Message
}

try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
} catch {
    $message = $_.Exception.Message
    [Console]::Out.WriteLine((@{ ready = $false; error = $message } | ConvertTo-Json -Compress))
    try { [Console]::Out.Flush() } catch { }
    exit 1
}

try {
    $initialBounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $initWatch.Stop()
    $ready = @{
        ready = $true
        width = $initialBounds.Width
        height = $initialBounds.Height
        left = $initialBounds.X
        top = $initialBounds.Y
        dpiMode = $dpiMode
        initMs = [int]$initWatch.ElapsedMilliseconds
    }
    [Console]::Out.WriteLine(($ready | ConvertTo-Json -Compress))
    try { [Console]::Out.Flush() } catch { }
} catch {
    $message = $_.Exception.Message
    [Console]::Out.WriteLine((@{ ready = $false; error = $message } | ConvertTo-Json -Compress))
    try { [Console]::Out.Flush() } catch { }
    exit 1
}

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if ($line -eq '') { continue }
    $id = $null
    try {
        $command = $line | ConvertFrom-Json
        $id = $command.id
        if ($command.quit -eq $true) { break }
        $outFile = [string]$command.out
        if (-not $outFile) { throw 'missing output path' }

        $bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
        if ($bounds.Width -le 0 -or $bounds.Height -le 0) { throw 'Invalid virtual screen bounds' }

        $copyWatch = [System.Diagnostics.Stopwatch]::StartNew()
        $saveWatch = $null
        $bitmap = New-Object -TypeName System.Drawing.Bitmap -ArgumentList @($bounds.Width, $bounds.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        try {
            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            try {
                $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size, [System.Drawing.CopyPixelOperation]::SourceCopy)
            } finally {
                $graphics.Dispose()
            }
            $copyWatch.Stop()
            $saveWatch = [System.Diagnostics.Stopwatch]::StartNew()
            $bitmap.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
            $saveWatch.Stop()
        } finally {
            $bitmap.Dispose()
        }

        $result = @{
            ok = $true
            id = $id
            width = $bounds.Width
            height = $bounds.Height
            left = $bounds.X
            top = $bounds.Y
            bytes = (Get-Item -LiteralPath $outFile).Length
            copyMs = [int]$copyWatch.ElapsedMilliseconds
            saveMs = [int]$saveWatch.ElapsedMilliseconds
            dpiMode = $dpiMode
        }
        [Console]::Out.WriteLine(($result | ConvertTo-Json -Compress))
    } catch {
        $result = @{ ok = $false; id = $id; error = $_.Exception.Message }
        [Console]::Out.WriteLine(($result | ConvertTo-Json -Compress))
    }
    try { [Console]::Out.Flush() } catch { }
}
