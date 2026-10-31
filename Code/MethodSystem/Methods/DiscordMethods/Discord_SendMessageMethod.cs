using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Exceptions;
using SER.Code.MethodSystem.BaseMethods.Yielding;
using SER.Code.MethodSystem.Methods.HTTPMethods;
using SER.Code.MethodSystem.Structures;

namespace SER.Code.MethodSystem.Methods.DiscordMethods;

[UsedImplicitly]
// ReSharper disable once InconsistentNaming
public class Discord_SendMessageMethod : YieldingMethod, ICanError
{
    public override string Description => "Sends a message using a discord webhook.";

    public string[] ErrorReasons =>
    [
        ..HTTP_PostMethod.HttpErrorReasons,
        "Provided URL is not a valid webhook URL."
    ];

    public override Argument[] ExpectedArguments { get; } =
    [
        new TextArgument("webhook url"),
        new ReferenceArgument<Discord_CreateMessageMethod.DMessage>("message object"),
        new TextArgument("thread id")
        {
            DefaultValue = new(string.Empty, "no thread")
        }
    ];

    public override IEnumerator<float> Execute()
    {
        var webhookUrl = Args.GetText("webhook url");
        var messageObject = Args.GetReference<Discord_CreateMessageMethod.DMessage>("message object");
        var threadId = Args.GetText("thread id");
        
        if (!DiscordWebhook.IsValidUrl(webhookUrl))
            throw new ScriptRuntimeError(this, ErrorReasons.Last());

        return HTTP_PostMethod.RequestSend(
            this, 
            webhookUrl + (!threadId.IsEmpty() ? $"?thread_id={threadId}" : ""),
            messageObject,
            shownAddress: DiscordWebhook.ShownAddress);
    }
}
