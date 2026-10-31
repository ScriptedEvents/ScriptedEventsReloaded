using LabApi.Features.Wrappers;
using MapGeneration;
using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Exceptions;
using SER.Code.Extensions;
using SER.Code.MethodSystem.BaseMethods.Synchronous;
using SER.Code.MethodSystem.Structures;

namespace SER.Code.MethodSystem.Methods.RoomMethods;

[UsedImplicitly]
public class GetRoomByNameMethod : ReferenceReturningMethod<Room>, IAdditionalDescription
{
    public override string Description => "Returns a reference to a room which has the provided name.";

    public string AdditionalDescription =>
        "If more than one room matches the provided name, a random room will be returned.";

    public override Argument[] ExpectedArguments { get; } =
    [
        new EnumArgument<RoomName>("room name")
    ];

    public override void Execute()
    {
        var roomName = Args.GetEnum<RoomName>("room name");
        var matchingRooms = Room.List.Where(r => r.Name == roomName).ToArray();
        var room = matchingRooms.Length > 0 ? matchingRooms.GetRandomValue() : null;
        if (room is null)
        {
            throw new ScriptRuntimeError(this, $"No room found with the provided name '{roomName}'.");
        }
        
        ReturnValue = room;
    }
}