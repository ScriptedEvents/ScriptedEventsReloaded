using Interactables.Interobjects.DoorUtils;
using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.MethodSystem.BaseMethods.Synchronous;

namespace SER.Code.MethodSystem.Methods.ElevatorMethods;

[UsedImplicitly]
public class UnlockElevatorMethod : SynchronousMethod
{
    public override string Description => "Unlocks elevators. Without a lock reason, removes every lock, including warhead and lockdown locks.";

    public override Argument[] ExpectedArguments { get; } =
    [
        new ElevatorsArgument("elevators"),
        new EnumArgument<DoorLockReason>("lockReason")
        {
            DefaultValue = new(null, "every lock reason"),
            Description = "Only remove this lock reason, matching the one used in LockElevator."
        }
    ];
    
    public override void Execute()
    {
        var elevators = Args.GetElevators("elevators");
        var lockReason = Args.GetNullableEnum<DoorLockReason>("lockReason");
        var reasons = lockReason is { } reason
            ? [reason]
            : Enum.GetValues(typeof(DoorLockReason)).Cast<DoorLockReason>()
                .Where(value => value != 0)
                .ToArray();

        foreach (var elevator in elevators)
        {
            foreach (var reasonToRemove in reasons)
            {
                elevator.Base.ServerLockAllDoors(reasonToRemove, false);
            }
        }
    }
}