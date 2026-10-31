using SER.Code.ContextSystem.Interfaces;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.TokenSystem.Tokens.VariableTokens;
using SER.Code.ValueSystem;
using SER.Code.ValueSystem.Other;
using SER.Code.VariableSystem.Bases;

namespace SER.Code.ContextSystem.BaseContexts;

public abstract class LoopContextWithSingleIterationVariable<TVal> :
    LoopContext,
    IAcceptOptionalVariableDefinitionsContext
    where TVal : Value
{
    private readonly SingleTypeOfValue _valueType = typeof(TVal);
    private VariableToken? _iterationVariableToken;

    public Result SetOptionalVariables(params VariableToken[] variableTokens)
    {
        if (variableTokens.FirstOrDefault() is not { } varToken) return true;

        if (!varToken.ValueType.CanHold(_valueType))
        {
            return $"Provided variable '{varToken.RawRepr}' cannot be used for this loop, " +
                   $"as it cannot hold a {typeof(TVal).FriendlyTypeName()}";
        }

        _iterationVariableToken = varToken;
        return true;
    }

    /// <summary>
    ///     The iteration variable of one loop pass, and the variable with the same name that it hid.
    /// </summary>
    protected readonly record struct IterationBinding(Variable? Added, Variable? Hidden);

    // The binding is returned instead of kept in a field, so a function that calls itself from inside
    // this loop cannot remove the outer call's iteration variable.
    protected IterationBinding SetVariable(TVal value)
    {
        if (_iterationVariableToken is null) return default;

        var hidden = Script.LocalVariables.FirstOrDefault(variable =>
            variable.Prefix == _iterationVariableToken.Prefix && variable.Name == _iterationVariableToken.Name);
        var iterationVariable = Variable.Create(_iterationVariableToken.Name, value);
        Script.AddLocalVariable(iterationVariable);
        return new IterationBinding(iterationVariable, hidden);
    }

    /// <summary>
    ///     Removes the iteration variable and puts back the variable it hid, if there was one.
    /// </summary>
    protected void RemoveVariable(IterationBinding binding)
    {
        if (binding.Added is null) return;

        if (binding.Hidden is not null)
        {
            Script.AddLocalVariable(binding.Hidden);
        }
        else
        {
            Script.RemoveLocalVariable(binding.Added);
        }
    }
}