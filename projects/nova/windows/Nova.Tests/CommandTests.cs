using Nova.Core;

namespace Nova.Tests;

public class CommandTests
{
    public static TheoryData<CommandId, string> Examples
    {
        get
        {
            var data = new TheoryData<CommandId, string>();
            foreach (var c in CommandParser.All) data.Add(c.Id, c.Say);
            return data;
        }
    }

    [Theory, MemberData(nameof(Examples))]
    public void Every_example_in_the_list_works(CommandId id, string say) => Assert.Equal(id, CommandParser.Parse(say)?.Id);

    [Fact]
    public void Every_command_has_an_example() =>
        Assert.Empty(Enum.GetValues<CommandId>().Except(CommandParser.All.Select(c => c.Id)));

    [Theory]
    [InlineData("Hey Nova, open the calculator please.", CommandId.OpenApp, "calculator")]
    [InlineData("Could you please launch Google Chrome?", CommandId.OpenApp, "Google Chrome")]
    [InlineData("start the Solitaire app", CommandId.OpenApp, "Solitaire")]
    [InlineData("Turn it up.", CommandId.VolumeUp, "")]
    [InlineData("volume down", CommandId.VolumeDown, "")]
    [InlineData("unmute", CommandId.Mute, "")]
    [InlineData("stop the music", CommandId.PlayPause, "")]
    [InlineData("stop", CommandId.StopTalking, "")]
    [InlineData("What's the time?", CommandId.TellTime, "")]
    [InlineData("play Vera Lynn on YouTube", CommandId.SearchYouTube, "Vera Lynn")]
    [InlineData("search for bus times", CommandId.SearchWeb, "bus times")]
    [InlineData("close nova", CommandId.HideNova, "")]
    [InlineData("close this window", CommandId.CloseWindow, "")]
    [InlineData("minimise", CommandId.MinimizeWindow, "")]
    [InlineData("Type Dear Mary, comma, thank you", CommandId.TypeText, "Dear Mary, thank you")]
    [InlineData("type How are you question mark", CommandId.TypeText, "How are you?")]
    public void Ordinary_ways_of_asking(string spoken, CommandId id, string text)
    {
        var command = CommandParser.Parse(spoken);
        Assert.Equal((id, text), (command?.Id, command?.Text));
    }

    [Theory]
    [InlineData("set a timer for ten minutes", 600, "")]
    [InlineData("set a five minute timer", 300, "")]
    [InlineData("start a timer for one hour and a half", 5400, "")]
    [InlineData("set a timer for half an hour", 1800, "")]
    [InlineData("set a timer for 45 seconds", 45, "")]
    [InlineData("remind me to call Ana in twenty five minutes", 1500, "call Ana")]
    [InlineData("remind me in an hour to turn off the oven", 3600, "turn off the oven")]
    public void Timers(string spoken, int seconds, string what)
    {
        var command = CommandParser.Parse(spoken);
        Assert.Equal((TimeSpan.FromSeconds(seconds), what), (command?.Time, command?.Text));
    }

    [Theory]
    [InlineData("")]
    [InlineData("Hey Nova")]
    [InlineData("I had a lovely lunch")]
    [InlineData("set a timer for banana minutes")]
    [InlineData("set a timer for zero minutes")]
    [InlineData("set a timer for forty hours")]
    public void Other_talk_is_not_a_command(string spoken) => Assert.Null(CommandParser.Parse(spoken));

    // Real output from the recogniser when "Hey Nova" and the request run together.
    [Theory]
    [InlineData("He know a open calculator.", "open calculator.")]
    [InlineData("Hey, Noah, turn the volume down.", "turn the volume down.")]
    [InlineData("Hein over, open note pad.", "open note pad.")]
    [InlineData("Hinova, what time is it?", "what time is it?")]
    [InlineData("It is raining. Okay Nova, scroll down", "scroll down")]
    [InlineData("He never closed the window.", "closed the window.")]
    [InlineData("Hang over", "")]
    [InlineData("Hey, Nova.", "")]
    [InlineData("Hey Nova, I had a lovely lunch", "I had a lovely lunch")]
    public void Finds_the_request_after_a_garbled_wake_word(string spoken, string request) => Assert.Equal(request, WakeWord.After(spoken));

    [Theory]
    [InlineData("said a timer for ten minutes", CommandId.SetTimer), InlineData("closed the window.", CommandId.CloseWindow)]
    [InlineData("Tight. Good morning everyone.", CommandId.TypeText), InlineData("scrolled down", CommandId.ScrollDown)]
    public void Near_misses_in_the_first_word(string spoken, CommandId id) => Assert.Equal(id, CommandParser.Parse(spoken)?.Id);

    [Theory]
    [InlineData("zero", 0), InlineData("nineteen", 19), InlineData("forty-two", 42), InlineData("one hundred and five", 105)]
    [InlineData("two hundred", 200), InlineData("a hundred", null), InlineData("five twenty", null), InlineData("ten hundred", null), InlineData("banana", null), InlineData("", null)]
    public void Numbers(string spoken, int? expected) => Assert.Equal(expected, SpokenNumber.Parse(spoken));
}

public class AppCatalogTests
{
    private readonly AppCatalog _apps = new(
    [
        new("Google Chrome", "c"), new("Notepad", "n"), new("Calculator", "k"), new("WordPad", "w"), new("Adobe Acrobat Reader", "a"),
        new("File Explorer", "f"), new("Spotify", "s"), new("notepad", "duplicate"), new("Solitaire & Casual Games", "g"),
    ]);

    [Theory]
    [InlineData("notepad", "Notepad"), InlineData("note pad", "Notepad"), InlineData("calculater", "Calculator")]
    [InlineData("chrome", "Google Chrome"), InlineData("the browser", null), InlineData("browser", "Google Chrome")]
    [InlineData("reader", "Adobe Acrobat Reader"), InlineData("spotted fly", null), InlineData("spot if I", "Spotify")]
    [InlineData("my files", "File Explorer"), InlineData("solitaire", "Solitaire & Casual Games"), InlineData("photoshop", null), InlineData("", null)]
    public void Finds_the_right_app_or_none(string spoken, string? expected) => Assert.Equal(expected, _apps.Find(spoken)?.Name);

    [Fact]
    public void Lists_each_app_once_in_order() => Assert.Equal(8, _apps.Apps.Count);
}

public class ReminderTests
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now = new(2026, 12, 29, 9, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public void Come_due_in_order_and_only_once()
    {
        var clock = new Clock();
        var list = new ReminderList(clock);
        Assert.Equal("I will remind you to call Ana in 1 hour.", list.Add("call Ana", TimeSpan.FromHours(1)));
        Assert.Equal("Timer set for 1 minute and 30 seconds.", list.Add("", TimeSpan.FromSeconds(90)));
        Assert.Empty(list.TakeDue());
        clock.Now += TimeSpan.FromSeconds(90);
        Assert.Equal("", Assert.Single(list.TakeDue()).What);
        Assert.Empty(list.TakeDue());
        Assert.Equal("58 minutes and 30 seconds until I remind you to call Ana.", list.Describe());
        Assert.Equal("Cancelled.", list.Cancel());
        Assert.Equal("There are no timers on.", list.Describe());
    }
}

public class ListenerTests
{
    private static float[] Piece(float level) => [.. Enumerable.Repeat(level, Audio.Rate / 10)];

    private readonly List<string> _log = [];
    private bool _wake;
    private string _words = "";

    private Listener Make()
    {
        var listener = new Listener(_ => _wake && !(_wake = false), sound => { _log.Add($"recorded {sound.Length / (double)Audio.Rate:0.0}s"); return _words; });
        listener.Woke += () => _log.Add("woke");
        listener.Heard += w => _log.Add(w);
        listener.GaveUp += () => _log.Add("gave up");
        return listener;
    }

    private static void Feed(Listener l, float level, double seconds)
    {
        for (int i = 0; i < seconds * 10; i++) l.Accept(Piece(level));
    }

    [Fact]
    public void Nothing_is_transcribed_without_the_wake_word()
    {
        var l = Make();
        Feed(l, 0.2f, 30);
        Assert.Empty(_log);
    }

    [Fact]
    public void A_sentence_ends_at_the_pause_and_loses_the_wake_word()
    {
        var l = Make();
        Feed(l, 0.001f, 3);
        _wake = true;
        _words = "Hey Nova, open notepad.";
        Feed(l, 0.2f, 1.5);
        Feed(l, 0.001f, 2);
        Assert.Equal(["woke", "recorded 4.5s", "open notepad."], _log);
        Assert.Equal(ListenerState.WaitingForWakeWord, l.State);
    }

    [Fact]
    public void Gives_up_when_nothing_follows()
    {
        var l = Make();
        l.Wake();
        Feed(l, 0.001f, 7);
        Assert.Equal(["woke", "gave up"], _log);
    }

    [Fact]
    public void A_pause_after_the_wake_word_is_allowed()
    {
        var l = Make();
        l.Wake();
        _words = "Hey Nova.";
        Feed(l, 0.2f, 0.8);
        Feed(l, 0.001f, 1.5);
        Assert.Equal(ListenerState.HearingCommand, l.State);
        _words = "Hey Nova. What time is it?";
        Feed(l, 0.2f, 1);
        Feed(l, 0.001f, 1.5);
        Assert.Equal("What time is it?", _log[^1]);
    }

    [Fact]
    public void A_request_that_ended_before_the_wake_word_was_noticed_still_counts()
    {
        var l = Make();
        Feed(l, 0.2f, 1.5);
        _wake = true;
        _words = "The kettle is on. Hey Nova, open notepad.";
        Feed(l, 0.001f, 2);
        Assert.Equal("open notepad.", _log[^1]);
    }
}
