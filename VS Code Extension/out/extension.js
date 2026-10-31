const vscode = require('vscode');
const fs = require('node:fs');
const { SER_TRUTH_TABLE } = require('./ser_method_info.js');
const SERLanguageCore = require('./ser-language-core.js');
const {
    findQuotedStringAtPosition,
    getMethodCallContext: resolveMethodCallContext,
    isInPlainText,
    tokenizeSerExpression
} = require('./ser-editor-logic.js');

/**
 * Escapes text for use inside markdown inline code spans (single backticks).
 * Only escapes backticks and collapses newlines to spaces.
 */
function escapeInlineCode(text) {
    if (!text) return text;
    return text
        .replace(/`/g, '\\`')
        .replace(/\r\n/g, ' ')
        .replace(/\n/g, ' ');
}

/**
 * Escapes text for use inside markdown fenced code blocks (triple backticks).
 * Only escapes backticks; newlines are preserved.
 */
function escapeCodeBlock(text) {
    if (!text) return text;
    return text.replace(/`/g, '\\`');
}

/**
 * Escapes markdown characters so truth table text renders as plain text.
 * For text OUTSIDE of code spans/blocks. Converts newlines to <br> tags
 * and escapes blockquote-inducing > at line starts.
 */
function escapeMarkdown(text) {
    if (!text) return text;
    return text
        .replace(/\\/g, '\\\\')
        .replace(/\*/g, '\\*')
        .replace(/\[/g, '\\[')
        .replace(/\]/g, '\\]')
        .replace(/`/g, '\\`')
        .replace(/#/g, '\\#')
        // Hovers allow HTML, so a literal tag such as <color=red> must be escaped to stay visible.
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\r\n/g, '\n')
        .replace(/^\u003e/gm, '\\\u003e');
        //.replace(/\n/g, '<br>');
}

const VARIABLE_TYPE_NAMES = SERLanguageCore.VARIABLE_TYPE_NAMES;

function hasOwn(object, key) {
    return SERLanguageCore.hasOwn(object, key);
}

function getMethodCallContext(lineText, cursorCharacter) {
    return resolveMethodCallContext(lineText, cursorCharacter, SER_TRUTH_TABLE.methods);
}

function createMarkdownHover(content, range) {
    const markdown = new vscode.MarkdownString(content);
    markdown.supportHtml = true;
    return new vscode.Hover(markdown, range);
}

function methodArgumentMarkdown(argument) {
    let md = `\`\`\`ser\n${escapeCodeBlock(argument.syntax)}\n\`\`\`\n\n`;
    if (argument.description) {
        md += `${escapeMarkdown(argument.description)}\n\n`;
    }
    md += `**Type:** \`${escapeInlineCode(argument.type || 'SER value')}\`\n\n`;

    if (argument.enumValues?.length > 0) {
        if (argument.enumDescription) {
            md += `${escapeMarkdown(argument.enumDescription)}\n\n`;
        }
        md += `**Available values:**\n\n`;
        if (argument.enumDescriptions && Object.keys(argument.enumDescriptions).length > 0) {
            for (const value of argument.enumValues) {
                md += `- \`${escapeInlineCode(value)}\``;
                if (argument.enumDescriptions[value]) {
                    md += ` - ${escapeMarkdown(argument.enumDescriptions[value])}`;
                }
                md += '\n';
            }
            md += '\n';
        } else {
            md += `${argument.enumValues.map(value => `\`${escapeInlineCode(value)}\``).join(', ')}\n\n`;
        }
        if (argument.isEnumFlags) {
            md += `Multiple values can be joined with \`|\`.\n\n`;
        }
    }

    if (argument.options?.length > 0) {
        md += `**Available values:**\n\n`;
        for (const option of argument.options) {
            md += `- \`${escapeInlineCode(option.value)}\``;
            if (option.description) md += ` - ${escapeMarkdown(option.description)}`;
            md += `\n`;
        }
        md += `\n`;
    }

    if (argument.defaultValue) {
        md += `**Default:** \`${escapeInlineCode(argument.defaultValue)}\`\n\n`;
    }
    if (argument.consumesRemainingValues) {
        md += `**Note:** consumes the remaining values on the line.\n`;
    }

    return md;
}

function methodArgumentDocumentation(argument) {
    const markdown = new vscode.MarkdownString(methodArgumentMarkdown(argument));
    markdown.supportHtml = true;
    return markdown;
}

function argumentHasImmediateCompletions(argument) {
    if (!argument) return false;
    if (argument.enumValues?.length > 0 || argument.options?.length > 0) return true;
    return hasOwn(VARIABLE_TYPE_NAMES, argument.syntax?.[0]);
}

function isManualSignatureInvocation(context) {
    return context?.triggerKind === vscode.SignatureHelpTriggerKind?.Invoke;
}

function effectiveMethodArgumentIndex(method, activeArgument) {
    const argumentsList = method.arguments || [];
    if (argumentsList.length === 0) return -1;
    if (activeArgument < 0) return 0;
    if (activeArgument < argumentsList.length) return activeArgument;
    return argumentsList[argumentsList.length - 1].consumesRemainingValues
        ? argumentsList.length - 1
        : -1;
}

function createSignaturePresentation(label, parameterRanges, activeParameter, description = '') {
    const activeRange = parameterRanges[activeParameter];
    if (!activeRange) return null;

    // Keep the signature preview to one line. A separate underline guide makes
    // long signatures wrap and can corrupt the preview in VS Code.
    let content = `\`\`\`ser\n${escapeCodeBlock(label)}\n\`\`\``;
    if (description) content += `\n\n${escapeMarkdown(description)}`;

    const documentation = new vscode.MarkdownString(content);
    documentation.supportHtml = true;

    return {
        // VS Code renders newlines in SignatureInformation.label inline. Keep the
        // native active-parameter highlight on an invisible character instead.
        label: '\u200B',
        parameterRanges: parameterRanges.map(() => [0, 1]),
        documentation
    };
}

function findDocumentFlagName(document, fromLine = document.lineCount - 1) {
    for (let line = fromLine; line >= 0; line--) {
        const match = document.lineAt(line).text.match(/^\s*!--\s+([A-Za-z][A-Za-z0-9]*)\b/);
        if (match) return match[1];
    }
    return null;
}

const EVENT_SOURCES = Object.freeze({
    OnEvent: { list: 'events', details: 'eventDetails', label: 'SER event' },
    OnPMER: { list: 'pmerEvents', details: 'pmerEventDetails', label: 'ProjectMER event' },
    OnUCR: { list: 'ucrEvents', details: 'ucrEventDetails', label: 'UCR event' }
});

// The event of the !-- section that the line belongs to, or null when that
// section is not an event section.
function findSectionEvent(document, fromLine) {
    for (let line = fromLine; line >= 0; line--) {
        const text = document.lineAt(line).text;
        if (!/^\s*!--\s/.test(text)) continue;
        const match = text.match(/^\s*!--\s+(OnEvent|OnPMER|OnUCR)\s+([A-Za-z0-9_]+)/);
        if (!match) return null;
        const source = EVENT_SOURCES[match[1]];
        const details = SER_TRUTH_TABLE[source.details]?.[match[2]];
        return details ? { flag: match[1], name: match[2], details, source } : null;
    }
    return null;
}

function eventVariablesAt(document, line) {
    const event = findSectionEvent(document, line);
    if (!event) return [];
    return (event.details.variables || []).map(variable => ({
        name: variable.name.slice(1),
        prefix: variable.name[0],
        fullName: variable.name,
        type: variable.type,
        category: `${event.name} event`,
        description: variable.description,
        source: 'event'
    }));
}

function eventDocumentation(eventName, details, sourceLabel) {
    let documentation = `**${escapeMarkdown(eventName)}** · ${escapeMarkdown(sourceLabel)}\n\n`;
    if (details.description) documentation += `${escapeMarkdown(details.description)}\n\n`;
    if (details.eventDataType) {
        documentation += `**Event data:** \`${escapeInlineCode(details.eventDataType)}\`\n\n`;
        if (details.eventDataDescription) {
            documentation += `${escapeMarkdown(details.eventDataDescription)}\n\n`;
        }
    }
    documentation += `**Cancellable:** ${details.isCancellable ? 'yes' : 'no'}\n\n`;
    if (details.variables?.length > 0) {
        documentation += '**Event variables:**\n\n';
        for (const variable of details.variables) {
            documentation += `- \`${escapeInlineCode(variable.name)}\` (\`${escapeInlineCode(variable.type)}\`)`;
            if (variable.description) documentation += ` - ${escapeMarkdown(variable.description)}`;
            documentation += '\n';
        }
    }
    return documentation;
}

function renderEventHover(event, range) {
    return createMarkdownHover(eventDocumentation(event.name, event.details, event.source.label), range);
}

function renderKeywordHover(keyword, range) {
    let md = `\`\`\`ser\n${escapeCodeBlock(keyword.syntax)}\n\`\`\`\n\n`;
    md += `${escapeMarkdown(keyword.description)}\n\n`;

    if (keyword.isStatement) {
        md += `**Statement:** requires an \`end\` keyword.\n\n`;
    }
    if (keyword.extendsSignal) {
        md += `**Extends signal:** \`${escapeInlineCode(keyword.extendsSignal)}\`\n\n`;
    }
    if (keyword.allowedSignals) {
        md += `**Allows extensions for:** \`${escapeInlineCode(keyword.allowedSignals)}\`\n\n`;
    }

    return createMarkdownHover(md, range);
}

function renderFlagArgumentHover(flagName, argument, range, isInline = false) {
    let md = `**${isInline ? 'Inline flag argument' : 'Flag argument'}:** \`${escapeInlineCode(argument.name)}\`\n\n`;
    md += `**Flag:** \`${escapeInlineCode(flagName)}\`  \n`;
    md += `**Required:** ${argument.required ? 'yes' : 'no'}\n\n`;
    md += `${escapeMarkdown(argument.description)}\n\n`;

    if (argument.example) {
        md += `\`\`\`ser\n${escapeCodeBlock(argument.example)}\n\`\`\``;
    }

    return createMarkdownHover(md, range);
}

function renderFlagHover(flagName, flag, range) {
    let md = `\`\`\`ser\n${escapeCodeBlock(flag.syntax)}\n\`\`\`\n\n`;
    md += `${escapeMarkdown(flag.description)}\n\n`;

    if (flag.inlineArgument) {
        md += `**Inline argument:** \`${escapeInlineCode(flag.inlineArgument.name)}\` `;
        md += `(${flag.inlineArgument.required ? 'required' : 'optional'})\n\n`;
    }

    if (flag.arguments && flag.arguments.length > 0) {
        md += `***\n\n**Flag arguments:**\n`;
        for (const argument of flag.arguments) {
            md += `- \`-- ${escapeInlineCode(argument.name)}\` (${argument.required ? 'required' : 'optional'})\n`;
        }
    }

    return createMarkdownHover(md, range);
}

function renderVariableHover(variableName, variable, range) {
    const prefix = variableName[0];
    const type = variable?.type || VARIABLE_TYPE_NAMES[prefix] || 'SER variable';
    let md = `\`\`\`ser\n${escapeCodeBlock(variableName)}\n\`\`\`\n\n`;
    if (variable?.description) {
        md += `${escapeMarkdown(variable.description)}\n\n`;
    }
    md += `**Type:** ${escapeMarkdown(type)}\n\n`;
    if (variable?.category) {
        md += `**Category:** ${escapeMarkdown(variable.category)}\n`;
    }
    return createMarkdownHover(md, range);
}

function completionRange(position, typedText) {
    return new vscode.Range(
        new vscode.Position(position.line, position.character - typedText.length),
        position
    );
}

function completionDocumentation(description, example = null) {
    let content = escapeMarkdown(description || '');
    if (example) {
        content += `\n\n\`\`\`ser\n${escapeCodeBlock(example)}\n\`\`\``;
    }
    const markdown = new vscode.MarkdownString(content);
    markdown.supportHtml = true;
    return markdown;
}

function methodCompletionDocumentation(method) {
    let content = `\`\`\`ser\n${escapeCodeBlock(method.syntax)}\n\`\`\`\n\n`;
    content += escapeMarkdown(method.description || '');
    if (method.returns) {
        content += `\n\n**Returns:** ${escapeMarkdown(method.returns)}`;
    }
    const markdown = new vscode.MarkdownString(content);
    markdown.supportHtml = true;
    return markdown;
}

let workspaceGlobals = [];
let workspaceGlobalsDirty = true;
let workspaceGlobalsRefresh = null;

function parseGlobalVariables(text, source) {
    const variables = [];
    const definitionRegex = /^\s*global\s+([@$&*])([a-z_][a-zA-Z0-9_]*)\s*=/gm;
    let match;
    while ((match = definitionRegex.exec(text)) !== null) {
        variables.push({
            name: match[2],
            prefix: match[1],
            fullName: `${match[1]}${match[2]}`,
            type: VARIABLE_TYPE_NAMES[match[1]],
            category: 'Global',
            source: 'workspace',
            definedIn: source
        });
    }
    return variables;
}

async function refreshWorkspaceGlobals() {
    if (!vscode.workspace?.findFiles) {
        workspaceGlobals = [];
        workspaceGlobalsDirty = false;
        return workspaceGlobals;
    }

    const found = new Map();
    const openDocuments = new Map(
        (vscode.workspace.textDocuments || [])
            .filter(document => document.languageId === 'ser' && document.uri)
            .map(document => [document.uri.toString(), document])
    );

    for (const document of openDocuments.values()) {
        const source = vscode.workspace.asRelativePath?.(document.uri, false) ||
            document.uri.fsPath || document.uri.toString();
        for (const variable of parseGlobalVariables(document.getText(), source)) {
            if (!found.has(variable.fullName)) found.set(variable.fullName, variable);
        }
    }

    const uris = await vscode.workspace.findFiles('**/*.ser', '**/{bin,obj,node_modules}/**');

    for (const uri of uris) {
        try {
            const openDocument = openDocuments.get(uri.toString());
            const text = openDocument
                ? openDocument.getText()
                : new TextDecoder('utf-8').decode(await vscode.workspace.fs.readFile(uri));
            const source = vscode.workspace.asRelativePath?.(uri, false) || uri.fsPath || uri.toString();
            for (const variable of parseGlobalVariables(text, source)) {
                if (!found.has(variable.fullName)) found.set(variable.fullName, variable);
            }
        } catch {
            // A file can disappear between findFiles and readFile; keep indexing the rest.
        }
    }

    workspaceGlobals = [...found.values()];
    workspaceGlobalsDirty = false;
    return workspaceGlobals;
}

async function getWorkspaceGlobals() {
    if (!workspaceGlobalsDirty) return workspaceGlobals;
    if (!workspaceGlobalsRefresh) {
        workspaceGlobalsRefresh = refreshWorkspaceGlobals().finally(() => {
            workspaceGlobalsRefresh = null;
        });
    }
    return workspaceGlobalsRefresh;
}

function invalidateWorkspaceGlobals() {
    workspaceGlobalsDirty = true;
}

function collectVariables(document, prefix, indexedGlobals = [], position = null) {
    const variables = new Map();

    // Variables the current event provides come first.
    if (position) {
        for (const variable of eventVariablesAt(document, position.line)) {
            if (variable.prefix === prefix) variables.set(variable.fullName, variable);
        }
    }

    for (const variable of SER_TRUTH_TABLE.variables || []) {
        if (variable.prefix === prefix) {
            variables.set(variable.fullName, { ...variable, source: 'built-in' });
        }
    }

    for (const variable of indexedGlobals) {
        if (variable.prefix === prefix && !variables.has(variable.fullName)) {
            variables.set(variable.fullName, variable);
        }
    }

    const variableRegex = /([@$&*])([a-z_][a-zA-Z0-9_]*)/g;
    const documentText = document.getText();
    // The word being typed is not a variable yet, so it is not suggested back.
    const cursorOffset = position && document.offsetAt ? document.offsetAt(position) : -1;
    let match;
    while ((match = variableRegex.exec(documentText)) !== null) {
        if (match[1] !== prefix || variables.has(match[0])) continue;
        if (cursorOffset >= match.index && cursorOffset <= match.index + match[0].length) continue;
        variables.set(match[0], {
            name: match[2],
            prefix,
            fullName: match[0],
            type: VARIABLE_TYPE_NAMES[prefix],
            category: null,
            source: 'document'
        });
    }

    return [...variables.values()];
}

async function variableCompletions(document, position, prefix, typedName, includePrefixInInsert = false) {
    const range = completionRange(position, typedName);
    const indexedGlobals = await getWorkspaceGlobals();
    return collectVariables(document, prefix, indexedGlobals, position).map(variable => {
        const item = new vscode.CompletionItem(variable.fullName, vscode.CompletionItemKind.Variable);
        item.insertText = includePrefixInInsert ? variable.fullName : variable.name;
        item.filterText = variable.name;
        item.range = range;
        item.detail = `${variable.type}${variable.category ? ` · ${variable.category}` : ''}`;
        const sourceName = {
            event: 'Event',
            document: 'Document',
            workspace: 'Workspace global'
        }[variable.source] || 'Built-in';
        item.documentation = new vscode.MarkdownString(
            `**${sourceName} ${escapeMarkdown(variable.type)}**` +
            (variable.description ? `\n\n${escapeMarkdown(variable.description)}` : '') +
            (variable.category ? `\n\nCategory: ${escapeMarkdown(variable.category)}` : '') +
            (variable.definedIn ? `\n\nDefined in: \`${escapeInlineCode(variable.definedIn)}\`` : '')
        );
        const sourceRank = { event: '0', document: '1', workspace: '2' }[variable.source] || '3';
        item.sortText = `${sourceRank}_${variable.name}`;
        return item;
    });
}

function codeCompletions(position, typedName, returningOnly = false) {
    const range = completionRange(position, typedName);
    const items = [];

    for (const [name, method] of Object.entries(SER_TRUTH_TABLE.methods || {})) {
        if (returningOnly && !method.returns) continue;
        const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Method);
        if (method.arguments?.length > 0) {
            item.insertText = `${name} `;
            item.command = {
                command: argumentHasImmediateCompletions(method.arguments[0])
                    ? 'editor.action.triggerSuggest'
                    : 'editor.action.triggerParameterHints',
                title: 'Show SER argument help'
            };
        } else {
            item.insertText = name;
        }
        item.filterText = name;
        item.range = range;
        item.detail = method.returns ? `SER method · returns ${method.returns}` : 'SER method';
        item.documentation = methodCompletionDocumentation(method);
        item.sortText = `0_${name}`;
        items.push(item);
    }

    if (!returningOnly) {
        for (const [name, keyword] of Object.entries(SER_TRUTH_TABLE.keywords || {})) {
            const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Keyword);
            item.insertText = keyword.syntax && keyword.syntax !== name ? `${name} ` : name;
            item.filterText = name;
            item.range = range;
            item.detail = keyword.syntax;
            item.documentation = completionDocumentation(keyword.description, keyword.example);
            item.sortText = `1_${name}`;
            items.push(item);
        }
    }

    return items;
}

function parseFunctionArguments(text) {
    return [...text.matchAll(/[@$&*][a-z_][a-zA-Z0-9_]*/g)].map(match => match[0]);
}

function collectDocumentFunctions(document, beforeLine = Number.POSITIVE_INFINITY) {
    const lines = document.getText().split(/\r?\n/);
    const functions = new Map();
    const lastLine = Math.min(lines.length, beforeLine);

    for (let lineIndex = 0; lineIndex < lastLine; lineIndex++) {
        const declaration = lines[lineIndex].match(
            /^\s*func\s+([@$&*]?[A-Za-z_][A-Za-z0-9_]*)(?:\s+with\s+(.+?))?\s*(?:#.*)?$/i
        );
        if (!declaration) continue;

        let argumentsList = parseFunctionArguments(declaration[2] || '');
        if (argumentsList.length === 0) {
            for (let nextLine = lineIndex + 1; nextLine < lastLine; nextLine++) {
                const trimmed = lines[nextLine].trim();
                if (!trimmed || trimmed.startsWith('#')) continue;
                const withLine = trimmed.match(/^with\s+(.+?)(?:\s+#.*)?$/i);
                if (withLine) argumentsList = parseFunctionArguments(withLine[1]);
                break;
            }
        }

        const name = declaration[1];
        functions.set(name.toLowerCase(), {
            name,
            arguments: argumentsList,
            line: lineIndex
        });
    }

    return [...functions.values()];
}

function findDocumentFunction(document, name, beforeLine = Number.POSITIVE_INFINITY) {
    return collectDocumentFunctions(document, beforeLine)
        .find(func => func.name.toLowerCase() === name.toLowerCase());
}

function functionSyntax(func, prefix = 'run') {
    return `${prefix} ${func.name}${func.arguments.length > 0 ? ` ${func.arguments.join(' ')}` : ''}`;
}

function renderFunctionHover(func, range) {
    let md = `\`\`\`ser\n${escapeCodeBlock(functionSyntax(func))}\n\`\`\`\n\n`;
    md += `Function defined on line ${func.line + 1}.\n\n`;
    if (func.arguments.length > 0) {
        md += `**Arguments:** ${func.arguments.map(argument => `\`${escapeInlineCode(argument)}\``).join(', ')}\n`;
    } else {
        md += `This function takes no arguments.\n`;
    }
    return createMarkdownHover(md, range);
}

function functionCompletions(document, position, typedName) {
    const range = completionRange(position, typedName);
    return collectDocumentFunctions(document, position.line).map(func => {
        const item = new vscode.CompletionItem(func.name, vscode.CompletionItemKind.Function);
        if (func.arguments.length > 0) {
            const snippet = new vscode.SnippetString();
            snippet.appendText(func.name);
            for (const argument of func.arguments) {
                snippet.appendText(' ');
                snippet.appendPlaceholder(argument);
            }
            item.insertText = snippet;
        } else {
            item.insertText = func.name;
        }
        item.filterText = func.name;
        item.range = range;
        item.detail = `SER function${func.arguments.length > 0 ? ` · ${func.arguments.length} argument(s)` : ''}`;
        item.documentation = completionDocumentation(
            `Function defined on line ${func.line + 1}.`,
            functionSyntax(func)
        );
        item.sortText = `0_${func.name}`;
        return item;
    });
}

// `lead` is the space SER needs between !-- and the flag name when none was typed.
function flagCompletions(position, typedName, lead = '') {
    const range = completionRange(position, typedName);
    return Object.entries(SER_TRUTH_TABLE.flags || {}).map(([name, flag]) => {
        const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Event);
        item.insertText = lead + (flag.inlineArgument ? `${name} ` : name);
        if (name === 'OnEvent' || name === 'OnPMER' || name === 'OnUCR') {
            item.command = {
                command: 'editor.action.triggerSuggest',
                title: name === 'OnPMER'
                    ? 'Show ProjectMER events'
                    : name === 'OnUCR'
                        ? 'Show UCR events'
                        : 'Show SER events'
            };
        }
        item.filterText = name;
        item.range = range;
        item.detail = flag.syntax;
        item.documentation = completionDocumentation(flag.description);
        return item;
    });
}

function flagArgumentCompletions(document, position, typedName, lead = '') {
    const flagName = findDocumentFlagName(document, position.line);
    const flag = flagName ? SER_TRUTH_TABLE.flags?.[flagName] : null;
    if (!flag) return [];

    const range = completionRange(position, typedName);
    return (flag.arguments || []).map(argument => {
        const item = new vscode.CompletionItem(argument.name, vscode.CompletionItemKind.Property);
        item.insertText = lead + argument.name;
        item.filterText = argument.name;
        item.range = range;
        item.detail = `${argument.required ? 'required' : 'optional'} flag argument`;
        item.documentation = completionDocumentation(argument.description, argument.example || `-- ${argument.name}`);
        return item;
    });
}

function eventCompletions(position, typedName, source = 'ser') {
    const range = completionRange(position, typedName);
    const events = source === 'pmer'
        ? SER_TRUTH_TABLE.pmerEvents
        : source === 'ucr'
            ? SER_TRUTH_TABLE.ucrEvents
            : SER_TRUTH_TABLE.events;
    const eventDetails = source === 'pmer'
        ? SER_TRUTH_TABLE.pmerEventDetails
        : source === 'ucr'
            ? SER_TRUTH_TABLE.ucrEventDetails
            : SER_TRUTH_TABLE.eventDetails;
    return (events || []).map(eventName => {
        const details = eventDetails?.[eventName];
        const item = new vscode.CompletionItem(eventName, vscode.CompletionItemKind.Event);
        item.insertText = eventName;
        item.filterText = eventName;
        item.range = range;
        const sourceName = source === 'pmer' ? 'ProjectMER event' : source === 'ucr' ? 'UCR event' : 'SER event';
        item.detail = details?.group ? `${sourceName} · ${details.group}` : sourceName;
        if (details) {
            item.documentation = new vscode.MarkdownString(eventDocumentation(eventName, details, sourceName));
        }
        return item;
    });
}

function provideSignatureHelp(document, position, token, signatureContext) {
    const lineText = document.lineAt(position.line).text;
    const context = getMethodCallContext(lineText, position.character);
    if (!context) {
        const linePrefix = lineText.substring(0, position.character);
        const runCall = linePrefix.match(
            /^\s*(?:(?:(?:(?:global|ephm)\s+)?[@$&*][a-z_][a-zA-Z0-9_]*\s*=\s*)|(?:return\s+))?run\s+([@$&*]?[A-Za-z_][A-Za-z0-9_]*)(?:\s+(.*))?$/i
        );
        if (!runCall) return null;

        const func = findDocumentFunction(document, runCall[1], position.line);
        if (!func || func.arguments.length === 0) return null;

        const argumentText = runCall[2] || '';
        const suppliedArguments = tokenizeSerExpression(argumentText).length;
        const requestedParameter = Math.max(
            suppliedArguments - (runCall[2]?.endsWith(' ') ? 0 : 1),
            0
        );
        if (requestedParameter >= func.arguments.length && !isManualSignatureInvocation(signatureContext)) {
            return null;
        }
        const activeParameter = Math.min(requestedParameter, func.arguments.length - 1);
        const expectedPrefix = func.arguments[activeParameter]?.[0];
        if (!isManualSignatureInvocation(signatureContext) && hasOwn(VARIABLE_TYPE_NAMES, expectedPrefix)) {
            return null;
        }

        let functionLabel = `run ${func.name}`;
        const functionParameterRanges = [];
        for (const argument of func.arguments) {
            functionLabel += ' ';
            const start = functionLabel.length;
            functionLabel += argument;
            functionParameterRanges.push([start, functionLabel.length]);
        }
        const functionPresentation = createSignaturePresentation(
            functionLabel,
            functionParameterRanges,
            activeParameter,
            `Function defined on line ${func.line + 1}.`
        );
        const signature = new vscode.SignatureInformation(
            functionPresentation.label,
            functionPresentation.documentation
        );
        signature.parameters = func.arguments.map((argument, index) => new vscode.ParameterInformation(
            functionPresentation.parameterRanges[index],
            VARIABLE_TYPE_NAMES[argument[0]] || 'SER function argument'
        ));

        const help = new vscode.SignatureHelp();
        help.signatures = [signature];
        help.activeSignature = 0;
        help.activeParameter = activeParameter;
        return help;
    }
    if (!context.method.arguments || context.method.arguments.length === 0) return null;

    const activeArgumentIndex = effectiveMethodArgumentIndex(context.method, context.activeArgument);
    if (activeArgumentIndex < 0 && !isManualSignatureInvocation(signatureContext)) return null;
    const displayedArgumentIndex = activeArgumentIndex < 0
        ? context.method.arguments.length - 1
        : activeArgumentIndex;
    const activeArgument = context.method.arguments[displayedArgumentIndex];
    if (!isManualSignatureInvocation(signatureContext) && argumentHasImmediateCompletions(activeArgument)) {
        return null;
    }

    let label = context.methodName;
    const parameterRanges = [];
    for (const argument of context.method.arguments) {
        label += ' ';
        const start = label.length;
        label += argument.syntax;
        const end = label.length;
        parameterRanges.push([start, end]);
    }
    const methodPresentation = createSignaturePresentation(
        label,
        parameterRanges,
        displayedArgumentIndex,
        context.method.description || ''
    );
    const parameters = context.method.arguments.map((argument, index) =>
        new vscode.ParameterInformation(
            methodPresentation.parameterRanges[index],
            methodArgumentDocumentation(argument)
        )
    );

    const signature = new vscode.SignatureInformation(
        methodPresentation.label,
        methodPresentation.documentation
    );
    signature.parameters = parameters;

    const help = new vscode.SignatureHelp();
    help.signatures = [signature];
    help.activeSignature = 0;
    help.activeParameter = displayedArgumentIndex;
    return help;
}

function enumValueCompletions(position, typedValue, argument) {
    const range = completionRange(position, typedValue);
    return (argument.enumValues || []).map(value => {
        const item = new vscode.CompletionItem(value, vscode.CompletionItemKind.EnumMember);
        item.insertText = value;
        item.filterText = value;
        item.range = range;
        item.detail = `${argument.name} enum value`;
        const valueDescription = argument.enumDescriptions?.[value];
        item.documentation = valueDescription
            ? new vscode.MarkdownString(escapeMarkdown(valueDescription))
            : methodArgumentDocumentation(argument);
        return item;
    });
}

function optionValueCompletions(position, typedValue, argument) {
    const range = completionRange(position, typedValue);
    return (argument.options || []).map(option => {
        const item = new vscode.CompletionItem(option.value, vscode.CompletionItemKind.Value);
        item.insertText = option.value;
        item.filterText = option.value;
        item.range = range;
        item.detail = `${argument.name} option`;
        item.documentation = methodArgumentDocumentation(argument);
        return item;
    });
}

function isInComment(lineText, character) {
    const start = SERLanguageCore.commentStart(lineText);
    return start >= 0 && character > start;
}

async function provideCompletions(document, position) {
    const lineText = document.lineAt(position.line).text;
    const linePrefix = lineText.substring(0, position.character);
    if (/^\s*#/.test(linePrefix) || isInComment(lineText, position.character)) return [];
    // SER reads variables and methods in text only inside {...}.
    if (isInPlainText(lineText, position.character)) return [];

    const runArgumentMatch = linePrefix.match(
        /^\s*(?:(?:(?:(?:global|ephm)\s+)?[@$&*][a-z_][a-zA-Z0-9_]*\s*=\s*)|(?:return\s+))?run\s+([@$&*]?[A-Za-z_][A-Za-z0-9_]*)\s+(.*)$/i
    );
    if (runArgumentMatch && /\s$/.test(linePrefix)) {
        const func = findDocumentFunction(document, runArgumentMatch[1], position.line);
        const activeArgument = tokenizeSerExpression(runArgumentMatch[2]).length;
        const expectedPrefix = func?.arguments?.[activeArgument]?.[0];
        if (expectedPrefix && hasOwn(VARIABLE_TYPE_NAMES, expectedPrefix)) {
            return variableCompletions(document, position, expectedPrefix, '', true);
        }
    }

    const runMatch = linePrefix.match(
        /^\s*(?:(?:(?:(?:global|ephm)\s+)?[@$&*][a-z_][a-zA-Z0-9_]*\s*=\s*)|(?:return\s+))?run\s+([@$&*]?[A-Za-z_][A-Za-z0-9_]*|[@$&*])?$/i
    );
    if (runMatch) {
        return functionCompletions(document, position, runMatch[1] || '');
    }

    // A lone * is the "every" wildcard and && is "and", so * and & variables are
    // only suggested once a name has been started.
    const variableMatch = linePrefix.match(/(^|[^A-Za-z0-9_@$&*])([@$&*])([a-z_][a-zA-Z0-9_]*)?$/);
    if (variableMatch && (variableMatch[3] || variableMatch[2] === '@' || variableMatch[2] === '$')) {
        return variableCompletions(document, position, variableMatch[2], variableMatch[3] || '');
    }
    // Nothing to offer right after a lone * or &, so Enter can't replace it.
    if (variableMatch) return [];

    const methodContext = getMethodCallContext(lineText, position.character);
    if (methodContext?.activeArgument >= 0) {
        const argument = methodContext.method.arguments?.[methodContext.activeArgument];
        const typedValue = linePrefix.match(/([A-Za-z0-9_]*)$/)?.[1] || '';
        if (argument?.enumValues?.length > 0) {
            return enumValueCompletions(position, typedValue, argument);
        }
        if (argument?.options?.length > 0) {
            return optionValueCompletions(position, typedValue, argument);
        }
        const expectedPrefix = argument?.syntax?.[0];
        if (typedValue.length === 0 && expectedPrefix && hasOwn(VARIABLE_TYPE_NAMES, expectedPrefix)) {
            return variableCompletions(document, position, expectedPrefix, '', true);
        }
    }

    const eventMatch = linePrefix.match(/^\s*!--\s+(OnEvent|OnPMER|OnUCR)\s+([A-Za-z0-9_]*)$/);
    if (eventMatch) {
        const source = eventMatch[1] === 'OnPMER' ? 'pmer' : eventMatch[1] === 'OnUCR' ? 'ucr' : 'ser';
        return eventCompletions(position, eventMatch[2], source);
    }

    // SER needs a space after !-- and --, so add one when it wasn't typed.
    const flagMatch = linePrefix.match(/^\s*!--(\s*)([A-Za-z0-9]*)$/);
    if (flagMatch) {
        return flagCompletions(position, flagMatch[2] || '', flagMatch[1] ? '' : ' ');
    }

    const flagArgumentMatch = linePrefix.match(/^\s*--(\s*)([A-Za-z0-9]*)$/);
    if (flagArgumentMatch) {
        return flagArgumentCompletions(
            document,
            position,
            flagArgumentMatch[2] || '',
            flagArgumentMatch[1] ? '' : ' '
        );
    }

    const returnMatch = linePrefix.match(/^\s*return\s+([A-Za-z][A-Za-z0-9_.]*)?$/);
    if (returnMatch?.[1]) {
        return codeCompletions(position, returnMatch[1], true);
    }

    const expressionMatch = linePrefix.match(/[{(]\s*([A-Za-z][A-Za-z0-9_.]*)?$/);
    if (expressionMatch?.[1]) {
        return codeCompletions(position, expressionMatch[1], true);
    }

    const codeLineMatch = linePrefix.match(
        /^\s*(?:(?:global|ephm)\s+)?(?:[@$&*][a-z_][a-zA-Z0-9_]*\s*=\s*)?([A-Za-z][A-Za-z0-9_.]*)?$/
    );
    if (codeLineMatch?.[1]) {
        const returningOnly = /[@$&*][a-z_][a-zA-Z0-9_]*\s*=\s*/.test(linePrefix);
        return codeCompletions(position, codeLineMatch[1], returningOnly);
    }

    return [];
}

function createNonce() {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let nonce = '';
    for (let index = 0; index < 32; index++) {
        nonce += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    }
    return nonce;
}

// Blocks keeps its work in these slots. The extension stores a copy so the
// blocks come back after the panel is closed and opened again.
const BLOCKS_STORAGE_SLOTS = ['autosave', 'previous', 'broken'];

function blocksStorageKey(slot) {
    return `ser.blocks.${slot}`;
}

function readBlocksStorage(context) {
    const stored = {};
    for (const slot of BLOCKS_STORAGE_SLOTS) {
        const value = context.globalState?.get(blocksStorageKey(slot));
        if (typeof value === 'string') stored[slot] = value;
    }
    return stored;
}

// JSON placed inside a <script> must not be able to close the tag.
function scriptSafeJson(value) {
    return JSON.stringify(value)
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

function visualEditorHtml(context, webview) {
    const editorPath = vscode.Uri.joinPath(context.extensionUri, 'out', 'visual-editor.html');
    const mediaPath = vscode.Uri.joinPath(context.extensionUri, 'out', 'media');
    const nonce = createNonce();
    const csp = [
        "default-src 'none'",
        `img-src ${webview.cspSource} data:`,
        `style-src ${webview.cspSource} 'unsafe-inline'`,
        `font-src ${webview.cspSource}`,
        `script-src 'nonce-${nonce}'`
    ].join('; ');
    const mediaUri = webview.asWebviewUri(mediaPath).toString();
    const storageScript = `<script nonce="${nonce}">` +
        `var SER_HOST_STORAGE = ${scriptSafeJson(readBlocksStorage(context))};</script>`;

    // Function replacements keep "$&" and similar text in the page unchanged.
    return fs.readFileSync(editorPath.fsPath, 'utf8')
        .replace(
            '<head>',
            () => `<head><meta http-equiv="Content-Security-Policy" content="${csp}">${storageScript}`
        )
        .replaceAll('__SER_WEBVIEW_NONCE__', () => nonce)
        .replaceAll('__SER_WEBVIEW_MEDIA__', () => mediaUri);
}

function lastScriptFolder() {
    const active = vscode.window.activeTextEditor?.document;
    if (active?.languageId === 'ser' && active.uri?.scheme === 'file') {
        return vscode.Uri.joinPath(active.uri, '..');
    }
    return vscode.workspace.workspaceFolders?.[0]?.uri
        || (vscode.Uri.file ? vscode.Uri.file(require('node:os').homedir()) : undefined);
}

// Returns true when the file was written.
async function saveVisualEditorFile(message) {
    const filename = String(message?.filename || 'my-first-script.ser').replace(/[\\/]/g, '-');
    const isProject = filename.endsWith('.json');
    const folder = lastScriptFolder();
    const destination = await vscode.window.showSaveDialog({
        defaultUri: folder ? vscode.Uri.joinPath(folder, filename) : undefined,
        filters: isProject
            ? { 'SER Blocks projects': ['json'] }
            : { 'SER scripts': ['ser', 'txt'] },
        saveLabel: isProject ? 'Save blocks project' : 'Save SER script'
    });
    if (!destination) return false;
    try {
        await vscode.workspace.fs.writeFile(destination, Buffer.from(String(message.text || ''), 'utf8'));
    } catch (error) {
        vscode.window.showErrorMessage(`Could not save ${filename}: ${error?.message || error}`);
        return false;
    }
    if (!isProject) {
        // Open the script next to Blocks instead of covering it.
        await vscode.window.showTextDocument(destination, {
            preview: false,
            viewColumn: vscode.ViewColumn.One
        });
    }
    return true;
}

// alert, confirm and prompt don't work inside a webview, so Blocks asks here.
async function showVisualEditorDialog(message) {
    const text = String(message?.message || '');
    if (message?.kind === 'confirm') {
        const confirmLabel = String(message.confirmLabel || 'OK');
        const choice = await vscode.window.showWarningMessage(text, { modal: true }, confirmLabel);
        return choice === confirmLabel;
    }
    if (message?.kind === 'prompt') {
        const value = await vscode.window.showInputBox({
            prompt: text,
            value: String(message.defaultValue ?? '')
        });
        return value ?? null;
    }
    await vscode.window.showWarningMessage(text, { modal: true });
    return undefined;
}

async function handleVisualEditorMessage(context, panel, message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'storage') {
        if (BLOCKS_STORAGE_SLOTS.includes(message.slot)) {
            const value = typeof message.value === 'string' ? message.value : undefined;
            await context.globalState?.update(blocksStorageKey(message.slot), value);
        }
        return;
    }

    let value;
    if (message.type === 'saveFile') {
        value = { saved: await saveVisualEditorFile(message) };
    } else if (message.type === 'dialog') {
        value = await showVisualEditorDialog(message);
    } else {
        return;
    }
    if (message.id !== undefined) {
        panel.webview.postMessage({ type: 'hostReply', id: message.id, value });
    }
}

let blocksPanel = null;

function setUpVisualEditorPanel(context, panel) {
    blocksPanel = panel;
    panel.webview.options = {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'out')]
    };
    panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'images', 'icon.png');
    panel.webview.html = visualEditorHtml(context, panel.webview);
    panel.webview.onDidReceiveMessage(
        message => handleVisualEditorMessage(context, panel, message),
        undefined,
        context.subscriptions
    );
    panel.onDidDispose?.(() => {
        if (blocksPanel === panel) blocksPanel = null;
    }, undefined, context.subscriptions);
}

function registerVisualEditor(context) {
    const subscriptions = [vscode.commands.registerCommand('ser.openVisualEditor', () => {
        // One Blocks panel: a second one would share and overwrite the same saved blocks.
        if (blocksPanel) {
            blocksPanel.reveal?.();
            return;
        }
        const panel = vscode.window.createWebviewPanel(
            'serVisualEditor',
            'SER Blocks',
            vscode.ViewColumn.Beside,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
                localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'out')]
            }
        );
        setUpVisualEditorPanel(context, panel);
    })];

    // Brings the Blocks panel back after VS Code restarts.
    if (vscode.window.registerWebviewPanelSerializer) {
        subscriptions.push(vscode.window.registerWebviewPanelSerializer('serVisualEditor', {
            async deserializeWebviewPanel(panel) {
                setUpVisualEditorPanel(context, panel);
            }
        }));
    }
    return subscriptions;
}

function updateSharedDiagnostics(document, collection) {
    if (document.languageId !== 'ser') return;
    const diagnostics = SERLanguageCore.validateGeneratedCode(document.getText(), {
        host: 'text',
        manifest: SER_TRUTH_TABLE
    }).map(item => {
        const lineIndex = Math.max(0, Math.min((item.line || 1) - 1, document.lineCount - 1));
        const line = document.lineAt(lineIndex);
        const severity = item.severity === 'error'
            ? vscode.DiagnosticSeverity.Error
            : item.severity === 'warning'
                ? vscode.DiagnosticSeverity.Warning
                : vscode.DiagnosticSeverity.Information;
        const diagnostic = new vscode.Diagnostic(line.range, item.message, severity);
        diagnostic.source = 'SER';
        diagnostic.code = item.code;
        return diagnostic;
    });
    collection.set(document.uri, diagnostics);
}

function registerSharedDiagnostics(context) {
    const collection = vscode.languages.createDiagnosticCollection('ser');
    // Checking waits for a short pause in typing instead of running on every key.
    const pending = new Map();
    const scheduleUpdate = document => {
        if (document.languageId !== 'ser') return;
        const key = document.uri.toString();
        clearTimeout(pending.get(key));
        pending.set(key, setTimeout(() => {
            pending.delete(key);
            updateSharedDiagnostics(document, collection);
        }, 250));
    };
    const subscriptions = [
        collection,
        vscode.workspace.onDidOpenTextDocument(document => updateSharedDiagnostics(document, collection)),
        vscode.workspace.onDidChangeTextDocument(event => scheduleUpdate(event.document)),
        vscode.workspace.onDidCloseTextDocument(document => {
            const key = document.uri.toString();
            clearTimeout(pending.get(key));
            pending.delete(key);
            collection.delete(document.uri);
        }),
        { dispose: () => pending.forEach(timer => clearTimeout(timer)) }
    ];
    for (const document of vscode.workspace.textDocuments) {
        updateSharedDiagnostics(document, collection);
    }
    context.subscriptions.push(...subscriptions);
}

function activate(context) {
    const visualEditorSubscriptions = registerVisualEditor(context);
    registerSharedDiagnostics(context);
    const hoverProvider = vscode.languages.registerHoverProvider('ser', {
        provideHover(document, position, token) {
            const lineText = document.lineAt(position.line).text;
            const charIdx = position.character;
            const commentAt = SERLanguageCore.commentStart(lineText);
            if (commentAt >= 0 && charIdx >= commentAt) return null;
            const quotedString = findQuotedStringAtPosition(lineText, charIdx);
            const wordRegex = /([@$&*][A-Za-z0-9_.]+)|([A-Za-z0-9_.]+)/g;
            let range = quotedString
                ? new vscode.Range(
                    new vscode.Position(position.line, quotedString.start),
                    new vscode.Position(position.line, quotedString.end + 1)
                )
                : document.getWordRangeAtPosition(position, wordRegex);

            // Fallback for characters that don't match wordRegex (e.g. { } ( ))
            if (!range) {
                const ch = lineText[charIdx];
                if (ch === '{' || ch === '}' || ch === '(' || ch === ')') {
                    range = new vscode.Range(
                        new vscode.Position(position.line, charIdx),
                        new vscode.Position(position.line, charIdx + 1)
                    );
                } else {
                    return null;
                }
            }

            let hoveredWord = document.getText(range);

            // If cursor is on { } or ( ), expand range to the entire balanced expression
            if (hoveredWord === '{' || hoveredWord === '}' || hoveredWord === '(' || hoveredWord === ')') {
                let braceStart = -1;
                let braceEnd = -1;
                if (hoveredWord === '{' || hoveredWord === '(') {
                    braceStart = range.start.character;
                    const openCh = hoveredWord;
                    const closeCh = hoveredWord === '{' ? '}' : ')';
                    let depth = 1;
                    for (let i = braceStart + 1; i < lineText.length; i++) {
                        if (lineText[i] === openCh) depth++;
                        else if (lineText[i] === closeCh) {
                            depth--;
                            if (depth === 0) {
                                braceEnd = i;
                                break;
                            }
                        }
                    }
                } else {
                    braceEnd = range.start.character;
                    const closeCh = hoveredWord;
                    const openCh = hoveredWord === '}' ? '{' : '(';
                    let depth = 1;
                    for (let i = braceEnd - 1; i >= 0; i--) {
                        if (lineText[i] === closeCh) depth++;
                        else if (lineText[i] === openCh) {
                            depth--;
                            if (depth === 0) {
                                braceStart = i;
                                break;
                            }
                        }
                    }
                }
                if (braceStart !== -1 && braceEnd !== -1) {
                    range = new vscode.Range(
                        new vscode.Position(position.line, braceStart),
                        new vscode.Position(position.line, braceEnd + 1)
                    );
                    hoveredWord = document.getText(range);
                }
            }

            // Flag declaration: !-- FlagName inlineArgument
            const flagDeclaration = lineText.match(/^\s*!--\s+([A-Za-z][A-Za-z0-9]*)\b/);
            if (flagDeclaration) {
                const flagName = flagDeclaration[1];
                const flag = SER_TRUTH_TABLE.flags?.[flagName];
                if (!flag) return null;

                const flagNameStart = lineText.indexOf(flagName);
                const flagNameEnd = flagNameStart + flagName.length;
                if (position.character >= flagNameStart && position.character <= flagNameEnd) {
                    return renderFlagHover(flagName, flag, range);
                }
                const event = EVENT_SOURCES[flagName] ? findSectionEvent(document, position.line) : null;
                if (event && position.character > flagNameEnd) {
                    return renderEventHover(event, range);
                }
                if (flag.inlineArgument && position.character > flagNameEnd) {
                    return renderFlagArgumentHover(flagName, flag.inlineArgument, range, true);
                }
                return null;
            }

            // Named flag argument: -- argumentName value...
            const flagArgumentLine = lineText.match(/^\s*--\s+([A-Za-z][A-Za-z0-9]*)\b/);
            if (flagArgumentLine) {
                const flagName = findDocumentFlagName(document, position.line);
                const flag = flagName ? SER_TRUTH_TABLE.flags?.[flagName] : null;
                const argument = flag?.arguments?.find(arg => arg.name === flagArgumentLine[1]);
                return argument ? renderFlagArgumentHover(flagName, argument, range) : null;
            }

            if (hasOwn(SER_TRUTH_TABLE.keywords, hoveredWord)) {
                return renderKeywordHover(SER_TRUTH_TABLE.keywords[hoveredWord], range);
            }

            // Variables the event provides, such as @evPlayer, explain themselves.
            if (/^[@$&*][a-z_][a-zA-Z0-9_]*$/.test(hoveredWord)) {
                const eventVariable = eventVariablesAt(document, position.line)
                    .find(variable => variable.fullName === hoveredWord);
                if (eventVariable) return renderVariableHover(hoveredWord, eventVariable, range);
            }

            const runInvocation = lineText.match(
                /^\s*(?:(?:(?:(?:global|ephm)\s+)?[@$&*][a-z_][a-zA-Z0-9_]*\s*=\s*)|(?:return\s+))?run\s+([@$&*]?[A-Za-z_][A-Za-z0-9_]*)/i
            );
            if (runInvocation && hoveredWord === runInvocation[1]) {
                const func = findDocumentFunction(document, runInvocation[1], position.line);
                if (func) return renderFunctionHover(func, range);
            }

            // The assignment target describes a variable, not the method on the right-hand side.
            const assignmentDefinition = lineText.match(
                /^\s*(?:(global|ephm)\s+)?([@$&*][a-z_][a-zA-Z0-9_]*)\s*=/
            );
            if (assignmentDefinition && hoveredWord === assignmentDefinition[2]) {
                const variable = SER_TRUTH_TABLE.variables?.find(item => item.fullName === hoveredWord) || {
                    type: VARIABLE_TYPE_NAMES[hoveredWord[0]],
                    category: assignmentDefinition[1] === 'global'
                        ? 'Global'
                        : assignmentDefinition[1] === 'ephm' ? 'Ephemeral' : 'Local'
                };
                return renderVariableHover(hoveredWord, variable, range);
            }

            // 1. Context parsing for inner bracket expressions
            // Find the nearest opening bracket ('{' or '(') at depth 0 relative to cursor
            // (handles nested braces like {ToDuration {Random 1 $x} seconds})
            let openBracketIdx = -1;
            let openBracketCh = null;
            let depth = 0;
            for (let i = charIdx; i >= 0; i--) {
                if (lineText[i] === '}' || lineText[i] === ')') {
                    depth++;
                } else if (lineText[i] === '{' || lineText[i] === '(') {
                    if (depth === 0) {
                        openBracketIdx = i;
                        openBracketCh = lineText[i];
                        break;
                    }
                    depth--;
                }
            }

            // Find the matching closing bracket at depth 0 relative to cursor
            let closeBracketIdx = -1;
            depth = 0;
            const closeBracketMatch = openBracketCh === '{' ? '}' : ')';
            for (let i = charIdx; i < lineText.length; i++) {
                if (lineText[i] === openBracketCh) {
                    depth++;
                } else if (lineText[i] === closeBracketMatch) {
                    if (depth === 0) {
                        closeBracketIdx = i;
                        break;
                    }
                    depth--;
                }
            }

            const isInsideBrackets = openBracketIdx !== -1 && closeBracketIdx !== -1;

            let activeExpression = lineText;
            let relativeCursorChar = charIdx;

            if (isInsideBrackets) {
                activeExpression = lineText.substring(openBracketIdx + 1, closeBracketIdx);
                relativeCursorChar = charIdx - (openBracketIdx + 1);
            }

            // Strip indentation and assignment prefix (e.g. "    $var = ") so method is always token 0
            const assignmentMatch = activeExpression.match(
                /^\s*(?:(?:global|ephm)\s+)?[\$@\*&][a-z_][a-zA-Z0-9_]*\s*=\s*/
            );
            if (assignmentMatch) {
                relativeCursorChar -= assignmentMatch[0].length;
                activeExpression = activeExpression.substring(assignmentMatch[0].length);
            }

            // A returning method starts after the return keyword, not at token 0 of the full line.
            const returnPrefixMatch = activeExpression.match(/^\s*return\s+/i);
            if (returnPrefixMatch) {
                relativeCursorChar -= returnPrefixMatch[0].length;
                activeExpression = activeExpression.substring(returnPrefixMatch[0].length);
            }

            // Use the same interpolation-aware tokenizer as completion and signature help.
            const tokens = tokenizeSerExpression(activeExpression);

            let detectedMethodName = tokens.length > 0 ? tokens[0].text : null;
            let activeArgIndex = -1;
            for (let idx = 0; idx < tokens.length; idx++) {
                const t = tokens[idx];
                if (relativeCursorChar >= t.start && relativeCursorChar < t.end) {
                    if (idx === 0) {
                        activeArgIndex = -1;
                    } else {
                        activeArgIndex = idx - 1;
                    }
                    break;
                }
            }

            const targetMethodName = hasOwn(SER_TRUTH_TABLE.methods, hoveredWord) ? hoveredWord : detectedMethodName;

            if (!hasOwn(SER_TRUTH_TABLE.methods, targetMethodName)) {
                if (/^[@$&*][a-z_][a-zA-Z0-9_]*$/.test(hoveredWord)) {
                    const variable = SER_TRUTH_TABLE.variables?.find(item => item.fullName === hoveredWord);
                    return renderVariableHover(hoveredWord, variable, range);
                }
                return null;
            }

            const methodData = SER_TRUTH_TABLE.methods[targetMethodName];
            let md = "";

            // ==========================================
            // CASE A: HOVERING AN ARGUMENT
            // ==========================================
            if (activeArgIndex >= 0 && methodData.arguments && activeArgIndex < methodData.arguments.length) {
                const arg = methodData.arguments[activeArgIndex];
                return createMarkdownHover(methodArgumentMarkdown(arg), range);
            }

            // ==========================================
            // CASE B: HOVERING THE METHOD NAME
            // ==========================================
            md += `\`\`\`ser\n${escapeCodeBlock(methodData.syntax)}\n\`\`\`\n\n`;
            
            if (methodData.requiredFramework) {
                md += `<span style="color:#E5C07B;">⚠️ <strong>Requires Framework:</strong></span> \`${escapeInlineCode(methodData.requiredFramework)}\`\n\n`;
            }
            
            md += `${escapeMarkdown(methodData.description)}\n\n`;

            if (methodData.additionalDescription) {
                md += `<span style="color:#7F848E;">${escapeMarkdown(methodData.additionalDescription)}</span>\n\n`;
            }

            if (methodData.returns) {
                md += `**Returns:** <span style="color:#98C379;">${escapeMarkdown(methodData.returns)}</span>\n\n`;
            }

            // Errors rendered as a warning list block
            if (methodData.errors && methodData.errors.length > 0) {
                md += `\n***\n**Possible Exceptions:**\n`;
                methodData.errors.forEach(err => {
                    md += `- <span style="color:#E06C75;">❌ ${escapeMarkdown(err)}</span>\n`;
                });
            }

            const markdown = new vscode.MarkdownString(md);
            markdown.supportHtml = true; // Essential flag to authorize color translations
            return new vscode.Hover(markdown, range);
        }
    });

    const completionProvider = vscode.languages.registerCompletionItemProvider(
        'ser',
        { provideCompletionItems: provideCompletions },
        // Not * or &: a lone * means "every", and Enter would swap it for a variable.
        ' ', '!', '-', '@', '$'
    );

    const signatureProvider = vscode.languages.registerSignatureHelpProvider(
        'ser',
        { provideSignatureHelp },
        ' ', '\t', '@', '$', '&', '*', '{', '('
    );

    const workspaceSubscriptions = [];
    if (vscode.workspace?.onDidChangeTextDocument) {
        workspaceSubscriptions.push(vscode.workspace.onDidChangeTextDocument(event => {
            if (event.document?.languageId === 'ser') invalidateWorkspaceGlobals();
        }));
    }
    if (vscode.workspace?.createFileSystemWatcher) {
        const watcher = vscode.workspace.createFileSystemWatcher('**/*.ser');
        workspaceSubscriptions.push(
            watcher,
            watcher.onDidCreate(invalidateWorkspaceGlobals),
            watcher.onDidChange(invalidateWorkspaceGlobals),
            watcher.onDidDelete(invalidateWorkspaceGlobals)
        );
    }

    context.subscriptions.push(
        ...visualEditorSubscriptions,
        hoverProvider,
        completionProvider,
        signatureProvider,
        ...workspaceSubscriptions
    );
}

function deactivate() {}

module.exports = { activate, deactivate };
