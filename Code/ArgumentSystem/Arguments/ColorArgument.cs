using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.TokenSystem.Tokens;
using SER.Code.ValueSystem;
using UnityEngine;

namespace SER.Code.ArgumentSystem.Arguments;

public class ColorArgument(string name) : Argument(name)
{
    public override string InputDescription => "Color in format RRGGBB or RRGGBBAA.";

    [UsedImplicitly]
    public DynamicTryGet<Color> GetConvertSolution(BaseToken token)
    {
        if (!token.CanReturn<ColorValue>(out var func))
        {
            return $"Value '{token.RawRep}' is not a color. Use the format RRGGBB or RRGGBBAA, for example ff0000.";
        }

        return new(() => func().OnSuccess(val => val.Value));
    }
}