namespace SER.Code.MethodSystem.Methods.DiscordMethods;

internal static class DiscordWebhook
{
    /// <summary>
    /// Shown in errors instead of the webhook URL. The URL contains the webhook token, which must not end up in
    /// logs or replies.
    /// </summary>
    public const string ShownAddress = "The Discord webhook";

    private static readonly string[] Hosts =
    [
        "discord.com",
        "discordapp.com",
        "canary.discord.com",
        "ptb.discord.com",
        "canary.discordapp.com",
        "ptb.discordapp.com"
    ];

    /// <summary>
    /// Accepts webhook URLs copied from Discord, including the discordapp.com, canary and ptb addresses and
    /// versioned API paths such as /api/v10/webhooks/.
    /// </summary>
    public static bool IsValidUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
            return false;

        if (!Hosts.Contains(uri.Host.ToLowerInvariant()))
            return false;

        var segments = uri.AbsolutePath.Split(['/'], StringSplitOptions.RemoveEmptyEntries);
        if (segments.Length < 3 || segments[0] != "api")
            return false;

        var index = 1;
        if (segments[index].Length > 1 && segments[index][0] == 'v' && segments[index].Skip(1).All(char.IsDigit))
            index++;

        return segments.Length > index && segments[index] == "webhooks";
    }
}
