using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Exceptions;
using SER.Code.MethodSystem.BaseMethods.Synchronous;
using SER.Code.MethodSystem.Structures;
using SER.Code.ValueSystem;

namespace SER.Code.MethodSystem.Methods.TimeMethods;

[UsedImplicitly]
public class ToDurationMethod : ReturningMethod<DurationValue>, IAdditionalDescription, ICanError
{
    public override string Description => "Creates a duration value from a number and a unit.";

    public string AdditionalDescription => "Used when a number is not known ahead of time.";

    public string[] ErrorReasons =>
    [
        "The duration is too long. The longest possible duration is about 10 million days."
    ];

    public override Argument[] ExpectedArguments { get; } =
    [
        new FloatArgument("length", 0),
        new EnumArgument<DurationUnit>("unit")
    ];

    public override void Execute()
    {
        var length = Args.GetFloat("length");
        var unit = Args.GetEnum<DurationUnit>("unit");
        try
        {
            ReturnValue = unit switch
            {
                DurationUnit.Milliseconds => TimeSpan.FromMilliseconds(length),
                DurationUnit.Seconds => TimeSpan.FromSeconds(length),
                DurationUnit.Minutes => TimeSpan.FromMinutes(length),
                DurationUnit.Hours => TimeSpan.FromHours(length),
                _ => throw new CoreInvariantException()
            };
        }
        catch (OverflowException)
        {
            throw new ScriptRuntimeError(this, ErrorReasons[0]);
        }
    }

    public enum DurationUnit
    {
        Milliseconds,
        Seconds,
        Minutes,
        Hours,
    }
}