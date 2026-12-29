using System.IO;
using Nova.Core;

namespace Nova.App;

/// <summary>Finds the apps on this computer: the Start menu, the Windows app list and a few that are always there.</summary>
public static class InstalledApps
{
    private static readonly string[] NotApps = ["uninstall", "readme", "read me", "help", "website", "documentation", "release notes", "license", "manual"];

    public static AppCatalog Load() => new(AlwaysThere().Concat(StartMenu()).Concat(WindowsAppList())
        .Where(a => !NotApps.Any(word => a.Name.Contains(word, StringComparison.OrdinalIgnoreCase))));

    private static IEnumerable<AppEntry> AlwaysThere()
    {
        var windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        var system = Environment.SystemDirectory;
        (string Name, string Path)[] programs =
        [
            ("Notepad", Path.Combine(system, "notepad.exe")), ("Calculator", Path.Combine(system, "calc.exe")),
            ("Paint", Path.Combine(system, "mspaint.exe")), ("File Explorer", Path.Combine(windows, "explorer.exe")),
            ("Task Manager", Path.Combine(system, "taskmgr.exe")), ("Control Panel", Path.Combine(system, "control.exe")),
        ];
        return programs.Where(p => File.Exists(p.Path)).Select(p => new AppEntry(p.Name, p.Path)).Append(new AppEntry("Settings", "ms-settings:"));
    }

    private static IEnumerable<AppEntry> StartMenu()
    {
        var options = new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true };
        return new[] { Environment.SpecialFolder.CommonPrograms, Environment.SpecialFolder.Programs }
            .Select(Environment.GetFolderPath).Where(Directory.Exists)
            .SelectMany(folder => Directory.EnumerateFiles(folder, "*.lnk", options))
            .Select(file => new AppEntry(Path.GetFileNameWithoutExtension(file), file));
    }

    /// <summary>Apps from the Microsoft Store have no shortcut file, so ask Windows for its own list.</summary>
    private static List<AppEntry> WindowsAppList()
    {
        var found = new List<AppEntry>();
        try
        {
            if (Type.GetTypeFromProgID("Shell.Application") is not { } type || Activator.CreateInstance(type) is not { } shell) return found;
            dynamic? folder = ((dynamic)shell).NameSpace("shell:AppsFolder");
            if (folder is null) return found;
            foreach (dynamic item in folder.Items()) found.Add(new AppEntry((string)item.Name, $@"shell:AppsFolder\{(string)item.Path}"));
        }
        catch (Exception)
        {
            // Older or locked-down computers may refuse. The Start menu list still works.
        }

        return found;
    }
}
