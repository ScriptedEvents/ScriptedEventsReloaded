import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const toolingDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const core = require(path.join(toolingDirectory, "shared", "ser-language-core.js"));

const manifest = {
  schemaVersion: 1,
  methods: {
    Broadcast: {
      subgroup: "Broadcast",
      essential: true,
      description: "Shows a message.",
      arguments: [
        { name: "players", argumentKind: "PlayersArgument", mustBeProvided: true, syntax: "@players" },
        { name: "duration", argumentKind: "DurationArgument", mustBeProvided: true, syntax: "duration" },
        { name: "message", argumentKind: "TextArgument", mustBeProvided: true, syntax: "\"message\"" }
      ]
    },
    AdvancedThing: {
      subgroup: "Advanced",
      essential: false,
      description: "An advanced method.",
      returns: "bool value",
      arguments: []
    }
  },
  keywords: { if: { syntax: "if condition" } },
  flags: {
    OnEvent: {
      description: "Runs on an event.",
      inlineArgument: { name: "eventName", required: true },
      arguments: []
    }
  },
  variables: [
    { name: "all", prefix: "@", fullName: "@all", type: "player variable" }
  ],
  events: ["RoundStarted", "Joined"],
  eventDetails: {
    RoundStarted: { variables: [] },
    Joined: {
      variables: [
        { name: "@evPlayer", type: "player value", description: "The player who joined." }
      ]
    }
  }
};

test("normalizes the generated manifest for Blockly", () => {
  const editor = core.toEditorMetadata(manifest);
  assert.equal(editor.Methods.length, 2);
  assert.equal(editor.Methods[0].Subgroup, "Broadcast");
  assert.equal(editor.Methods[0].Arguments[0].Type, "PlayersArgument");
  assert.equal(editor.Methods[1].ReturnType, "BoolValue");
  assert.deepEqual(editor.BeginnerMethods, ["Broadcast"]);
});

test("searches and filters the shared method catalog", () => {
  assert.deepEqual(
    core.searchCatalog(manifest, "broad", { beginnerOnly: true }).map(method => method.name),
    ["Broadcast"]
  );
  assert.deepEqual(
    core.searchCatalog(manifest, "advanced").map(method => method.name),
    ["AdvancedThing"]
  );
});

test("reads enum arguments and event variables from the shared manifest", () => {
  const manifestWithEnums = structuredClone(manifest);
  manifestWithEnums.methods.Broadcast.arguments[1].enumValues = ["One", "Two"];
  assert.deepEqual(core.enumArgumentValues(manifestWithEnums, "Broadcast", 1), ["One", "Two"]);
  assert.deepEqual(core.enumArgumentValues(manifestWithEnums, "Missing", 0), []);
  assert.deepEqual(core.eventVariableNames(manifest, "Joined"), ["@evPlayer"]);
  assert.equal(core.eventSupportsVariable(manifest, "Joined", "@evPlayer"), true);
  assert.equal(core.eventSupportsVariable(manifest, "RoundStarted", "@evPlayer"), false);
});

// A small model of how SER reads quoted text: its tokenizer drops a backtick
// and keeps the next character (CollectionSlice), then the text formatter runs
// each balanced {...} group unless it starts with "~" (TextValue), and turns
// <br> into a line break.
function serShows(quotedLine) {
  assert.equal(quotedLine[0], '"');
  const contexts = ['"'];
  let value = "";
  let index = 1;
  for (; index < quotedLine.length && contexts.length > 0; index++) {
    const character = quotedLine[index];
    if (character === "`") {
      value += quotedLine[++index];
      continue;
    }
    const top = contexts[contexts.length - 1];
    if ((top === '"' && character === '"') || (top === "{" && character === "}")) {
      contexts.pop();
      if (contexts.length === 0) break;
    } else if (character === "{" || (top === "{" && character === '"')) {
      contexts.push(character);
    }
    value += character;
  }
  assert.equal(contexts.length, 0, `${quotedLine} is not closed`);
  assert.equal(index, quotedLine.length - 1, `${quotedLine} has text after its closing quote`);

  let shown = "";
  for (let position = 0; position < value.length; position++) {
    const start = value[position] === "~" && value[position + 1] === "{" ? position + 1 : position;
    if (value[start] === "{") {
      let depth = 0;
      let end = -1;
      for (let scan = start; scan < value.length; scan++) {
        if (value[scan] === "{") depth++;
        else if (value[scan] === "}" && --depth === 0) { end = scan; break; }
      }
      if (end > 0) {
        assert.ok(start > position, `SER would run {...} as an expression in ${quotedLine}`);
        shown += value.slice(start, end + 1);
        position = end;
        continue;
      }
    }
    shown += value[position];
  }
  return shown.replaceAll("<br>", "\n");
}

test("players see text exactly as typed after SER escaping", () => {
  for (const typed of [
    'say "hi"',
    "a { b",
    "Type {heal} now",
    "a } b",
    "a ` b",
    "ends with `",
    "50% ~ off",
    "~{x}",
    "{a{b}c}",
    "}{",
    "{{x}",
    "line1\nline2",
    "<color=red>Red</color>",
    "Zażółć ✓",
    "{@evPlayer -> name}",
    '"',
    "",
    "~",
    "``\"{`}"
  ]) {
    assert.equal(serShows(`"${core.escapeSerText(typed)}"`), typed, JSON.stringify(typed));
  }
});

test("escapes text the way SER's own tokenizer and formatter accept", () => {
  // Checked against the SER plugin's tokenizer and text formatter.
  assert.equal(core.escapeSerText('say "hi"'), 'say `"hi`"');
  assert.equal(core.escapeSerText("Type {heal} now"), "Type ~`{heal`} now");
  assert.equal(core.escapeSerText("a { b"), "a `{ b");
  assert.equal(core.escapeSerText("ends with `"), "ends with ``");
  assert.equal(core.escapeSerText("50% ~ off"), "50% ~ off");
  assert.equal(core.escapeSerText("line1\r\nline2"), "line1<br>line2");
});

test("does not treat escaped quotes or ellipses in text as code", () => {
  assert.equal(core.withoutQuotedText('Print "a `" b" c').replace(/\s+/g, " "), "Print c");
  assert.deepEqual(
    core.validateGeneratedCode('Broadcast @all 5s "say `"hi`" ... ok"').map(item => item.code),
    []
  );
  // Only a backtick escapes: "5~" is complete text, so the ... after it is code.
  assert.deepEqual(
    core.validateGeneratedCode('Broadcast @all 5s "5~" ...').map(item => item.code),
    ["missing-value"]
  );
});

test("blocks export when required values remain empty", () => {
  const diagnostics = core.validateGeneratedCode("Broadcast @all 5s ...\n");
  assert.ok(diagnostics.some(item => item.code === "missing-value" && item.severity === "error"));
});

test("requires an event name for optional integration flags", () => {
  for (const flag of ["OnPMER", "OnUCR"]) {
    const diagnostics = core.validateGeneratedCode(`!-- ${flag}\n`);
    assert.ok(diagnostics.some(item => item.code === "missing-flag-argument" && item.severity === "error"));
  }
});

test("does not treat ellipses inside text as missing inputs", () => {
  const diagnostics = core.validateGeneratedCode('Broadcast @all 5s "Wait... what?"\n');
  assert.ok(!diagnostics.some(item => item.code === "missing-value"));
});

test("detects the legacy invalid function-call syntax", () => {
  const diagnostics = core.validateGeneratedCode("run $Add with 1 2\n");
  assert.ok(diagnostics.some(item => item.code === "invalid-function-call"));
});

test("warns when a forever loop has no wait", () => {
  const diagnostics = core.validateGeneratedCode("forever\nPrint \"busy\"\nend\n");
  assert.ok(diagnostics.some(item => item.code === "forever-without-wait"));
});

test("does not treat ellipses in comments as missing inputs", () => {
  // A20: comment lines are valid SER and must not get a block-input error.
  assert.deepEqual(core.validateGeneratedCode('# ...\nPrint "hello"'), []);
  assert.deepEqual(core.validateGeneratedCode('    # todo ...\nPrint "hello"'), []);
  assert.deepEqual(core.validateGeneratedCode('Print "hello" # ...'), []);
  assert.equal(
    core.validateGeneratedCode('# note\nBroadcast @all ... "hi"')
      .filter(item => item.code === "missing-value").map(item => item.line).join(),
    "2"
  );
});

test("talks about the script, not blocks, in the text editor", () => {
  const text = source => core.validateGeneratedCode(source, { host: "text", manifest });
  assert.deepEqual(text(""), [], "a new empty file has nothing to report");
  assert.match(text("if true\nPrint 1").find(item => item.code === "unclosed-statement").message, /end line/);
  assert.match(text("Broadcast @all 5s ...")[0].message, /Replace \.\.\./);
  assert.doesNotMatch(JSON.stringify(text("if true\nBroadcast @all ...")), /block/i);
});

test("reports a missing event name, unknown names and a missing space after !--", () => {
  const codes = source => core.validateGeneratedCode(source, { host: "text", manifest }).map(item => item.code);
  assert.deepEqual(codes("!-- OnEvent\nPrint 1"), ["missing-flag-argument"]);
  assert.deepEqual(codes("!-- OnEvent # todo"), ["missing-flag-argument"]);
  assert.deepEqual(codes("!-- OnEvent RoundStart"), ["unknown-event"]);
  assert.deepEqual(codes("!-- OnEvent RoundStarted"), []);
  assert.deepEqual(codes("!-- OnEvnt RoundStarted"), ["unknown-flag"]);
  assert.deepEqual(codes("!--OnEvent RoundStarted"), ["flag-needs-space"]);
  assert.deepEqual(codes("!-- OnEvent Joined\n--require @evPlayer"), ["flag-needs-space"]);
  assert.deepEqual(codes('Print "!--x"'), []);
  // Without the SER data, OnEvent still needs its event name.
  assert.deepEqual(
    core.validateGeneratedCode("!-- OnEvent\n").map(item => item.code),
    ["missing-flag-argument"]
  );
});

test("finds where a comment starts, ignoring # inside text", () => {
  assert.equal(core.commentStart('Print "a # b" # c'), 14);
  assert.equal(core.commentStart("# note"), 0);
  assert.equal(core.commentStart("Kill @all"), -1);
});
