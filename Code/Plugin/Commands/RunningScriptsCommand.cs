using CommandSystem;
using LabApi.Features.Permissions;
using SER.Code.Extensions;
using SER.Code.Plugin.Commands.Interfaces;
using SER.Code.ScriptSystem;

namespace SER.Code.Plugin.Commands;

[CommandHandler(typeof(GameConsoleCommandHandler))]
[CommandHandler(typeof(RemoteAdminCommandHandler))]
public class RunningScriptsCommand : ICommand, IUsePermissions
{
    public bool Execute(ArraySegment<string> arguments, ICommandSender sender, out string response)
    {
        if (MainPlugin.RejectWhenInactive(out response))
        {
            return false;
        }

        if (!sender.HasAnyPermission(Permission))
        {
            response = "You do not have permission to see running scripts.";
            return false;
        }
        
        var runningCount = Script.RunningScripts.Len;
        response = (runningCount == 1 ? "There is 1 running script" : $"There are {runningCount} running scripts")
                   + Script.RunningScripts
                       .Select(s => s.Name)
                       .Aggregate(string.Empty, (a, b) => $"{a}\n> {b}");
        return true;
    }

    public string Command => "serrunning";
    public string[] Aliases => [];
    public string Description =>
        "Lists scripts executing right now. Use 'serstatus' to inspect registered script files.";
    public string Permission => "ser.run";
}
