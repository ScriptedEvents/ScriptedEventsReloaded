using SER.Code.Extensions;
using SER.Code.Helpers;
using SER.Code.Helpers.ResultSystem;
using SER.Code.ScriptSystem;
using SER.Code.TokenSystem.Slices;
using SER.Code.TokenSystem.Structures;
using SER.Code.TokenSystem.Tokens.Interfaces;
using SER.Code.ValueSystem;
using SER.Code.ValueSystem.Other;

namespace SER.Code.TokenSystem.Tokens;

public class ParenthesesToken : BaseToken, IValueToken
{
    public TypeOfValue PossibleValues => typeof(LiteralValue);
    
    public bool IsConstant => false;
    
    public BaseToken[] Tokens { get; private set; } = [];

    public string RawContent { get; private set; } = null!;

    protected override IParseResult InternalParse(Script scr)
    {
        if (Slice is not CollectionSlice { Type: CollectionBrackets.Round } slice)
        {
            return new Ignore();
        }

        RawContent = slice.Value;
        if (Tokenizer.TokenizeLine(Slice.Value, Script, LineNum)
            .HasErrored(out var tokenizeError, out var tokens))
        {
            return new Error($"In parentheses {RawRep}".AsError() + tokenizeError.AsError());
        }
        
        if (tokens.Length == 0)
        {
            return new Error("Empty parentheses '()' do not hold a value. Put the math inside them, for example (1 + 2).");
        }

        Tokens = tokens;

        // Checked now so math that uses these parentheses can report the mistake when the script loads.
        // It is not an error here: the parentheses may never be used as math.
        if (NumericExpressionResolver.CompileExpression(Tokens).HasErrored(out var compileError, out var compiled))
        {
            CompileError = $"The math in {RawRep} is not complete: {compileError}";
        }
        else
        {
            _expression = compiled;
        }

        return new Success();
    }

    /// <summary>
    ///     Why the content of these parentheses is not valid math, or null when it is.
    /// </summary>
    public string? CompileError { get; private set; }

    private NumericExpressionResolver.CompiledExpression? _expression;

    public TryGet<object> ParseExpression()
    {
        if (_expression is not null) return _expression.Evaluate();

        if (NumericExpressionResolver.CompileExpression(Tokens).HasErrored(out var error2, out var expression))
        {
            return error2;
        }
        
        return expression.Evaluate();
    }

    public TryGet<Value> Value()
    {
        if (ParseExpression().HasErrored(out var error, out var value))
        {
            return error;
        }

        if (ValueSystem.Value.Parse(value) is not LiteralValue literalValue)
        {
            return RawContent;
        }

        return literalValue;
    }
}