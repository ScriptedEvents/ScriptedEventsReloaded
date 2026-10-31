using SER.Code.Exceptions;
using SER.Code.MethodSystem.BaseMethods;

namespace SER.Code.MethodSystem.Methods.AudioMethods;

internal static class SpeakerNames
{
    public static void EnsureFree(Method method, string speakerName)
    {
        if (AudioPlayer.TryGet(speakerName, out _))
        {
            throw new ScriptRuntimeError(method,
                $"A speaker named '{speakerName}' already exists. Destroy it first with Speaker.Destroy, or use another name.");
        }
    }

    public static void EnsureCreated(Method method, AudioPlayer? created, string speakerName)
    {
        if (created is null)
        {
            throw new ScriptRuntimeError(method,
                $"Speaker '{speakerName}' could not be created. Check the server console for details.");
        }
    }
}
