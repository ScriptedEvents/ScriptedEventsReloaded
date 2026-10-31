using SER.Code.ContextSystem.BaseContexts;
using SER.Code.ContextSystem.Contexts.Control;
using SER.Code.ContextSystem.Contexts.Control.Loops;
using SER.Code.ContextSystem.Interfaces;
using SER.Code.ContextSystem.Structures;
using SER.Code.Exceptions;
using SER.Code.FlagSystem.Flags;
using SER.Code.Helpers.ResultSystem;
using SER.Code.MethodSystem.Methods.ConfigMethods.Structures;
using SER.Code.ScriptSystem;
using SER.Code.ScriptSystem.Structures;
using SER.Code.TokenSystem;
using SER.Code.TokenSystem.Tokens;
using SER.Code.TokenSystem.Tokens.VariableTokens;
using SER.Code.ValueSystem;
using SER.Code.VariableSystem.Variables;

namespace SER.Code.Helpers;

internal static class AuditRegressionChecks
{
    internal static string? Verify()
    {
        if (AhpRegressionChecks.Verify() is { } ahpError) return ahpError;
        if (VerifyConfigRules() is { } configError) return configError;

        var collection = new CollectionValue(new Value[] { new NumberValue(1), new NumberValue(2), new NumberValue(1) });
        foreach (var (amount, expected) in new[] { (-1, "2"), (0, "1,2,1"), (1, "2,1"), (2, "2"), (5, "2") })
        {
            var result = CollectionValue.Remove(collection, new NumberValue(1), amount);
            if (string.Join(",", result.CastedValues.Cast<NumberValue>().Select(value => value.Value)) != expected)
                return $"Collection removal failed for amount {amount}.";
        }
        if (collection.CastedValues.Length != 3
            || CollectionValue.Remove(collection, new NumberValue(9)).CastedValues.Length != 3)
            return "Collection removal changed its source or removed a nonmatching value.";
        // Collections can hold a mix of values; a value of another kind simply never matches.
        if (CollectionValue.Remove(collection, new StaticTextValue("1")).CastedValues.Length != 3)
            return "Collection removal removed a value of another kind.";

        var mixed = CollectionValue.Insert(new CollectionValue(new Value[] { new StaticTextValue("a") }), new NumberValue(42));
        if (mixed.CastedValues.Length != 2 || mixed.StoredTypes != typeof(LiteralValue))
            return "A collection refused to hold text and a number together.";

        if (VerifyLanguageRules() is { } languageError) return languageError;

        // These calls fail before accessing the catalog or starting a script.
        var command = new CustomCommandFlag.CustomCommand
        {
            Command = "audit_regression",
            Usage = ["value"],
            GlobalCooldown = TimeSpan.FromMinutes(1),
            GlobalMaxUses = 1
        };
        CustomCommandFlag.ScriptCommands.Add(command, new CustomCommandFlag { Command = command });
        try
        {
            foreach (var args in new[] { Array.Empty<string>(), new[] { "1", "2" }, new[] { "\"unterminated" } })
            {
                if (!CustomCommandFlag.RunAttachedScript(command, ServerConsoleExecutor.Instance, args).HasErrored()
                    || command.NextEligibleDateForGlobal is not null || command.GlobalUses != 0)
                    return "A rejected custom command consumed usage or started its cooldown.";
            }
        }
        finally
        {
            CustomCommandFlag.ScriptCommands.Remove(command);
        }

        foreach (var kind in new[] { "repeat", "while", "forever", "over" })
        foreach (var disposeEarly in new[] { false, true })
        {
            var script = Script.CreateAnonymous("loop_cleanup_regression", "");
            script.AddLocalVariable(new CollectionVariable("auditItems", collection));
            LoopContext loop = kind switch
            {
                "repeat" => new RepeatLoop { Script = script, LineNum = null },
                "while" => new WhileLoop { Script = script, LineNum = null },
                "forever" => new ForeverLoop { Script = script, LineNum = null },
                _ => new OverLoop { Script = script, LineNum = null }
            };
            BaseToken Token(string text) => Tokenizer.GetTokenFromString(text, script, null).Value
                ?? throw new InvalidOperationException($"Cannot tokenize regression input {text}.");
            if (kind != "forever")
                loop.TryAddToken(Token(kind == "repeat" ? "1" : kind == "while" ? "true" : "&auditItems"));
            var bindings = kind == "over" ? new[] { "$auditItem", "$auditIndex" } : new[] { "$auditIndex" };
            if (((IAcceptOptionalVariableDefinitionsContext)loop)
                .SetOptionalVariables(bindings.Select(name => (VariableToken)Token(name)).ToArray()).HasErrored(out var error)
                || loop.VerifyCurrentState().HasErrored(out error))
                return error;
            loop.Children.Add(new FailingBody { Script = script, LineNum = null });
            using (var run = loop.Run())
            {
                if (!run.MoveNext() || !script.LocalVariables.Any(variable => variable.Name == "auditIndex"))
                    return $"The {kind} regression did not enter its body.";
                if (!disposeEarly)
                {
                    try
                    {
                        run.MoveNext();
                        return $"The {kind} regression did not raise its expected error.";
                    }
                    catch (CustomScriptRuntimeError) { }
                }
            }
            if (script.LocalVariables.Any(variable => variable.Name is "auditIndex" or "auditItem"))
                return $"The {kind} loop left its bindings behind after {(disposeEarly ? "disposal" : "an error")}.";
        }
        return null;
    }

    /// <summary>
    ///     Config scalar types and bounded conversion of YAML aliases, without reading any server files.
    /// </summary>
    private static string? VerifyConfigRules()
    {
        var config = new CustomConfig("amount: 2.5\nenabled: true\nquoted: \"2.5\"\none: &same {amount: 2}\ntwo: *same");
        if (config.GetValue("amount") is not decimal amount || amount != 2.5m
            || config.GetValue("enabled") is not true
            || config.GetValue("quoted") is not "2.5"
            || config.GetValue("two", "amount") is not decimal aliasAmount || aliasAmount != 2m)
            return "Custom configs lost scalar types or refused a non-circular alias.";

        var repeatedAliases = "n0: &n0 [0]\n" + string.Join("\n", Enumerable.Range(1, 18)
            .Select(index => $"n{index}: &n{index} [*n{index - 1}, *n{index - 1}]"));
        foreach (var content in new[] { "a: &a [*a]", "a: " + new string('[', 70) + "0" + new string(']', 70), repeatedAliases })
        {
            try
            {
                _ = new CustomConfig(content);
                return "A custom config accepted a circular alias or excessive nesting/alias expansion.";
            }
            catch (YamlDotNet.Core.YamlException) { }
        }
        return null;
    }

    /// <summary>
    ///     Language rules from the 1.0 audit: valid scripts, rejected mistakes and checked return values.
    ///     None of them call methods, so they run without a server.
    /// </summary>
    private static string? VerifyLanguageRules()
    {
        var mustCompile = new (string Name, string Content)[]
        {
            ("word operators", "$i = 3\nif {$i is 3}\nend\n$same = $i is 3\n$both = true and false"),
            ("comment with quote", "# say \"hello\n$x = 1 # note {x"),
            ("escaped brace", "$t = \"Press ~{ to open\""),
            ("break in function", "func Leave\n    if true\n        break\n    end\nend"),
            ("return in loop in function", "func $F\n    repeat 2\n        return 1\n    end\n    return 2\nend"),
        };
        foreach (var (name, content) in mustCompile)
        {
            if (Script.CreateAnonymous("audit_" + name, content).Compile().HasErrored(out var error))
                return $"Language regression '{name}' did not compile: {error}";
        }

        var mustFail = new (string Name, string Content, string Expected)[]
        {
            ("duplicate function", "func F\nend\nfunc F\nend", "already defined"),
            ("comma decimal", "$x = 1,5", "dot for decimals"),
            ("comma duration", "wait 1,5s", "dot for decimals"),
            ("clock duration", "wait 5:00", "with a unit"),
            ("deep nesting", "$x = " + new string('{', 40) + "1" + new string('}', 40), "inside each other"),
            ("top-level break", "break", "only works inside"),
            ("top-level return", "if true\n    return 1\nend", "only works inside"),
            ("function in braces", "func $F\n    return 1\nend\n$y = {run $F}", "cannot be called inside"),
            ("leftover words", "repeat 5 10\nend", "not expected here"),
            ("incomplete math", "$x = 1 +", "not a complete"),
            ("incomplete condition", "if 1 is\nend", "not a complete"),
            ("double arrow", "$t = \"a\"\n$x = $t -> -> length", "in a row"),
            ("unclosed text", "$t = \"abc", "closing quote"),
        };
        foreach (var (name, content, expected) in mustFail)
        {
            if (!Script.CreateAnonymous("audit_" + name, content).Compile().HasErrored(out var error))
                return $"Language regression '{name}' compiled, but it must be rejected.";
            if (!error.Contains(expected))
                return $"Language regression '{name}' gave an unclear error: {error}";
        }

        var mustRun = new (string Name, string Content, string Variable, string Expected)[]
        {
            ("returned text keeps arguments", "func $Greet with $name\n    return \"Hello {$name}\"\nend\n$g = run $Greet \"Bob\"", "g", "Hello Bob"),
            ("ephm restores variable", "$x = 1\nif true\n    ephm $x = 2\nend", "x", "1"),
            ("loop restores variable", "$i = 100\nrepeat 2 with $i\nend", "i", "100"),
            ("number shown without zeros", "$n = 2.5 * 2", "n", "5"),
            ("word operator value", "$i = 3\n$same = $i is 3", "same", "true"),
        };
        foreach (var (name, content, variableName, expected) in mustRun)
        {
            var script = Script.CreateAnonymous("audit_" + name, content);
            try
            {
                using var run = script.InternalExecute();
                while (run.MoveNext()) { }
            }
            catch (Exception exception)
            {
                return $"Language regression '{name}' failed while running: {exception.Message}";
            }

            var variable = script.LocalVariables.FirstOrDefault(local => local.Name == variableName);
            var actual = variable?.BaseValue is LiteralValue literal ? literal.StringRep : null;
            if (actual != expected)
                return $"Language regression '{name}' gave '{actual ?? "no value"}' instead of '{expected}'.";
        }

        // Endless recursion must stop with a clear error instead of overflowing the stack.
        var recursion = Script.CreateAnonymous("audit_recursion", "func Forever\n    run Forever\nend\nrun Forever");
        try
        {
            using var run = recursion.InternalExecute();
            while (run.MoveNext()) { }
            return "Endless recursion finished without an error.";
        }
        catch (ScriptSafetyStop) { }
        catch (Exception exception)
        {
            return $"Endless recursion failed with the wrong error: {exception.GetType().Name}: {exception.Message}";
        }

        if (AttemptStatement.CanHandle(new ScriptSafetyStop("expected")))
            return "'attempt' catches a safety stop, which would let an endless loop or recursion run again.";

        return null;
    }

    private sealed class FailingBody : YieldingContext
    {
        public override string FriendlyName => "regression body";
        public override TryAddTokenRes TryAddToken(BaseToken token) => TryAddTokenRes.End();
        public override Result VerifyCurrentState() => true;
        protected override IEnumerator<float> Execute()
        {
            yield return 0;
            throw new CustomScriptRuntimeError("Expected regression error.");
        }
    }
}
