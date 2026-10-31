using MEC;
using SER.Code.ContextSystem.BaseContexts;
using SER.Code.ContextSystem.Interfaces;
using SER.Code.ContextSystem.Structures;
using SER.Code.Exceptions;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.TokenSystem.Tokens;
using SER.Code.TokenSystem.Tokens.Interfaces;
using SER.Code.TokenSystem.Tokens.ValueTokens;
using SER.Code.ValueSystem;

namespace SER.Code.ContextSystem.Contexts.Control;

[UsedImplicitly]
public class WaitKeyword : YieldingContext, IKeywordContext
{
    private IValueToken? _durationToken;
    private Func<TryGet<DurationValue>>? _getDuration;

    public override string FriendlyName => $"'{KeywordName}' keyword";
    public virtual string KeywordName => "wait";

    public virtual string Description => "Halts execution of the script for a specified amount of time.";

    public virtual ContextArgument[] Arguments => [ContextArgument.Required(
        "<duration>", "How long execution should pause.", "A duration such as 5s, 250ms, or a duration variable.")];

    public virtual string Example =>
        """
        # Wait for a fixed duration. 
        wait 5s
        
        # A duration can also come from a variable.
        $duration = 10s
        wait $duration
        
        # Or from a random value
        $duration = ToDuration {Random 1 10} seconds
        wait $duration
        """;

    public override TryAddTokenRes TryAddToken(BaseToken token)
    {
        if (token is IValueToken val && val.CapableOf<DurationValue>(out var get))
        {
            _durationToken = val;
            _getDuration = get;
            return TryAddTokenRes.End();
        }

        var hint = token is NumberToken ? $" Add a unit, for example {token.RawRep}s or {token.RawRep}ms." : "";
        return TryAddTokenRes.Error(
            $"'{KeywordName}' keyword expects a duration value, but received {token.RawRep}.{hint}");
    }

    public override Result VerifyCurrentState()
    {
        if (_durationToken == null)
        {
            return $"The duration was not provided for the '{KeywordName}' keyword.";
        }

        return true;
    }

    protected override IEnumerator<float> Execute()
    {
        var res = _getDuration!();
        if (res.HasErrored(out var error, out var duration))
        {
            throw new ScriptRuntimeError(this, error);
        }

        yield return Timing.WaitForSeconds((float)duration.Value.TotalSeconds);
    }
}
