using System.Diagnostics;
using SER.Code.ContextSystem.BaseContexts;
using SER.Code.Exceptions;
using SER.Code.Plugin;

namespace SER.Code.ScriptSystem;

/// <summary>
///     A script mistake that would otherwise freeze or crash the whole server, such as a loop without a
///     wait or a function that never stops calling itself. 'attempt' does not catch it, because catching
///     it would only let the same mistake run again.
/// </summary>
public class ScriptSafetyStop : ScriptRuntimeError
{
    public ScriptSafetyStop(RunnableContext context, string error) : base(context, error)
    {
    }

    public ScriptSafetyStop(string error) : base(error)
    {
    }
}

/// <summary>
///     Guards the server thread against scripts that never pause or never stop going deeper.
/// </summary>
/// <remarks>
///     Scripts run on the game's main thread. A loop that never yields freezes the server, and every
///     nested function call or synchronously started script adds native stack frames; too many of them
///     end in a StackOverflowException, which cannot be caught and kills the process.
/// </remarks>
public static class ScriptSafety
{
    /// <summary>
    ///     Function calls that may be running inside each other on the stack at once (all scripts together).
    /// </summary>
    public const int MaxFunctionDepth = 200;

    /// <summary>
    ///     Scripts that may be started inside each other without a pause (a script running itself, or an
    ///     event script triggering its own event while SafeScripts is off).
    /// </summary>
    public const int MaxNestedScriptSteps = 16;

    /// <summary>
    ///     How long a script may keep the server busy without any pause before SER stops it.
    ///     This applies whether SafeScripts is on or off.
    /// </summary>
    public const int MaxSecondsWithoutPause = 5;

    // With SafeScripts on, a loop that has not paused for this many passes or this long gives the server one frame.
    private const int SafePausePasses = 1000;
    private const long SafePauseMilliseconds = 5;

    private static readonly long MaxTicksWithoutPause = Stopwatch.Frequency * MaxSecondsWithoutPause;
    private static readonly long SafePauseTicks = Stopwatch.Frequency * SafePauseMilliseconds / 1000;

    // Thread-static so offline tools that compile and step scripts on worker threads keep separate counts.
    // These count frames that are on the native stack right now: they go up while a step is running and
    // back down when it returns, so a function or script that is waiting does not count.
    [ThreadStatic] private static int _functionFrames;
    [ThreadStatic] private static int _scriptSteps;

    private static bool SafeScriptsEnabled => MainPlugin.Instance?.Config?.SafeScripts is true;

    /// <summary>
    ///     Called when a script starts or continues after a pause.
    /// </summary>
    internal static void MarkResumed(Script script)
    {
        var now = Stopwatch.GetTimestamp();
        script.LastResumeTimestamp = now;
        script.SafePauseWindowStart = now;
        script.PassesSinceSafePause = 0;
    }

    /// <summary>
    ///     Called after every loop pass. Stops the script if it has kept the server busy for too long, and
    ///     returns true when the loop should give the server one frame (SafeScripts only).
    /// </summary>
    public static bool AfterLoopPass(Script script, RunnableContext loop)
    {
        var now = Stopwatch.GetTimestamp();
        CheckBusyTime(script, loop, now,
            $"SER stopped this script because this loop ran for {MaxSecondsWithoutPause} seconds without a wait. " +
            "Add a wait inside the loop, for example 'wait 1s'.");

        if (!SafeScriptsEnabled) return false;

        if (++script.PassesSinceSafePause < SafePausePasses && now - script.SafePauseWindowStart < SafePauseTicks)
        {
            return false;
        }

        script.PassesSinceSafePause = 0;
        script.SafePauseWindowStart = now;
        return true;
    }

    /// <summary>
    ///     Runs one step of a function body while counting it as a function frame on the stack.
    /// </summary>
    public static bool StepFunction(Func<bool> step)
    {
        _functionFrames++;
        try
        {
            return step();
        }
        finally
        {
            _functionFrames--;
        }
    }

    /// <summary>
    ///     Called when a function call starts.
    /// </summary>
    public static void BeforeFunctionCall(Script script, RunnableContext function, string functionName)
    {
        if (_functionFrames >= MaxFunctionDepth)
        {
            throw new ScriptSafetyStop(
                $"SER stopped this script because function '{functionName}' was called inside other function " +
                $"calls more than {MaxFunctionDepth} times without any of them finishing. Check the condition " +
                "that should stop the function from calling itself.");
        }

        CheckBusyTime(script, function, Stopwatch.GetTimestamp(),
            $"SER stopped this script because its functions ran for {MaxSecondsWithoutPause} seconds without a wait. " +
            "Check the condition that should stop the function from calling itself, or add a wait.");
    }

    /// <summary>
    ///     Returns an error when starting another script step now would nest scripts too deeply.
    /// </summary>
    public static string? TryEnterScriptStep()
    {
        if (_scriptSteps >= MaxNestedScriptSteps)
        {
            return "SER stopped this script because scripts started each other more than " +
                   $"{MaxNestedScriptSteps} times in a row without a pause. Check for a script that runs itself " +
                   "or triggers its own event, and add a wait before it does.";
        }

        _scriptSteps++;
        return null;
    }

    public static void ExitScriptStep()
    {
        if (_scriptSteps > 0) _scriptSteps--;
    }

    private static void CheckBusyTime(Script script, RunnableContext context, long now, string message)
    {
        // A script that was never started through its normal entry point has no start time yet.
        if (script.LastResumeTimestamp == 0)
        {
            MarkResumed(script);
            return;
        }

        if (now - script.LastResumeTimestamp > MaxTicksWithoutPause)
        {
            throw new ScriptSafetyStop(context, message);
        }
    }
}
