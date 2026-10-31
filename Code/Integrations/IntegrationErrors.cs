using SER.Code.Exceptions;
using SER.Code.MethodSystem.BaseMethods;

namespace SER.Code.Integrations;

/// <summary>
/// Turns the expected failures of optional integrations (unknown role, map not loaded, bad file...) into normal
/// script errors, so scripts see the documented message and <c>attempt</c> can catch them.
/// </summary>
internal static class IntegrationErrors
{
    public static void Run(Method method, Action action)
    {
        try
        {
            action();
        }
        catch (Exception e) when (IsScriptError(e))
        {
            throw new ScriptRuntimeError(method, Describe(e));
        }
    }

    private static bool IsScriptError(Exception e)
    {
        if (e is ScriptRuntimeError) return false;

        if (e is KeyNotFoundException
            or ArgumentException
            or InvalidOperationException
            or FormatException
            or IOException
            or UnauthorizedAccessException)
        {
            return true;
        }

        // ProjectMER reads maps and schematics with its own YamlDotNet copy, so match by name.
        for (var type = e.GetType(); type is not null; type = type.BaseType)
        {
            if (type.FullName is "YamlDotNet.Core.YamlException")
                return true;
        }

        return false;
    }

    private static string Describe(Exception e)
    {
        var message = e.Message;

        // ArgumentException adds "Parameter name: x" on a new line. Script authors do not need it.
        if (e is ArgumentException { ParamName: not null })
        {
            var newLine = message.IndexOf('\n');
            if (newLine > 0) message = message.Substring(0, newLine).TrimEnd('\r');
        }

        return message;
    }
}
