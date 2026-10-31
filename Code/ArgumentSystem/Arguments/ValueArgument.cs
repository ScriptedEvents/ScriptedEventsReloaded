using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.TokenSystem.Tokens;
using SER.Code.ValueSystem;

namespace SER.Code.ArgumentSystem.Arguments;

public class ValueArgument<T>(string name) : Argument(name) where T : Value
{
    public override string InputDescription => $"a value of type {typeof(T).AccurateName}";

    [UsedImplicitly]
    public DynamicTryGet<T> GetConvertSolution(BaseToken token)
    {
        if (!token.CanReturn<T>(out var get))
        {
            return $"Value '{token.RawRep}' cannot represent {InputDescription}";
        }

        // Text with {} is filled in now, so a stored value does not keep changing with its variables.
        return new(() => get().OnSuccess(value => Value.Snapshot(value) is T snapshot ? snapshot : value));
    }
}