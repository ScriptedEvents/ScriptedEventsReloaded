using Newtonsoft.Json.Linq;
using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.MethodSystem.BaseMethods.Synchronous;

namespace SER.Code.MethodSystem.Methods.DiscordMethods;

[UsedImplicitly]
// ReSharper disable once InconsistentNaming
public class Embed_CreateFooterMethod : ReferenceReturningMethod<Embed_CreateFooterMethod.DEmbedFooter>
{
    public class DEmbedFooter : JObject;
    
    public override string Description => "Creates a footer that can be used in discord embeds.";

    public override Argument[] ExpectedArguments { get; } =
    [
        new TextArgument("content")
        {
            Description = "Small text at the bottom of the embed."
        },
        new TextArgument("icon url")
        {
            DefaultValue = new(null, "none"),
            Description = "Small square image next to the footer text."
        }
    ];
    
    public override void Execute()
    {
        var footer = new DEmbedFooter
        {
            ["text"] = Args.GetText("content")
        };

        // Discord rejects the whole message if icon_url is present but empty, so only send it when given.
        if (Args.GetText("icon url") is { Length: > 0 } iconUrl) footer["icon_url"] = iconUrl;

        ReturnValue = footer;
    }
}