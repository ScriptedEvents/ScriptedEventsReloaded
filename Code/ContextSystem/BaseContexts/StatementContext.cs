using SER.Code.ContextSystem.Structures;
using SER.Code.Helpers;
using SER.Code.VariableSystem.Bases;

namespace SER.Code.ContextSystem.BaseContexts;

public abstract class StatementContext : YieldingContext
{
    public readonly List<RunnableContext> Children = [];
    public uint? EndLine;

    // Ephemeral variables created while no body run was active. Normally they belong to the body run.
    private readonly List<EphemeralEntry> _unownedEphemerals = [];

    /// <summary>
    ///     An ephemeral variable and the variable with the same name that it hid, which is put back when
    ///     the ephemeral variable is removed.
    /// </summary>
    protected readonly record struct EphemeralEntry(Variable Added, Variable? Hidden);

    // The body run that is executing right now. A function can call itself, so the same statement
    // can be in the middle of several runs at once. Each run keeps its own stop state, and only the
    // innermost (most recently started) run receives control messages.
    private BodyRun? _activeRun;

    /// <summary>
    ///     Tracks a single run of a statement's body.
    /// </summary>
    protected sealed class BodyRun
    {
        /// <summary>
        ///     The control message ('continue', 'break' or 'return') that stopped this run early, if any.
        /// </summary>
        public ParentContextControlMessage? StoppedBy { get; set; }

        /// <summary>
        ///     Ephemeral variables created during this run, in the order they were created.
        /// </summary>
        public List<EphemeralEntry> Ephemerals { get; } = [];
    }

    public void SendControlMessage(ParentContextControlMessage msg)
    {
        Log.Debug($"{this} has received control message: {msg}");

        // Every control message ends the body that is currently running, so its remaining lines must not run.
        if (_activeRun is { StoppedBy: null } run)
        {
            run.StoppedBy = msg;
        }

        OnReceivedControlMessageFromChild(msg);
    }

    protected virtual void OnReceivedControlMessageFromChild(ParentContextControlMessage msg)
    {
        ParentContext?.SendControlMessage(msg);
    }

    [MustDisposeResource]
    protected IEnumerator<float> RunChildren(Func<bool>? endCond = null)
    {
        return RunChildren(new BodyRun(), endCond);
    }

    /// <summary>
    ///     Runs the children, stopping early when one of them sends a control message to this statement.
    ///     Inspect <see cref="BodyRun.StoppedBy"/> afterward to see why the run stopped.
    /// </summary>
    [MustDisposeResource]
    protected IEnumerator<float> RunChildren(BodyRun run, Func<bool>? endCond = null)
    {
        // If we can run the whole thing synchronously right now, do it.
        // This still bypasses allocating OUR state machine.
        return RunChildrenInternal(run, endCond) ?? Enumerable.Empty<float>().GetEnumerator();
    }

    private static bool ShouldLeave(BodyRun run, Func<bool>? endCond)
    {
        return run.StoppedBy is not null || endCond?.Invoke() is true;
    }

    // The compiler only builds a state machine for this helper method
    private IEnumerator<float>? RunChildrenInternal(BodyRun run, Func<bool>? endCond)
    {
        var previousRun = _activeRun;
        _activeRun = run;
        var handedOff = false;
        try
        {
            for (int i = 0; i < Children.Count; i++)
            {
                if (ShouldLeave(run, endCond)) break;

                var child = Children[i];
                switch (child)
                {
                    case StandardContext sc:
                        sc.Run();
                        continue;

                    case YieldingContext:
                        // We hit a yielding context, so we MUST yield.
                        // We pass the remaining index so we know where to resume.
                        handedOff = true;
                        return RunChildrenYielding(i, run, endCond);
                }
            }

            return null;
        }
        finally
        {
            // The yielding runner makes the run active again when it starts, and cleans up when it ends.
            _activeRun = previousRun;
            if (!handedOff) WipeEphemeralVariables(run.Ephemerals);
        }
    }

    // This handles the heavy lifting ONLY when a yield is actually encountered
    private IEnumerator<float> RunChildrenYielding(int startIndex, BodyRun run, Func<bool>? endCond)
    {
        var previousRun = _activeRun;
        _activeRun = run;
        try
        {
            for (int i = startIndex; i < Children.Count; i++)
            {
                if (ShouldLeave(run, endCond)) yield break;

                var child = Children[i];
                switch (child)
                {
                    case StandardContext sc:
                        sc.Run();
                        continue;

                    case YieldingContext yc:
                    {
                        using var coro = yc.Run();
                        while (coro.MoveNext())
                        {
                            if (ShouldLeave(run, endCond)) yield break;
                            yield return coro.Current;
                        }
                        break;
                    }
                }
            }
        }
        finally
        {
            // Runs on normal completion, on errors, and when the run is abandoned early.
            _activeRun = previousRun;
            WipeEphemeralVariables(run.Ephemerals);
        }
    }

    /// <param name="variable">The ephemeral variable that was just created.</param>
    /// <param name="hidden">The variable with the same name that existed before, which is put back afterward.</param>
    public void MarkVariableAsEphemeral(Variable variable, Variable? hidden = null)
    {
        // Kept per body run, so a function calling itself cannot remove the ephemeral variables of the outer call.
        (_activeRun?.Ephemerals ?? _unownedEphemerals).Add(new EphemeralEntry(variable, hidden));
    }

    private void WipeEphemeralVariables(List<EphemeralEntry> entries)
    {
        if (entries.Count is 0) return;

        // Undo in reverse order, so a name made ephemeral twice ends with its original variable.
        for (var i = entries.Count - 1; i >= 0; i--)
        {
            var (added, hidden) = entries[i];
            if (hidden is not null)
            {
                Script.AddLocalVariable(hidden);
            }
            else
            {
                Script.RemoveLocalVariable(added);
            }
        }

        entries.Clear();
    }

    protected override void OnEndedExecution()
    {
        WipeEphemeralVariables(_unownedEphemerals);
    }
}
