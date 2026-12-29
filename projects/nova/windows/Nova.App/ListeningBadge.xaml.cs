using System.Windows;

namespace Nova.App;

/// <summary>A small sign at the bottom of the screen that never takes the keyboard away from other apps.</summary>
public partial class ListeningBadge : Window
{
    public ListeningBadge() => InitializeComponent();

    public void ShowBadge(double textSize)
    {
        FontSize = textSize * 1.5;
        Show();
        UpdateLayout();
        var screen = SystemParameters.WorkArea;
        Left = screen.Left + ((screen.Width - ActualWidth) / 2);
        Top = screen.Bottom - ActualHeight - 40;
    }
}
