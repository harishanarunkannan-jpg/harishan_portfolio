using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace Nova.App;

/// <summary>Works the rest of Windows: starts apps, presses keys and moves windows.</summary>
public sealed class Desktop(IntPtr novaWindow)
{
    private IntPtr _lastWindow;

    /// <summary>Remembers the window the person was using, so commands go there and not to Nova.</summary>
    public void Watch()
    {
        var front = GetForegroundWindow();
        if (front == IntPtr.Zero || !IsWindowVisible(front)) return;
        GetWindowThreadProcessId(front, out uint owner);
        if (owner == (uint)Environment.ProcessId) return;
        var kind = new StringBuilder(64);
        _ = GetClassName(front, kind, kind.Capacity);
        // The desktop and the taskbar are not windows a person would want closed.
        if (kind.ToString() is "Progman" or "WorkerW" or "Shell_TrayWnd") return;
        _lastWindow = front;
    }

    public static bool Start(string target)
    {
        try
        {
            var start = target.StartsWith("shell:", StringComparison.Ordinal)
                ? new ProcessStartInfo("explorer.exe", target)
                : new ProcessStartInfo(target) { UseShellExecute = true };
            using var process = Process.Start(start);
            return true;
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or System.IO.FileNotFoundException)
        {
            return false;
        }
    }

    /// <summary>Brings back the person's window. False when they have none open.</summary>
    public async Task<bool> Focus()
    {
        Watch();
        if (!IsWindow(_lastWindow)) return false;
        if (GetForegroundWindow() == _lastWindow) return true;
        if (IsIconic(_lastWindow)) ShowWindow(_lastWindow, Restore);
        SetForegroundWindow(_lastWindow);
        for (int i = 0; i < 20 && GetForegroundWindow() != _lastWindow; i++) await Task.Delay(25);
        return GetForegroundWindow() == _lastWindow;
    }

    public bool Close() => IsWindow(_lastWindow) && PostMessage(_lastWindow, 0x0010, 0, 0);
    public bool Minimize() => IsWindow(_lastWindow) && Then(ShowWindow(_lastWindow, 6));
    public bool Maximize() => IsWindow(_lastWindow) && Then(ShowWindow(_lastWindow, 3));

    public async Task<bool> Press(params ushort[] keys)
    {
        if (!await Focus()) return false;
        Send(keys);
        return true;
    }

    public async Task<bool> Type(string text)
    {
        if (!await Focus()) return false;
        foreach (var c in text) SendInputs([Unicode(c, false), Unicode(c, true)]);
        return true;
    }

    public async Task<bool> Scroll(int notches)
    {
        if (!await Focus() || !GetWindowRect(_lastWindow, out var area)) return false;
        // The wheel goes to whatever is under the pointer.
        GetCursorPos(out var before);
        SetCursorPos((area.Left + area.Right) / 2, (area.Top + area.Bottom) / 2);
        SendInputs([new Input { Type = 0, Mouse = new MouseInput { Flags = 0x0800, Data = notches * 120 } }]);
        await Task.Delay(60);
        SetCursorPos(before.X, before.Y);
        return true;
    }

    /// <summary>Presses the keys in order, then lets go in the opposite order.</summary>
    public static void Send(params ushort[] keys) =>
        SendInputs([.. keys.Select(k => Key(k, false)), .. keys.Reverse().Select(k => Key(k, true))]);

    /// <summary>Battery charge from 0 to 100, or null when there is no battery.</summary>
    public static (int Percent, bool PluggedIn)? Battery() =>
        GetSystemPowerStatus(out var s) && s.Percent <= 100 && (s.BatteryFlag & 128) == 0 ? (s.Percent, s.Line == 1) : null;

    public void BringNovaBack()
    {
        ShowWindow(novaWindow, Restore);
        SetForegroundWindow(novaWindow);
    }

    public static class Keys
    {
        public const ushort Enter = 0x0D, Control = 0x11, Alt = 0x12, Escape = 0x1B, Windows = 0x5B, A = 0x41, C = 0x43, D = 0x44, V = 0x56, Z = 0x5A;
        public const ushort Mute = 0xAD, VolumeDown = 0xAE, VolumeUp = 0xAF, Next = 0xB0, Previous = 0xB1, PlayPause = 0xB3;
    }

    private const int Restore = 9;
    private static bool Then(bool _) => true;

    private static Input Key(ushort key, bool up) => new() { Type = 1, Keyboard = new KeyInput { Key = key, Flags = (up ? 2u : 0) | (key is Keys.Windows or >= Keys.Mute ? 1u : 0) } };
    private static Input Unicode(char c, bool up) => c == '\n' ? Key(Keys.Enter, up) : new() { Type = 1, Keyboard = new KeyInput { Scan = c, Flags = 4u | (up ? 2u : 0) } };
    private static void SendInputs(Input[] inputs) => _ = SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<Input>());

    [StructLayout(LayoutKind.Explicit, Size = 40)]
    private struct Input
    {
        [FieldOffset(0)] public uint Type;
        [FieldOffset(8)] public MouseInput Mouse;
        [FieldOffset(8)] public KeyInput Keyboard;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MouseInput { public int X, Y, Data; public uint Flags, Time; public IntPtr Extra; }

    [StructLayout(LayoutKind.Sequential)]
    private struct KeyInput { public ushort Key, Scan; public uint Flags, Time; public IntPtr Extra; }

    [StructLayout(LayoutKind.Sequential)]
    private struct Area { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    private struct Place { public int X, Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct Power { public byte Line, BatteryFlag, Percent, Saver; public int Left, Full; }

    [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder name, int size);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, uint message, nint w, nint l);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out Area area);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out Place place);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
    [DllImport("kernel32.dll")] private static extern bool GetSystemPowerStatus(out Power power);
}
