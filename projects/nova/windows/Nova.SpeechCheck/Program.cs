// Plays recordings through the same listener the app uses and counts how often it gets them right.
// Usage: Nova.SpeechCheck <models folder> <recordings folder> [-v]
// The recordings folder holds 16 kHz mono .wav files and list.tsv, with one line for each file:
//   file <tab> group <tab> what should be asked, or empty when Nova should stay asleep
using System.Diagnostics;
using Nova.Core;

if (args.Length < 2)
{
    Console.Error.WriteLine("Usage: Nova.SpeechCheck <models folder> <recordings folder> [-v]");
    return 2;
}

var models = new SpeechModels(args[0]);
bool verbose = args.Contains("-v");
using var spotter = new WakeWordSpotter(models);
using var transcriber = new Transcriber(models);
var results = new List<(string Group, bool Woke, bool Right, bool IsCommand)>();
var delays = new List<double>();

foreach (var line in File.ReadLines(Path.Combine(args[1], "list.tsv")))
{
    if (line.Split('\t') is not [var file, var group, var expected]) continue;
    bool woke = false;
    string heard = "";
    var listener = new Listener(spotter.Accept, sound =>
    {
        var clock = Stopwatch.StartNew();
        var words = transcriber.Transcribe(sound);
        delays.Add(clock.Elapsed.TotalMilliseconds);
        if (verbose) Console.WriteLine($"    {file} {sound.Length / (double)Audio.Rate:0.0}s “{words}”");
        return words;
    });
    listener.Woke += () => woke = true;
    listener.Heard += words => heard = words;

    float[] quiet = new float[Audio.Rate * 2];
    float[] sound = [.. quiet, .. ReadWave(Path.Combine(args[1], file)), .. quiet, .. new float[Audio.Rate * 5]];
    foreach (var piece in sound.Chunk(Audio.Rate / 10)) listener.Accept(piece);

    bool right = expected == "" ? !woke : heard != "" && CommandParser.Parse(expected) is { } wanted && Same(wanted, CommandParser.Parse(heard));
    results.Add((group, woke, right, expected != ""));
    if (verbose && !right) Console.WriteLine($"  {file} [{group}] wanted “{expected}”, {(woke ? $"heard “{heard}”" : "did not wake")}");
}

foreach (var g in results.GroupBy(r => r.Group))
{
    int n = g.Count();
    Console.WriteLine(g.First().IsCommand
        ? $"{g.Key}: woke {g.Count(r => r.Woke)}/{n}, did the right thing {g.Count(r => r.Right)}/{n}"
        : $"{g.Key}: woke by mistake {g.Count(r => r.Woke)}/{n}");
}

if (delays.Count > 0)
{
    delays.Sort();
    Console.WriteLine($"Turning speech into words: median {delays[delays.Count / 2]:0} ms, slowest {delays[^1]:0} ms ({delays.Count} recordings)");
}

return 0;

// Capital letters and full stops do not change what was asked.
static bool Same(Command a, Command? b) => b is not null && a.Id == b.Id && a.Time == b.Time && Letters(a.Text) == Letters(b.Text);
static string Letters(string s) => new([.. s.ToLowerInvariant().Where(char.IsLetterOrDigit)]);

static float[] ReadWave(string path)
{
    var bytes = File.ReadAllBytes(path);
    int at = 12;
    while (System.Text.Encoding.ASCII.GetString(bytes, at, 4) != "data") at += 8 + BitConverter.ToInt32(bytes, at + 4);
    int size = Math.Min(BitConverter.ToInt32(bytes, at + 4), bytes.Length - at - 8);
    return [.. Enumerable.Range(0, size / 2).Select(i => BitConverter.ToInt16(bytes, at + 8 + (i * 2)) / 32768f)];
}
