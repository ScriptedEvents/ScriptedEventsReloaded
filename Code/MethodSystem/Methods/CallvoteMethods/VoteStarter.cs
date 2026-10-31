using System.Collections;
using System.Reflection;
using Callvote;
using Callvote.API;
using Callvote.API.VoteTemplate;
using Callvote.Features;
using Callvote.Features.Enums;
using LabApi.Features.Wrappers;

namespace SER.Code.MethodSystem.Methods.CallvoteMethods;

/// <summary>
/// Every Callvote type stays inside these method bodies. Do not add fields, lambdas, LINQ or iterators that use
/// Callvote types here: SER must keep loading when Callvote is not installed (see Vote_StartAndWaitMethod).
/// </summary>
internal static class VoteStarter
{
    /// <summary>
    /// Starts or queues a vote.
    /// </summary>
    /// <returns>The vote as a plain object, used with <see cref="IsActiveOrQueued"/>.</returns>
    /// <exception cref="InvalidOperationException">Callvote refused the vote. The message is meant for the script author.</exception>
    public static object Start(
        Player askingPlayer,
        string question,
        IEnumerable<Vote_CreateOptionMethod.VoteOption> rawOptions,
        Action<string>? onComplete)
    {
        if (VoteHandler.IsVoteActive && CallvotePlugin.Instance?.Config is { EnableQueue: false })
        {
            throw new InvalidOperationException(
                "Another vote is already running. Wait until it ends, or set enable_queue to true in the Callvote config.");
        }

        var voteOptions = new HashSet<VoteOption>();
        foreach (var o in rawOptions)
        {
            voteOptions.Add(new VoteOption(o.Option, o.DisplayText));
        }

        Action<Vote>? callback = null;
        if (onComplete is not null)
        {
            callback = new VoteResultCallback(onComplete).Invoke;
        }

        var voting = new CustomVote(
            askingPlayer,
            question,
            $"SER.{question}",
            callback,
            voteOptions
        );

        var status = VoteHandler.CallVote(voting);
        switch (status)
        {
            case CallVoteStatus.VoteStarted:
            case CallVoteStatus.VoteEnqueued:
                return voting;
            case CallVoteStatus.VoteInProgress:
                throw new InvalidOperationException("Another vote is already running. Wait until it ends.");
            case CallVoteStatus.QueueIsFull:
                throw new InvalidOperationException("The vote queue is full. Wait until a vote ends.");
            case CallVoteStatus.QueueDisabled:
                throw new InvalidOperationException("The vote queue is paused, so new votes cannot be added right now.");
            case CallVoteStatus.MaxedCallVotes:
                throw new InvalidOperationException(
                    "The asking player has already started the most votes allowed this round " +
                    "(max_amount_of_votes_per_round in the Callvote config). Players with the cv.bypass permission have no limit.");
            default:
                throw new InvalidOperationException($"Callvote did not start the vote ({status}).");
        }
    }

    /// <summary>
    /// Returns true while the vote is running or still waiting in the queue.
    /// </summary>
    public static bool IsActiveOrQueued(object vote)
    {
        if (vote is not Vote v) return false;
        if (ReferenceEquals(VoteHandler.CurrentVote, v)) return true;

        // VoteHandler.VoteQueue is read through reflection: its Queue<T> type comes from a different mscorlib
        // than the one SER builds against, so the property cannot be used directly.
        if (typeof(VoteHandler).GetProperty("VoteQueue", BindingFlags.Public | BindingFlags.Static)
                ?.GetValue(null) is not IEnumerable queue)
        {
            // Cannot check the queue; assume the vote is still waiting so a queued vote is not ended early.
            return true;
        }

        foreach (var queued in queue)
        {
            if (ReferenceEquals(queued, v)) return true;
        }

        return false;
    }

    /// <summary>
    /// Returns true while the vote is the one players are currently voting in.
    /// </summary>
    public static bool IsRunning(object vote) => vote is Vote v && ReferenceEquals(VoteHandler.CurrentVote, v);

    /// <summary>
    /// How long Callvote lets players vote, in seconds.
    /// </summary>
    public static float VoteDurationSeconds() => CallvotePlugin.Instance?.Config?.VoteDuration ?? 30;

    // A named class instead of a lambda, so no compiler-generated class holds Callvote types.
    private sealed class VoteResultCallback(Action<string> onComplete)
    {
        public void Invoke(Vote vote)
        {
            int maxValue = 0;
            foreach (var val in vote.Counter.Values)
            {
                if (val > maxValue) maxValue = val;
            }

            List<string> topKeys = [];
            foreach (var kvp in vote.Counter)
            {
                if (kvp.Value == maxValue)
                {
                    topKeys.Add(kvp.Key.Option);
                }
            }

            // Nobody voted: every option has 0 votes, which is not a real tie.
            string finalResult = maxValue == 0 || topKeys.Count == 0
                ? "none"
                : topKeys.Count > 1 ? "tie" : topKeys[0];
            onComplete(finalResult);
        }
    }
}
