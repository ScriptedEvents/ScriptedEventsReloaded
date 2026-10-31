using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.MethodSystem.BaseMethods.Synchronous;

namespace SER.Code.MethodSystem.Methods.HealthMethods;

[UsedImplicitly]
public class AddHumeMethod : SynchronousMethod
{
    public override string Description =>
        $"Adds hume shield to players, up to the player's max hume shield. Do not confuse this method with {NameOfMethod(typeof(SetHumeShieldMethod))}. " +
        "Humans and other roles without a hume shield have a max of 0, so nothing happens for them; " +
        $"use {NameOfMethod(typeof(SetHumeShieldMethod))} for them first.";

    public override Argument[] ExpectedArguments { get; } =
    [
        new PlayersArgument("players"),
        new FloatArgument("amount", 0)
    ];
    
    public override void Execute()
    {
        var players = Args.GetPlayers("players");
        var amount = Args.GetFloat("amount");
        
        players.ForEach(plr =>
        {
            plr.HumeShield = Math.Min(plr.MaxHumeShield, plr.HumeShield + amount);
        });
    }
}