using System.Globalization;
using System.Text;
using NCalc;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.ScriptSystem;
using SER.Code.TokenSystem;
using SER.Code.TokenSystem.Tokens;
using SER.Code.TokenSystem.Tokens.Interfaces;
using SER.Code.TokenSystem.Tokens.ValueTokens;
using SER.Code.ValueSystem;

namespace SER.Code.Helpers;

public static class NumericExpressionResolver
{
    public static Result IsValidForExpression(BaseToken token)
    {
        if (ParseToken(token, new(), new(), "Expression is invalid.", 0)
            .HasErrored(out var err))
        {
            return err;
        }
        
        return true;
    }
    
    public static TryGet<CompiledExpression> CompileExpression(string expression, Script scr)
    {
        Result mainErr = $"Condition '{expression}' is invalid.";
        
        if (Tokenizer.TokenizeLine(expression, scr, null)
            .HasErrored(out var err, out var tokens))
        {
            return mainErr + err;
        }
        
        return CompileExpression(tokens.ToArray());
    }

    public static TryGet<CompiledExpression> CompileExpression(BaseToken[] tokens)
    {
        if (tokens.Length <= 0) return "Expression is empty.";
        
        var initial = tokens.Select(t => t.RawRep).JoinStrings(" ");
        Result mainErr = $"Expression '{initial}' is invalid.";

        var variables = new Dictionary<string, (DynamicTryGet<object>, string)>(StringComparer.OrdinalIgnoreCase);
        var sb = new StringBuilder();
        uint tempId = 0;

        foreach (var token in tokens)
        {
            tempId++;
            Log.D($"parsing token {token.RawRep} ({token.GetType().AccurateName})");
            
            if (ParseToken(token, variables, sb, mainErr, tempId).HasErrored(out var err))
            {
                return mainErr + err;
            }
        }
        
        var expression = new Expression(sb.ToString());

        // NCalc only reads the expression when it first runs. Check it now, so a broken condition is reported
        // when the script loads instead of when that line finally runs.
        if (HasSyntaxErrors(expression))
        {
            return $"'{initial}' is not a complete math expression or condition. " +
                   "Check for a missing value or operator, or a typo.";
        }

        // Now we have the expression string and a variables dictionary.
        return new CompiledExpression(
            expression, 
            variables, 
            initial
        );
    }

    private static bool HasSyntaxErrors(Expression expression)
    {
        // The parser NCalc uses prints its own messages to the console. They mean nothing to a server owner,
        // and the error is reported through SER instead.
        var previousError = Console.Error;
        try
        {
            Console.SetError(TextWriter.Null);
            return expression.HasErrors();
        }
        finally
        {
            Console.SetError(previousError);
        }
    }

    /// <summary>
    ///     Players, references, collections and colors cannot be ordered, but they can be compared with
    ///     'is' and 'isnt'. NCalc compares values through <see cref="IComparable"/>, so they are wrapped in this.
    /// </summary>
    private sealed class SerOperand(Value value) : IComparable
    {
        public Value Value => value;

        public int CompareTo(object? other)
        {
            if (other is not SerOperand otherOperand)
            {
                throw new ArgumentException("A player, reference or collection was compared with another kind of value.");
            }

            return value.Equals(otherOperand.Value) ? 0 : 1;
        }

        public override string ToString() => value.ToString();
    }

    private static TryGet<object> ToOperand(Value value)
    {
        if (value.ToCSharpObject(null).HasErrored(out var error, out var obj))
        {
            return error;
        }

        return obj is IComparable ? obj : new SerOperand(value);
    }

    private static string Describe(object? value) => value switch
    {
        null => "nothing",
        decimal number => NumberValue.Format(number),
        TimeSpan duration => new DurationValue(duration).StringRep,
        string text => $"\"{text}\"",
        bool boolean => boolean ? "true" : "false",
        _ => value.ToString()
    };

    public class CompiledExpression
    {
        private readonly Expression _expression;
        private readonly Dictionary<string, (DynamicTryGet<object> value, string repr)> _parameters;
        private readonly string _rawRepresentation;
        private readonly Dictionary<string, object> _values = [];

        public CompiledExpression(
            Expression expression, 
            Dictionary<string, (DynamicTryGet<object>, string)> parameters,
            string rawRepresentation
        )
        {
            _expression = expression;
            _parameters = parameters;
            _rawRepresentation = rawRepresentation;
            _expression.Parameters = _values;
        }

        public TryGet<object> Evaluate()
        {
            _values.Clear();
            foreach (var (key, (getter, _)) in _parameters)
            {
                if (getter.Invoke().HasErrored(out var err, out var value))
                {
                    return err;
                }
                
                _values[key] = value;
            }

            // Text that holds a number is compared as a number when the other values are numbers, so
            // 5 > "10" is false and 1.5 is "1.5" is true. Otherwise NCalc would compare them as words.
            if (_values.Values.Any(value => value is decimal))
            {
                foreach (var key in _values.Keys.ToArray())
                {
                    if (_values[key] is string text && NumberToken.TryParseNumber(text, out var number))
                    {
                        _values[key] = number;
                    }
                }
            }
            
            string reason;
            try
            {
                if (_expression.Evaluate() is { } result)
                {
                    return result;
                }

                reason = DescribeFailure(null);
            }
            catch (Exception exception)
            {
                // Convert NCalc failures into SER's value-aware diagnostic below.
                reason = DescribeFailure(exception);
            }

            if (_values.Count <= 0)
            {
                return $"Expression '{_rawRepresentation}' could not be worked out. {reason}";
            }

            return $"Expression '{_rawRepresentation}' could not be worked out. {reason} Values used:\n" +
                   _values.Select((kvp, _) => $"- {_parameters[kvp.Key].repr} = {Describe(kvp.Value)}")
                       .JoinStrings("\n");
        }

        private string DescribeFailure(Exception? exception)
        {
            if (exception is DivideByZeroException) return "It divides by zero.";
            if (exception is OverflowException) return "The result is too big.";

            if (_values.Values.Any(value => value is SerOperand))
            {
                return "Players, references and collections can only be compared with 'is' or 'isnt' " +
                       "to another value of the same kind.";
            }

            if (_values.Values.Any(value => value is TimeSpan))
            {
                return "Durations can only be compared (for example 5s > 2s), not added or multiplied. " +
                       "Use the duration's properties, such as -> totalS, to do math with it.";
            }

            return "These values cannot be used together this way.";
        }
    }

    private static Result ParseToken(
        BaseToken token,
        Dictionary<string, (DynamicTryGet<object> value, string serRepr)> variables,
        StringBuilder sb, 
        Result mainErr,
        uint tempId)
    {
        switch (token)
        {
            case IValueToken valueToken:
            {
                var tmp = MakeTempName();
                
                // Math in parentheses is checked when the script loads, like the rest of the expression.
                if (token is ParenthesesToken { CompileError: { } parenthesesError })
                {
                    return parenthesesError;
                }

                if (valueToken.IsConstant)
                {
                    variables[tmp] = (
                        valueToken
                            .Value()
                            .OnSuccess(ToOperand, mainErr),
                        token.RawRep
                    );
                }
                else
                {
                    variables[tmp] = (
                        new(() => valueToken
                            .Value()
                            .OnSuccess(ToOperand, mainErr)),
                        token.RawRep
                    );
                }
                
                AppendRaw(tmp);
                return true;
            }
            case
            {
                RawRep: 
                    "==" or "!=" or ">" or ">=" or "<" or "<=" 
                    or "+" or "-" or "*" or "/" or "%" 
                    or "&&" or "||" 
                    or "invalid"
            }:
            {
                AppendRaw(token.RawRep);
                return true;
            }
            case { RawRep: "=" or "is" }:
            {
                AppendRaw("==");
                return true;
            }
            case { RawRep: "isnt" or "isn't" or "isnot" }:
            {
                AppendRaw("!=");
                return true;
            }
            case { RawRep: "and" }:
            {
                AppendRaw("&&");
                return true;
            }
            case { RawRep: "or" }:
            {
                AppendRaw("||");
                return true;
            }
            default:
            {
                return $"{token} cannot be used in an expression. Maybe you made a typo?";
            }
        }
        
        string MakeTempName()
        {
            return "value" + tempId.ToString(CultureInfo.InvariantCulture);
        }
        
        void AppendRaw(string value)
        {
            if (sb.Length > 0) sb.Append(' ');
            sb.Append(value);
        }
    }
}
