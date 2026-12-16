param(
    [Parameter(Mandatory = $true)]
    [string]$OutFile
)

$ErrorActionPreference = 'Stop'

try {
    # Metadata and error text are consumed by Node as UTF-8.
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
} catch {
    # Keep the console default encoding if the host does not allow changing it.
}

try {
    # Make the process per-monitor DPI aware before any WinForms call so the
    # virtual-screen bounds and captured pixels use physical resolution.
    $dpiSource = @'
using System;
using System.Runtime.InteropServices;
public static class DshScreenshotDpi {
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
    try {
        Add-Type -TypeDefinition $dpiSource -ErrorAction Stop
        try { [void][DshScreenshotDpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) }
        catch { [void][DshScreenshotDpi]::SetProcessDPIAware() }
    } catch {
        # DPI awareness is best effort; capture still works at logical resolution.
    }

    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing

    $bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
    if ($bounds.Width -le 0 -or $bounds.Height -le 0) { throw 'Invalid virtual screen bounds' }

    $bitmap = New-Object -TypeName System.Drawing.Bitmap -ArgumentList @($bounds.Width, $bounds.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size, [System.Drawing.CopyPixelOperation]::SourceCopy)
    } finally {
        $graphics.Dispose()
    }

    try {
        $bitmap.Save($OutFile, [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $bitmap.Dispose()
    }

    $result = @{
        ok = $true
        width = $bounds.Width
        height = $bounds.Height
        left = $bounds.X
        top = $bounds.Y
        bytes = (Get-Item -LiteralPath $OutFile).Length
    }
    [Console]::Out.Write(($result | ConvertTo-Json -Compress))
} catch {
    $result = @{ ok = $false; error = $_.Exception.Message }
    [Console]::Out.Write(($result | ConvertTo-Json -Compress))
    exit 1
}
