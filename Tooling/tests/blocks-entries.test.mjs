import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// Runs the real Blocks block definitions, code generator and workspace checks
// in a headless Blockly workspace (no browser page).
const require = createRequire(import.meta.url);
const toolingDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryDirectory = path.resolve(toolingDirectory, "..");
const Blockly = require(path.join(toolingDirectory, "node_modules", "blockly"));
const core = require(path.join(toolingDirectory, "shared", "ser-language-core.js"));
const { SER_TRUTH_TABLE } = require(
  path.join(repositoryDirectory, "VS Code Extension", "out", "ser_method_info.js")
);
const editorSource = fs.readFileSync(
  path.join(toolingDirectory, "visual-editor", "src", "editor.js"),
  "utf8"
);

function sliceBetween(source, startMarker, endMarker) {
  const start = startMarker ? source.indexOf(startMarker) : 0;
  const end = source.indexOf(endMarker);
  assert.ok(start >= 0 && end > start, `editor.js no longer contains ${startMarker || "its start"}…${endMarker}`);
  return source.slice(start, end);
}

function createHeadlessEditor() {
  const definitions = sliceBetween(editorSource, null, "  function shadow(");
  const checks = sliceBetween(editorSource, "  function entryAncestor(", "  function renderDiagnostics(");
  const context = { Blockly, SER_TRUTH_TABLE, SERLanguageCore: core, console };
  vm.createContext(context);
  vm.runInContext(
    `${definitions}
    const workspace = new Blockly.Workspace();
    globalThis.workspace = workspace;
    globalThis.generator = serGenerator;
    ${checks}
    globalThis.check = workspaceDiagnostics;
    globalThis.projectProblem = projectProblem;
    })();`,
    context
  );
  return context;
}

function addRoot(editor, type, y, message, fields = {}) {
  const root = editor.workspace.newBlock(type);
  for (const [name, value] of Object.entries(fields)) root.setFieldValue(value, name);
  root.moveBy(0, y);
  const action = editor.workspace.newBlock("ser_broadcast");
  const text = editor.workspace.newBlock("ser_text");
  text.setFieldValue(message, "TEXT");
  action.getInput("MESSAGE").connection.connect(text.outputConnection);
  const target = editor.workspace.newBlock("ser_target");
  action.getInput("TARGET").connection.connect(target.outputConnection);
  const duration = editor.workspace.newBlock("ser_duration");
  action.getInput("DURATION").connection.connect(duration.outputConnection);
  root.getInput("DO").connection.connect(action.previousConnection);
  return root;
}

function diagnosticsFor(editor) {
  const code = editor.generator.workspaceToCode(editor.workspace).trimEnd();
  // Copy out of the sandbox so assertions compare plain arrays from this realm.
  return JSON.parse(JSON.stringify(editor.check(code)));
}

function errorCodes(diagnostics) {
  return diagnostics.filter(item => item.severity === "error").map(item => item.code);
}

test("blocks a manual start mixed with an event start, in either order", () => {
  // C01: placed first, SER rejects the file; placed last, the manual actions run on the event.
  for (const manualFirst of [true, false]) {
    const editor = createHeadlessEditor();
    addRoot(editor, "ser_when_manual", manualFirst ? 0 : 400, "manual");
    addRoot(editor, "ser_when_event", 200, "event", { EVENT: "RoundStarted" });

    const diagnostics = diagnosticsFor(editor);
    assert.deepEqual(errorCodes(diagnostics), ["mixed-manual-entry"]);
    assert.match(
      diagnostics.find(item => item.code === "mixed-manual-entry").message,
      /separate script/
    );
  }
});

test("blocks a manual start mixed with a command start", () => {
  const editor = createHeadlessEditor();
  addRoot(editor, "ser_when_command", 0, "command", { COMMAND: "heal" });
  addRoot(editor, "ser_when_manual", 200, "manual");

  assert.deepEqual(errorCodes(diagnosticsFor(editor)), ["mixed-manual-entry"]);
});

test("blocks more than one manual start", () => {
  const editor = createHeadlessEditor();
  addRoot(editor, "ser_when_manual", 0, "first");
  addRoot(editor, "ser_when_manual", 200, "second");

  const diagnostics = diagnosticsFor(editor);
  assert.deepEqual(errorCodes(diagnostics), ["multiple-manual-entries"]);
  assert.match(
    diagnostics.find(item => item.code === "multiple-manual-entries").message,
    /separate script/
  );
});

test("still allows one manual start, and several event or command starts", () => {
  const manual = createHeadlessEditor();
  addRoot(manual, "ser_when_manual", 0, "manual");
  assert.deepEqual(errorCodes(diagnosticsFor(manual)), []);

  // SER splits a file into one part per event or command start.
  const flagged = createHeadlessEditor();
  addRoot(flagged, "ser_when_event", 0, "event", { EVENT: "RoundStarted" });
  addRoot(flagged, "ser_when_command", 200, "command", { COMMAND: "heal" });
  assert.deepEqual(errorCodes(diagnosticsFor(flagged)), []);
});

function addBlock(editor, type, fields = {}, inputs = {}) {
  const block = editor.workspace.newBlock(type);
  for (const [name, value] of Object.entries(fields)) block.setFieldValue(value, name);
  for (const [name, child] of Object.entries(inputs)) {
    const connection = block.getInput(name).connection;
    connection.connect(child.outputConnection || child.previousConnection);
  }
  return block;
}

function setRoleBlock(editor, target) {
  return addBlock(editor, "ser_set_role", {}, {
    TARGET: addBlock(editor, "ser_target", { TARGET: target }),
    ROLE: addBlock(editor, "ser_role")
  });
}

test("stops a role change inside “when a player changes role” from restarting itself", () => {
  const editor = createHeadlessEditor();
  const root = addBlock(editor, "ser_when_event", { EVENT: "ChangedRole" });
  root.getInput("DO").connection.connect(setRoleBlock(editor, "@evPlayer").previousConnection);
  const diagnostics = diagnosticsFor(editor);
  assert.deepEqual(errorCodes(diagnostics), ["self-trigger"]);
  assert.match(diagnostics[0].message, /over and over/);

  // Inside an "if" it is only a warning, since the check can stop the repeat.
  const guarded = createHeadlessEditor();
  const guardedRoot = addBlock(guarded, "ser_when_event", { EVENT: "ChangedRole" });
  const ifBlock = addBlock(guarded, "ser_if", {}, { CONDITION: addBlock(guarded, "ser_random_chance") });
  ifBlock.getInput("DO").connection.connect(setRoleBlock(guarded, "@evPlayer").previousConnection);
  guardedRoot.getInput("DO").connection.connect(ifBlock.previousConnection);
  const guardedDiagnostics = diagnosticsFor(guarded);
  assert.deepEqual(errorCodes(guardedDiagnostics), []);
  assert.ok(guardedDiagnostics.some(item => item.code === "self-trigger" && item.severity === "warning"));

  // The same block in another event is fine.
  const other = createHeadlessEditor();
  const otherRoot = addBlock(other, "ser_when_event", { EVENT: "Joined" });
  otherRoot.getInput("DO").connection.connect(setRoleBlock(other, "@evPlayer").previousConnection);
  assert.deepEqual(errorCodes(diagnosticsFor(other)), []);
});

test("points every block problem at its block and warns about empty if blocks", () => {
  const editor = createHeadlessEditor();
  const root = addBlock(editor, "ser_when_event", { EVENT: "RoundStarted" });
  const ifBlock = addBlock(editor, "ser_if", {}, { CONDITION: addBlock(editor, "ser_random_chance") });
  root.getInput("DO").connection.connect(ifBlock.previousConnection);
  const heal = addBlock(editor, "ser_heal", {}, { TARGET: addBlock(editor, "ser_target", { TARGET: "@evPlayer" }) });
  ifBlock.nextConnection.connect(heal.previousConnection);

  const diagnostics = diagnosticsFor(editor);
  assert.deepEqual(
    diagnostics.map(item => item.code).sort(),
    ["empty-statement", "event-player-unavailable", "missing-value"]
  );
  for (const item of diagnostics) assert.ok(item.blockId, `${item.code} has no block`);
  assert.match(
    diagnostics.find(item => item.code === "event-player-unavailable").message,
    /^“The player from this event” isn't available when the round starts./
  );
});

test("refuses projects that would open wrong instead of changing them", () => {
  const editor = createHeadlessEditor();
  const project = blocks => ({
    format: "ser-blockly-beginner-project",
    version: 2,
    workspace: { blocks: { languageVersion: 0, blocks } }
  });
  assert.equal(editor.projectProblem(project([{ type: "ser_when_manual" }])), null);
  assert.match(editor.projectProblem(project([{ type: "ser_future_block" }])), /doesn't have/);
  assert.match(
    editor.projectProblem(project([{ type: "ser_when_event", fields: { EVENT: "PlayerLeft" } }])),
    /the event “PlayerLeft”/
  );
  assert.match(
    editor.projectProblem(project([{
      type: "ser_when_manual",
      inputs: { DO: { block: { type: "ser_give_item", inputs: { ITEM: { shadow: { type: "ser_item", fields: { ITEM: "Jailbird" } } } } } } }
    }])),
    /the item “Jailbird”/
  );
  assert.match(editor.projectProblem({ format: "ser-blockly-beginner-project", workspace: { blocks: "nope" } }), /damaged/);
  assert.match(editor.projectProblem({ hello: 1 }), /isn't a SER Blocks project/);
  for (const message of [editor.projectProblem({ hello: 1 })]) {
    assert.match(message, /current blocks were not changed/);
  }
});
