using System.Collections.Concurrent;
using System.IO;
using NAudio.Wave;
using Nova.Core;

namespace Nova.App;

/// <summary>Joins the microphone to the listener. Recognition runs on its own thread so the window never freezes.</summary>
public sealed class VoiceInput : IDisposable
{
    private readonly BlockingCollection<Action> _work = new(boundedCapacity: 200);
    private readonly WakeWordSpotter _spotter;
    private readonly Transcriber _transcriber;
    private WaveInEvent? _microphone;

    private VoiceInput(SpeechModels models)
    {
        _spotter = new WakeWordSpotter(models);
        _transcriber = new Transcriber(models);
        Listener = new Listener(_spotter.Accept, _transcriber.Transcribe);
        new Thread(Work) { IsBackground = true, Name = "Nova listening" }.Start();
    }

    /// <summary>Its events are raised on the listening thread.</summary>
    public Listener Listener { get; }
    public bool IsOn => _microphone is not null;

    /// <summary>The microphone stopped by itself, for example because it was unplugged.</summary>
    public event Action? Lost;

    /// <summary>Loading takes a second or two, so call this away from the window's thread.</summary>
    public static VoiceInput? TryLoad()
    {
        var folders = new[]
        {
            Path.Combine(AppContext.BaseDirectory, "models"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Nova", "models"),
        };
        var models = folders.Select(f => new SpeechModels(f)).FirstOrDefault(m => m.Installed);
        return models is null ? null : new VoiceInput(models);
    }

    /// <summary>Returns false when there is no microphone or Windows will not share it.</summary>
    public bool TurnOn()
    {
        if (IsOn) return true;
        if (WaveInEvent.DeviceCount == 0) return false;
        var microphone = new WaveInEvent { WaveFormat = new WaveFormat(Audio.Rate, 16, 1), BufferMilliseconds = 100 };
        microphone.DataAvailable += (_, e) =>
        {
            var samples = new float[e.BytesRecorded / 2];
            for (int i = 0; i < samples.Length; i++) samples[i] = BitConverter.ToInt16(e.Buffer, i * 2) / 32768f;
            // If recognition ever falls 20 seconds behind, dropping sound beats using more memory.
            _work.TryAdd(() => Listener.Accept(samples));
        };
        microphone.RecordingStopped += (_, _) =>
        {
            if (_microphone != microphone) return;
            _microphone = null;
            Lost?.Invoke();
        };
        try
        {
            microphone.StartRecording();
        }
        catch (NAudio.MmException)
        {
            microphone.Dispose();
            return false;
        }

        _microphone = microphone;
        return true;
    }

    public void TurnOff()
    {
        var microphone = _microphone;
        _microphone = null;
        microphone?.Dispose();
        _work.TryAdd(Listener.Cancel);
    }

    /// <summary>Hear a command now, without the wake word.</summary>
    public void HearNow() => _work.TryAdd(Listener.Wake);

    private void Work()
    {
        foreach (var job in _work.GetConsumingEnumerable()) job();
    }

    public void Dispose()
    {
        TurnOff();
        _work.CompleteAdding();
    }
}
