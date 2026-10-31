using System.Reflection;
using System.Text;
using SER.Code.ContextSystem.Contexts.Control;
using SER.Code.Exceptions;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.MethodSystem;
using SER.Code.MethodSystem.Structures;
using SER.Code.MethodSystem.Methods.CustomRoleMethods.Structures;
using SER.Code.MethodSystem.Methods.CustomRoleMethods;
using SER.Code.ScriptSystem;
using SER.Code.ScriptSystem.Structures;
using SER.Code.TokenSystem;

namespace SER.Code.Helpers;

public static class ExampleHandler
{
    private static Dictionary<string, string>? _cachedExamples;
    private const string RootFolder = "Example_Scripts";

    public static Dictionary<string, string> GetAllExamples()
    {
        if (_cachedExamples != null) return _cachedExamples;

        var assembly = Assembly.GetExecutingAssembly();
        // Look for resources that contain our root folder and end with .ser
        var resourceNames = assembly.GetManifestResourceNames()
            .Where(n => n.Contains(RootFolder) && n.EndsWith(".ser"));

        var examples = new Dictionary<string, string>();
        foreach (var name in resourceNames)
        {
            using var stream = assembly.GetManifestResourceStream(name);
            if (stream == null) continue;
            
            using var reader = new StreamReader(stream);
            string content = reader.ReadToEnd();
            
            string relativePath = GetRelativePath(name);
            examples[relativePath] = content;
        }

        return _cachedExamples = examples;
    }

    private static string GetRelativePath(string resourceName)
    {
        // 1. Find where the "Example Scripts" folder starts in the namespace string
        int rootIndex = resourceName.IndexOf(RootFolder, StringComparison.InvariantCulture);
        if (rootIndex == -1) return resourceName;

        // 2. Get everything after "Example Scripts."
        string pathWithExtension = resourceName[(rootIndex + RootFolder.Length + 1)..];

        // 3. Remove the .ser extension
        int lastDot = pathWithExtension.LastIndexOf(".ser", StringComparison.InvariantCulture);
        string pathWithoutExtension = pathWithExtension[..lastDot];

        // 4. Convert dots to directory separators (optional, but cleaner for "folders")
        // e.g., "UI.Inventory" instead of "UI/Inventory" if you prefer keeping it as a key
        return pathWithoutExtension.Replace('.', '/');
    }

    public static string? GetExample(string path)
    {
        return GetAllExamples().TryGetValue(path, out var content) ? content : null;
    }

    [UsedImplicitly]
    public static (string?, string[]) Verify(string? projectDirectory = null)
    {
        var examples = GetAllExamples();

        foreach (var example in examples)
        {
            // example.Key now contains the folder path (e.g., "Combat/Fireball")
            if (ScriptSection.Split(example.Key, example.Value)
                .HasErrored(out var exampleSplitError, out var exampleSections))
            {
                return (new Result(false, $"while splitting example '{example.Key}'") + exampleSplitError.AsError(),
                    examples.Keys.ToArray());
            }

            foreach (var section in exampleSections)
            {
                if (Script.CreateByVerifiedSection(section, ScriptExecutor.Get())
                    .Compile()
                    .HasErrored(out var error))
                {
                    return (new Result(false, $"in example section '{section.Name}'") + error.AsError(),
                        examples.Keys.ToArray());
                }
            }
        }

        if (VerifyDocumentationExamples(projectDirectory).HasErrored(out var documentationError))
        {
            return (documentationError, examples.Keys.ToArray());
        }

        if (VerifyMethodContracts() is { } methodContractError)
        {
            return (methodContractError, examples.Keys.ToArray());
        }

        if (VerifyKeywordExamples() is { } keywordExampleError)
        {
            return (keywordExampleError, examples.Keys.ToArray());
        }

        if (AuditRegressionChecks.Verify() is { } auditError)
        {
            return (auditError, examples.Keys.ToArray());
        }

        var regressionScripts = new Dictionary<string, string>
        {
            ["event_toggle_returns"] =
                "$disabled = DisableEvent \"Hurting\"\n$enabled = EnableEvent \"Hurting\"",
            ["sermethod_returning_shape"] = "DB.Exists \"..\""
        };

        foreach (var regressionScript in regressionScripts)
        {
            var script = Script.CreateAnonymous(regressionScript.Key, regressionScript.Value);
            if (script.Compile().HasErrored(out var error))
            {
                return (new Result(false, $"in regression script '{regressionScript.Key}'") + error.AsError(),
                    examples.Keys.ToArray());
            }

            if (regressionScript.Key == "sermethod_returning_shape" &&
                !script.IsSingleSynchronousReturningMethod)
            {
                return ("The sermethod regression was not recognized as a synchronous returning method.",
                    examples.Keys.ToArray());
            }
        }

        var invalidScripts = new Dictionary<string, string>
        {
            ["missing_end"] = "if true\n    Print \"this block is intentionally not closed\"",
            ["extra_end"] = "end"
        };

        foreach (var invalidScript in invalidScripts)
        {
            if (!Script.CreateAnonymous(invalidScript.Key, invalidScript.Value)
                    .Compile()
                    .HasErrored())
            {
                return ($"The validator accepted invalid regression script '{invalidScript.Key}'.",
                    examples.Keys.ToArray());
            }
        }

        const string invalidSecondLine = "Print \"valid\"\nPrint \"unterminated";
        if (!Script.CreateAnonymous("line_numbered_error", invalidSecondLine)
                .Compile()
                .HasErrored(out var numberedError)
            || !numberedError.Contains("Line 2"))
        {
            return ("Early parser errors do not identify their physical source line.",
                examples.Keys.ToArray());
        }

        if (!Tokenizer.GetTokenFromString("   ", null, null).HasErrored())
        {
            return ("The tokenizer accepted an empty value.", examples.Keys.ToArray());
        }

        if (!AttemptStatement.CanHandle(new CustomScriptRuntimeError("expected"))
            || AttemptStatement.CanHandle(new StopScript())
            || AttemptStatement.CanHandle(new CoreInvariantException("expected")))
        {
            return ("The attempt statement catches control flow or internal SER failures.",
                examples.Keys.ToArray());
        }

        var eventDecisionScript = Script.CreateAnonymous("event_decision", "IsAllowed false");
        if (eventDecisionScript.IsEventAllowed.HasValue)
        {
            return ("An event script changes cancellability without an IsAllowed call.", examples.Keys.ToArray());
        }

        eventDecisionScript.SetEventAllowed(false);
        if (eventDecisionScript.IsEventAllowed is not false)
        {
            return ("An explicit IsAllowed decision was not stored by the script.", examples.Keys.ToArray());
        }

        if (VerifyEventRegistrationContracts() is { } eventRegistrationError)
        {
            return (eventRegistrationError, examples.Keys.ToArray());
        }

        const string multiSectionContent =
            "# file comment\n\n" +
            "!-- OnEvent RoundStarted\n" +
            "Print \"round started\"\n\n" +
            "!-- CustomCommand status\n" +
            "Print \"status\"";

        if (ScriptSection.Split("multi_section", multiSectionContent)
                .HasErrored(out var splitError, out var sections))
        {
            return ($"The multi-section regression could not be split: {splitError}", examples.Keys.ToArray());
        }

        if (sections.Length != 2
            || sections[0].Name.ToString() != "multi_section:1"
            || sections[0].StartLine != 3
            || sections[1].Name.ToString() != "multi_section:2"
            || sections[1].StartLine != 6
            || sections[0].Content.Contains("CustomCommand"))
        {
            return ("The multi-section regression produced incorrect boundaries or identities.",
                examples.Keys.ToArray());
        }

        foreach (var section in sections)
        {
            if (Script.CreateByVerifiedSection(section, ScriptExecutor.Get())
                    .Compile()
                    .HasErrored(out var sectionError))
            {
                return ($"Multi-section regression '{section.Name}' failed to compile: {sectionError}",
                    examples.Keys.ToArray());
            }
        }

        if (!ScriptSection.Split("invalid_preamble", "Print \"outside\"\n!-- Function\nPrint \"inside\"")
                .HasErrored())
        {
            return ("The multi-section splitter accepted executable content before the first flag.",
                examples.Keys.ToArray());
        }

        FileSystem.FileSystem.ParseSectionSelector("cRoleSpawn:3", out var selectedFile, out var selectedSection);
        if (selectedFile != "cRoleSpawn" || selectedSection != 3)
        {
            return ("A bare multi-section selector did not resolve to its physical script file.",
                examples.Keys.ToArray());
        }

        FileSystem.FileSystem.ParseSectionSelector(
            @"C:\SER\custom roles\cRoleSpawn.ser:1",
            out selectedFile,
            out selectedSection);
        if (selectedFile != "cRoleSpawn" || selectedSection != 1)
        {
            return ("A full-path multi-section selector did not resolve to its physical script file.",
                examples.Keys.ToArray());
        }

        var pathValidationRoot = Path.Combine(Path.GetTempPath(), "ser-path-validation");
        var unsafePathNames = new List<string>
        {
            Path.Combine("..", "outside"),
            Path.Combine("trailing. ", "outside"),
            "file:stream"
        };
        if (Path.DirectorySeparatorChar == '\\')
        {
            unsafePathNames.Add("CON");
        }

        if (FileSystem.FileSystem.GetContainedPath(
                pathValidationRoot,
                Path.Combine("audio", "clip"),
                ".ogg").HasErrored()
            || unsafePathNames.Any(name => !FileSystem.FileSystem.GetContainedPath(
                pathValidationRoot, name, ".ogg").HasErrored()))
        {
            return ("SER data-path containment accepted an escape or rejected a nested path.",
                examples.Keys.ToArray());
        }

        if (!CRole.PassesSpawnChance(1f, 0.999999999)
            || CRole.PassesSpawnChance(0f, 0d)
            || !CRole.PassesSpawnChance(0.5f, 0.49d)
            || CRole.PassesSpawnChance(0.5f, 0.5d)
            || CRole.GetCappedSpawnCount(5, 1) != 1
            || CRole.GetCappedSpawnCount(5, null) != 5
            || CRole.GetCappedSpawnCount(5, -1) != 0)
        {
            return ("Custom-role spawn chance boundary handling is incorrect.", examples.Keys.ToArray());
        }

        if (VerifyCustomRoleHandlerReplacement() is { } customRoleHandlerError)
        {
            return (customRoleHandlerError, examples.Keys.ToArray());
        }

        const string invalidSecondSection =
            "!-- Function\n" +
            "Print \"valid\"\n" +
            "!-- Function\n" +
            "end";
        if (ScriptSection.Split("section_lines", invalidSecondSection)
                .HasErrored(out splitError, out sections)
            || !Script.CreateByVerifiedSection(sections[1], ScriptExecutor.Get())
                .Compile()
                .HasErrored(out var lineError)
            || !lineError.Contains("Line 4"))
        {
            return ("Multi-section compilation did not preserve physical source line numbers.",
                examples.Keys.ToArray());
        }

        return (null, examples.Keys.ToArray());
    }

    private static string? VerifyEventRegistrationContracts()
    {
        // Build validation runs before runtime event registration. Do not disturb
        // a live server if an external tool calls Verify after the plugin starts.
        if (EventSystem.EventHandler.BindedEvents.Count > 0
            || EventSystem.EventHandler.BindedPmerEvents.Count > 0
            || EventSystem.EventHandler.BindedUcrEvents.Count > 0)
        {
            return null;
        }

        var previousAvailableEvents = EventSystem.EventHandler.AvailableEvents;
        var healthyEvent = typeof(EventRegistrationAuditSource).GetEvent(
            nameof(EventRegistrationAuditSource.Raised))!;
        var brokenEvent = typeof(EventRegistrationAuditSource).GetEvent(
            nameof(EventRegistrationAuditSource.Rejected))!;
        EventSystem.EventHandler.AvailableEvents = [healthyEvent, brokenEvent];

        var callCount = 0;
        try
        {
            const string handlerId = "event registration audit";
            if (EventSystem.EventHandler.AddEventHandler(
                    healthyEvent.Name,
                    (_, _) => callCount++,
                    handlerId).HasErrored(out var registrationError))
            {
                return $"The event registration audit could not bind: {registrationError}";
            }

            EventRegistrationAuditSource.Raise();
            if (callCount != 1)
            {
                return "A newly registered event handler did not run exactly once.";
            }

            if (EventSystem.EventHandler.AddEventHandler(
                    healthyEvent.Name,
                    (_, _) => callCount += 10,
                    handlerId).HasErrored(out registrationError))
            {
                return $"The event registration audit could not replace a handler: {registrationError}";
            }

            EventRegistrationAuditSource.Raise();
            if (callCount != 11)
            {
                return "Registering the same callback twice left its stale event handler active.";
            }

            if (!EventSystem.EventHandler.AddEventHandler(
                    brokenEvent.Name,
                    (_, _) => { },
                    "rejected event registration audit").HasErrored()
                || EventSystem.EventHandler.BindedEvents.Contains(brokenEvent.Name))
            {
                return "A failed event subscription was marked as active.";
            }

            EventSystem.EventHandler.Clear();
            EventRegistrationAuditSource.Raise();
            return callCount == 11
                ? null
                : "Clearing event handlers left a callback subscribed.";
        }
        finally
        {
            EventSystem.EventHandler.Clear();
            EventSystem.EventHandler.AvailableEvents = previousAvailableEvents;
        }
    }

    private static string? VerifyCustomRoleHandlerReplacement()
    {
        if (CRole.EventHandlers.Count > 0)
        {
            return null;
        }

        var roleAId = CRole_SetCallbacksMethod.GetHandlerId("roleA", ScriptName.CreateUnsafe("role_callback_audit"));
        var roleBId = CRole_SetCallbacksMethod.GetHandlerId("roleB", ScriptName.CreateUnsafe("role_callback_audit"));
        var otherScriptId = CRole_SetCallbacksMethod.GetHandlerId("roleA", ScriptName.CreateUnsafe("other_callback_audit"));
        var oldCalls = 0;
        var replacementCalls = 0;
        var roleBCalls = 0;
        var otherScriptCalls = 0;
        var first = new CRole.Handler
        {
            Id = roleAId,
            ForRoles = ["roleA"],
            Action = (_, _) => oldCalls++
        };
        var replacement = new CRole.Handler
        {
            Id = roleAId,
            ForRoles = ["roleA"],
            Action = (_, _) => replacementCalls++
        };
        var roleB = new CRole.Handler
        {
            Id = roleBId,
            ForRoles = ["roleB"],
            Action = (_, _) => roleBCalls++
        };
        var otherScript = new CRole.Handler
        {
            Id = otherScriptId,
            ForRoles = ["roleA"],
            Action = (_, _) => otherScriptCalls++
        };

        try
        {
            CRole.AddOrReplaceHandler(CRole.CustomRoleEvent.Spawned, first);
            CRole.AddOrReplaceHandler(CRole.CustomRoleEvent.Spawned, roleB);
            CRole.AddOrReplaceHandler(CRole.CustomRoleEvent.Spawned, otherScript);
            CRole.AddOrReplaceHandler(CRole.CustomRoleEvent.Spawned, replacement);
            var handlers = CRole.EventHandlers[CRole.CustomRoleEvent.Spawned];
            foreach (var handler in handlers) handler.Action(null!, null!);
            return handlers.Count == 3 && oldCalls == 0 && replacementCalls == 1
                   && roleBCalls == 1 && otherScriptCalls == 1
                ? null : "Replacing a custom-role callback lost another role or script's callback, or kept the stale handler.";
        }
        finally
        {
            CRole.EventHandlers.Clear();
        }
    }

    public sealed class EventRegistrationAuditArgs : EventArgs
    {
    }

    public static class EventRegistrationAuditSource
    {
        public static event Action<EventRegistrationAuditArgs>? Raised;

        public static event Action<EventRegistrationAuditArgs> Rejected
        {
            add => throw new InvalidOperationException("Expected event subscription failure.");
            remove { }
        }

        public static void Raise() => Raised?.Invoke(new EventRegistrationAuditArgs());
    }

    /// <summary>
    ///     Compiles the example of every keyword. These examples are shown by serhelp, the VS Code extension and
    ///     the visual editor, so a broken one teaches script authors something that does not work.
    /// </summary>
    private static string? VerifyKeywordExamples()
    {
        foreach (var keyword in TokenSystem.Tokens.ContextableKeywordToken.KeywordContexts)
        {
            string? example;
            try
            {
                example = keyword.Example;
            }
            catch (Exception exception)
            {
                return $"The example of keyword '{keyword.KeywordName}' could not be read: {exception.Message}";
            }

            if (string.IsNullOrWhiteSpace(example))
            {
                return $"Keyword '{keyword.KeywordName}' has no example.";
            }

            if (ScriptSection.Split($"keyword_{keyword.KeywordName}", example!)
                .HasErrored(out var splitError, out var sections))
            {
                return $"The example of keyword '{keyword.KeywordName}' could not be split: {splitError}";
            }

            foreach (var section in sections)
            {
                if (Script.CreateByVerifiedSection(section, ScriptExecutor.Get())
                    .Compile()
                    .HasErrored(out var error))
                {
                    return $"The example of keyword '{keyword.KeywordName}' does not compile: {error}";
                }
            }
        }

        return null;
    }

    private static string? VerifyMethodContracts()
    {
        var methods = MethodIndex.NameToMethodIndex.Values
            .Concat(MethodIndex.FrameworkDependentMethods.Values.SelectMany(group => group))
            .Distinct()
            .ToArray();
        var claimedNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        foreach (var method in methods)
        {
            if (string.IsNullOrWhiteSpace(method.Name))
            {
                return $"Method type '{method.GetType().FullName}' has no public name.";
            }

            if (string.IsNullOrWhiteSpace(method.Description))
            {
                return $"Method '{method.Name}' has no description.";
            }

            foreach (var publicName in new[] { method.Name }
                         .Concat(method is IHasAliases aliases ? aliases.Aliases : []))
            {
                if (string.IsNullOrWhiteSpace(publicName))
                {
                    return $"Method '{method.Name}' declares an empty alias.";
                }

                if (claimedNames.TryGetValue(publicName, out var owner) && owner != method.Name)
                {
                    return $"Method name or alias '{publicName}' is shared by '{owner}' and '{method.Name}'.";
                }

                claimedNames[publicName] = method.Name;
            }

            var arguments = method.ExpectedArguments;
            if (arguments.Any(argument => string.IsNullOrWhiteSpace(argument.Name)))
            {
                return $"Method '{method.Name}' contains an unnamed argument.";
            }

            var invalidArgumentName = arguments.FirstOrDefault(argument =>
                argument.Name.Any(character =>
                    !char.IsLetterOrDigit(character) && character != ' '));
            if (invalidArgumentName is not null)
            {
                return $"Method '{method.Name}' argument '{invalidArgumentName.Name}' contains punctuation.";
            }

            var duplicateArgument = arguments
                .GroupBy(argument => argument.Name, StringComparer.OrdinalIgnoreCase)
                .FirstOrDefault(group => group.Count() > 1);
            if (duplicateArgument is not null)
            {
                return $"Method '{method.Name}' declares argument '{duplicateArgument.Key}' more than once.";
            }

            if (arguments.Select((argument, index) => (argument, index))
                .Any(pair => pair.argument.ConsumesRemainingValues && pair.index != arguments.Length - 1))
            {
                return $"Method '{method.Name}' has a consume-remaining argument that is not last.";
            }

            if (arguments.Any(argument => string.IsNullOrWhiteSpace(argument.InputDescription)))
            {
                return $"Method '{method.Name}' contains an argument without an input description.";
            }

            if (method is ICanError canError
                && (canError.ErrorReasons.Length == 0
                    || canError.ErrorReasons.Any(string.IsNullOrWhiteSpace)))
            {
                return $"Method '{method.Name}' declares an empty runtime-error contract.";
            }

            if (method is IAdditionalDescription additional
                && string.IsNullOrWhiteSpace(additional.AdditionalDescription))
            {
                return $"Method '{method.Name}' declares an empty additional description.";
            }

            if (method is IDependOnFramework dependency
                && (!MethodIndex.FrameworkDependentMethods.TryGetValue(dependency.DependsOn, out var registered)
                    || !registered.Contains(method)))
            {
                return $"Method '{method.Name}' is not indexed under its required framework.";
            }
        }

        return null;
    }

    private static Result VerifyDocumentationExamples(string? projectDirectory)
    {
        var documentationDirectory = !string.IsNullOrWhiteSpace(projectDirectory)
            ? Path.Combine(projectDirectory, "docs")
            : FindDocumentationDirectory();
        if (documentationDirectory is null)
        {
            return new(false, "Documentation directory was not found from the build or assembly path.");
        }

        foreach (var filename in Directory.GetFiles(documentationDirectory, "*.md", SearchOption.AllDirectories))
        {
            var relativeFilename = filename[(documentationDirectory.Length + 1)..]
                .Replace(Path.DirectorySeparatorChar, '/');
            var blockNumber = 0;
            var blockStartLine = 0;
            var insideSerBlock = false;
            var content = new StringBuilder();
            var lineNumber = 0;

            foreach (var line in File.ReadLines(filename))
            {
                lineNumber++;
                var trimmedLine = line.Trim();

                if (!insideSerBlock)
                {
                    if (!trimmedLine.Equals("```ser", StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    insideSerBlock = true;
                    blockNumber++;
                    blockStartLine = lineNumber + 1;
                    content.Clear();
                    continue;
                }

                if (!trimmedLine.Equals("```", StringComparison.Ordinal))
                {
                    content.AppendLine(line);
                    continue;
                }

                // Optional integrations are not loaded by every build configuration.
                // Their snippets remain executable on matching servers, while the
                // generated method manifest verifies that their API still exists.
                if (content.ToString().TrimStart()
                    .StartsWith("# requires ", StringComparison.OrdinalIgnoreCase))
                {
                    insideSerBlock = false;
                    continue;
                }

                var snippetName = $"docs_{Path.GetFileNameWithoutExtension(filename)}_{blockNumber}";
                if (ScriptSection.Split(snippetName, content.ToString(), filename)
                    .HasErrored(out var splitError, out var sections))
                {
                    return new Result(false,
                               $"while splitting SER block {blockNumber} in '{relativeFilename}' (line {blockStartLine})")
                           + splitError.AsError();
                }

                foreach (var section in sections)
                {
                    if (Script.CreateByVerifiedSection(section, ScriptExecutor.Get())
                        .Compile()
                        .HasErrored(out var compileError))
                    {
                        return new Result(false,
                                   $"in SER block {blockNumber} in '{relativeFilename}' (line {blockStartLine})")
                               + compileError.AsError();
                    }
                }

                insideSerBlock = false;
            }

            if (insideSerBlock)
            {
                return new(false,
                    $"Unterminated SER block {blockNumber} in '{relativeFilename}' (line {blockStartLine - 1}).");
            }
        }

        return new(true, string.Empty);
    }

    private static string? FindDocumentationDirectory()
    {
        var startingDirectories = new List<DirectoryInfo>
        {
            new(Directory.GetCurrentDirectory())
        };
        var assemblyDirectory = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        if (!string.IsNullOrWhiteSpace(assemblyDirectory))
        {
            startingDirectories.Add(new(assemblyDirectory));
        }

        foreach (var startingDirectory in startingDirectories)
        {
            for (var directory = startingDirectory; directory is not null; directory = directory.Parent)
            {
                var candidate = Path.Combine(directory.FullName, "docs");
                if (Directory.Exists(candidate) && File.Exists(Path.Combine(candidate, "SUMMARY.md")))
                {
                    return candidate;
                }
            }
        }

        return null;
    }
}
