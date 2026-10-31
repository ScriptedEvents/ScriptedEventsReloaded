using SER.Code.Helpers.ResultSystem;

namespace SER.Code.TokenSystem.Slices;

/// <summary>
///     The rest of a line after "# ". Comment text is never read as values, so quotes and brackets in it
///     do not have to be closed.
/// </summary>
public class CommentSlice(char startChar) : Slice(startChar)
{
    public override string Value => RawRep;

    public override bool CanContinueAfterAdd(char c)
    {
        PrivateRawRepresentation.Append(c);
        return true;
    }

    public override Result VerifyState()
    {
        return true;
    }
}
