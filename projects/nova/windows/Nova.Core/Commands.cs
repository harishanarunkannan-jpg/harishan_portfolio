using System.Text.RegularExpressions;

namespace Nova.Core;

public enum CommandId
{
    OpenApp, ListApps, CloseWindow, MinimizeWindow, MaximizeWindow, NextWindow, ShowDesktop,
    PlayPause, NextTrack, PreviousTrack, VolumeUp, VolumeDown, Mute,
    SearchWeb, SearchYouTube, OpenEmail,
    TypeText, PressEnter, Undo, Copy, Paste, SelectAll, ScrollUp, ScrollDown,
    TellTime, TellDate, TellBattery,
    SetTimer, SetReminder, ListTimers, CancelTimers,
    Help, Repeat, StopTalking, StopListening, HideNova, ShowNova, HoverOn, HoverOff, ContrastOn, ContrastOff,
}

/// <param name="Text">An app name, search words or words to type.</param>
/// <param name="Time">How long a timer or reminder runs.</param>
public sealed record Command(CommandId Id, string Text = "", TimeSpan Time = default);

/// <param name="Say">An example shown in the command list.</param>
public sealed record CommandInfo(CommandId Id, string Group, string Say);

/// <summary>Turns a sentence into a command. It never touches Windows, so it can be tested anywhere.</summary>
public static partial class CommandParser
{
    private sealed record Rule(CommandId Id, string Group, string Say, string Pattern, Func<Match, Command?>? Build = null, bool Dictated = false)
    {
        public Regex Regex { get; } = new($"^(?:{Pattern})$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }

    private const string Duration = @"(?<n>[a-z0-9 -]+?) (?<unit>second|minute|hour)s?(?<half> and a half)?";

    // The first rule that matches wins, so exact phrases come before open-ended ones.
    private static readonly Rule[] Rules =
    [
        new(CommandId.SetTimer, "Timers", "set a timer for ten minutes", $"(?:set|start)(?: a| an)? timer (?:for|of) {Duration}|(?:set|start) an? {Duration} timer", m => Timed(CommandId.SetTimer, m)),
        new(CommandId.SetReminder, "Timers", "remind me to take my pills in one hour", $"remind me to (?<what>.+) in {Duration}", m => Timed(CommandId.SetReminder, m)),
        new(CommandId.SetReminder, "", "", $"remind me in {Duration} to (?<what>.+)", m => Timed(CommandId.SetReminder, m)),
        new(CommandId.ListTimers, "Timers", "how long is left", "how (?:long|much time) is left(?: on (?:the|my) timer)?|what timers (?:are on|do i have)|(?:list|show)(?: my| the)? (?:timers|reminders)"),
        new(CommandId.CancelTimers, "Timers", "cancel the timer", "(?:cancel|stop|clear)(?: the| my| all| all my)? (?:timers?|reminders?|alarm)"),

        new(CommandId.PlayPause, "Music and sound", "pause the music", "(?:play|pause|resume|stop)(?: the| my| some)?(?: music| song| video)|play|pause|resume"),
        new(CommandId.NextTrack, "Music and sound", "next song", "(?:next|skip)(?: this| the)? (?:song|track|one)|skip"),
        new(CommandId.PreviousTrack, "Music and sound", "previous song", "(?:previous|last) (?:song|track)|play that again"),
        new(CommandId.VolumeUp, "Music and sound", "turn the volume up", "(?:turn )?(?:it |(?:the )?(?:volume|sound) )?up|turn up the (?:volume|sound)|louder|(?:make it )louder"),
        new(CommandId.VolumeDown, "Music and sound", "turn the volume down", "(?:turn )?(?:it |(?:the )?(?:volume|sound) )?down|turn down the (?:volume|sound)|quieter|(?:make it )quieter"),
        new(CommandId.Mute, "Music and sound", "mute the sound", "(?:un)?mute(?: the)?(?: sound| volume| computer)?"),

        new(CommandId.OpenEmail, "Web", "open my email", "(?:open|check|show)(?: me)?(?: my| the)? e-?mails?"),
        new(CommandId.SearchYouTube, "Web", "search YouTube for piano music", "search you ?tube for (?<t>.+)|(?:find|play|look for) (?<t>.+) on you ?tube", m => new(CommandId.SearchYouTube, m.Groups["t"].Value)),
        new(CommandId.SearchWeb, "Web", "search the web for soup recipes", "(?:search|google|look up)(?: the (?:web|internet))?(?: for)? (?<t>.+)", m => new(CommandId.SearchWeb, m.Groups["t"].Value)),

        new(CommandId.TypeText, "Typing", "type good morning", "(?:type|write down|dictate) (?<t>.+)", m => new(CommandId.TypeText, SpokenPunctuation(m.Groups["t"].Value)), Dictated: true),
        new(CommandId.PressEnter, "Typing", "press enter", "(?:press |hit )?(?:enter|return)|new line"),
        new(CommandId.Undo, "Typing", "undo that", "undo(?: that| it)?|scratch that"),
        new(CommandId.SelectAll, "Typing", "select everything", "select (?:all|everything)"),
        new(CommandId.Copy, "Typing", "copy that", "copy(?: that| this| it)?"),
        new(CommandId.Paste, "Typing", "paste it here", "paste(?: that| this| it)?(?: here)?"),

        new(CommandId.ScrollDown, "Windows", "scroll down", "(?:scroll|page) down"),
        new(CommandId.ScrollUp, "Windows", "scroll up", "(?:scroll|page) up"),
        new(CommandId.CloseWindow, "Windows", "close the window", "close(?: this| the| that)?(?: window| app| program)|close(?: it| this| that)"),
        new(CommandId.MinimizeWindow, "Windows", "minimize the window", "minimi[sz]e(?: this| the| that)?(?: window| app)?"),
        new(CommandId.MaximizeWindow, "Windows", "make the window bigger", "maximi[sz]e(?: this| the| that)?(?: window| app)?|make (?:it|the window|this) (?:bigger|full screen)|full screen"),
        new(CommandId.NextWindow, "Windows", "switch window", "(?:switch|next|change|other)(?: the)? (?:window|app)s?"),
        new(CommandId.ShowDesktop, "Windows", "show the desktop", "(?:show|go to)(?: me)?(?: the| my)? desktop|hide everything"),

        new(CommandId.TellTime, "Asking", "what time is it", "what(?: time is it|'?s the time| is the time)(?: now)?|tell me the time"),
        new(CommandId.TellDate, "Asking", "what day is it", "what(?: day is it|'?s the date| is the date|'?s today's date| is today's date| day is today)(?: today)?"),
        new(CommandId.TellBattery, "Asking", "how much battery is left", "how(?: much|'?s the| is the)(?: my)? battery(?: is left| do i have| left)?|battery"),

        new(CommandId.ListApps, "Apps", "what apps do I have", "what (?:apps|programs) (?:do i have|can i open|are there)|(?:show|list)(?: me)?(?: my| the| all)? (?:apps|programs)"),
        new(CommandId.HideNova, "Nova", "hide Nova", "(?:hide|minimi[sz]e|close) nova|go away"),
        new(CommandId.ShowNova, "Nova", "show Nova", "(?:show|open)(?: me)? nova|come back"),
        new(CommandId.Help, "Nova", "what can I say", "help(?: me)?|what can (?:i|you) (?:say|do)|(?:show|list)(?: me)?(?: the)? commands"),
        new(CommandId.Repeat, "Nova", "say that again", "say (?:that|it) again|repeat(?: that)?|what did you say"),
        new(CommandId.StopTalking, "Nova", "stop talking", "stop(?: talking| reading)?|(?:be )?quiet|never ?mind|cancel"),
        new(CommandId.StopListening, "Nova", "stop listening", "stop listening|turn off the microphone|go to sleep"),
        new(CommandId.HoverOn, "Nova", "turn on hover click", "(?:turn on|enable) hover(?:ing)?(?: click(?:ing)?)?"),
        new(CommandId.HoverOff, "Nova", "turn off hover click", "(?:turn off|disable) hover(?:ing)?(?: click(?:ing)?)?"),
        new(CommandId.ContrastOn, "Nova", "turn on high contrast", "(?:turn on|enable) high contrast"),
        new(CommandId.ContrastOff, "Nova", "turn off high contrast", "(?:turn off|disable) high contrast"),

        new(CommandId.OpenApp, "Apps", "open calculator", "(?:open|launch|start|run|bring up)(?: up)?(?: the| my)? (?<t>.+?)(?: app| program| application)?", m => new(CommandId.OpenApp, m.Groups["t"].Value)),
    ];

    /// <summary>One example for each thing Nova can do.</summary>
    public static IReadOnlyList<CommandInfo> All { get; } =
        [.. Rules.Where(r => r.Say != "").Select(r => new CommandInfo(r.Id, r.Group, r.Say))];

    /// <summary>Returns null when the sentence is not something Nova can do.</summary>
    public static Command? Parse(string spoken)
    {
        var dictated = PoliteStart().Replace(WakeWord.Remove(spoken), "");
        dictated = FixFirstWord(dictated);
        var sentence = PoliteEnd().Replace(dictated.TrimEnd('.', ',', '!', '?', ' '), "");
        if (sentence.Length == 0) return null;
        foreach (var rule in Rules)
        {
            var match = rule.Regex.Match(rule.Dictated ? dictated : sentence);
            if (!match.Success) continue;
            var command = rule.Build is null ? new Command(rule.Id) : rule.Build(match);
            if (command is not null) return command;
        }

        return null;
    }

    // Run together with "Hey Nova", the first word often comes back in the past tense or as a near miss.
    private static readonly Dictionary<string, string> Slips = new(StringComparer.OrdinalIgnoreCase)
    {
        ["opened"] = "open", ["closed"] = "close", ["turned"] = "turn", ["paused"] = "pause", ["muted"] = "mute", ["played"] = "play",
        ["minimized"] = "minimize", ["maximized"] = "maximize", ["searched"] = "search", ["scrolled"] = "scroll", ["switched"] = "switch",
        ["typed"] = "type", ["tight"] = "type", ["said"] = "set", ["reminded"] = "remind", ["showed"] = "show", ["pressed"] = "press",
    };

    private static string FixFirstWord(string sentence)
    {
        int end = sentence.IndexOfAny([' ', ',', '.']);
        return end > 0 && Slips.TryGetValue(sentence[..end], out var word) ? $"{word} {sentence[end..].TrimStart(' ', ',', '.')}" : sentence;
    }

    private static Command? Timed(CommandId id, Match m)
    {
        var words = m.Groups["n"].Value.Trim();
        bool half = m.Groups["half"].Success;
        double amount;
        if (words is "half a" or "half an") amount = 0.5;
        else if (SpokenNumber.Parse(words) is { } n) amount = n + (half ? 0.5 : 0);
        else return null;

        var time = m.Groups["unit"].Value.ToLowerInvariant() switch
        {
            "second" => TimeSpan.FromSeconds(amount),
            "minute" => TimeSpan.FromMinutes(amount),
            _ => TimeSpan.FromHours(amount),
        };
        return time > TimeSpan.Zero && time <= TimeSpan.FromHours(24) ? new Command(id, m.Groups["what"].Value, time) : null;
    }

    private static string SpokenPunctuation(string text)
    {
        foreach (var (word, mark) in new[] { ("question mark", "?"), ("exclamation mark", "!"), ("exclamation point", "!"), ("comma", ","), ("full stop", "."), ("period", ".") })
        {
            // The recogniser may already have added commas around the spoken word.
            text = Regex.Replace(text, $@"[\s,]*\b{word}\b[,.]?", mark, RegexOptions.IgnoreCase);
        }

        return text;
    }

    [GeneratedRegex(@"^(?:(?:please|can you|could you|would you|will you|i want to|i'd like to|i would like to|um|uh|so|now)[, ]+)+", RegexOptions.IgnoreCase)]
    private static partial Regex PoliteStart();

    [GeneratedRegex(@"[, ]+(?:please|thank you|thanks|for me)$", RegexOptions.IgnoreCase)]
    private static partial Regex PoliteEnd();
}

/// <summary>Finds and removes "Hey Nova" at the start of a sentence.</summary>
public static partial class WakeWord
{
    // The last few are ways the recogniser has written "Hey Nova" in tests.
    [GeneratedRegex(@"^\W*(?:(?:hey|hi|hello|ok|okay|a|he)\W+)?(?:nova|novo|no va|novah|nover|hanova|hinova|heinova)\b\W*", RegexOptions.IgnoreCase)]
    private static partial Regex Start();

    // With a greeting in front it is safe to look further in, past talk that came before.
    [GeneratedRegex(@"^.*\b(?:hey|hi|hello|ok|okay)\W+(?:nova|novo|no va|novah|nover)\b\W*", RegexOptions.IgnoreCase)]
    private static partial Regex Greeting();

    /// <summary>
    /// Finds the request in a recording that is known to contain the wake word. "Hey Nova" is often
    /// written down wrongly ("He know the open calculator"), so when it is not there, look for a
    /// request a few words in. Returns nothing when only the wake word was said.
    /// </summary>
    public static string After(string spoken)
    {
        spoken = string.Join(' ', spoken.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (Greeting().IsMatch(spoken)) return Greeting().Replace(spoken, "", 1);
        if (Start().IsMatch(spoken)) return Remove(spoken);
        var words = spoken.Split(' ');
        for (int skip = 0; skip < Math.Min(6, words.Length); skip++)
        {
            var rest = string.Join(' ', words[skip..]);
            if (CommandParser.Parse(rest) is not null) return rest;
        }

        return words.Length <= 3 ? "" : spoken;
    }

    public static string Remove(string spoken) => Start().Replace(string.Join(' ', spoken.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)), "", 1);
}
