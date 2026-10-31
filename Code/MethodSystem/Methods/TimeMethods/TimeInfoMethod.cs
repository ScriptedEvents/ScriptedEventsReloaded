using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Exceptions;
using SER.Code.Extensions;
using SER.Code.MethodSystem.BaseMethods.Synchronous;
using SER.Code.ValueSystem;
using SER.Code.ValueSystem.Other;

namespace SER.Code.MethodSystem.Methods.TimeMethods;

[UsedImplicitly]
public class TimeInfoMethod : LiteralValueReturningMethod
{
    public override string Description => "Returns information about current time.";

    public override TypeOfValue LiteralReturnTypes => new TypesOfValue([
        typeof(NumberValue), 
        typeof(TextValue)
    ]);
    
    public override Argument[] ExpectedArguments { get; } =
    [
        new OptionsArgument("options",
            "second",
            "minute",
            "hour",
            "month",
            "year",
            "dayOfWeek",
            new("dayOfWeekNumber", "Instead of returning e.g. 'Monday', will return 1"),
            "dayOfMonth",
            "dayOfYear",
            new("unixTimeUtc", "Seconds since 1 January 1970 (UTC). Use this for Discord timestamps."),
            new("unixTimeLocal", "Like unixTimeUtc, but moved by the server's time zone offset, " +
                                 "so it matches the server's wall clock. Do not use it for Discord timestamps."))
    ];
    
    public override void Execute()
    {
        ReturnValue = Args.GetOption("options") switch
        {
            "second" => new NumberValue(DateTime.Now.Second),
            "minute" => new NumberValue(DateTime.Now.Minute),
            "hour" => new NumberValue(DateTime.Now.Hour),
            "month" => new NumberValue(DateTime.Now.Month),
            "year" => new NumberValue(DateTime.Now.Year),
            "dayofweek" => DateTime.Now.DayOfWeek.ToEnumValue(),
            "dayofweeknumber" => (uint)DateTime.Now.DayOfWeek == 0
                ? new NumberValue(7)
                : new NumberValue((uint)DateTime.Now.DayOfWeek),
            "dayofmonth" => new NumberValue(DateTime.Now.Day),
            "dayofyear" => new NumberValue(DateTime.Now.DayOfYear),
            "unixtimeutc" => new NumberValue(DateTimeOffset.UtcNow.ToUnixTimeSeconds()),
            "unixtimelocal" => new NumberValue(
                DateTimeOffset.UtcNow.ToUnixTimeSeconds() + (long)DateTimeOffset.Now.Offset.TotalSeconds),
            _ => throw new CoreInvariantException()
        };
    }
}