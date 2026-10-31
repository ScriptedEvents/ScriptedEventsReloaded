using LabApi.Features.Wrappers;
using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Exceptions;
using SER.Code.Extensions;
using SER.Code.Helpers;
using SER.Code.MethodSystem.BaseMethods.Synchronous;
using SER.Code.MethodSystem.Structures;

namespace SER.Code.MethodSystem.Methods.CallvoteMethods;

[UsedImplicitly]
// ReSharper disable once InconsistentNaming
public class Vote_StartMethod : SynchronousMethod, IDependOnFramework, ICanError
{
    public FrameworkBridge.Type DependsOn => FrameworkBridge.Type.Callvote;
    
    public override string Description => "Starts a vote. The script does not wait for the result.";

    public string[] ErrorReasons =>
    [
        "Another vote is already running and the Callvote queue is off.",
        "The Callvote vote queue is full or paused.",
        "The asking player has already started the most votes allowed this round."
    ];

    public override Argument[] ExpectedArguments { get; } =
    [
        new TextArgument("question"),
        new PlayerArgument("player asking")
        {
            Description = "Use _ if there isn't a specific player asking the question.",
            DefaultValue = new(null, "general question")
        },
        new ReferenceArgument<Vote_CreateOptionMethod.VoteOption>("options")
        {
            Description = "The options for the vote.",
            ConsumesRemainingValues = true
        }
    ];

    public override void Execute()
    {
        var question = Args.GetText("question");
        var askingPlayer = Args.GetPlayer("player asking").MaybeNull() ?? Server.Host!;
        var rawOptions = Args.GetRemainingArguments<
            Vote_CreateOptionMethod.VoteOption, 
            ReferenceArgument<Vote_CreateOptionMethod.VoteOption>>("options");
        
        try
        {
            VoteStarter.Start(askingPlayer, question, rawOptions, null);
        }
        catch (InvalidOperationException e)
        {
            throw new ScriptRuntimeError(this, e.Message);
        }
    }
}
