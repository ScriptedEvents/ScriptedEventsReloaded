using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.MethodSystem.BaseMethods.Synchronous;

namespace SER.Code.MethodSystem.Methods.AudioMethods;

[UsedImplicitly]
// ReSharper disable once InconsistentNaming
public class Speaker_DestroyMethod : SynchronousMethod
{
    public override string Description => "Destroys a speaker. Its name can be used for a new speaker right away.";

    public override Argument[] ExpectedArguments { get; } =
    [
        new TextArgument("speaker name"),
    ];
    
    public override void Execute()
    {
        if (AudioPlayer.TryGet(Args.GetText("speaker name"), out var ap))
        {
            // DestroyImmediate frees the name now, so "Speaker.Destroy x" followed by creating x again works.
            // A normal Destroy only runs at the end of the frame, and would then also remove the new speaker's name.
            UnityEngine.Object.DestroyImmediate(ap.gameObject);
        }
    }
}