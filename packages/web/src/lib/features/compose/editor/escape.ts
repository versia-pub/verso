/**
 * Escapes text so the server's Markdown reads it back as the same text, and nothing more.
 * @module
 */
import { LinkifyIt } from "linkify-it";

/** Where {@link escapeText} is writing the text. */
export type EscapeContext = {
    /** The text starts a line, where `# ` or `- ` would begin a block. */
    lineStart: boolean;
    /** The text is the label of a link, where brackets would end it. */
    inLink: boolean;
    /** The text ends a heading, where a trailing run of `#` would close it. */
    headingEnd: boolean;
};

// The server turns the same addresses into links, so their characters stay as typed.
const linkify = new LinkifyIt();
/** The schemas of those it links. A bare domain has none. */
const linkedSchemas = ["", "http:", "https:"];

const specials = /[`*_~\\[\]<&]/g;
const linkLike = /\][([:]/;
const punctuation = /[!-/:-@[-`{-~]/;
const wordCharacter = /[\p{L}\p{N}]/u;
const lineStartRules: [RegExp, string][] = [
    [/^(\s*)([-+](?:\s|$)|>)/, "$1\\$2"],
    [/^(\s*)(-{2,}\s*$|=+\s*$)/, "$1\\$2"],
    [/^(\s*)(#{1,6})(?=\s|$)/, "$1\\$2"],
    [/^(\s*\d{1,9})([.)])(?=\s|$)/, "$1\\$2"],
];

/** Escapes the characters of `text` that Markdown would read as markup. */
export const escapeText = (text: string, context: EscapeContext): string => {
    // Email and other addresses aren't links there, so Markdown is read in them.
    const addresses = (linkify.match(text) ?? [])
        .filter((match) => linkedSchemas.includes(match.schema))
        .map((match) => [match.index, match.lastIndex]);
    const bracketsAreMarkup = context.inLink || linkLike.test(text);

    const escaped = text.replace(specials, (character, index: number) => {
        if (addresses.some(([from, to]) => index >= from && index < to)) {
            return character;
        }

        const before = text[index - 1] ?? "";
        const after = text[index + 1] ?? "";
        const apart = /\s/.test(before) && /\s/.test(after);

        if (character === "*") {
            return apart ? character : "\\*";
        }
        if (character === "_") {
            const inWord = wordCharacter.test(before) && wordCharacter.test(after);

            return inWord || apart ? character : "\\_";
        }
        if (character === "~") {
            return before === "~" || after === "~" ? "\\~" : character;
        }
        if (character === "\\") {
            return after === "" || punctuation.test(after) ? "\\\\" : character;
        }
        if (character === "<") {
            return /[a-z]/i.test(after) ? "\\<" : character;
        }
        if (character === "&") {
            return /^&#?\w+;/.test(text.slice(index)) ? "\\&" : character;
        }
        if (character === "[" || character === "]") {
            return bracketsAreMarkup ? `\\${character}` : character;
        }

        return `\\${character}`;
    });

    const closed = context.headingEnd ? escaped.replace(/(^|\s)(#+)(\s*)$/, "$1\\$2$3") : escaped;

    return context.lineStart ? escapeLineStart(closed) : closed;
};

const escapeLineStart = (line: string): string => {
    // Four columns of leading whitespace make an indented code block.
    if (/^( {4}|\t| {1,3}\t)/.test(line)) {
        return `${line[0] === "\t" ? "&#9;" : "&#32;"}${line.slice(1)}`;
    }

    let result = line;
    for (const [pattern, replacement] of lineStartRules) {
        result = result.replace(pattern, replacement);
    }

    // A row of dashes with pipes or colons would turn the line above it into a table header.
    if (/[|:]/.test(result) && /^[\s|:-]*-[\s|:-]*$/.test(result)) {
        result = result.replace(/^(\s*)(\S)/, "$1\\$2");
    }

    return result;
};
