using SherpaOnnx;

namespace Nova.Core;

/// <summary>Where the two speech models are on disk. Both run on this computer, with no internet.</summary>
public sealed record SpeechModels(string Folder)
{
    private string Wake => Path.Combine(Folder, "sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01");
    private string Words => Path.Combine(Folder, "sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8");

    public string WakeFile(string name) => Path.Combine(Wake, name);
    public string WordsFile(string name) => Path.Combine(Words, name);
    public bool Installed => File.Exists(WakeFile("tokens.txt")) && File.Exists(WordsFile("tokens.txt"));
}

/// <summary>Listens all the time for "Hey Nova" and nothing else.</summary>
public sealed class WakeWordSpotter : IDisposable
{
    private readonly KeywordSpotter _spotter;
    private readonly OnlineStream _stream;

    public WakeWordSpotter(SpeechModels models)
    {
        var config = new KeywordSpotterConfig();
        config.FeatConfig.SampleRate = Audio.Rate;
        config.FeatConfig.FeatureDim = 80;
        config.ModelConfig.Transducer.Encoder = models.WakeFile("encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx");
        config.ModelConfig.Transducer.Decoder = models.WakeFile("decoder-epoch-12-avg-2-chunk-16-left-64.onnx");
        config.ModelConfig.Transducer.Joiner = models.WakeFile("joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx");
        config.ModelConfig.Tokens = models.WakeFile("tokens.txt");
        config.ModelConfig.Provider = "cpu";
        config.ModelConfig.NumThreads = 1;
        // "Hey Nova" and friends, split into the pieces the model knows. This is a file because
        // the library would lose the special characters if they were passed as text on Windows.
        // Each line also has a boost and a threshold. Together with the spellings the model tends to
        // hear, they were picked by testing on synthetic voices with Nova.SpeechCheck.
        config.MaxActivePaths = 8;
        config.KeywordsFile = Path.Combine(AppContext.BaseDirectory, "hey-nova.txt");
        _spotter = new KeywordSpotter(config);
        _stream = _spotter.CreateStream();
    }

    /// <summary>Takes the next piece of sound and says whether the wake word was just completed.</summary>
    public bool Accept(float[] samples)
    {
        _stream.AcceptWaveform(Audio.Rate, samples);
        bool heard = false;
        while (_spotter.IsReady(_stream))
        {
            _spotter.Decode(_stream);
            if (_spotter.GetResult(_stream).Keyword == "") continue;
            heard = true;
            _spotter.Reset(_stream);
        }

        return heard;
    }

    public void Dispose()
    {
        _stream.Dispose();
        _spotter.Dispose();
    }
}

/// <summary>Turns one recorded sentence into words.</summary>
public sealed class Transcriber : IDisposable
{
    private readonly OfflineRecognizer _recognizer;

    public Transcriber(SpeechModels models)
    {
        var config = new OfflineRecognizerConfig();
        config.FeatConfig.SampleRate = Audio.Rate;
        config.ModelConfig.Transducer.Encoder = models.WordsFile("encoder.int8.onnx");
        config.ModelConfig.Transducer.Decoder = models.WordsFile("decoder.int8.onnx");
        config.ModelConfig.Transducer.Joiner = models.WordsFile("joiner.int8.onnx");
        config.ModelConfig.ModelType = "nemo_transducer";
        config.ModelConfig.Tokens = models.WordsFile("tokens.txt");
        config.ModelConfig.Provider = "cpu";
        config.ModelConfig.NumThreads = Math.Clamp(Environment.ProcessorCount / 2, 1, 4);
        _recognizer = new OfflineRecognizer(config);
    }

    public string Transcribe(float[] samples)
    {
        if (samples.Length < Audio.Rate / 10) return "";
        using var stream = _recognizer.CreateStream();
        stream.AcceptWaveform(Audio.Rate, samples);
        _recognizer.Decode(stream);
        return stream.Result.Text.Trim();
    }

    public void Dispose() => _recognizer.Dispose();
}

public static class Audio
{
    public const int Rate = 16000;

    public static double Loudness(ReadOnlySpan<float> samples)
    {
        double sum = 0;
        foreach (var s in samples) sum += s * s;
        return samples.Length == 0 ? 0 : Math.Sqrt(sum / samples.Length);
    }
}
