namespace Nova.Core;

/// <summary>Turns spoken numbers into whole numbers: "twenty five" is 25.</summary>
public static class SpokenNumber
{
    private static readonly string[] Units =
    [
        "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
        "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
    ];

    private static readonly string[] Tens = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

    /// <summary>Returns null when the words are not a number from 0 to 999.</summary>
    public static int? Parse(string text)
    {
        var words = text.ToLowerInvariant().Replace('-', ' ')
            .Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(w => w != "and").ToArray();
        if (words.Length == 1)
        {
            if (words[0] is "a" or "an") return 1;
            if (words[0].Length <= 3 && words[0].All(char.IsAsciiDigit)) return int.Parse(words[0]);
        }

        int total = 0;
        var canTake = Take.Anything;
        foreach (var word in words)
        {
            int unit = Array.IndexOf(Units, word);
            int ten = Array.IndexOf(Tens, word);
            if (word == "hundred" && canTake is (Take.Anything or Take.Hundred))
            {
                total = Math.Max(1, total) * 100;
                canTake = Take.BelowHundred;
            }
            else if (ten >= 0 && canTake is (Take.Anything or Take.BelowHundred))
            {
                total += (ten + 2) * 10;
                canTake = Take.Unit;
            }
            else if (unit is > 0 and < 10 && canTake == Take.Unit)
            {
                total += unit;
                canTake = Take.Nothing;
            }
            else if (unit >= 0 && canTake is (Take.Anything or Take.BelowHundred))
            {
                canTake = canTake == Take.Anything && unit is > 0 and < 10 ? Take.Hundred : Take.Nothing;
                total += unit;
            }
            else
            {
                return null;
            }
        }

        return words.Length > 0 ? total : null;
    }

    private enum Take { Anything, Hundred, BelowHundred, Unit, Nothing }
}
