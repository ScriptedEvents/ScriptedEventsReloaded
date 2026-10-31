using SER.Code.ContextSystem.BaseContexts;
using SER.Code.ContextSystem.Structures;
using SER.Code.Exceptions;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.TokenSystem.Tokens;
using SER.Code.TokenSystem.Tokens.VariableTokens;
using SER.Code.ValueSystem;
using SER.Code.ValueSystem.Other;
using SER.Code.VariableSystem.Bases;

namespace SER.Code.ContextSystem.Contexts.VariableDefinition;

public abstract class VariableDefinitionContext : YieldingContext
{
    public bool CreateLocalVariable = true;
    public Variable? DefinedVariable;
}

public abstract class VariableDefinitionContext<TVarToken, TValue, TVariable>(TVarToken varToken) : VariableDefinitionContext
    where TVarToken : VariableToken<TVariable, TValue>
    where TValue : Value
    where TVariable : Variable<TValue>
{
    protected bool EqualSignSet = false;
    protected ValueExpressionContext? Expression = null;

    public override string FriendlyName => $"'{varToken.RawRep}' variable definition";

    public override TryAddTokenRes TryAddToken(BaseToken token)
    {
        if (!EqualSignSet)
        {
            if (token is not SymbolToken { RawRep: "=" })
            {
                return TryAddTokenRes.Error(
                    "After a variable, an equals sign is expected to set a value to said variable.");
            }

            EqualSignSet = true;
            return TryAddTokenRes.Continue();
        }

        if (Expression == null)
        {
            Expression = new ValueExpressionContext(token, true)
            {
                Script = Script,
                ParentContext = this
            };
            return TryAddTokenRes.Continue();
        }

        return Expression.TryAddToken(token);
    }

    public override Result VerifyCurrentState()
    {
        if (!EqualSignSet) return $"Value for variable '{varToken.RawRep}' was not provided (missing equals sign).";
        if (Expression is null) return $"Value for variable '{varToken.RawRep}' was not provided.";
        if (Expression.VerifyCurrentState().HasErrored(out var error)) return error;

        // When the value's kind is already known, a mismatch such as '@x = 5' is reported when the script loads.
        TypeOfValue possibleValues;
        try
        {
            possibleValues = Expression.PossibleValues;
        }
        catch (InternalSerException)
        {
            return true;
        }

        if (possibleValues.AreKnown(out var types)
            && types.Length > 0
            && types.All(type => !typeof(TValue).IsAssignableFrom(type) && !type.IsAssignableFrom(typeof(TValue))))
        {
            return $"'{varToken.RawRep}' can only hold {DescribeKind(typeof(TValue))}, but this gives a {possibleValues}.";
        }

        return true;
    }

    private static string DescribeKind(Type valueType)
    {
        if (typeof(PlayerValue).IsAssignableFrom(valueType)) return "players";
        if (typeof(CollectionValue).IsAssignableFrom(valueType)) return "collections";
        if (typeof(ReferenceValue).IsAssignableFrom(valueType)) return "references";
        return "text, numbers and other simple values";
    }

    protected override IEnumerator<float> Execute()
    {
        if (Expression is null) throw new CoreInvariantException();

        using var coro = Expression.Run();
        while (coro.MoveNext())
        {
            yield return coro.Current;
        }

        if (Expression.GetValue().SuccessTryCast<TValue>().HasErrored(out var error, out var tValue))
        {
            throw new ScriptRuntimeError(this,
                $"Value returned by {FriendlyName} cannot be assigned to the '{varToken.RawRep}' variable: {error}"
            );
        }

        DefinedVariable = Variable.Create(varToken.Name, tValue);

        if (CreateLocalVariable)
            Script.AddLocalVariable(DefinedVariable);
    }
}
