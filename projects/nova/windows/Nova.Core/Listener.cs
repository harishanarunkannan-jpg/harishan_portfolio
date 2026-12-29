namespace Nova.Core;

public enum ListenerState { WaitingForWakeWord, HearingCommand }

/// <summary>
/// Takes sound from a microphone (or a file) in small pieces and works out what was asked:
/// wait for "Hey Nova", record until the person pauses, then turn the recording into words.
/// Sound is held in memory only and dropped once it has been used.
/// </summary>
public sealed class Listener(Func<float[], bool> isWakeWord, Func<float[], string> transcribe)
{
    // Kept from before the wake word fired, so "Hey Nova open notepad" in one breath loses nothing.
    private static readonly int Before = (int)(Audio.Rate * 2.0);
    private static readonly TimeSpan PauseThatEnds = TimeSpan.FromSeconds(1.1);
    private static readonly TimeSpan TimeToStart = TimeSpan.FromSeconds(6);
    private static readonly TimeSpan Longest = TimeSpan.FromSeconds(15);

    private readonly List<float> _sound = [];
    private double _background = 0.003;
    private TimeSpan _listening;
    private TimeSpan _quiet;
    private bool _spoke;
    private bool _byVoice;

    public ListenerState State { get; private set; }

    /// <summary>The wake word was heard, or the talk button was pressed.</summary>
    public event Action? Woke;

    /// <summary>A sentence is ready, with "Hey Nova" removed.</summary>
    public event Action<string>? Heard;

    /// <summary>Nothing was said after the wake word.</summary>
    public event Action? GaveUp;

    /// <summary>Start hearing a command now, without the wake word.</summary>
    public void Wake()
    {
        _sound.Clear();
        StartCommand(byVoice: false);
    }

    public void Cancel()
    {
        State = ListenerState.WaitingForWakeWord;
        _sound.Clear();
    }

    public void Accept(float[] piece)
    {
        double loud = Audio.Loudness(piece);
        _sound.AddRange(piece);

        if (State == ListenerState.WaitingForWakeWord)
        {
            // Follow the sound of the room: quickly when it gets quieter, slowly when louder.
            _background += (loud - _background) * (loud < _background ? 0.3 : 0.01);
            if (_sound.Count > Before) _sound.RemoveRange(0, _sound.Count - Before);
            // The wake word is noticed a little late, so a short request may already be finished.
            if (isWakeWord(piece)) StartCommand(byVoice: true);
            return;
        }

        var length = TimeSpan.FromSeconds((double)piece.Length / Audio.Rate);
        _listening += length;
        if (loud > Math.Max(0.006, _background * 2.5))
        {
            _quiet = TimeSpan.Zero;
            _spoke = true;
        }
        else
        {
            _quiet += length;
        }

        if (_spoke && _quiet >= PauseThatEnds || _listening >= Longest) Finish();
        else if (!_spoke && _listening >= TimeToStart) Stop();
    }

    private void StartCommand(bool byVoice)
    {
        State = ListenerState.HearingCommand;
        _listening = _quiet = TimeSpan.Zero;
        _spoke = _byVoice = byVoice;
        Woke?.Invoke();
    }

    private void Finish()
    {
        var words = transcribe([.. _sound]);
        words = _byVoice ? WakeWord.After(words) : WakeWord.Remove(words);
        if (words.Length == 0 && _listening < TimeToStart)
        {
            // Only the wake word so far. Keep waiting for the request.
            _spoke = false;
            _quiet = TimeSpan.Zero;
            return;
        }

        Cancel();
        if (words.Length == 0) GaveUp?.Invoke();
        else Heard?.Invoke(words);
    }

    private void Stop()
    {
        Cancel();
        GaveUp?.Invoke();
    }
}
