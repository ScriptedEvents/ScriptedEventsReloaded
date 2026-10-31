using System.Globalization;
using System.Text.RegularExpressions;
using SER.Code.ScriptSystem;
using SER.Code.ValueSystem;

namespace SER.Code.TokenSystem.Tokens.ValueTokens;

public class DurationToken : LiteralValueToken<DurationValue>
{
    // Clock-style times such as 5:00 or 00:00:05. Easy to misread: 5:00 would be five hours.
    private static readonly Regex ClockForm = new(@"^[\d.]+:[\d.:]+$", RegexOptions.Compiled);

    protected override IParseResult InternalParse(Script scr)
    {
        if (ClockForm.IsMatch(RawRep))
        {
            return new Error(
                $"'{RawRep}' is not a duration SER can read. Write the time with a unit, for example 90s, 5m or 1h.");
        }

        var unitIndex = Array.FindIndex(RawRep.ToCharArray(), char.IsLetter);
        if (unitIndex > 0 && NumberToken.CommaNumberError(RawRep[..unitIndex]) is not null)
        {
            return new Error($"'{RawRep}' is not a duration SER can read. Use a dot for decimals, for example 1.5s.");
        }

        if (Parse(RawRep) is not {} timeSpan)
        {
            return new Ignore();
        }

        Value = timeSpan;
        return new Success();
    }

    public static TimeSpan? Parse(string value)
    {
        if (TimeSpan.TryParse(value, CultureInfo.InvariantCulture, out var result) && result.TotalMilliseconds > 0)
        {
            return result;
        }

        var unitIndex = Array.FindIndex(value.ToCharArray(), char.IsLetter);
        if (unitIndex == -1)
        {
            return null;
        }

        string numberString = string.Join("", value.Take(unitIndex).ToArray());
        if (!double.TryParse(numberString, NumberToken.Styles, CultureInfo.InvariantCulture, out var valueAsDouble))
        {
            return null;
        }

        if (valueAsDouble < 0)
        {
            return null;
        }

        var unit = value[unitIndex..];
        try
        {
            return unit switch
            {
                "s" => TimeSpan.FromSeconds(valueAsDouble),
                "ms" => TimeSpan.FromMilliseconds(valueAsDouble),
                "m" => TimeSpan.FromMinutes(valueAsDouble),
                "h" => TimeSpan.FromHours(valueAsDouble),
                "d" => TimeSpan.FromDays(valueAsDouble),
                _ => null
            };
        }
        catch (Exception ex) when (ex is OverflowException or ArgumentException)
        {
            // Too long to fit in a TimeSpan (or not a real number); treat it like any
            // other text that is not a valid duration.
            return null;
        }
    }
}
