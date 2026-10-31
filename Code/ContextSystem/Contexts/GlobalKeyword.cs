using SER.Code.ContextSystem.BaseContexts;
using SER.Code.ContextSystem.Contexts.VariableDefinition;
using SER.Code.ContextSystem.Interfaces;
using SER.Code.ContextSystem.Structures;
using SER.Code.Exceptions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.TokenSystem.Tokens;
using SER.Code.TokenSystem.Tokens.VariableTokens;
using SER.Code.VariableSystem;

namespace SER.Code.ContextSystem.Contexts;

[UsedImplicitly]
public class GlobalKeyword : YieldingContext, IKeywordContext
{
    private VariableDefinitionContext _variableContext = null!;
    private VariableToken? _variableToken;
    public override string FriendlyName =>
        $"global{(_variableToken is null ? "" : $" '{_variableToken.RawRep}'")} variable definition";

    public string KeywordName => "global";
    public string Description => "Creates/modifies a global variable.";
    public ContextArgument[] Arguments => ["[variable prefix and name]", "=", "[value]"];
    public string Example =>
        """
        global $serverName = "Example server"

        # Global variables are available to later scripts and events.
        Print $serverName
        """;

    public override TryAddTokenRes TryAddToken(BaseToken token)
    {
        if (_variableToken is not null) return _variableContext.TryAddToken(token);

        if (token is not VariableToken variableToken)
            return TryAddTokenRes.Error($"{KeywordName} expects a variable definition afterwards.");

        _variableToken = variableToken;
        _variableContext = variableToken.GetContext(Script) as VariableDefinitionContext ?? throw new ExecutionInvariantException();
        return TryAddTokenRes.Continue();
    }

    public override Result VerifyCurrentState()
    {
        if (_variableToken is null)
            return "Variable name and value haven't been provided.";

        return _variableContext.VerifyCurrentState();
    }

    protected override IEnumerator<float> Execute()
    {
        _variableContext.CreateLocalVariable = false;

        using var definitionEnumerator = _variableContext.Run();
        while (definitionEnumerator.MoveNext()) yield return definitionEnumerator.Current;

        if (_variableContext.DefinedVariable is not { } variable)
        {
            throw new ExecutionInvariantException();
        }

        // A local and a global variable with the same name cannot both exist: reading the name would be ambiguous.
        if (Script.LocalVariables.Any(local => local.Prefix == variable.Prefix && local.Name == variable.Name))
        {
            throw new ScriptRuntimeError(this,
                $"This script already has a local variable '{variable}'. " +
                "Use a different name for the global variable, or delete the local one first.");
        }

        VariableIndex.AddGlobalVariable(variable);
    }
}
