using CommandSystem;

namespace SER.Code.Plugin.Commands.HelpSystem;

[CommandHandler(typeof(GameConsoleCommandHandler))]
[CommandHandler(typeof(RemoteAdminCommandHandler))]
public class HelpCommand : ICommand
{
    public string Command => MainPlugin.HelpCommandName;
    public string[] Aliases => [];
    public string Description => "Shows SER help: first steps, methods, events, flags and more.";

    public bool Execute(ArraySegment<string> arguments, ICommandSender sender, out string response)
    {
        if (MainPlugin.RejectWhenInactive(out response))
        {
            return false;
        }

        if (arguments.Count > 0)
        {
            return DocsProvider.GetGeneralOutput(arguments, sender, out response, DocsFormat.PlainText);
        }

        response = DocsProvider.GetOptionsList(DocsFormat.PlainText);
        return true;
    }
}











