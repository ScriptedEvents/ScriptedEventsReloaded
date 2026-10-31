using SER.Code.Exceptions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.TokenSystem.Structures;
using StringBuilder = System.Text.StringBuilder;

namespace SER.Code.TokenSystem.Slices;

public class CollectionSlice : Slice
{
    /// <summary>
    ///     How many brackets and texts may be inside each other in one value. Every level is read again
    ///     on its own, so very deep nesting could overflow the stack while the script loads.
    /// </summary>
    public const int MaxNesting = 32;

    private bool _ignoreNext = false;
    private bool _tooDeep = false;
    private char _previous = '\0';
    private readonly Stack<CollectionSliceInfo> _contexts = new();
    private readonly StringBuilder _value = new();
    private readonly CollectionSliceInfo _rootInfo;

    public CollectionBrackets Type => _rootInfo.Type;
    public override string Value => _value.ToString();

    public record CollectionSliceInfo(char Start, char End, CollectionBrackets Type);

    public static readonly CollectionSliceInfo[] CollectionSliceInfos =
    [
        new('{', '}', CollectionBrackets.Curly),
        new('(', ')', CollectionBrackets.Round),
        new('"', '"', CollectionBrackets.Quotes)
    ];

    public static readonly HashSet<char> CollectionStarters = CollectionSliceInfos
        .Select(i => i.Start)
        .ToHashSet();

    /// <summary>
    ///     True when a '~{' in text was read as the start of an escaped {...} block.
    /// </summary>
    public bool HasTildeBrace { get; private set; }

    /// <summary>
    ///     True when '~{' in text is read as a plain '{' that needs no closing '}'.
    /// </summary>
    public bool TildeBraceIsPlain { get; }

    /// <param name="startChar">The opening character.</param>
    /// <param name="tildeBraceIsPlain">
    ///     Read '~{' in text as a plain '{'. Used when reading it as the start of a ~{...} block left the
    ///     value unclosed, for example in "Press ~{ to open".
    /// </param>
    public CollectionSlice(char startChar, bool tildeBraceIsPlain = false) : base(startChar)
    {
        TildeBraceIsPlain = tildeBraceIsPlain;
        if (!CollectionStarters.Contains(startChar))
            throw new CoreInvariantException();

        _rootInfo = CollectionSliceInfos.First(i => i.Start == startChar);
        _contexts.Push(_rootInfo);
    }

    public override bool CanContinueAfterAdd(char c)
    {
        PrivateRawRepresentation.Append(c);
        var previous = _previous;
        _previous = c;
        
        if (_ignoreNext)
        {
            _ignoreNext = false;
            _value.Append(c);
            return true;
        }

        if (c == '`')
        {
            _ignoreNext = true;
            
            // Preserve the existing collection token shape for backward-compatible parsing.
            if (Type is not CollectionBrackets.Quotes)
            {
                _value.Append(c);
            }
            
            return true;
        }
        
        var current = _contexts.Peek();
        
        if (c == current.End)
        {
            _contexts.Pop();
            
            if (_contexts.Count == 0)
            {
                return false;
            }

            _value.Append(c);
            return true;
        }
        
        var opener = CollectionSliceInfos.FirstOrDefault(i => i.Start == c);
        if (opener != null)
        {
            if (current.Type == CollectionBrackets.Quotes)
            {
                if (opener.Type == CollectionBrackets.Curly)
                {
                    // '~{' is the documented way to write a plain '{'. It is first read as an escaped ~{...}
                    // block (which may contain text with quotes); see Tokenizer.SliceLine for the lone '~{'.
                    if (previous != '~')
                    {
                        Push(opener);
                    }
                    else if (!TildeBraceIsPlain)
                    {
                        HasTildeBrace = true;
                        Push(opener);
                    }
                }
            }
            else
            {
                Push(opener);
            }
        }

        _value.Append(c);
        return true;
    }

    private void Push(CollectionSliceInfo info)
    {
        // Keep counting so the brackets still match up; the error is reported once the value ends.
        if (_contexts.Count >= MaxNesting) _tooDeep = true;
        _contexts.Push(info);
    }

    public override Result VerifyState()
    {
        if (_tooDeep)
        {
            return $"This line has more than {MaxNesting} brackets or texts inside each other. " +
                   "Split it into smaller steps using variables.";
        }

        if (_contexts.Count == 0) return true;

        return _contexts.Peek().Type switch
        {
            CollectionBrackets.Quotes => $"The text {RawRep} is missing its closing quote (\").",
            CollectionBrackets.Curly => $"{RawRep} is missing a closing '}}'.",
            _ => $"{RawRep} is missing a closing ')'."
        };
    }
}
