/**
 * Markdown to a composer document and back, matching how the server renders a post.
 * @module
 */
import markdownIt from "markdown-it";
import type { Mark, Node } from "prosemirror-model";
import {
    MarkdownParser,
    MarkdownSerializer,
    type MarkdownSerializerState,
} from "prosemirror-markdown";
import { escapeText } from "./escape.ts";
import { schema } from "./schema.ts";

// The server breaks lines on newlines. Addresses stay text so they round-trip exactly.
const tokenizer = markdownIt("default", { html: false, breaks: true, linkify: false })
    .disable(["image", "table"]);

const parser = new MarkdownParser(schema, tokenizer, {
    paragraph: { block: "paragraph" },
    heading: { block: "heading", getAttrs: (token) => ({ level: Number(token.tag.slice(1)) }) },
    blockquote: { block: "blockquote" },
    code_block: { block: "code_block", noCloseToken: true },
    fence: {
        block: "code_block",
        getAttrs: (token) => ({ params: token.info }),
        noCloseToken: true,
    },
    bullet_list: { block: "bullet_list" },
    ordered_list: {
        block: "ordered_list",
        getAttrs: (token) => ({ order: Number(token.attrGet("start") ?? 1) }),
    },
    list_item: { block: "list_item" },
    hr: { node: "horizontal_rule" },
    softbreak: { node: "hard_break" },
    hardbreak: { node: "hard_break" },
    strong: { mark: "strong" },
    em: { mark: "em" },
    s: { mark: "strike" },
    code_inline: { mark: "code", noCloseToken: true },
    link: {
        mark: "link",
        getAttrs: (token) => ({ href: token.attrGet("href"), title: token.attrGet("title") }),
    },
});

/** The document that `text` is the Markdown of. */
export const parseMarkdown = (text: string): Node => parser.parse(text);

const backticksFor = (node: Node, side: -1 | 1): string => {
    const content = node.text ?? "";
    const longest = Math.max(0, ...(content.match(/`+/g) ?? []).map((run) => run.length));
    const ticks = "`".repeat(longest + 1);

    // The server drops one space from each end of code that has a space at both and other text.
    const padded = longest > 0 ||
        (content.startsWith(" ") && content.endsWith(" ") && /[^ ]/.test(content));

    if (!padded) {
        return ticks;
    }

    return side < 0 ? `${ticks} ` : ` ${ticks}`;
};

const isPlainAddress = (link: Mark, parent: Node, index: number): boolean => {
    const content = parent.child(index);
    const isLabel = content.isText && content.text === link.attrs.href &&
        content.marks[content.marks.length - 1] === link;

    return !link.attrs.title && /^\w+:[^\s<>]*$/.test(link.attrs.href) && isLabel &&
        (index === parent.childCount - 1 || !link.isInSet(parent.child(index + 1).marks));
};

const encodedAddress = (href: string): string =>
    href.replace(/\s/g, encodeURIComponent).replace(/[()"]/g, "\\$&");

const quoted = (text: string): string => text.replace(/"/g, '\\"');

// The serializer's own state, which its types leave out.
type State = MarkdownSerializerState & { inAutolink?: boolean; atBlockStart: boolean };

const writeText = (
    serializerState: MarkdownSerializerState,
    node: Node,
    parent: Node,
    index: number,
): void => {
    const state = serializerState as State;

    if (state.inAutolink) {
        state.text(node.text ?? "", false);

        return;
    }

    const afterBreak = index > 0 && parent.child(index - 1).type.name === "hard_break";
    const inLink = node.marks.some((mark) => mark.type.name === "link");

    state.text(
        escapeText(node.text ?? "", {
            lineStart: state.atBlockStart || afterBreak,
            inLink,
            headingEnd: parent.type.name === "heading" && index === parent.childCount - 1,
        }),
        false,
    );
};

const options: ConstructorParameters<typeof MarkdownSerializer>[2] & { tightLists: boolean } = {
    tightLists: true,
};

const serializer = new MarkdownSerializer({
    paragraph: (state, node) => {
        state.renderInline(node);
        state.closeBlock(node);
    },
    heading: (state, node) => {
        state.write(`${"#".repeat(node.attrs.level)} `);
        state.renderInline(node, false);
        state.closeBlock(node);
    },
    blockquote: (state, node) => {
        state.wrapBlock("> ", null, node, () => state.renderContent(node));
    },
    code_block: (state, node) => {
        const runs = node.textContent.match(/`{3,}/g) ?? [];
        const fence = "`".repeat(Math.max(2, ...runs.map((run) => run.length)) + 1);

        state.write(`${fence}${String(node.attrs.params).replace(/[`\r\n]/g, "")}\n`);
        state.text(node.textContent, false);
        state.write("\n");
        state.write(fence);
        state.closeBlock(node);
    },
    bullet_list: (state, node) => {
        state.renderList(node, "  ", () => "- ");
    },
    ordered_list: (state, node) => {
        const start: number = node.attrs.order;
        const width = String(start + node.childCount - 1).length;

        state.renderList(
            node,
            " ".repeat(width + 2),
            (index) => `${String(start + index).padStart(width)}. `,
        );
    },
    list_item: (state, node) => {
        state.renderContent(node);
    },
    horizontal_rule: (state, node) => {
        state.write("---");
        state.closeBlock(node);
    },
    hard_break: (state, _node, parent, index) => {
        for (let next = index + 1; next < parent.childCount; next++) {
            if (parent.child(next).type.name !== "hard_break") {
                state.write("\n");

                return;
            }
        }
    },
    text: writeText,
}, {
    link: {
        open: (serializerState, mark, parent, index) => {
            const state = serializerState as State;
            state.inAutolink = isPlainAddress(mark, parent, index);

            return state.inAutolink ? "<" : "[";
        },
        close: (serializerState, mark) => {
            const state = serializerState as State;
            const { inAutolink } = state;
            state.inAutolink = undefined;

            if (inAutolink) {
                return ">";
            }

            const title = mark.attrs.title ? ` "${quoted(mark.attrs.title)}"` : "";

            return `](${encodedAddress(mark.attrs.href)}${title})`;
        },
        mixable: true,
    },
    strong: { open: "**", close: "**", mixable: true, expelEnclosingWhitespace: true },
    em: { open: "*", close: "*", mixable: true, expelEnclosingWhitespace: true },
    strike: { open: "~~", close: "~~", mixable: true, expelEnclosingWhitespace: true },
    code: {
        open: (_state, _mark, parent, index) => backticksFor(parent.child(index), -1),
        close: (_state, _mark, parent, index) => backticksFor(parent.child(index - 1), 1),
        escape: false,
    },
}, options);

/** The Markdown of `doc`, without a trailing newline. */
export const serializeMarkdown = (doc: Node): string => serializer.serialize(doc).trimEnd();

/** `text` as the Markdown the rich editor would write for it. */
export const normaliseMarkdown = (text: string): string => serializeMarkdown(parseMarkdown(text));
