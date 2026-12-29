using System.Windows;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Media.Animation;

namespace Nova.App;

/// <summary>Presses a button after the pointer has rested on it, for people who find clicking hard.</summary>
public static class HoverClick
{
    public static bool Enabled { get; set; }
    public static TimeSpan Rest { get; set; } = TimeSpan.FromSeconds(1.2);

    public static readonly DependencyProperty WatchProperty = DependencyProperty.RegisterAttached("Watch", typeof(bool), typeof(HoverClick), new PropertyMetadata(false, OnWatch));
    public static bool GetWatch(DependencyObject o) => (bool)o.GetValue(WatchProperty);
    public static void SetWatch(DependencyObject o, bool value) => o.SetValue(WatchProperty, value);

    /// <summary>0 to 1, shown as a bar that fills the button.</summary>
    public static readonly DependencyProperty ProgressProperty = DependencyProperty.RegisterAttached("Progress", typeof(double), typeof(HoverClick), new PropertyMetadata(0.0));
    public static double GetProgress(DependencyObject o) => (double)o.GetValue(ProgressProperty);
    public static void SetProgress(DependencyObject o, double value) => o.SetValue(ProgressProperty, value);

    private static void OnWatch(DependencyObject o, DependencyPropertyChangedEventArgs e)
    {
        if (o is not Button button || e.NewValue is not true) return;
        button.MouseEnter += (_, _) => { if (Enabled) Start(button); };
        button.MouseLeave += (_, _) => Clear(button);
        button.PreviewMouseDown += (_, _) => Clear(button);
    }

    private static void Start(Button button)
    {
        var fill = new DoubleAnimation(0, 1, Rest);
        fill.Completed += (_, _) =>
        {
            // Leaving early replaces the animation, but Completed can still arrive.
            if (GetProgress(button) < 1 || !button.IsMouseOver) return;
            Clear(button);
            ((IInvokeProvider)new ButtonAutomationPeer(button)).Invoke();
        };
        button.BeginAnimation(ProgressProperty, fill);
    }

    private static void Clear(Button button) => button.BeginAnimation(ProgressProperty, null);
}
