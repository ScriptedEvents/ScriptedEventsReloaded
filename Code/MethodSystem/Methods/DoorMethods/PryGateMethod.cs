using MapGeneration.Distributors;
using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.MethodSystem.BaseMethods.Synchronous;

namespace SER.Code.MethodSystem.Methods.DoorMethods;

[UsedImplicitly]
public class PryGateMethod : SynchronousMethod
{
    public override string Description => "Pries a gate.";

    public override Argument[] ExpectedArguments =>
    [
        new GateArgument("gate"),
        new BoolArgument("should play effects")
        {
            DefaultValue = new(false, "does not play button effects"),
            Description = "Whether to play gate button effects when pried."
        }
    ];

    public override void Execute()
    {
        var gate = Args.GetGate("gate");
        var playEffects = Args.GetBool("should play effects");

        if (gate.IsOpened || gate.ExactState != 0f || gate.Base.IsBeingPried) return;

        if (playEffects)
        {
            gate.PlayPermissionDeniedAnimation();
            gate.PlayLockBypassDeniedSound();
        }

        // Spawn pickups in case a player goes through the gate. This should not duplicate pickups if the gate gets opened properly later.
        SpawnablesDistributorBase.ServerSpawnForAllDoor(gate.Base);

        gate.Pry();

        // Gate.Pry only plays the animation. Mark the gate as being pried on the server too, like SCP-096 does,
        // so players cannot use it and PryGate cannot restart it until the animation ends.
        gate.Base._remainingPryCooldown = gate.Base._pryAnimDuration;
        gate.Base._isBeingPried = true;
    }
}