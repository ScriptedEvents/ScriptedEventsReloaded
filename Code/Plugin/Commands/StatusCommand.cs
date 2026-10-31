using System.Text;
using CommandSystem;
using LabApi.Features.Permissions;
using SER.Code.FileSystem;
using SER.Code.Plugin.Commands.Interfaces;

namespace SER.Code.Plugin.Commands;

[CommandHandler(typeof(GameConsoleCommandHandler))]
[CommandHandler(typeof(RemoteAdminCommandHandler))]
public class StatusCommand : ICommand, IUsePermissions
{
    private const int DefaultLimit = 10;

    public bool Execute(ArraySegment<string> arguments, ICommandSender sender, out string response)
    {
        if (MainPlugin.RejectWhenInactive(out response))
        {
            return false;
        }

        if (!sender.HasAnyPermission(Permission))
        {
            response = "You do not have permission to inspect SER scripts.";
            return false;
        }

        try
        {
            FileSystem.FileSystem.UpdateScriptPathCollection(false);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            response = $"SER could not scan its script directory: {exception.Message}";
            return false;
        }

        var firstArgument = arguments.FirstOrDefault();
        var showAll = string.Equals(firstArgument, "all", StringComparison.OrdinalIgnoreCase);
        // 'serstatus <name>' shows every entry whose file or folder name contains that text.
        var filter = !showAll && !string.IsNullOrWhiteSpace(firstArgument) ? firstArgument!.Trim() : null;
        var limit = showAll || filter is not null ? int.MaxValue : DefaultLimit;

        bool Matches(string text) =>
            filter is null || text.IndexOf(filter, StringComparison.OrdinalIgnoreCase) >= 0;

        bool PathMatches(string path) => Matches(Path.GetFileName(path.TrimEnd('/', '\\')));

        var accepted = ScriptCatalog.GetAcceptedScripts().Where(item => Matches(item.FileName)).ToArray();
        var failed = ScriptCatalog.GetFailedScripts().Where(item => Matches(item.FileName)).ToArray();
        var disabled = FileSystem.FileSystem.DisabledScriptPaths.Where(PathMatches).ToArray();
        var disabledDirectories = FileSystem.FileSystem.DisabledScriptDirectoryPaths.Where(PathMatches).ToArray();
        var skippedLinks = FileSystem.FileSystem.SkippedLinkDirectoryPaths.Where(PathMatches).ToArray();
        var duplicates = FileSystem.FileSystem.DuplicateScriptPaths
            .Where(pair => Matches(pair.Key))
            .ToDictionary(pair => pair.Key, pair => pair.Value);

        var output = new StringBuilder();
        output.AppendLine("SER script status");
        output.AppendLine($"Version: {MainPlugin.BuildVersion}");
        output.AppendLine($"Directory: {FileSystem.FileSystem.MainDirPath}");
        if (filter is not null)
        {
            output.AppendLine($"Showing only names that contain '{filter}'.");
        }
        output.AppendLine(
            $"Accepted: {accepted.Length} | Failed: {failed.Length} | " +
            $"Disabled by #: {disabled.Length} file(s), {disabledDirectories.Length} folder(s) | " +
            $"Skipped links: {skippedLinks.Length} | Name conflicts: {duplicates.Count}");

        AppendLimited(
            output,
            "Accepted scripts",
            accepted.Select(item =>
                $"> {item.FileName} ({item.Sections} section(s), {item.FlagBindings} flag binding(s))\n  {item.Path}"),
            limit);
        AppendLimited(
            output,
            "Failed candidates",
            failed.Select(item =>
                $"> {item.FileName}: {item.Error}\n  {item.Path}\n  " +
                (item.PreviousVersionActive
                    ? "Previous accepted version is active."
                    : "No active version.")),
            limit);
        AppendLimited(output, "Disabled files", disabled.Select(path => $"> {path}"), limit);
        AppendLimited(output, "Excluded folders", disabledDirectories.Select(path => $"> {path}"), limit);
        AppendLimited(output, "Skipped linked folders", skippedLinks.Select(path => $"> {path}"), limit);
        AppendLimited(
            output,
            "Conflicting names",
            duplicates.Select(pair =>
                $"> {pair.Key}\n" + string.Join("\n", pair.Value.Select(path => $"  {path}"))),
            limit);

        var totalShown = accepted.Length + failed.Length + disabled.Length + disabledDirectories.Length +
                         skippedLinks.Length + duplicates.Count;
        if (filter is not null && totalShown == 0)
        {
            output.AppendLine();
            output.Append($"No script file or folder name contains '{filter}'.");
        }

        if (!showAll && filter is null && new[]
                {
                    accepted.Length, failed.Length, disabled.Length, disabledDirectories.Length,
                    skippedLinks.Length, duplicates.Count
                }
                .Any(count => count > DefaultLimit))
        {
            output.AppendLine();
            output.Append("Use 'serstatus all' to show every entry, or 'serstatus NAME' to find one script.");
        }

        response = output.ToString().TrimEnd();
        return failed.Length == 0 && duplicates.Count == 0;
    }

    private static void AppendLimited(
        StringBuilder output,
        string heading,
        IEnumerable<string> entries,
        int limit)
    {
        var materialized = entries.ToArray();
        if (materialized.Length == 0)
        {
            return;
        }

        output.AppendLine();
        output.AppendLine($"{heading}:");
        foreach (var entry in materialized.Take(limit))
        {
            output.AppendLine(entry);
        }

        if (materialized.Length > limit)
        {
            output.AppendLine($"> ... and {materialized.Length - limit} more");
        }
    }

    public string Command => "serstatus";
    public string[] Aliases => ["serlist"];
    public string Description =>
        "Shows accepted, failed, disabled, excluded, linked, and conflicting scripts. " +
        "Add a name to show only matching scripts, or 'all' to show every entry.";
    public string Permission => "ser.run";
}
