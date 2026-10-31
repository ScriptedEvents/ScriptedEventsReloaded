using SER.Code.ContextSystem.BaseContexts;
using SER.Code.ContextSystem.Interfaces;
using SER.Code.ContextSystem.Structures;
using SER.Code.Exceptions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.ScriptSystem.Structures;
using SER.Code.TokenSystem.Tokens;
using SER.Code.ValueSystem;

namespace SER.Code.ContextSystem.Contexts.Control;

[UsedImplicitly]
public class ReturnKeyword : YieldingContext, IKeywordContext
{
    private ValueExpressionContext? _expression = null;

    public override string FriendlyName => "'return' keyword";

    public string KeywordName => "return";
    public string Description => "Returns value when in a function.";
    public ContextArgument[] Arguments => [ContextArgument.Required(
        "[return value]", "Value returned to the caller of the current function.",
        "Any SER value expression supported by the function's return type.")];
    public string Example =>
        """
        func $IsAdult with $age
            return $age >= 18
        end

        $adult = run $IsAdult 16
        if $adult
            Print "You are an adult."
        end
        """;

    public override TryAddTokenRes TryAddToken(BaseToken token)
    {
        if (_expression is not null) return _expression.TryAddToken(token);

        _expression = new ValueExpressionContext(token, true)
        {
            Script = token.Script
        };

        return TryAddTokenRes.Continue();
    }

    // True when this 'return' is not inside a function, but in the body of a function run as a callback.
    private bool _endsScript;

    public override Result VerifyCurrentState()
    {
        if (_expression is null) return "Return value was not provided.";
        if (_expression.VerifyCurrentState().HasErrored(out var error)) return error;

        for (var parent = ParentContext; parent is not null; parent = parent.ParentContext)
        {
            if (parent is FuncStatement) return true;
        }

        if (Script.IsFunctionBody)
        {
            _endsScript = true;
            return true;
        }

        return "'return' only works inside a function. To end the script early, use 'stop'.";
    }

    protected override IEnumerator<float> Execute()
    {
        using var coro = _expression!.Run();
        while (coro.MoveNext()) yield return coro.Current;
        
        if (_expression!.GetValue().HasErrored(out var error, out var value))
        {
            throw new ScriptRuntimeError(this, error);
        }

        if (_endsScript) throw new StopScript();

        // Text with {} must be filled in now: the function's own variables are removed before the caller reads it.
        ParentContext?.SendControlMessage(new Return(Value.Snapshot(value)));
    }
}
