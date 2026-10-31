using SER.Code.ContextSystem.BaseContexts;
using SER.Code.ContextSystem.Interfaces;
using SER.Code.ContextSystem.Structures;
using SER.Code.Helpers.ResultSystem;
using SER.Code.ContextSystem.Contexts.Control.Loops;
using SER.Code.ScriptSystem.Structures;
using SER.Code.TokenSystem.Tokens;

namespace SER.Code.ContextSystem.Contexts.Control;

[UsedImplicitly]
public class BreakKeyword : StandardContext, IKeywordContext
{
    public override string FriendlyName => "'break' keyword";
    public string KeywordName => "break";
    public string Description =>
        "Makes a given loop or function (that the 'break' keyword is inside) act as it has completely ended its execution " +
        "(\"breaks\" free from the loop/function)";

    public ContextArgument[] Arguments => [];

    public string Example =>
        """
        # the execution will "break" free after the third iteration
        repeat 10 with $iteration
            if $iteration is 3
                break
            end
            Print "iteration {$iteration}"
        end
        """;

    public override TryAddTokenRes TryAddToken(BaseToken token)
    {
        return TryAddTokenRes.Error("The 'break' keyword does not expect arguments after it.");
    }

    // True when this 'break' is not inside a loop or function, but in the body of a function run as a callback.
    private bool _endsScript;

    public override Result VerifyCurrentState()
    {
        for (var parent = ParentContext; parent is not null; parent = parent.ParentContext)
        {
            if (parent is LoopContext or FuncStatement) return true;
        }

        if (Script.IsFunctionBody)
        {
            _endsScript = true;
            return true;
        }

        return "'break' only works inside a loop or a function. To end the script early, use 'stop'.";
    }

    protected override void Execute()
    {
        if (_endsScript) throw new StopScript();
        ParentContext?.SendControlMessage(new Break());
    }
}
