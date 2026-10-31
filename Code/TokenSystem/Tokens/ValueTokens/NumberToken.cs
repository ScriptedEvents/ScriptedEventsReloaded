using System.Globalization;
using System.Text.RegularExpressions;
using SER.Code.ScriptSystem;
using SER.Code.ValueSystem;

namespace SER.Code.TokenSystem.Tokens.ValueTokens;

public class NumberToken : LiteralValueToken<NumberValue>
{
    /// <summary>
    ///     The only number forms SER reads: an optional sign, digits, an optional dot with decimals and an
    ///     optional exponent. Always read the same way, whatever language the server runs in.
    /// </summary>
    public const NumberStyles Styles =
        NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint | NumberStyles.AllowExponent;

    // Digits with a comma in them, such as 1,5 or 1,000 (optionally as a percentage).
    private static readonly Regex CommaNumber = new(@"^[+-]?\d[\d,]*,[\d,]*(\.\d+)?%?$", RegexOptions.Compiled);

    public static bool TryParseNumber(string text, out decimal value)
    {
        return decimal.TryParse(text, Styles, CultureInfo.InvariantCulture, out value);
    }

    /// <summary>
    ///     Returns an error for numbers written with a comma, which SER would otherwise misread.
    /// </summary>
    public static string? CommaNumberError(string text)
    {
        return CommaNumber.IsMatch(text)
            ? $"'{text}' is not a number SER can read. Use a dot for decimals (1.5) and no separators " +
              "for thousands (1000)."
            : null;
    }

    protected override IParseResult InternalParse(Script scr)
    {
        if (TryParseNumber(RawRep, out var value))
        {
            Value = value;
            return new Success();
        }

        if (RawRep.EndsWith("%") && TryParseNumber(RawRep.TrimEnd('%'), out value))
        {
            Value = value / 100;
            return new Success();
        }

        if (CommaNumberError(RawRep) is { } commaError)
        {
            return new Error(commaError);
        }

        return new Ignore();
    }
}
