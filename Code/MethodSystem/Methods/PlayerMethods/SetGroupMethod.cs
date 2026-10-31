using LabApi.Features.Wrappers;
using SER.Code.Exceptions;
using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.MethodSystem.BaseMethods.Synchronous;

namespace SER.Code.MethodSystem.Methods.PlayerMethods;

[UsedImplicitly]
public class SetGroupMethod : SynchronousMethod
{
    public override string Description => "Sets or removes the Remote Admin group of the specified players.";
    
    public override Argument[] ExpectedArguments { get; } = 
    [
        new PlayersArgument("players"),
        new TextArgument("group")
        {
            Description = "The group name from the server's Remote Admin config, or NONE to remove the group."
        }
    ];

    public override void Execute()
    {
        string group = Args.GetText("group");
        var players = Args.GetPlayers("players");

        UserGroup? userGroup = null;
        if (!string.Equals(group, "NONE", StringComparison.OrdinalIgnoreCase))
        {
            // The game returns null for an unknown name, which would silently remove the player's rank.
            userGroup = ServerStatic.PermissionsHandler.GetGroup(group)
                ?? throw new ScriptRuntimeError(this,
                    $"There is no Remote Admin group named '{group}'. Check the group names in the server's " +
                    "Remote Admin config (they are case-sensitive), or use NONE to remove the group.");
        }

        foreach (Player plr in players)
        {
            plr.UserGroup = userGroup;
        }
    }
}