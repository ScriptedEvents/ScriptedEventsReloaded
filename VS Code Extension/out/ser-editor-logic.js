// Shared line scanner for quoted SER text and `{...}` / `(...)` expressions.
// Quoted text may contain `{...}` interpolations, which may in turn contain
// further quoted text. Like SER's tokenizer, a backtick inside a quote or
// bracket makes the next character plain, so `` `" `` and `` `{ `` stay text.
// A `{...}` group written as `~{...}` inside text is shown as-is by SER instead
// of being run, so it is tracked as a literal group.
function createSerLineScanner() {
    return { stack: [], escaped: false, previous: null };
}

function stepSerLineScanner(state, current, index) {
    const top = state.stack[state.stack.length - 1];
    const previous = state.previous;
    state.previous = current;

    if (state.escaped) {
        state.escaped = false;
        return;
    }
    if (current === '`' && top) {
        state.escaped = true;
        return;
    }

    if (top?.kind === 'quote') {
        if (current === '"') {
            top.end = index;
            state.stack.pop();
        } else if (current === '{') {
            const literal = previous === '~';
            state.stack.push({ kind: 'bracket', character: '{', index, interpolation: !literal, literal });
        }
        return;
    }

    if (current === '"') {
        state.stack.push({ kind: 'quote', start: index, end: null });
    } else if (current === '{' || current === '(') {
        state.stack.push({
            kind: 'bracket',
            character: current,
            index,
            interpolation: false,
            literal: Boolean(top?.literal)
        });
    } else if ((current === '}' || current === ')') && top?.kind === 'bracket') {
        state.stack.pop();
    }
}

// The quote the position is in. Text inside a `~{...}` group counts as part
// of the surrounding quote, because SER shows it as plain text.
function activeQuoteOf(state) {
    for (let depth = state.stack.length - 1; depth >= 0; depth--) {
        const frame = state.stack[depth];
        if (frame.kind === 'quote') return frame;
        if (!frame.literal) return null;
    }
    return null;
}

// True when the position is in plain quoted text, where SER does not read
// variables or methods (outside any `{...}` interpolation).
function isInPlainText(lineText, character) {
    const state = createSerLineScanner();
    const limit = Math.min(character, lineText.length);
    for (let index = 0; index < limit; index++) {
        stepSerLineScanner(state, lineText[index], index);
    }
    return activeQuoteOf(state) !== null;
}

function findQuotedStringAtPosition(lineText, character) {
    const state = createSerLineScanner();
    let quoteAtPosition = null;

    for (let index = 0; index < lineText.length; index++) {
        if (index === character) quoteAtPosition = activeQuoteOf(state);
        stepSerLineScanner(state, lineText[index], index);
    }

    if (character === lineText.length) quoteAtPosition = activeQuoteOf(state);
    return quoteAtPosition?.end == null
        ? null
        : { start: quoteAtPosition.start, end: quoteAtPosition.end };
}

// Returns the index just after the quoted text or bracket group opening at `start`.
function findGroupEnd(text, start) {
    const state = createSerLineScanner();
    for (let index = start; index < text.length; index++) {
        stepSerLineScanner(state, text[index], index);
        if (state.stack.length === 0) return index + 1;
    }
    return text.length;
}

function tokenizeSerExpression(expression) {
    const tokens = [];
    let index = 0;

    while (index < expression.length) {
        if (/\s/.test(expression[index])) {
            index++;
            continue;
        }

        const start = index;
        const opening = expression[index];
        if (opening === '"' || opening === '{' || opening === '(') {
            index = findGroupEnd(expression, start);
        } else {
            while (index < expression.length && !/\s/.test(expression[index])) index++;
        }

        tokens.push({ start, end: index, text: expression.substring(start, index) });
    }

    return tokens;
}

function getMethodCallContext(lineText, cursorCharacter, methods) {
    // Find the innermost `{...}` or `(...)` around the cursor, including
    // interpolations inside quoted text such as "Delay: {ToDuration 3 Seconds}".
    const state = createSerLineScanner();
    const limit = Math.min(cursorCharacter, lineText.length);
    for (let index = 0; index < limit; index++) {
        stepSerLineScanner(state, lineText[index], index);
    }

    let frameDepth = -1;
    for (let depth = state.stack.length - 1; depth >= 0; depth--) {
        if (state.stack[depth].kind === 'bracket' && !state.stack[depth].literal) {
            frameDepth = depth;
            break;
        }
    }

    let expressionStart = 0;
    let expressionEnd = lineText.length;
    if (frameDepth >= 0) {
        const frame = state.stack[frameDepth];
        expressionStart = frame.index + 1;
        for (let index = limit; index < lineText.length; index++) {
            stepSerLineScanner(state, lineText[index], index);
            if (state.stack[frameDepth] !== frame) {
                expressionEnd = index;
                break;
            }
        }
    }

    let expression = lineText.substring(expressionStart, expressionEnd);
    let relativeCursor = cursorCharacter - expressionStart;

    const assignmentPrefix = expression.match(
        /^\s*(?:(?:global|ephm)\s+)?[$@&*][a-z_][a-zA-Z0-9_]*\s*=\s*/
    );
    const returnPrefix = expression.match(/^\s*return\s+/i);
    const prefix = assignmentPrefix || returnPrefix;
    if (prefix) {
        expression = expression.substring(prefix[0].length);
        relativeCursor -= prefix[0].length;
    }

    const tokens = tokenizeSerExpression(expression);
    if (tokens.length === 0) return null;

    const methodName = tokens[0].text;
    const method = methods?.[methodName];
    if (!method) return null;

    let activeArgument = -1;
    if (relativeCursor > tokens[0].end) {
        // In whitespace, the cursor is on the argument after every argument
        // that ends before it. Arguments to the right of the cursor do not count.
        activeArgument = tokens.slice(1).filter(token => token.end < relativeCursor).length;
        for (let index = 1; index < tokens.length; index++) {
            if (relativeCursor >= tokens[index].start && relativeCursor <= tokens[index].end) {
                activeArgument = index - 1;
                break;
            }
        }
    }

    return { methodName, method, activeArgument };
}

module.exports = {
    findQuotedStringAtPosition,
    isInPlainText,
    getMethodCallContext,
    tokenizeSerExpression
};
