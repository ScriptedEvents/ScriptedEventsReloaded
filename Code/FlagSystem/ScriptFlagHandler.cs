using SER.Code.Exceptions;
using SER.Code.Extensions;
using SER.Code.FlagSystem.Flags;
using SER.Code.Helpers;
using SER.Code.Helpers.ResultSystem;
using SER.Code.ScriptSystem;
using SER.Code.ScriptSystem.Structures;
using SER.Code.TokenSystem.Structures;
using SER.Code.TokenSystem.Tokens;
using SER.Code.TokenSystem.Tokens.ValueTokens;

namespace SER.Code.FlagSystem;

public static class ScriptFlagHandler
{
    public static readonly Dictionary<ScriptName, List<Flag>> ScriptsFlags = [];
    public static Flag[] GetScriptFlags(ScriptName scriptName) => ScriptsFlags.TryGetValue(scriptName, out var flags)
        ? flags.ToArray()
        : [];
    
    internal static void Clear()
    {
        foreach (var scriptName in ScriptsFlags.Keys.ToArray())
        {
            UnregisterScript(scriptName);
        }
    }
    
    internal static Result RegisterScript(List<Line> scriptLinesWithFlags, ScriptName scriptName)
    {
        if (PrepareScript(scriptLinesWithFlags, scriptName).HasErrored(out var error, out var flags))
        {
            return error;
        }

        return BindScript(scriptName, flags);
    }

    internal static TryGet<List<Flag>> PrepareScript(List<Line> scriptLinesWithFlags, ScriptName scriptName)
    {
        Flag? currentFlag = null;
        List<Flag> parsedFlags = [];

        foreach (var line in scriptLinesWithFlags)
        {
            var tokens = line.Tokens;
            var name = tokens.Skip(1).FirstOrDefault()?.RawRep;
            if (name is null)
            {
                return $"Line {line.LineNumber}: Name of the flag is missing.";
            }
            
            // DurationValue.StringRep can contain spaces, so keep the parseable source token.
            // A trailing "# comment" is not part of the flag's values.
            var args = tokens.Skip(2)
                .TakeWhile(t => t is not CommentToken)
                .Select(t => t is DurationToken ? t.RawRep : t.BestStaticTextRepr())
                .ToArray();
            var prefix = tokens.FirstOrDefault();

            Result result;
            try
            {
                result = prefix switch
                {
                    FlagToken => HandleFlag(name, args, scriptName, parsedFlags, ref currentFlag).Result,
                    FlagArgumentToken => HandleFlagArgument(name, args, currentFlag),
                    _ => throw new CoreInvariantException($"{prefix} not flag or flag arg")
                };
            }
            catch (Exception exception)
            {
                // Flag handlers (including ones from other plugins) must not stop the whole
                // refresh. Report the exception as this script's error instead.
                Log.Error($"Unexpected exception while reading flags of script '{scriptName}':\n{exception}");
                return $"Line {line.LineNumber}: SER could not understand this line ({exception.Message}).";
            }
            
            if (result.HasErrored(out var error))
            {
                return $"Line {line.LineNumber}: {error}";
            }
        }

        return parsedFlags;
    }

    internal static Result BindScript(ScriptName scriptName, List<Flag> flags)
    {
        List<Flag> boundFlags = [];
        ScriptsFlags[scriptName] = flags;
        foreach (var flag in flags)
        {
            Result bindResult;
            try
            {
                bindResult = flag.Bind();
            }
            catch (Exception exception)
            {
                bindResult = $"Unexpected exception: {exception.Message}";
            }

            if (bindResult.HasErrored(out var error))
            {
                RollBack([flag]);
                RollBack(boundFlags);
                ScriptsFlags.Remove(scriptName);
                return $"Flag '{flag.Name}' failed to bind: {error}";
            }

            boundFlags.Add(flag);
        }

        return true;
    }

    internal static void UnregisterScript(ScriptName scriptName)
    {
        if (!ScriptsFlags.TryGetValue(scriptName, out var flags))
        {
            return;
        }

        RollBack(flags);
        ScriptsFlags.Remove(scriptName);
    }

    public static Result DoFlagsApproveExecution(Script scr, out bool mustReport)
    {
        mustReport = true;
        if (!ScriptsFlags.TryGetValue(scr.Name, out var scriptFlags))
        {
            return true;
        }

        foreach (var flag in scriptFlags)
        {
            if (flag.OnScriptRunning(scr, out mustReport).HasErrored(out var error))
            {
                Result rs = $"Flag '{flag.Name}' disallows script execution.";
                return rs + error;
            }
        }

        return true;
    }

    private static Result HandleFlagArgument(string argName, string[] arguments, Flag? currentFlag)
    {
        if (currentFlag is null)
        {
            return $"Tried to add argument '{argName}', but there is no valid flag above.";
        }

        var arg = currentFlag.Arguments.FirstOrDefault(arg => arg.Name == argName);
        if (string.IsNullOrEmpty(arg.Name))
        {
            return $"Flag {currentFlag.Name} does not accept a '{argName}' argument.";
        }

        if (arg.AddArgument(arguments).HasErrored(out var error))
        {
            return $"Error while handling flag argument '{argName}' for '{currentFlag.Name}': {error}";
        }

        return true;
    }

    private static TryGet<Flag> HandleFlag(
        string name,
        string[] arguments,
        ScriptName scriptName,
        List<Flag> parsedFlags,
        ref Flag? currentFlag)
    {
        var rs = $"Flag '{name}' failed when parsing.".AsError();
        
        if (Flag.TryGet(name, scriptName).HasErrored(out var getErr, out var flag))
        {
            return rs + getErr;
        }

        if (flag.InlineArgument.HasValue && flag.InlineArgument.Value.AddArgument(arguments).HasErrored(out var error))
        {
            return rs + error;
        }

        if (parsedFlags.Any(f => f.Name == flag.Name))
        {
            return rs + $"A '{flag.Name}' flag has been already registered once - one script cannot have two of the same flags.";
        }
        
        parsedFlags.Add(flag);
        currentFlag = flag;
        return flag;
    }

    private static void RollBack(IEnumerable<Flag> flags)
    {
        foreach (var flag in flags)
        {
            try
            {
                flag.Unbind();
            }
            catch (Exception exception)
            {
                Log.Error($"Failed to roll back flag '{flag.Name}': {exception.Message}");
            }
        }
    }
}











