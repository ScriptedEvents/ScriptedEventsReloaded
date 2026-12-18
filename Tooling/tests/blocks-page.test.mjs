import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Opens the built Blocks pages in a simulated browser (jsdom, which Blockly
// already depends on) and clicks through them like a person would.
const require = createRequire(import.meta.url);
const toolingDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryDirectory = path.resolve(toolingDirectory, "..");
const { JSDOM, VirtualConsole } = createRequire(require.resolve("blockly"))("jsdom");

const AUTOSAVE_KEY = "ser.visualEditor.beginnerWorkspace.v2";
const standaloneHtml = fs.readFileSync(path.join(repositoryDirectory, "SER Visual Editor.html"), "utf8");
const webviewHtml = fs.readFileSync(
  path.join(repositoryDirectory, "VS Code Extension", "out", "visual-editor.html"),
  "utf8"
);
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function openPage({ html = standaloneHtml, storage = {}, confirmAnswer = true, host = null } = {}) {
  const asked = [];
  const alerts = [];
  const virtualConsole = new VirtualConsole();
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    url: "http://localhost/editor.html",
    virtualConsole,
    beforeParse(window) {
      for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);
      window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 20 });
      window.SVGElement.prototype.getComputedTextLength = function textLength() {
        return (this.textContent || "").length * 7;
      };
      window.HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute("open", ""); };
      window.HTMLDialogElement.prototype.close = function close() { this.removeAttribute("open"); };
      window.confirm = message => { asked.push(message); return confirmAnswer; };
      window.alert = message => { alerts.push(message); };
      window.URL.createObjectURL = () => "blob:test";
      window.URL.revokeObjectURL = () => {};
      window.HTMLAnchorElement.prototype.click = function click() { window.lastDownload = this.download; };
      if (host) window.acquireVsCodeApi = () => host;
    }
  });
  const { window } = dom;
  return {
    window,
    document: window.document,
    asked,
    alerts,
    blocks: () => window.Blockly.getMainWorkspace().getAllBlocks(false).length,
    code: () => window.document.getElementById("codeOutput").value,
    close: () => window.close()
  };
}

async function pickIdea(page, id) {
  page.document.getElementById("recipesBtn").click();
  page.document.querySelector(`[data-recipe="${id}"]`).click();
  await wait(60);
}

async function openProjectFile(page, text, name = "project.ser.blocks.json") {
  const input = page.document.getElementById("projectFileInput");
  const file = new page.window.File([text], name, { type: "application/json" });
  file.text = async () => text;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new page.window.Event("change"));
  await wait(80);
}

test("asks before an idea replaces blocks, and Undo brings them back", async () => {
  const page = openPage({ confirmAnswer: false });
  await wait(30);
  await pickIdea(page, "welcome");
  assert.equal(page.asked.length, 0, "an empty workspace is replaced without asking");
  const welcome = page.code();

  await pickIdea(page, "round");
  assert.equal(page.asked.length, 1);
  assert.equal(page.code(), welcome, "declining keeps the current blocks");

  page.document.getElementById("blankRecipeBtn").click();
  await wait(60);
  assert.equal(page.asked.length, 2, "starting empty also asks first");
  assert.ok(page.blocks() > 0);

  page.window.confirm = () => true;
  await pickIdea(page, "round");
  assert.notEqual(page.code(), welcome);
  assert.equal(page.document.getElementById("toastAction").textContent, "Undo");
  page.document.getElementById("toastAction").click();
  await wait(60);
  assert.equal(page.code(), welcome, "Undo brings the replaced blocks back");
  page.close();
});

test("opening a damaged or newer project leaves the current blocks alone", async () => {
  const page = openPage();
  await wait(30);
  await pickIdea(page, "reward");
  await wait(400);
  const code = page.code();
  const saved = page.window.localStorage.getItem(AUTOSAVE_KEY);

  await openProjectFile(page, JSON.stringify({
    format: "ser-blockly-beginner-project",
    version: 3,
    workspace: { blocks: { languageVersion: 0, blocks: [{ type: "ser_future_block" }] } }
  }));
  await openProjectFile(page, "not json");
  await openProjectFile(page, "Print \"hi\"", "script.ser");
  await wait(400);

  assert.equal(page.alerts.length, 3);
  assert.match(page.alerts[0], /doesn't have/);
  assert.match(page.alerts[1], /isn't a SER Blocks project/);
  assert.match(page.alerts[2], /text editor/);
  assert.equal(page.code(), code);
  assert.equal(page.window.localStorage.getItem(AUTOSAVE_KEY), saved);
  page.close();
});

test("keeps saved blocks that can't be opened instead of overwriting them", async () => {
  const broken = JSON.stringify({
    format: "ser-blockly-beginner-project",
    version: 2,
    workspace: { blocks: { languageVersion: 0, blocks: [{ type: "ser_unknown" }] } }
  });
  const page = openPage({ storage: { [AUTOSAVE_KEY]: broken } });
  await wait(80);
  assert.equal(page.window.localStorage.getItem(`${AUTOSAVE_KEY}.broken`), broken);
  assert.equal(page.document.getElementById("downloadBrokenBtn").hidden, false);
  assert.match(page.document.getElementById("toastText").textContent, /kept a copy/);
  page.close();
});

test("writes typed messages so players see them exactly", async () => {
  const page = openPage();
  await wait(30);
  await pickIdea(page, "welcome");
  const text = page.window.Blockly.getMainWorkspace().getAllBlocks(false)
    .find(block => block.type === "ser_text");
  text.setFieldValue('Type "heal" or {heal}', "TEXT");
  await wait(60);
  assert.match(page.code(), /"Type `"heal`" or ~`\{heal`\}"/);
  assert.equal(page.document.getElementById("statusBadge").textContent, "Ready");
  page.close();
});

test("shows script status as a corner badge and block help on hover", async () => {
  const page = openPage();
  await wait(30);
  assert.equal(page.document.querySelector(".learning-path"), null);
  assert.equal(page.document.getElementById("tryItPanel"), null);

  await pickIdea(page, "welcome");
  const widget = page.document.getElementById("statusWidget");
  const trigger = page.document.getElementById("statusTrigger");
  const popover = page.document.getElementById("statusPopover");
  assert.equal(widget.dataset.state, "valid");
  assert.equal(popover.hidden, true);

  trigger.click();
  assert.equal(popover.hidden, false);
  trigger.click();
  assert.equal(popover.hidden, true);

  const tooltip = page.document.getElementById("blockTooltip");
  assert.equal(tooltip.hidden, true);

  const broadcast = page.window.Blockly.getMainWorkspace().getAllBlocks(false)
    .find(block => block.type === "ser_broadcast");
  const blockRoot = broadcast.getSvgRoot();
  const moveEvent = new page.window.MouseEvent("pointermove", {
    bubbles: true,
    clientX: 120,
    clientY: 140,
    buttons: 0
  });
  blockRoot.dispatchEvent(moveEvent);
  await wait(240);
  assert.equal(tooltip.hidden, false);
  assert.equal(page.document.getElementById("lessonTitle").textContent, "Show a large message");

  page.document.getElementById("blocklyDiv").dispatchEvent(new page.window.MouseEvent("pointerleave"));
  assert.equal(tooltip.hidden, true);
  page.close();
});

test("the single-file editor carries its own icons", async () => {
  const page = openPage();
  await wait(30);
  const images = [...page.document.querySelectorAll("image")]
    .map(image => image.getAttribute("href") || image.getAttribute("xlink:href"));
  assert.ok(images.length > 0);
  for (const href of images) assert.match(href, /^data:image\//);
  const commonStyle = page.document.getElementById("blockly-common-style");
  assert.ok(commonStyle, "Blockly injected its common stylesheet");
  assert.equal(commonStyle.textContent.includes("ser-inline-media/"), false);
  assert.match(commonStyle.textContent, /data:image\/svg\+xml;base64,/);
  page.close();
});

test("inside VS Code, questions and saved work go through the extension", async () => {
  const posted = [];
  let state;
  const host = {
    postMessage: message => posted.push(message),
    getState: () => state,
    setState: value => { state = value; }
  };
  const html = webviewHtml.replaceAll("__SER_WEBVIEW_NONCE__", "test").replaceAll("__SER_WEBVIEW_MEDIA__", "media");
  const page = openPage({ html, host, confirmAnswer: true });
  await wait(30);
  assert.equal(page.document.getElementById("downloadBtn").textContent, "Save .ser");
  await pickIdea(page, "welcome");

  page.document.getElementById("newBtn").click();
  await wait(30);
  const question = posted.find(message => message.type === "dialog");
  assert.equal(question.kind, "confirm");
  assert.equal(page.asked.length, 0, "the blocked browser dialog is never used");
  page.window.postMessage({ type: "hostReply", id: question.id, value: true }, "*");
  await wait(400);
  assert.equal(page.blocks(), 0);
  assert.ok(posted.some(message => message.type === "storage" && message.slot === "autosave"));
  assert.ok(state.previous, "the cleared blocks are kept for Undo");
  page.close();
});
