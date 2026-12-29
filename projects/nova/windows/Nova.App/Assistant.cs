using Nova.Core;
using static Nova.App.Desktop;

namespace Nova.App;

/// <summary>What the window has to be able to do for a command.</summary>
public interface INovaWindow
{
    void ShowPage(string page);
    void HideNova();
    void StopListening();
    void Change(Action<Settings> change);
}

/// <summary>Carries out commands and returns what Nova should answer.</summary>
public sealed class Assistant(AppCatalog apps, Desktop desktop, ReminderList reminders, INovaWindow window, TimeProvider clock)
{
    private const string NoWindow = "Open an app first, then ask me again.";
    private string _last = "I have not said anything yet.";

    /// <summary>An empty answer means there is nothing to say.</summary>
    public async Task<string> Do(string spoken)
    {
        if (CommandParser.Parse(spoken) is not { } command) return Remember("I do not know that one. Say “what can I say” to see ideas.");
        if (command.Id == CommandId.Repeat) return _last;
        return Remember(await Run(command));
    }

    private string Remember(string answer) => answer == "" ? "" : _last = answer;

    private async Task<string> Run(Command c) => c.Id switch
    {
        CommandId.OpenApp => Open(c.Text),
        CommandId.ListApps => Page("apps", $"You have {apps.Apps.Count} apps. Here they are."),
        CommandId.CloseWindow => desktop.Close() ? "Closing it." : NoWindow,
        CommandId.MinimizeWindow => desktop.Minimize() ? "Out of the way." : NoWindow,
        CommandId.MaximizeWindow => desktop.Maximize() ? "Full size." : NoWindow,
        CommandId.NextWindow => Pressed("Switching.", Keys.Alt, Keys.Escape),
        CommandId.ShowDesktop => Pressed("Here is your desktop.", Keys.Windows, Keys.D),

        CommandId.PlayPause => Pressed("Okay.", Keys.PlayPause),
        CommandId.NextTrack => Pressed("Next one.", Keys.Next),
        CommandId.PreviousTrack => Pressed("Going back one.", Keys.Previous),
        // Each press is 2 percent, so five make a change people can hear.
        CommandId.VolumeUp => Louder(Keys.VolumeUp, "Louder."),
        CommandId.VolumeDown => Louder(Keys.VolumeDown, "Quieter."),
        CommandId.Mute => Pressed("Okay.", Keys.Mute),

        CommandId.SearchWeb => Browse($"https://www.google.com/search?q={Uri.EscapeDataString(c.Text)}", $"Searching for {c.Text}."),
        CommandId.SearchYouTube => Browse($"https://www.youtube.com/results?search_query={Uri.EscapeDataString(c.Text)}", $"Looking for {c.Text} on YouTube."),
        CommandId.OpenEmail => Browse("https://mail.google.com/", "Opening your email."),

        CommandId.TypeText => await desktop.Type(c.Text) ? $"Typed: {c.Text}" : NoWindow,
        CommandId.PressEnter => await desktop.Press(Keys.Enter) ? "Done." : NoWindow,
        CommandId.Undo => await desktop.Press(Keys.Control, Keys.Z) ? "Undone." : NoWindow,
        CommandId.SelectAll => await desktop.Press(Keys.Control, Keys.A) ? "Selected." : NoWindow,
        CommandId.Copy => await desktop.Press(Keys.Control, Keys.C) ? "Copied." : NoWindow,
        CommandId.Paste => await desktop.Press(Keys.Control, Keys.V) ? "Pasted." : NoWindow,
        CommandId.ScrollDown => await desktop.Scroll(-5) ? "Scrolling down." : NoWindow,
        CommandId.ScrollUp => await desktop.Scroll(5) ? "Scrolling up." : NoWindow,

        CommandId.TellTime => $"It is {clock.GetLocalNow():h:mm tt}.",
        CommandId.TellDate => $"It is {clock.GetLocalNow():dddd, MMMM d}.",
        CommandId.TellBattery => Battery() is { } b ? $"{b.Percent} percent{(b.PluggedIn ? ", and plugged in" : "")}." : "This computer has no battery.",

        CommandId.SetTimer or CommandId.SetReminder => reminders.Add(c.Text, c.Time),
        CommandId.ListTimers => reminders.Describe(),
        CommandId.CancelTimers => reminders.Cancel(),

        CommandId.Help => Page("commands", "Here is everything you can say."),
        CommandId.StopTalking => "",
        CommandId.StopListening => Did(window.StopListening, "I stopped listening. Press the big button when you need me."),
        CommandId.HideNova => Did(window.HideNova, "I will be on the taskbar."),
        CommandId.ShowNova => Did(desktop.BringNovaBack, "Here I am."),
        CommandId.HoverOn => Set(s => s.HoverClick = true, "Rest the pointer on a button to press it."),
        CommandId.HoverOff => Set(s => s.HoverClick = false, "Hover click is off."),
        CommandId.ContrastOn => Set(s => s.HighContrast = true, "High contrast is on."),
        CommandId.ContrastOff => Set(s => s.HighContrast = false, "High contrast is off."),
        _ => throw new ArgumentOutOfRangeException(nameof(c), c.Id, "This command has no action."),
    };

    private string Open(string name)
    {
        if (apps.Find(name) is not { } app) return $"I could not find an app called {name}. Say “what apps do I have” to see them.";
        return Start(app.Target) ? $"Opening {app.Name}." : $"{app.Name} would not open.";
    }

    private static string Browse(string address, string answer) => Start(address) ? answer : "I could not open your web browser.";

    private static string Pressed(string answer, params ushort[] keys) => Did(() => Send(keys), answer);

    private static string Louder(ushort key, string answer) => Did(() => { for (int i = 0; i < 5; i++) Send(key); }, answer);

    private string Page(string page, string answer) => Did(() => { desktop.BringNovaBack(); window.ShowPage(page); }, answer);

    private string Set(Action<Settings> change, string answer) => Did(() => window.Change(change), answer);

    private static string Did(Action action, string answer)
    {
        action();
        return answer;
    }
}
