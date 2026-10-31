using CommandSystem;

namespace SER.Code.Plugin.Commands;

[CommandHandler(typeof(GameConsoleCommandHandler))]
public class ExamplesCommand : ICommand
{
    public bool Execute(ArraySegment<string> arguments, ICommandSender sender, out string response)
    {
        if (MainPlugin.RejectWhenInactive(out response))
        {
            return false;
        }

        var summary = FileSystem.FileSystem.GenerateExamples();
        response =
            $"Example generation finished: {summary.Created} created, {summary.AlreadyExisted} already existed.\n" +
            $"Directory: {summary.DirectoryPath}\n" +
            "Examples start with '#', so they stay off. Remove the leading '#' from a file name " +
            "(or copy it to a name without '#'), then run 'serreload'.\n" +
            "To turn on the Event Pack, rename the '#EventPack' folder to 'EventPack'.";

        if (summary.AlreadyExisted > 0)
        {
            response += "\nExisting example files were left unchanged. " +
                        "Delete them and run 'serexamples' again to get the current versions.";
        }
        return true;
    }

    public string Command => "serexamples";
    public string[] Aliases => [];
    public string Description => "Server console only. Creates example scripts that stay off until you turn them on.";
}
