using System.IO;
using System.Text.Json;

namespace Nova.App;

public sealed class Settings
{
    public bool HoverClick { get; set; }
    public bool HighContrast { get; set; }
    public bool SpeakAnswers { get; set; } = true;
    public bool ListenOnStart { get; set; } = true;
    public double TextSize { get; set; } = 20;

    private static string FilePath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Nova", "settings.json");

    public static Settings Load()
    {
        try
        {
            return JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath)) ?? new();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return new();
        }
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // Nova still works; the choice is simply forgotten next time.
        }
    }
}
