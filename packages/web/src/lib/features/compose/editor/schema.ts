/**
 * The composer's document schema: what Markdown can say and the server renders.
 * @module
 */
import { type DOMOutputSpec, type MarkSpec, type NodeSpec, Schema } from "prosemirror-model";

const nodes: Record<string, NodeSpec> = {
    doc: { content: "block+" },
    paragraph: {
        content: "inline*",
        group: "block",
        parseDOM: [{ tag: "p" }],
        toDOM: (): DOMOutputSpec => ["p", 0],
    },
    heading: {
        attrs: { level: { default: 1, validate: "number" } },
        content: "text*",
        group: "block",
        defining: true,
        parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: `h${level}`, attrs: { level } })),
        toDOM: (node): DOMOutputSpec => [`h${node.attrs.level}`, 0],
    },
    blockquote: {
        content: "block+",
        group: "block",
        defining: true,
        parseDOM: [{ tag: "blockquote" }],
        toDOM: (): DOMOutputSpec => ["blockquote", 0],
    },
    code_block: {
        attrs: { params: { default: "" } },
        content: "text*",
        marks: "",
        group: "block",
        code: true,
        defining: true,
        parseDOM: [{
            tag: "pre",
            preserveWhitespace: "full",
            getAttrs: (dom) => ({ params: dom.getAttribute("data-params") ?? "" }),
        }],
        toDOM: (node): DOMOutputSpec => [
            "pre",
            node.attrs.params ? { "data-params": node.attrs.params } : {},
            ["code", 0],
        ],
    },
    bullet_list: {
        content: "list_item+",
        group: "block",
        parseDOM: [{ tag: "ul" }],
        toDOM: (): DOMOutputSpec => ["ul", 0],
    },
    ordered_list: {
        attrs: { order: { default: 1, validate: "number" } },
        content: "list_item+",
        group: "block",
        parseDOM: [{
            tag: "ol",
            getAttrs: (dom) => ({
                order: dom.hasAttribute("start") ? Number(dom.getAttribute("start")) : 1,
            }),
        }],
        toDOM: (node): DOMOutputSpec =>
            node.attrs.order === 1 ? ["ol", 0] : ["ol", { start: node.attrs.order }, 0],
    },
    list_item: {
        content: "paragraph block*",
        defining: true,
        parseDOM: [{ tag: "li" }],
        toDOM: (): DOMOutputSpec => ["li", 0],
    },
    horizontal_rule: {
        group: "block",
        parseDOM: [{ tag: "hr" }],
        toDOM: (): DOMOutputSpec => ["hr"],
    },
    hard_break: {
        inline: true,
        group: "inline",
        selectable: false,
        parseDOM: [{ tag: "br" }],
        toDOM: (): DOMOutputSpec => ["br"],
    },
    text: { group: "inline" },
};

// `code` comes last: the serializer needs the mark that stops escaping to be the innermost one.
const marks: Record<string, MarkSpec> = {
    link: {
        attrs: { href: {}, title: { default: null } },
        inclusive: false,
        parseDOM: [{
            tag: "a[href]",
            getAttrs: (dom) => ({
                href: dom.getAttribute("href"),
                title: dom.getAttribute("title"),
            }),
        }],
        toDOM: (mark): DOMOutputSpec => [
            "a",
            mark.attrs.title
                ? { href: mark.attrs.href, title: mark.attrs.title }
                : { href: mark.attrs.href },
            0,
        ],
    },
    strong: {
        parseDOM: [
            { tag: "strong" },
            { tag: "b", getAttrs: (dom) => dom.style.fontWeight !== "normal" && null },
            { style: "font-weight=400", clearMark: (mark) => mark.type.name === "strong" },
            {
                style: "font-weight",
                getAttrs: (value) => /^(bold(er)?|[5-9]\d{2,})$/.test(value) && null,
            },
        ],
        toDOM: (): DOMOutputSpec => ["strong", 0],
    },
    em: {
        parseDOM: [
            { tag: "em" },
            { tag: "i", getAttrs: (dom) => dom.style.fontStyle !== "normal" && null },
            { style: "font-style=normal", clearMark: (mark) => mark.type.name === "em" },
            { style: "font-style=italic" },
        ],
        toDOM: (): DOMOutputSpec => ["em", 0],
    },
    strike: {
        parseDOM: [
            { tag: "s" },
            { tag: "del" },
            { tag: "strike" },
            { style: "text-decoration=line-through" },
            { style: "text-decoration-line=line-through" },
        ],
        toDOM: (): DOMOutputSpec => ["s", 0],
    },
    code: {
        code: true,
        parseDOM: [{ tag: "code" }],
        toDOM: (): DOMOutputSpec => ["code", 0],
    },
};

/** The composer's schema. */
export const schema: Schema = new Schema({ nodes, marks });
