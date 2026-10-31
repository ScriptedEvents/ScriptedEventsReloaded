using LabApi.Features.Wrappers;
using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Exceptions;
using SER.Code.MethodSystem.BaseMethods.Synchronous;
using SER.Code.MethodSystem.Structures;

namespace SER.Code.MethodSystem.Methods.ItemMethods;

[UsedImplicitly]
public class AdvDropItemMethod : ReferenceReturningMethod<Pickup>, ICanError
{
    public override string Description =>
        "Drops an item from player inventory and returns a reference to the pickup object of that item.";

    public string[] ErrorReasons =>
    [
        "The item is no longer in a player's inventory (it was dropped, used or destroyed)."
    ];

    public override Argument[] ExpectedArguments { get; } =
    [
        new ReferenceArgument<Item>("item")
    ];

    public override void Execute()
    {
        var item = Args.GetReference<Item>("item");

        // Without this check the game would spawn a copy of an item that was already dropped or used.
        if (ItemOwnership.GetHolder(item) is null)
            throw new ScriptRuntimeError(this, ErrorReasons[0]);

        ReturnValue = item.DropItem();
    }
}