(function createSerLanguageCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SERLanguageCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function serLanguageCoreFactory() {
  "use strict";

  const VARIABLE_TYPE_NAMES = Object.freeze({
    "@": "player variable",
    "$": "literal variable",
    "&": "collection variable",
    "*": "reference variable"
  });

  const BEGINNER_METHOD_FALLBACK = Object.freeze([
    "Broadcast",
    "Hint",
    "Heal",
    "Damage",
    "Kill",
    "GiveItem",
    "ClearInventory",
    "SetRole",
    "TPPlayer",
    "StartRound",
    "EndRound",
    "RestartRound",
    "Warhead",
    "RunScript",
    "CleanupPickups",
    "CleanupRagdolls"
  ]);

  function hasOwn(object, key) {
    return Boolean(object) && Object.prototype.hasOwnProperty.call(object, key);
  }

  function asArray(value) {
    if (Array.isArray(value)) return value;
    if (value == null) return [];
    return [...value];
  }

  function inferArgumentKind(argument) {
    if (argument.argumentKind) return argument.argumentKind;
    if (asArray(argument.options).length > 0) return "OptionsArgument";
    if (asArray(argument.enumValues).length > 0) return "EnumArgument`1";

    const syntax = String(argument.syntax || "");
    const description = `${argument.type || ""} ${argument.description || ""}`.toLowerCase();
    if (syntax.startsWith("@")) return "PlayersArgument";
    if (syntax.startsWith("&")) return "CollectionArgument";
    if (syntax.startsWith("*")) return "ReferenceArgument`1";
    if (syntax.startsWith("\"")) return "TextArgument";
    if (description.includes("duration")) return "DurationArgument";
    if (description.includes("true") && description.includes("false")) return "BoolArgument";
    if (description.includes("color") || description.includes("colour")) return "ColorArgument";
    if (description.includes("integer") || description.includes("whole number")) return "IntArgument";
    if (description.includes("number")) return "FloatArgument";
    if (description.includes("variable")) return "VariableArgument";
    return "AnyValueArgument";
  }

  function legacyReturnType(returnType) {
    const value = String(returnType || "").toLowerCase();
    if (!value) return null;
    if (value.includes("player")) return "PlayerValue";
    if (value.includes("collection")) return "CollectionValue";
    if (value.includes("bool")) return "BoolValue";
    if (value.includes("number")) return "NumberValue";
    if (value.includes("duration")) return "DurationValue";
    if (value.includes("text")) return "TextValue";
    if (value.includes("reference")) return "ReferenceValue";
    return "UnknownValue";
  }

  function methodEntries(manifest) {
    return Object.entries(manifest?.methods || {}).map(([name, method]) => ({
      name,
      ...method
    }));
  }

  function enumArgumentValues(manifest, methodName, argumentIndex) {
    return asArray(
      manifest?.methods?.[methodName]?.arguments?.[argumentIndex]?.enumValues
    );
  }

  function eventVariableNames(manifest, eventName) {
    return asArray(manifest?.eventDetails?.[eventName]?.variables)
      .map(variable => variable.name)
      .filter(Boolean);
  }

  function eventSupportsVariable(manifest, eventName, variableName) {
    return eventVariableNames(manifest, eventName).includes(variableName);
  }

  function beginnerMethodNames(manifest) {
    const markedEssential = methodEntries(manifest)
      .filter(method => method.essential)
      .map(method => method.name);
    return markedEssential.length > 0 ? markedEssential : [...BEGINNER_METHOD_FALLBACK];
  }

  function toEditorMetadata(manifest) {
    const methods = methodEntries(manifest).map(method => ({
      Name: method.name,
      Description: [
        method.description,
        method.additionalDescription,
        method.requiredFramework ? `Requires framework: ${method.requiredFramework}` : null
      ].filter(Boolean).join("\n\n"),
      Subgroup: method.subgroup || "General",
      ReturnType: legacyReturnType(method.returns),
      IsEssential: Boolean(method.essential),
      Arguments: asArray(method.arguments).map(argument => ({
        Name: argument.name,
        Type: inferArgumentKind(argument),
        IsRequired: Boolean(argument.mustBeProvided),
        HasDefault: argument.defaultValue != null,
        DefaultString: argument.defaultValue ?? null,
        Options: asArray(argument.options).map(option => ({
          Value: option.value,
          Description: option.description || ""
        })),
        EffectTypes: null,
        EnumValues: asArray(argument.enumValues)
      }))
    }));

    const flags = Object.entries(manifest?.flags || {}).map(([name, flag]) => ({
      Name: name,
      Description: flag.description || "",
      InlineArgument: flag.inlineArgument ? {
        Name: flag.inlineArgument.name,
        Description: flag.inlineArgument.description || "",
        Example: flag.inlineArgument.example || ""
      } : null,
      Arguments: asArray(flag.arguments).map(argument => ({
        Name: argument.name,
        Description: argument.description || "",
        Example: argument.example || ""
      }))
    }));

    return {
      Events: asArray(manifest?.events),
      Methods: methods,
      Variables: asArray(manifest?.variables).map(variable => ({
        Name: variable.name,
        Prefix: variable.prefix,
        Category: variable.category || "General",
        Description: `${variable.fullName || `${variable.prefix}${variable.name}`}\n\n${variable.type || "SER variable"}`
      })),
      Flags: flags,
      Keywords: manifest?.keywords || {},
      EventDetails: manifest?.eventDetails || {},
      BeginnerMethods: beginnerMethodNames(manifest)
    };
  }

  function searchCatalog(manifest, query, options = {}) {
    const normalizedQuery = String(query || "").trim().toLowerCase();
    const beginnerOnly = Boolean(options.beginnerOnly);
    const beginnerNames = new Set(beginnerMethodNames(manifest));

    return methodEntries(manifest)
      .filter(method => !beginnerOnly || beginnerNames.has(method.name))
      .filter(method => {
        if (!normalizedQuery) return true;
        return [
          method.name,
          method.subgroup,
          method.description,
          method.additionalDescription
        ].some(value => String(value || "").toLowerCase().includes(normalizedQuery));
      })
      .sort((left, right) => {
        const leftStarts = left.name.toLowerCase().startsWith(normalizedQuery) ? 0 : 1;
        const rightStarts = right.name.toLowerCase().startsWith(normalizedQuery) ? 0 : 1;
        return leftStarts - rightStarts || left.name.localeCompare(right.name);
      });
  }

  // Inside quoted SER text, a backtick makes the next character plain text.
  const SER_TEXT_ESCAPE = "`";

  function escapeSerTextCharacters(text) {
    return text.replace(/[`"{}]/g, character => SER_TEXT_ESCAPE + character);
  }

  function matchingBrace(text, start) {
    let depth = 0;
    for (let index = start; index < text.length; index++) {
      if (text[index] === "{") depth++;
      else if (text[index] === "}" && --depth === 0) return index;
    }
    return -1;
  }

  // Turns text typed by a person into the inside of a quoted SER text value, so
  // players see exactly what was typed. Quotes, braces and backticks get a
  // backtick escape. A complete {...} group also gets a leading "~", because
  // SER would otherwise run it as an expression when the text is shown.
  // Line breaks become SER's <br> tag, since a script line cannot contain one.
  function escapeSerText(value) {
    const text = String(value ?? "").replace(/\r\n?|\n/g, "<br>");
    let result = "";
    for (let index = 0; index < text.length; index++) {
      if (text[index] === "{") {
        const end = matchingBrace(text, index);
        if (end > index) {
          result += "~" + escapeSerTextCharacters(text.slice(index, end + 1));
          index = end;
          continue;
        }
      }
      result += escapeSerTextCharacters(text[index]);
    }
    return result;
  }

  function withoutQuotedText(line) {
    let result = "";
    let quoted = false;
    let escaped = false;
    for (const character of String(line || "")) {
      if (escaped) {
        escaped = false;
        result += " ";
        continue;
      }
      if (quoted && character === SER_TEXT_ESCAPE) {
        escaped = true;
        result += " ";
        continue;
      }
      if (character === "\"") {
        quoted = !quoted;
        result += " ";
        continue;
      }
      result += quoted ? " " : character;
    }
    return result;
  }

  // Index where a trailing comment starts, ignoring "#" inside quoted text,
  // or -1 when the line has no comment.
  function commentStart(line) {
    const match = /(^|\s)#/.exec(withoutQuotedText(line));
    return match ? match.index + match[1].length : -1;
  }

  const FALLBACK_FLAGS_WITH_REQUIRED_NAME = Object.freeze([
    "CustomCommand",
    "OnCustomTrigger",
    "OnCRole",
    "OnEvent",
    "OnPMER",
    "OnUCR"
  ]);

  const EVENT_FLAG_LISTS = Object.freeze({
    OnEvent: "events",
    OnPMER: "pmerEvents",
    OnUCR: "ucrEvents"
  });

  // Wording differs by where the problem is shown: Blocks users never see the
  // generated text as something they typed, text-editor users do.
  const MESSAGES = Object.freeze({
    blocks: {
      missingValue: () => "A required block input is still empty.",
      missingFlagArgument: () => "This entry point needs a name or event.",
      unclosed: keyword => `The '${keyword}' block is missing its end.`
    },
    text: {
      missingValue: () => "Replace ... with a real value.",
      missingFlagArgument: (flag, example, argumentName) => example
        ? `Add the ${argumentName || "name"} after ${flag}, for example: ${example}`
        : `Add the ${argumentName || "name"} after ${flag}.`,
      unclosed: keyword => `Add an end line to close this ${keyword}.`
    }
  });

  function validateGeneratedCode(code, options = {}) {
    const source = String(code || "");
    const diagnostics = [];
    const lines = source.split(/\r?\n/);
    const host = options.host === "text" ? "text" : "blocks";
    const messages = MESSAGES[host];
    const manifest = options.manifest || null;
    const flagsWithRequiredName = manifest?.flags
      ? Object.entries(manifest.flags)
        .filter(([, flag]) => flag?.inlineArgument?.required)
        .map(([name]) => name)
      : FALLBACK_FLAGS_WITH_REQUIRED_NAME;

    if (!source.trim()) {
      if (host === "blocks") {
        diagnostics.push({
          severity: "info",
          code: "empty-workspace",
          message: "Add a starter block to generate a script."
        });
      }
      return diagnostics;
    }

    lines.forEach((line, index) => {
      const lineNumber = index + 1;
      // A word starting with # begins a comment that runs to the end of the line.
      const codeOnly = withoutQuotedText(line).replace(/(^|\s)#.*$/, "$1");
      if (/(^|\s)\.\.\.(?=\s|$)/.test(codeOnly)) {
        diagnostics.push({
          severity: "error",
          code: "missing-value",
          line: lineNumber,
          message: messages.missingValue()
        });
      }

      if (/^\s*!--[^\s]/.test(codeOnly)) {
        diagnostics.push({
          severity: "error",
          code: "flag-needs-space",
          line: lineNumber,
          message: "Put a space after !--, like this: !-- OnEvent RoundStarted"
        });
      } else if (/^\s*--[A-Za-z]/.test(codeOnly)) {
        diagnostics.push({
          severity: "error",
          code: "flag-needs-space",
          line: lineNumber,
          message: "Put a space after --, like this: -- cooldown 5s"
        });
      }

      const flagLine = codeOnly.match(/^\s*!--\s+(\S+)(?:\s+(\S+))?/);
      if (flagLine) {
        const [, flagName, flagValue] = flagLine;
        const flag = manifest?.flags?.[flagName];
        if (!flagValue && flagsWithRequiredName.includes(flagName)) {
          diagnostics.push({
            severity: "error",
            code: "missing-flag-argument",
            line: lineNumber,
            message: messages.missingFlagArgument(
              flagName,
              flag?.inlineArgument?.example,
              flag?.inlineArgument?.name
                ?.replace(/([a-z])([A-Z])/g, "$1 $2")
                .toLowerCase()
            )
          });
        }
        if (manifest?.flags && !hasOwn(manifest.flags, flagName)) {
          diagnostics.push({
            severity: "warning",
            code: "unknown-flag",
            line: lineNumber,
            message: `SER has no flag called ${flagName}. Check the spelling and capital letters.`
          });
        }
        const eventList = EVENT_FLAG_LISTS[flagName];
        if (flagValue && eventList && Array.isArray(manifest?.[eventList]) &&
            manifest[eventList].length > 0 && !manifest[eventList].includes(flagValue)) {
          diagnostics.push({
            severity: "warning",
            code: "unknown-event",
            line: lineNumber,
            message: `SER has no event called ${flagValue}. Check the spelling and capital letters, ` +
              "or run serhelp events on the server to see every event."
          });
        }
      }

      if (/^\s*run\s+\S+\s+with(?:\s|$)/.test(codeOnly)) {
        diagnostics.push({
          severity: "error",
          code: "invalid-function-call",
          line: lineNumber,
          message: "Remove 'with'. Put the function's values straight after its name, like: run $Add 1 2"
        });
      }
    });

    const statementStack = [];
    lines.forEach((line, index) => {
      const keyword = line.trim().split(/\s+/)[0];
      if (["if", "repeat", "over", "while", "forever", "func", "attempt", "chance"].includes(keyword)) {
        statementStack.push({ keyword, line: index + 1, containsWait: false });
      } else if (keyword === "wait" || keyword === "wait_until") {
        for (const statement of statementStack) statement.containsWait = true;
      } else if (keyword === "end") {
        const statement = statementStack.pop();
        if (statement?.keyword === "forever" && !statement.containsWait) {
          diagnostics.push({
            severity: "warning",
            code: "forever-without-wait",
            line: statement.line,
            message: "Add a wait or wait_until inside this forever loop. Without one, it can freeze the server."
          });
        }
      }
    });

    for (const statement of statementStack) {
      diagnostics.push({
        severity: "error",
        code: "unclosed-statement",
        line: statement.line,
        message: messages.unclosed(statement.keyword)
      });
    }

    return diagnostics;
  }

  return Object.freeze({
    VARIABLE_TYPE_NAMES,
    BEGINNER_METHOD_FALLBACK,
    hasOwn,
    inferArgumentKind,
    legacyReturnType,
    methodEntries,
    enumArgumentValues,
    eventVariableNames,
    eventSupportsVariable,
    beginnerMethodNames,
    toEditorMetadata,
    toLegacyEditorMetadata: toEditorMetadata,
    searchCatalog,
    escapeSerText,
    withoutQuotedText,
    commentStart,
    validateGeneratedCode
  });
});
