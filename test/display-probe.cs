using System;
using System.Runtime.InteropServices;

public static class DisplayProbe
{
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }

    public delegate bool EnumProc(IntPtr hMonitor, IntPtr hdc, ref RECT rect, IntPtr data);

    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, EnumProc cb, IntPtr data);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO info);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr hMonitor, int dpiType, out uint dpiX, out uint dpiY);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);

    public static void Main()
    {
        bool aware = false;
        try { aware = SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
        Console.WriteLine("{\"dpiAwarenessContextSet\":" + (aware ? "true" : "false") + "}");
        int count = 0;
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr hmon, IntPtr hdc, ref RECT rect, IntPtr data)
        {
            count++;
            MONITORINFO mi = new MONITORINFO();
            mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
            bool ok = GetMonitorInfo(hmon, ref mi);
            uint dx = 0, dy = 0;
            int hr = GetDpiForMonitor(hmon, 0, out dx, out dy);
            int scale = dx == 0 ? 0 : (int)Math.Round(dx * 100.0 / 96.0);
            Console.WriteLine("{\"monitor\":" + count
                + ",\"primary\":" + (((mi.dwFlags & 1) != 0) ? "true" : "false")
                + ",\"left\":" + mi.rcMonitor.Left
                + ",\"top\":" + mi.rcMonitor.Top
                + ",\"width\":" + (mi.rcMonitor.Right - mi.rcMonitor.Left)
                + ",\"height\":" + (mi.rcMonitor.Bottom - mi.rcMonitor.Top)
                + ",\"workLeft\":" + mi.rcWork.Left
                + ",\"workTop\":" + mi.rcWork.Top
                + ",\"workWidth\":" + (mi.rcWork.Right - mi.rcWork.Left)
                + ",\"workHeight\":" + (mi.rcWork.Bottom - mi.rcWork.Top)
                + ",\"dpiX\":" + dx
                + ",\"dpiY\":" + dy
                + ",\"scalePercent\":" + scale
                + ",\"hr\":" + hr
                + "}");
            return true;
        }, IntPtr.Zero);
        int vx = GetSystemMetrics(76), vy = GetSystemMetrics(77), vw = GetSystemMetrics(78), vh = GetSystemMetrics(79);
        Console.WriteLine("{\"virtualLeft\":" + vx + ",\"virtualTop\":" + vy + ",\"virtualWidth\":" + vw
            + ",\"virtualHeight\":" + vh + ",\"monitorCount\":" + count + "}");
    }
}
