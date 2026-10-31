import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { manifestModuleSource, readGeneratedManifest } from "./manifest.mjs";

const toolingDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryDirectory = path.resolve(toolingDirectory, "..");
const editorSourceDirectory = path.join(toolingDirectory, "visual-editor", "src");
const editorDistributionDirectory = path.join(toolingDirectory, "visual-editor", "dist");
const extensionDirectory = path.join(repositoryDirectory, "VS Code Extension");
const extensionSourceDirectory = path.join(extensionDirectory, "src");
const extensionOutputDirectory = path.join(extensionDirectory, "out");

const paths = {
  license: path.join(repositoryDirectory, "LICENSE"),
  thirdPartyLicenses: path.join(repositoryDirectory, "THIRD_PARTY_LICENSES.txt"),
  manifest: path.join(repositoryDirectory, "ser_method_info.js"),
  template: path.join(editorSourceDirectory, "index.html"),
  styles: path.join(editorSourceDirectory, "styles.css"),
  editor: path.join(editorSourceDirectory, "editor.js"),
  core: path.join(toolingDirectory, "shared", "ser-language-core.js"),
  blockly: path.join(toolingDirectory, "node_modules", "blockly", "blockly.min.js"),
  blocklyMedia: path.join(toolingDirectory, "node_modules", "blockly", "media"),
  websiteManifest: path.join(repositoryDirectory, "website", "data", "ser-truth-table.json"),
  extensionSource: path.join(extensionSourceDirectory, "extension.js"),
  extensionEditorLogic: path.join(extensionSourceDirectory, "ser-editor-logic.js")
};

for (const [name, requiredPath] of Object.entries(paths)) {
  if (!fs.existsSync(requiredPath)) throw new Error(`Missing ${name}: ${requiredPath}`);
}

const manifest = readGeneratedManifest(paths.manifest);
const template = fs.readFileSync(paths.template, "utf8");
const styles = fs.readFileSync(paths.styles, "utf8");
const core = fs.readFileSync(paths.core, "utf8");
const blockly = fs.readFileSync(paths.blockly, "utf8");
const editorSource = fs.readFileSync(paths.editor, "utf8");
const extensionSource = fs.readFileSync(paths.extensionSource, "utf8");
const extensionEditorLogic = fs.readFileSync(paths.extensionEditorLogic, "utf8");

const MEDIA_TYPES = {
  ".cur": "image/x-icon",
  ".gif": "image/gif",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};

// The standalone editor is shared as a single HTML file, so Blockly's icons
// and cursors are embedded in it instead of being loaded from a media folder.
function inlineBlocklyMedia() {
  const files = {};
  for (const name of fs.readdirSync(paths.blocklyMedia).sort()) {
    const type = MEDIA_TYPES[path.extname(name).toLowerCase()];
    if (!type) continue;
    const content = fs.readFileSync(path.join(paths.blocklyMedia, name)).toString("base64");
    files[name] = `data:${type};base64,${content}`;
  }
  return files;
}

function assertMarker(text, marker) {
  if (!text.includes(marker)) throw new Error(`Missing build marker ${marker}`);
}

// String.replace reads "$&", "$'" and "$$" in a string replacement as
// patterns. Embedded sources can contain them, so always pass a function.
function insert(text, marker, replacement) {
  assertMarker(text, marker);
  return text.replace(marker, () => replacement);
}

function buildEditorHtml({ webview }) {
  assertMarker(editorSource, "__SER_BLOCKLY_MEDIA__");
  assertMarker(editorSource, '"__SER_BLOCKLY_INLINE_MEDIA__"');
  const mediaPath = webview ? "__SER_WEBVIEW_MEDIA__/" : "ser-inline-media/";
  const inlineMedia = webview ? "null" : JSON.stringify(inlineBlocklyMedia(), null, 2);
  const editor = editorSource
    .replaceAll("__SER_BLOCKLY_MEDIA__", () => mediaPath)
    .replaceAll('"__SER_BLOCKLY_INLINE_MEDIA__"', () => inlineMedia);
  const scriptOpen = webview ? '<script nonce="__SER_WEBVIEW_NONCE__">' : "<script>";
  let html = template;
  html = insert(html, "<!-- SER_TOOLING_STYLES -->", `<style>\n${styles}\n</style>`);
  html = insert(html, "<!-- SER_TOOLING_BLOCKLY -->", `${scriptOpen}\n${blockly}\n</script>`);
  html = insert(
    html,
    "<!-- SER_TOOLING_MANIFEST -->",
    `${scriptOpen}\nconst SER_TRUTH_TABLE = ${JSON.stringify(manifest, null, 2)};\n</script>`
  );
  html = insert(html, "<!-- SER_TOOLING_CORE -->", `${scriptOpen}\n${core}\n</script>`);
  html = insert(html, "<!-- SER_TOOLING_EDITOR -->", `${scriptOpen}\n${editor}\n</script>`);
  return html;
}

fs.mkdirSync(editorDistributionDirectory, { recursive: true });
fs.mkdirSync(extensionOutputDirectory, { recursive: true });

const standaloneHtml = buildEditorHtml({ webview: false });
const extensionHtml = buildEditorHtml({ webview: true });
const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;

function writeOutput(filename, content) {
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
  // Repeated DLL/tooling checks produce the same files. Leave those files alone
  // so editor watchers and Windows file scanners do not contend with another write.
  if (fs.existsSync(filename) && fs.readFileSync(filename).equals(bytes)) return;
  fs.writeFileSync(filename, bytes);
}

writeOutput(path.join(editorDistributionDirectory, "index.html"), standaloneHtml);
writeOutput(path.join(editorDistributionDirectory, "ser-language.json"), manifestJson);
writeOutput(path.join(repositoryDirectory, "SER Visual Editor.html"), standaloneHtml);

writeOutput(path.join(extensionOutputDirectory, "extension.js"), extensionSource);
writeOutput(path.join(extensionOutputDirectory, "ser-editor-logic.js"), extensionEditorLogic);
writeOutput(path.join(extensionOutputDirectory, "ser-language-core.js"), core);
writeOutput(path.join(extensionOutputDirectory, "ser_method_info.js"), manifestModuleSource(manifest));
writeOutput(path.join(extensionOutputDirectory, "visual-editor.html"), extensionHtml);
// The extension reads ser_method_info.js; the JSON copy is only for tests and
// would add almost 1 MB to the VSIX.
fs.rmSync(path.join(extensionOutputDirectory, "ser-language.json"), { force: true });
writeOutput(paths.websiteManifest, manifestJson);
writeOutput(path.join(extensionDirectory, "LICENSE"), fs.readFileSync(paths.license));
writeOutput(path.join(extensionDirectory, "THIRD_PARTY_LICENSES.txt"), fs.readFileSync(paths.thirdPartyLicenses));

fs.rmSync(path.join(editorDistributionDirectory, "media"), { recursive: true, force: true });
fs.cpSync(paths.blocklyMedia, path.join(extensionOutputDirectory, "media"), {
  recursive: true,
  force: true
});

console.log(
  `Built SER tooling from schema v${manifest.schemaVersion || "legacy"}: ` +
  `${Object.keys(manifest.methods).length} methods, ` +
  `${Object.keys(manifest.keywords).length} keywords, ` +
  `${Object.keys(manifest.flags).length} flags.`
);
