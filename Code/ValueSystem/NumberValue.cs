using System.Globalization;
using SER.Code.ValueSystem.PropertySystem;
using ValueType = SER.Code.ValueSystem.Other.ValueType;

namespace SER.Code.ValueSystem;

public class NumberValue(decimal value) : LiteralValue<decimal>(value), IValueWithProperties
{
    [UsedImplicitly]
    public NumberValue() : this(0m) {}

    public static implicit operator NumberValue(decimal value)
    {
        return new(value);
    }

    public static implicit operator decimal(NumberValue value)
    {
        return value.Value;
    }

    // Always written with a dot and without trailing zeros (2.5 * 2 shows 5, not 5.0), whatever language the
    // server runs in, so a number put into text can be read back as the same number.
    public override string StringRep => Format(Value);

    public static string Format(decimal value)
    {
        return value.ToString("0.############################", CultureInfo.InvariantCulture);
    }
    
    [UsedImplicitly]
    public new static string FriendlyName => "number value";

    private class Prop<T>(Func<NumberValue, T> handler, string? description)
        : IValueWithProperties.PropInfo<NumberValue, T>(handler, description) where T : Value;

    private static Dictionary<string, IValueWithProperties.PropInfo>? _properties;
    public Dictionary<string, IValueWithProperties.PropInfo> Properties => _properties ??= new()
    {
        ["abs"] = new Prop<NumberValue>(n => Math.Abs(n.Value), "Absolute value of the number"),
        ["round"] = new Prop<NumberValue>(n => Math.Round(n.Value, MidpointRounding.AwayFromZero), "Rounded value of the number (2.5 becomes 3)"),
        ["floor"] = new Prop<NumberValue>(n => Math.Floor(n.Value), "Floor value of the number"),
        ["ceil"] = new Prop<NumberValue>(n => Math.Ceiling(n.Value), "Ceiling value of the number"),
        ["isEven"] = new Prop<BoolValue>(n => n.Value % 2 == 0, "Whether the number is even"),
        ["isOdd"] = new Prop<BoolValue>(n => n.Value % 2 != 0, "Whether the number is odd"),
        ["sign"] = new Prop<NumberValue>(n => (decimal)Math.Sign(n.Value), "Sign of the number (-1, 0, or 1)"),
        ["valType"] = new Prop<EnumValue<ValueType>>(_ => ValueType.Number, "The type of the value")
    };
}