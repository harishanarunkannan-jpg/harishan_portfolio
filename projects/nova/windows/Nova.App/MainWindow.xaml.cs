using System.ComponentModel;
using System.Media;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Nova.Core;

namespace Nova.App;

public partial class MainWindow : Window, INovaWindow, INotifyPropertyChanged
{
    private static readonly Dictionary<string, (string Calm, string Contrast)> Colours = new()
    {
        ["Ground"] = ("#F3F7F6", "#000000"), ["Raised"] = ("#FFFFFF", "#000000"), ["Ink"] = ("#14202B", "#FFFFFF"), ["Quiet"] = ("#45535E", "#FFFFFF"),
        ["Action"] = ("#0B5563", "#FFE600"), ["OnAction"] = ("#FFFFFF", "#000000"), ["Live"] = ("#FFB703", "#00E5FF"), ["OnLive"] = ("#14202B", "#000000"),
    };

    private readonly Settings _settings = Settings.Load();
    private readonly Speaker _speaker = new();
    private readonly ReminderList _reminders = new(TimeProvider.System);
    private readonly DispatcherTimer _tick = new() { Interval = TimeSpan.FromMilliseconds(300) };
    private readonly ListeningBadge _badge = new();
    private Desktop _desktop = null!;
    private Assistant? _assistant;
    private VoiceInput? _voice;
    private bool _hearing;

    public MainWindow()
    {
        InitializeComponent();
        DataContext = this;
        CommandList.ItemsSource = CommandParser.All.GroupBy(c => c.Group).ToList();
        ApplySettings();
        ShowPage("apps");
        Loaded += OnLoaded;
        Closed += (_, _) => { _tick.Stop(); _voice?.Dispose(); _speaker.Dispose(); _badge.Close(); };
    }

    public event PropertyChangedEventHandler? PropertyChanged;
    public double BigText => _settings.TextSize * 1.3;

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        _desktop = new Desktop(new WindowInteropHelper(this).Handle);
        _tick.Tick += (_, _) => OnTick();
        _tick.Start();

        var catalog = InstalledApps.Load();
        AppList.ItemsSource = catalog.Apps;
        _assistant = new Assistant(catalog, _desktop, _reminders, this, TimeProvider.System);

        try
        {
            _voice = await Task.Run(VoiceInput.TryLoad);
        }
        catch (Exception problem) when (problem is DllNotFoundException or BadImageFormatException)
        {
            _voice = null;
        }

        if (_voice is null)
        {
            Answer("Voice is not set up yet. Run get-models once, then open Nova again. Typing and buttons work now.", aloud: false);
        }
        else
        {
            _voice.Listener.Woke += () => Dispatcher.BeginInvoke(OnWoke);
            _voice.Listener.Heard += words => Dispatcher.BeginInvoke(() => OnHeard(words));
            _voice.Listener.GaveUp += () => Dispatcher.BeginInvoke(() => { SetHearing(false); Answer("I did not hear anything. Please try again."); });
            _voice.Lost += () => Dispatcher.BeginInvoke(() => { SetHearing(false); Answer("The microphone stopped. Check that it is plugged in."); });
            Answer("Say “Hey Nova, open Notepad”.", aloud: false);
            if (_settings.ListenOnStart) TurnMicrophoneOn();
        }

        ShowMicrophone();
    }

    private void OnTick()
    {
        _desktop.Watch();
        foreach (var due in _reminders.TakeDue())
        {
            SystemSounds.Exclamation.Play();
            _desktop.BringNovaBack();
            Answer(due.What == "" ? "Your timer is done." : $"It is time to {due.What}.");
        }
    }

    // --- Listening ---------------------------------------------------------------------

    private bool TurnMicrophoneOn()
    {
        if (_voice?.TurnOn() == true) return true;
        if (_voice is not null) Answer("I cannot use the microphone. Check that it is plugged in and that Windows lets apps use it.");
        return false;
    }

    private void OnWoke()
    {
        _speaker.Stop();
        SetHearing(true);
    }

    private async void OnHeard(string words)
    {
        SetHearing(false);
        await Run(words);
    }

    private void SetHearing(bool hearing)
    {
        _hearing = hearing;
        // The badge tells people Nova heard them when its window is out of sight.
        if (hearing && (WindowState == WindowState.Minimized || !IsActive)) _badge.ShowBadge(_settings.TextSize);
        else _badge.Hide();
        ShowMicrophone();
    }

    private void ShowMicrophone()
    {
        bool on = _voice?.IsOn == true;
        TalkLabel.Text = _hearing ? "I am listening" : on ? "Say “Hey Nova” or press here" : "Press to talk";
        Talk.SetResourceReference(BackgroundProperty, _hearing ? "Live" : "Action");
        Talk.SetResourceReference(ForegroundProperty, _hearing ? "OnLive" : "OnAction");
        Talk.IsEnabled = _voice is not null;
        Talk.Opacity = _voice is null ? 0.6 : 1;
        MicSwitch.Visibility = on ? Visibility.Visible : Visibility.Collapsed;
    }

    private void OnTalk(object sender, RoutedEventArgs e)
    {
        if (TurnMicrophoneOn()) _voice!.HearNow();
        ShowMicrophone();
    }

    private void OnMicSwitch(object sender, RoutedEventArgs e) => StopListening();

    // --- Doing things ----------------------------------------------------------------------

    private async Task Run(string words)
    {
        if (_assistant is null) return;
        HeardText.Text = $"You said: {words}";
        _speaker.Stop();
        Answer(await _assistant.Do(words));
    }

    private void Answer(string words, bool aloud = true)
    {
        if (words == "") return;
        AnswerText.Text = words;
        if (aloud && _settings.SpeakAnswers) _speaker.Say(words);
    }

    private async void OnGo(object sender, RoutedEventArgs e)
    {
        var words = Typed.Text.Trim();
        Typed.Clear();
        if (words != "") await Run(words);
    }

    private async void OnApp(object sender, RoutedEventArgs e) => await Run($"open {((Button)sender).Tag}");
    private async void OnExample(object sender, RoutedEventArgs e) => await Run((string)((Button)sender).Tag);

    // --- Pages and settings --------------------------------------------------------------------

    private void OnTab(object sender, RoutedEventArgs e) => ShowPage((string)((Button)sender).Tag);

    public void ShowPage(string page)
    {
        foreach (var (name, tab, content) in new (string, Button, UIElement)[] { ("apps", AppsTab, AppsPage), ("commands", CommandsTab, CommandsPage), ("settings", SettingsTab, SettingsPage) })
        {
            bool chosen = name == page;
            content.Visibility = chosen ? Visibility.Visible : Visibility.Collapsed;
            tab.SetResourceReference(BackgroundProperty, chosen ? "Action" : "Raised");
            tab.SetResourceReference(ForegroundProperty, chosen ? "OnAction" : "Ink");
        }
    }

    public void HideNova() => WindowState = WindowState.Minimized;

    public void StopListening()
    {
        _voice?.TurnOff();
        SetHearing(false);
    }

    public void Change(Action<Settings> change)
    {
        change(_settings);
        _settings.Save();
        ApplySettings();
    }

    private void OnSetting(object sender, RoutedEventArgs e) => Change(s =>
    {
        s.HoverClick = HoverSwitch.IsChecked == true;
        s.HighContrast = ContrastSwitch.IsChecked == true;
        s.SpeakAnswers = SpeakSwitch.IsChecked == true;
        s.ListenOnStart = StartSwitch.IsChecked == true;
    });

    private void OnTextSize(object sender, RoutedEventArgs e) => Change(s => s.TextSize = double.Parse((string)((Button)sender).Tag));

    private void ApplySettings()
    {
        HoverClick.Enabled = _settings.HoverClick;
        HoverSwitch.IsChecked = _settings.HoverClick;
        ContrastSwitch.IsChecked = _settings.HighContrast;
        SpeakSwitch.IsChecked = _settings.SpeakAnswers;
        StartSwitch.IsChecked = _settings.ListenOnStart;
        FontSize = Math.Clamp(_settings.TextSize, 16, 32);
        PropertyChanged?.Invoke(this, new(nameof(BigText)));
        foreach (var (name, colour) in Colours)
        {
            Application.Current.Resources[name] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(_settings.HighContrast ? colour.Contrast : colour.Calm));
        }
    }
}
