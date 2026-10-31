import assert from "node:assert/strict";
import { createRequire } from "node:module";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Loads the built extension with a small stand-in for the VS Code API, then
// calls its completion and hover providers like VS Code would.
const require = createRequire(import.meta.url);
const repositoryDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const extensionDirectory = path.join(repositoryDirectory, "VS Code Extension");

const registered = { commands: {}, serializers: {}, messages: [], dialogs: [], state: new Map() };

class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

class Range {
  constructor(start, end, endLine, endCharacter) {
    if (typeof start === "number") {
      this.start = new Position(start, end);
      this.end = new Position(endLine, endCharacter);
    } else {
      this.start = start;
      this.end = end;
    }
  }
}

const uri = filePath => ({ fsPath: filePath, scheme: "file", toString: () => `file://${filePath}` });
const disposable = { dispose() {} };

const vscode = {
  Position,
  Range,
  MarkdownString: class { constructor(value = "") { this.value = value; } },
  SnippetString: class {
    constructor() { this.value = ""; }
    appendText(text) { this.value += text; return this; }
    appendPlaceholder(text) { this.value += `\${${text}}`; return this; }
  },
  Hover: class { constructor(contents, range) { this.contents = contents; this.range = range; } },
  CompletionItem: class { constructor(label, kind) { this.label = label; this.kind = kind; } },
  CompletionItemKind: { Method: 1, Keyword: 2, Variable: 3, Function: 4, Event: 5, Property: 6, EnumMember: 7, Value: 8 },
  SignatureHelp: class {},
  SignatureInformation: class { constructor(label, documentation) { this.label = label; this.documentation = documentation; } },
  ParameterInformation: class { constructor(label, documentation) { this.label = label; this.documentation = documentation; } },
  SignatureHelpTriggerKind: { Invoke: 1, TriggerCharacter: 2, ContentChange: 3 },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
  ViewColumn: { One: 1, Beside: -2 },
  Uri: { joinPath: (base, ...parts) => uri(path.join(base.fsPath, ...parts)), file: uri },
  languages: {
    createDiagnosticCollection: () => ({ set() {}, delete() {}, dispose() {} }),
    registerHoverProvider: (language, provider) => { registered.hover = provider; return disposable; },
    registerCompletionItemProvider: (language, provider, ...triggers) => {
      registered.completion = provider;
      registered.completionTriggers = triggers;
      return disposable;
    },
    registerSignatureHelpProvider: () => disposable
  },
  commands: { registerCommand: (name, callback) => { registered.commands[name] = callback; return disposable; } },
  workspace: {
    textDocuments: [],
    onDidOpenTextDocument: () => disposable,
    onDidChangeTextDocument: () => disposable,
    onDidCloseTextDocument: () => disposable,
    findFiles: async () => [],
    fs: { readFile: async () => Buffer.from(""), writeFile: async () => {} },
    asRelativePath: value => value.fsPath,
    createFileSystemWatcher: () => ({ onDidCreate: () => disposable, onDidChange: () => disposable, onDidDelete: () => disposable, dispose() {} })
  },
  window: {
    createWebviewPanel: () => {
      const panel = {
        revealed: 0,
        reveal() { this.revealed++; },
        onDidDispose: () => disposable,
        webview: {
          cspSource: "vscode-resource:",
          asWebviewUri: value => ({ toString: () => `https://webview${value.fsPath}` }),
          onDidReceiveMessage(callback) { panel.receive = callback; return disposable; },
          postMessage(message) { registered.messages.push(message); return Promise.resolve(true); }
        }
      };
      registered.panels = (registered.panels || 0) + 1;
      registered.panel = panel;
      return panel;
    },
    registerWebviewPanelSerializer: (viewType, serializer) => {
      registered.serializers[viewType] = serializer;
      return disposable;
    },
    showWarningMessage: async (message, options, ...items) => {
      registered.dialogs.push({ message, options, items });
      return registered.nextDialogAnswer;
    },
    showInputBox: async options => { registered.dialogs.push(options); return "typed"; },
    showErrorMessage: async () => {},
    showSaveDialog: async () => undefined,
    showTextDocument: async () => {}
  }
};

const originalLoad = Module._load;
Module._load = function loadWithVsCode(request, ...rest) {
  return request === "vscode" ? vscode : originalLoad.call(this, request, ...rest);
};
const extension = require(path.join(extensionDirectory, "out", "extension.js"));
Module._load = originalLoad;

extension.activate({
  subscriptions: [],
  extensionUri: uri(extensionDirectory),
  globalState: {
    get: key => registered.state.get(key),
    update: async (key, value) => { registered.state.set(key, value); }
  }
});

// Text with "|" marking the cursor.
function documentAt(textWithCursor) {
  const lines = textWithCursor.split("\n");
  const line = lines.findIndex(item => item.includes("|"));
  const character = lines[line].indexOf("|");
  lines[line] = lines[line].replace("|", "");
  const text = lines.join("\n");
  const document = {
    languageId: "ser",
    uri: uri("/test.ser"),
    lineCount: lines.length,
    getText: range => range
      ? lines[range.start.line].substring(range.start.character, range.end.character)
      : text,
    lineAt: index => ({ text: lines[index], range: new Range(index, 0, index, lines[index].length) }),
    offsetAt: position => lines.slice(0, position.line).reduce((sum, item) => sum + item.length + 1, 0) +
      position.character,
    getWordRangeAtPosition(position, regex) {
      const pattern = new RegExp(regex.source, "g");
      let match;
      while ((match = pattern.exec(lines[position.line]))) {
        if (match.index <= position.character && match.index + match[0].length >= position.character) {
          return new Range(position.line, match.index, position.line, match.index + match[0].length);
        }
        if (match[0].length === 0) pattern.lastIndex++;
      }
      return undefined;
    }
  };
  return { document, position: new Position(line, character), lines };
}

async function complete(textWithCursor) {
  const { document, position } = documentAt(textWithCursor);
  return (await registered.completion.provideCompletionItems(document, position)) || [];
}

function hover(textWithCursor) {
  const { document, position } = documentAt(textWithCursor);
  return registered.hover.provideHover(document, position);
}

function applied(textWithCursor, item) {
  const { lines, position } = documentAt(textWithCursor);
  const line = lines[position.line];
  const insert = item.insertText?.value ?? item.insertText;
  return line.slice(0, item.range.start.character) + insert + line.slice(item.range.end.character);
}

test("adds the space SER needs after !-- and -- when picking a flag", async () => {
  const flag = (await complete("!--|")).find(item => item.label === "OnEvent");
  assert.equal(applied("!--|", flag), "!-- OnEvent ");
  const typed = (await complete("!--On|")).find(item => item.label === "OnEvent");
  assert.equal(applied("!--On|", typed), "!-- OnEvent ");
  const spaced = (await complete("!-- |")).find(item => item.label === "OnEvent");
  assert.equal(applied("!-- |", spaced), "!-- OnEvent ");

  const argument = (await complete("!-- CustomCommand heal\n--|")).find(item => item.label === "cooldown");
  assert.equal(applied("!-- CustomCommand heal\n--|", argument), "-- cooldown");
});

test("does not open variable lists for the * wildcard or the && operator", async () => {
  assert.ok(!registered.completionTriggers.includes("*"));
  assert.ok(!registered.completionTriggers.includes("&"));
  assert.deepEqual(
    (await complete("*room = GetRandomDoor\nCloseDoor *|")).filter(item => item.label === "*room"),
    []
  );
  assert.deepEqual(await complete("if $a > 1 &|"), []);
  assert.ok((await complete("*room = GetRandomDoor\nCloseDoor *ro|")).some(item => item.label === "*room"));
});

test("suggests and explains the variables of the current event", async () => {
  const items = await complete("!-- OnEvent Death\nKill @ev|");
  const labels = items.map(item => item.label);
  assert.ok(labels.includes("@evPlayer"));
  assert.ok(labels.includes("@evAttacker"));
  assert.ok(!labels.includes("@ev"), "the half-typed word is not suggested back");
  assert.match(items.find(item => item.label === "@evPlayer").documentation.value, /died/);

  const variableHover = hover("!-- OnEvent Death\nKill @ev|Player");
  assert.match(variableHover.contents.value, /died/);
  const eventHover = hover("!-- OnEvent De|ath");
  assert.match(eventHover.contents.value, /Event variables/);

  // Another section's event does not leak into a command section.
  const commandItems = await complete("!-- OnEvent Death\nKill @all\n!-- CustomCommand x\nKill @ev|");
  assert.ok(!commandItems.some(item => item.label === "@evAttacker"));
});

test("gives no suggestions or help inside comments and plain text", async () => {
  assert.deepEqual(await complete("Kill @all # see @|"), []);
  assert.deepEqual(await complete("SetRole @all # |"), []);
  assert.deepEqual(await complete('Broadcast @all 5s "mail bob@|"'), []);
  assert.ok((await complete('Broadcast @all 5s "hi {@|"')).length > 0);
  assert.equal(hover("Print \"a\" # Ki|ll"), null);
  assert.equal(hover("# Ki|ll all"), null);
});

test("shows Blocks dialogs through VS Code and keeps one Blocks panel", async () => {
  registered.commands["ser.openVisualEditor"]();
  registered.commands["ser.openVisualEditor"]();
  assert.equal(registered.panels, 1);
  assert.equal(registered.panel.revealed, 1);
  assert.ok(registered.serializers.serVisualEditor, "the panel comes back after a restart");

  registered.nextDialogAnswer = "Replace";
  await registered.panel.receive({ type: "dialog", id: 7, kind: "confirm", message: "Replace?", confirmLabel: "Replace" });
  assert.deepEqual(registered.messages.at(-1), { type: "hostReply", id: 7, value: true });
  assert.equal(registered.dialogs.at(-1).options.modal, true);

  registered.nextDialogAnswer = undefined;
  await registered.panel.receive({ type: "dialog", id: 8, kind: "confirm", message: "Replace?", confirmLabel: "Replace" });
  assert.deepEqual(registered.messages.at(-1), { type: "hostReply", id: 8, value: false });

  await registered.panel.receive({ type: "dialog", id: 9, kind: "prompt", message: "Name?", defaultValue: "x" });
  assert.deepEqual(registered.messages.at(-1), { type: "hostReply", id: 9, value: "typed" });

  await registered.panel.receive({ type: "saveFile", id: 10, filename: "a.ser", text: "Print 1" });
  assert.deepEqual(registered.messages.at(-1), { type: "hostReply", id: 10, value: { saved: false } });
});

test("keeps Blocks work after the panel closes", async () => {
  registered.commands["ser.openVisualEditor"]();
  await registered.panel.receive({ type: "storage", slot: "autosave", value: '{"scriptName":"</script>"}' });
  await registered.panel.receive({ type: "storage", slot: "unknown", value: "x" });
  assert.equal(registered.state.get("ser.blocks.autosave"), '{"scriptName":"</script>"}');
  assert.equal(registered.state.has("ser.blocks.unknown"), false);

  const panel = registered.panel;
  await registered.serializers.serVisualEditor.deserializeWebviewPanel(panel, {});
  assert.match(panel.webview.html, /var SER_HOST_STORAGE = \{"autosave":"\{\\"scriptName\\":\\"\\u003c\/script>\\"\}"\};/);
  assert.ok(!panel.webview.html.includes("__SER_WEBVIEW_"), "all placeholders are filled in");
});
