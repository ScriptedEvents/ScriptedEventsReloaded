using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.TokenSystem.Tokens;

namespace SER.Code.ArgumentSystem.Arguments;

public class TextArgument(string name, bool allowsSpaces = true) : Argument(name)
{
    public override string InputDescription => allowsSpaces
        ? "Any text e.g. \"Hello, World!\""
        : "Text with no spaces e.g. someValue (quotes are not required)";
    
    public bool AllowsSpaces => allowsSpaces;

    [UsedImplicitly]
    public DynamicTryGet<string> GetConvertSolution(BaseToken token)
    {
        if (token.BestTextRepr().IsStatic(out var value, out var func))
        {
            return Verify(value);
        }

        return new(() => Verify(func()));
    }

    private TryGet<string> Verify(string value)
    {
        // For example a vote option or a role id, which players or other scripts have to type as one word.
        if (!allowsSpaces && value.Any(char.IsWhiteSpace))
        {
            return TryGet<string>.Error(
                $"'{value}' cannot contain spaces. Use one word, for example with '_' instead of spaces.");
        }

        return TryGet<string>.Success(value);
    }
}