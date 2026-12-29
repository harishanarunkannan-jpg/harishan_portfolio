using System.Speech.Synthesis;

namespace Nova.App;

/// <summary>Speaks with the voice that comes with Windows. Stays silent if there is none.</summary>
public sealed class Speaker : IDisposable
{
    private readonly SpeechSynthesizer? _voice;

    public Speaker()
    {
        try
        {
            var voice = new SpeechSynthesizer { Rate = -1 };
            voice.SetOutputToDefaultAudioDevice();
            _voice = voice.GetInstalledVoices().Count > 0 ? voice : null;
        }
        catch (Exception)
        {
            // Speech is a bonus: every answer is also shown on screen.
            _voice = null;
        }
    }

    public void Say(string words)
    {
        Stop();
        _voice?.SpeakAsync(words);
    }

    public void Stop() => _voice?.SpeakAsyncCancelAll();

    public void Dispose() => _voice?.Dispose();
}
