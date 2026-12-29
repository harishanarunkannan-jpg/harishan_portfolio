namespace Nova.Core;

public sealed record Reminder(string What, DateTimeOffset Due);

/// <summary>Keeps timers and reminders. The clock is passed in so tests do not have to wait.</summary>
public sealed class ReminderList(TimeProvider clock)
{
    private readonly List<Reminder> _items = [];

    public IReadOnlyList<Reminder> Items => _items;

    public string Add(string what, TimeSpan time)
    {
        _items.Add(new Reminder(what, clock.GetUtcNow() + time));
        _items.Sort((a, b) => a.Due.CompareTo(b.Due));
        return what == "" ? $"Timer set for {Say(time)}." : $"I will remind you to {what} in {Say(time)}.";
    }

    /// <summary>Removes and returns everything that is due.</summary>
    public IReadOnlyList<Reminder> TakeDue()
    {
        var now = clock.GetUtcNow();
        var due = _items.Where(i => i.Due <= now).ToList();
        _items.RemoveAll(due.Contains);
        return due;
    }

    public string Cancel()
    {
        int count = _items.Count;
        _items.Clear();
        return count switch { 0 => "There is nothing to cancel.", 1 => "Cancelled.", _ => $"Cancelled all {count}." };
    }

    public string Describe() => _items.Count == 0
        ? "There are no timers on."
        : string.Join(" ", _items.Select(i => $"{Say(i.Due - clock.GetUtcNow())} until {(i.What == "" ? "your timer" : "I remind you to " + i.What)}."));

    /// <summary>"1 hour and 5 minutes", the way a person would say it.</summary>
    public static string Say(TimeSpan time)
    {
        var total = (int)Math.Ceiling(Math.Max(0, time.TotalSeconds));
        var parts = new[] { (total / 3600, "hour"), (total / 60 % 60, "minute"), (total % 60, "second") }
            .Where(p => p.Item1 > 0).Take(2).Select(p => $"{p.Item1} {p.Item2}{(p.Item1 == 1 ? "" : "s")}").ToArray();
        return parts.Length == 0 ? "no time" : string.Join(" and ", parts);
    }
}
