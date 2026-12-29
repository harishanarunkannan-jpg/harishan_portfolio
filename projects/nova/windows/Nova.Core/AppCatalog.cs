namespace Nova.Core;

/// <param name="Name">The name shown on the Start menu.</param>
/// <param name="Target">What to start: a shortcut, a program or a shell address.</param>
public sealed record AppEntry(string Name, string Target);

/// <summary>Finds the app someone means, even when the name was not heard exactly.</summary>
public sealed class AppCatalog(IEnumerable<AppEntry> apps)
{
    private const double GoodEnough = 0.72;

    // Names people say that are not the names Windows uses, and ways the recogniser writes Notepad.
    private static readonly Dictionary<string, string[]> OtherNames = new(StringComparer.OrdinalIgnoreCase)
    {
        ["browser"] = ["Google Chrome", "Microsoft Edge", "Firefox"],
        ["internet"] = ["Google Chrome", "Microsoft Edge", "Firefox"],
        ["chrome"] = ["Google Chrome"],
        ["word"] = ["Word", "Microsoft Word", "WordPad"],
        ["files"] = ["File Explorer"],
        ["my files"] = ["File Explorer"],
        ["photos"] = ["Photos"],
        ["pictures"] = ["Photos"],
        ["no pad"] = ["Notepad"],
        ["no ped"] = ["Notepad"],
        ["note ped"] = ["Notepad"],
        ["new pad"] = ["Notepad"],
        ["up pad"] = ["Notepad"],
        ["notes"] = ["Notepad", "Sticky Notes"],
        ["control panel"] = ["Control Panel"],
        ["music"] = ["Spotify", "Media Player", "Windows Media Player"],
    };

    public IReadOnlyList<AppEntry> Apps { get; } =
        [.. apps.DistinctBy(a => a.Name, StringComparer.OrdinalIgnoreCase).OrderBy(a => a.Name, StringComparer.OrdinalIgnoreCase)];

    public AppEntry? Find(string spoken)
    {
        var wanted = Simplify(spoken);
        if (wanted.Length == 0) return null;
        if (Exact(wanted) is { } exact) return exact;
        if (OtherNames.TryGetValue(spoken.Trim(), out var names))
        {
            foreach (var name in names)
            {
                if (Exact(Simplify(name)) is { } known) return known;
            }
        }

        // "reader" should find "Adobe Acrobat Reader", and the shortest such name is the likeliest.
        var part = Apps.Where(a => $" {Words(a.Name)} ".Contains($" {Words(spoken)} ")).MinBy(a => a.Name.Length);
        if (part is not null) return part;

        var best = Apps.Select(a => (App: a, Score: Likeness(wanted, Simplify(a.Name)))).OrderByDescending(x => x.Score).FirstOrDefault();
        return best.Score >= GoodEnough ? best.App : null;
    }

    private AppEntry? Exact(string simple) => Apps.FirstOrDefault(a => Simplify(a.Name) == simple);

    private static string Words(string s) => string.Join(' ', new string([.. s.ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) ? c : ' ')]).Split(' ', StringSplitOptions.RemoveEmptyEntries));

    private static string Simplify(string s) => Words(s).Replace(" ", "");

    /// <summary>1 is identical and 0 is nothing alike, from the number of letters that differ.</summary>
    internal static double Likeness(string a, string b)
    {
        var row = Enumerable.Range(0, b.Length + 1).ToArray();
        for (int i = 1; i <= a.Length; i++)
        {
            int diagonal = row[0];
            row[0] = i;
            for (int j = 1; j <= b.Length; j++)
            {
                int change = diagonal + (a[i - 1] == b[j - 1] ? 0 : 1);
                diagonal = row[j];
                row[j] = Math.Min(change, Math.Min(row[j], row[j - 1]) + 1);
            }
        }

        return 1.0 - ((double)row[b.Length] / Math.Max(1, Math.Max(a.Length, b.Length)));
    }
}
