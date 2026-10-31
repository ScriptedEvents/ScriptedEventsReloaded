import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);
const configuration = JSON.parse(
  fs.readFileSync(
    path.join(repositoryDirectory, "VS Code Extension", "language-configuration.json"),
    "utf8"
  )
);

test("declares SER comment and paired-delimiter behavior", () => {
  assert.equal(configuration.comments.lineComment, "#");
  assert.ok(configuration.brackets.some(pair => pair[0] === "{" && pair[1] === "}"));
  assert.ok(configuration.brackets.some(pair => pair[0] === "(" && pair[1] === ")"));
  assert.ok(
    configuration.autoClosingPairs.some(pair => pair.open === "\"" && pair.close === "\"")
  );
});

test("indents statement bodies and outdents extenders and end", () => {
  const increase = new RegExp(configuration.indentationRules.increaseIndentPattern);
  const decrease = new RegExp(configuration.indentationRules.decreaseIndentPattern);

  for (const line of ["if true", "    else", "func $name", "repeat 3", "over @all with @player"]) {
    assert.match(line, increase);
  }
  for (const line of ["elif true", "else", "on_error with $error", "end"]) {
    assert.match(line, decrease);
  }
  assert.doesNotMatch("Broadcast @all 5s \"hello\"", increase);
});

const extensionDirectory = path.join(repositoryDirectory, "VS Code Extension");
const grammar = JSON.parse(
  fs.readFileSync(path.join(extensionDirectory, "syntaxes", "ser.tmLanguage.json"), "utf8")
);
const extensionPackage = JSON.parse(fs.readFileSync(path.join(extensionDirectory, "package.json"), "utf8"));

test("colours text with SER's backtick escape and stops it at the line end", () => {
  // Checked with VS Code's own TextMate tokenizer as well; this guards the shape.
  assert.equal(grammar.scopeName, "source.ser");
  assert.equal(extensionPackage.contributes.grammars[0].scopeName, grammar.scopeName);
  const strings = grammar.repository.strings;
  assert.match("\n", new RegExp(`(?:${strings.end})`), "text ends at the end of the line");
  assert.deepEqual(strings.patterns[0], { include: "#text-escapes" });
  const escape = new RegExp(grammar.repository["text-escapes"].match, "g");
  assert.deepEqual('say `"hi`" ~"'.match(escape), ['`"', '`"']);
  assert.equal(new RegExp(grammar.repository["literal-text-groups"].begin).test("~{x}"), true);
  const comment = new RegExp(grammar.repository.comments.match);
  assert.equal(comment.exec('Print "x" # note')?.[0], "# note");
});

test("lets { close itself inside text, where interpolation is common", () => {
  const brace = configuration.autoClosingPairs.find(pair => pair.open === "{");
  assert.ok(!brace.notIn.includes("string"));
});
