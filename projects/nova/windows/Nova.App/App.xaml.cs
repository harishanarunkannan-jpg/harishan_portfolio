using System.Windows;

namespace Nova.App;

public partial class App : Application
{
    private Mutex? _single;

    protected override void OnStartup(StartupEventArgs e)
    {
        // Two copies would both answer to "Hey Nova".
        _single = new Mutex(true, "NovaVoiceAssistant", out bool first);
        if (!first)
        {
            MessageBox.Show("Nova is already running. Look for it on the taskbar.", "Nova");
            Shutdown();
            return;
        }

        base.OnStartup(e);
    }
}
