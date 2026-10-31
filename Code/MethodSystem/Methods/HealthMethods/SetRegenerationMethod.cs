using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.MethodSystem.BaseMethods.Synchronous;

namespace SER.Code.MethodSystem.Methods.HealthMethods;

[UsedImplicitly]
public class SetRegenerationMethod : SynchronousMethod
{
    public override string Description => "Adds health regeneration to players.";

    public override Argument[] ExpectedArguments =>
    [
        new PlayersArgument("players"),
        new FloatArgument("regeneration rate")
        {
            Description = "Health restored per second."
        },
        new DurationArgument("regeneration duration")
        {
            Description = "How long the regeneration lasts, for example 10s."
        }
    ];
    
    public override void Execute()
    {
        var players = Args.GetPlayers("players");
        var regenerationRate = Args.GetFloat("regeneration rate");
        var regenerationDuration = (float)Args.GetDuration("regeneration duration").TotalSeconds;
        players.ForEach(plr => plr.AddRegeneration(regenerationRate, regenerationDuration));
    }
}