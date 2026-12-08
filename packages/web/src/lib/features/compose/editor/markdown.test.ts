import { assert, assertEquals } from "@std/assert";
import type { Node } from "prosemirror-model";
import { normaliseMarkdown, parseMarkdown, serializeMarkdown } from "./markdown.ts";
import { schema } from "./schema.ts";
import { serverHtml, serverText } from "./testing.ts";

const text = (value: string, ...marks: string[]): Node =>
    schema.text(
        value,
        marks.map((name) =>
            schema.marks[name].create(name === "link" ? { href: "https://a.example" } : null)
        ),
    );
const paragraph = (...content: Node[]): Node => schema.nodes.paragraph.create(null, content);
const doc = (...content: Node[]): Node => schema.nodes.doc.create(null, content);
const lineBreak = (): Node => schema.nodes.hard_break.create();

const roundTrips = (markdown: string): void => {
    assertEquals(serializeMarkdown(parseMarkdown(markdown)), markdown);
};

/** Asserts that `document` serializes to Markdown that the server renders as the same text. */
const rendersAsItself = (document: Node): string => {
    const markdown = serializeMarkdown(document);

    assertEquals(
        serverText(markdown),
        document.textBetween(0, document.content.size, "\n", "\n"),
        `the server reads ${JSON.stringify(markdown)} differently`,
    );

    return markdown;
};

/** Text as typed in the editor: it must survive serializing, parsing and the server's rendering as the same text. */
const survivesIn = (wrap: (block: Node) => Node, ...lines: string[]): string => {
    const content = lines.flatMap((
        line,
        index,
    ) => (index ? [lineBreak(), text(line)] : [text(line)]));
    const document = doc(wrap(paragraph(...content)));
    const markdown = rendersAsItself(document);

    assert(parseMarkdown(markdown).eq(document), `${JSON.stringify(markdown)} did not parse back`);

    return markdown;
};

const survives = (...lines: string[]): string => survivesIn((block) => block, ...lines);
const inQuote = (block: Node): Node => schema.nodes.blockquote.create(null, block);
const inList = (block: Node): Node =>
    schema.nodes.bullet_list.create(null, schema.nodes.list_item.create(null, block));

Deno.test("every kind of block and mark round-trips", () => {
    for (
        const markdown of [
            "plain text",
            "# One\n\n## Two\n\n### Three",
            "> quoted\n>\n> two paragraphs",
            "- one\n- two",
            "3. three\n4. four",
            "---",
            "**bold** and *italic* and ~~struck~~ and `code`",
            'a [link](https://a.example) and [titled](https://a.example "the title")',
            "<https://a.example>",
            "```js\nlet a = 1;\n```",
            "one\ntwo",
        ]
    ) {
        roundTrips(markdown);
    }
});

Deno.test("marks nest and a link wraps other marks", () => {
    roundTrips("***both*** and [**bold link**](https://a.example)");
    roundTrips("**`bold code`**");
});

Deno.test("plain text with no Markdown meaning serializes unchanged", () => {
    for (
        const plain of [
            "hello @user_name and @user@social.example",
            "#snake_case #tag",
            "the :blob_cat: emoji and foo_bar",
            "https://x.example/a_b*c?d=[1]",
            "5 * 3 = 15 and 1 _ 2",
            "about ~5 minutes, 1.5 and a < b, <3",
            "[1] and [sic]",
            "C:\\temp\\file",
            "#hashtag first and 2024 - a year",
        ]
    ) {
        assertEquals(survives(plain), plain);
    }
});

Deno.test("text that would create Markdown is escaped and stays text", () => {
    assertEquals(survives("*word*"), "\\*word\\*");
    assertEquals(survives("# heading"), "\\# heading");
    assertEquals(survives("_under_ `tick` ~~gone~~"), "\\_under\\_ \\`tick\\` \\~\\~gone\\~\\~");
    assertEquals(survives("[a](https://a.example)"), "\\[a\\](https://a.example)");
    assertEquals(survives("<https://a.example>"), "\\<https://a.example>");
    assertEquals(survives("fish &amp; chips"), "fish \\&amp; chips");
    assertEquals(survives("back\\*slash"), "back\\\\\\*slash");
});

Deno.test("a line break inside a paragraph serializes as a newline", () => {
    const document = doc(paragraph(text("one"), lineBreak(), text("two")));

    assertEquals(serializeMarkdown(document), "one\ntwo");
    assert(parseMarkdown("one\ntwo").eq(document));
});

Deno.test("text after a line break that looks like a block stays text", () => {
    const escaped = {
        "- item": "\\- item",
        "# title": "\\# title",
        "> quote": "\\> quote",
        "1. one": "1\\. one",
        "+ plus": "\\+ plus",
        "---": "\\---",
        "===": "\\===",
        "|---|---|": "\\|---|---|",
        "```": "\\`\\`\\`",
    };

    for (const [line, expected] of Object.entries(escaped)) {
        assertEquals(survives("above", line), `above\n${expected}`);
    }
});

Deno.test("two paragraphs are separated by a blank line", () => {
    roundTrips("one\n\ntwo");
    assertEquals(
        serializeMarkdown(doc(paragraph(text("one")), paragraph(text("two")))),
        "one\n\ntwo",
    );
});

Deno.test("a fenced code block keeps its content unescaped", () => {
    const source = "```\n*a* _b_ # c\n- d\n```";

    roundTrips(source);
    assertEquals(parseMarkdown(source).firstChild?.textContent, "*a* _b_ # c\n- d");
});

Deno.test("a code block holding backticks gets a longer fence", () => {
    const code = schema.nodes.code_block.create(null, schema.text("```\ninner\n```"));

    assertEquals(serializeMarkdown(doc(code)), "````\n```\ninner\n```\n````");
});

Deno.test("a list nested in a quote round-trips", () => {
    roundTrips("> - a\n>   - b\n> - c\n>\n> after");
});

Deno.test("an ordered list keeps its first number", () => {
    const list = parseMarkdown("7. a\n8. b").firstChild;

    assertEquals(list?.type.name, "ordered_list");
    assertEquals(list?.attrs.order, 7);
});

Deno.test("a table typed as text stays text", () => {
    const table = "| a | b |\n|---|---|\n| 1 | 2 |";
    const document = parseMarkdown(table);

    assertEquals(document.childCount, 1);
    assertEquals(document.firstChild?.type.name, "paragraph");
    assertEquals(document.textContent, "| a | b ||---|---|| 1 | 2 |");
    assertEquals(serializeMarkdown(document), "| a | b |\n\\|---|---|\n| 1 | 2 |");
});

Deno.test("an image is not an image", () => {
    assertEquals(parseMarkdown("![alt](https://a.example/i.png)").textContent, "!alt");
});

Deno.test("a bare address stays plain text", () => {
    const document = parseMarkdown("see https://a.example/x_y now");

    assertEquals(document.textContent, "see https://a.example/x_y now");
    assertEquals(document.firstChild?.firstChild?.marks.length, 0);
});

Deno.test("headings deeper than three keep their level", () => {
    roundTrips("#### Four");
});

Deno.test("an empty document serializes to an empty string", () => {
    assertEquals(serializeMarkdown(parseMarkdown("")), "");
    assertEquals(serializeMarkdown(doc(paragraph())), "");
});

Deno.test("trailing whitespace and line breaks are trimmed", () => {
    assertEquals(serializeMarkdown(doc(paragraph(text("a  "), lineBreak()))), "a");
    assertEquals(serializeMarkdown(parseMarkdown("a\n\n\n")), "a");
});

Deno.test("whitespace around a mark moves outside it", () => {
    assertEquals(
        serializeMarkdown(doc(paragraph(text("a"), text(" b ", "strong"), text("c")))),
        "a **b** c",
    );
});

Deno.test("text that starts with an indent stays text, wherever it starts a line", () => {
    assertEquals(survives("\tfoo"), "&#9;foo");
    assertEquals(survives("    foo"), "&#32;   foo");
    assertEquals(survives(" \tfoo"), "&#32;\tfoo");
    assertEquals(survives("above", "\tfoo"), "above\n&#9;foo");
    assertEquals(survives("above", "    foo"), "above\n&#32;   foo");
    assertEquals(survivesIn(inQuote, "    foo"), "> &#32;   foo");
    assertEquals(survivesIn(inList, "\tfoo"), "- &#9;foo");
    assertEquals(survivesIn(inQuote, "above", "\tfoo"), "> above\n> &#9;foo");
});

const heading = (...content: Node[]): Node => schema.nodes.heading.create({ level: 1 }, content);

Deno.test("a heading's trailing hashes and backslash stay text", () => {
    assertEquals(rendersAsItself(doc(heading(text("foo #")))), "# foo \\#");
    assertEquals(rendersAsItself(doc(heading(text("#")))), "# \\#");
    assertEquals(rendersAsItself(doc(heading(text("foo ###")))), "# foo \\###");
    assertEquals(rendersAsItself(doc(heading(text("foo\\")))), "# foo\\\\");
    assertEquals(rendersAsItself(doc(heading(text("foo#")))), "# foo#");
    assertEquals(rendersAsItself(doc(heading(text("a # b")))), "# a # b");
});

Deno.test("an address with whitespace or angle brackets is a link with an encoded address", () => {
    const linked = (href: string): Node =>
        doc(paragraph(schema.text(href, [schema.marks.link.create({ href })])));
    const spaced = rendersAsItself(linked("https://a.example/a b"));
    const angled = rendersAsItself(linked("https://a.example/<b>"));

    assertEquals(spaced, "[https://a.example/a b](https://a.example/a%20b)");
    assert(serverHtml(spaced).includes('<a href="https://a.example/a%20b">'));
    assert(serverHtml(angled).includes('<a href="https://a.example/%3Cb%3E">'));
    assertEquals(rendersAsItself(linked("https://a.example/a")), "<https://a.example/a>");
});

Deno.test("code that starts and ends with a space keeps both", () => {
    const code = (value: string): Node => doc(paragraph(text(value, "code")));

    assertEquals(rendersAsItself(code(" a ")), "`  a  `");
    assertEquals(rendersAsItself(code(" a")), "` a`");
    assertEquals(rendersAsItself(code("   ")), "`   `");
    assertEquals(rendersAsItself(code(" a ` b ")), "``  a ` b  ``");
});

Deno.test("a backtick in a code block's info string is dropped", () => {
    const block = schema.nodes.code_block.create({ params: "a`b" }, schema.text("x"));
    const markdown = serializeMarkdown(doc(block));

    assertEquals(markdown, "```ab\nx\n```");
    assert(serverHtml(markdown).includes("<pre><code"));
});

Deno.test("brackets in a link's label are escaped", () => {
    const markdown = rendersAsItself(doc(paragraph(text("a[b", "link"))));

    assertEquals(markdown, "[a\\[b](https://a.example)");
    assert(serverHtml(markdown).includes('<a href="https://a.example">a[b</a>'));
});

Deno.test("code that starts or ends with a backtick is padded and round-trips", () => {
    for (const [code, markdown] of [["`a", "`` `a ``"], ["a`", "`` a` ``"]]) {
        const document = doc(paragraph(text(code, "code")));

        assertEquals(rendersAsItself(document), markdown);
        assert(parseMarkdown(markdown).eq(document));
        assert(serverHtml(markdown).includes("<code>"));
    }
});

Deno.test("line breaks at the end of a block leave no newline or blank line", () => {
    const item = (...content: Node[]): Node =>
        schema.nodes.list_item.create(null, paragraph(...content));
    const list = (...items: Node[]): Node => schema.nodes.bullet_list.create(null, items);
    const trailing = [text("a"), lineBreak(), lineBreak()];

    assertEquals(serializeMarkdown(doc(paragraph(text("a"), lineBreak()))), "a");
    assertEquals(serializeMarkdown(doc(paragraph(...trailing))), "a");
    assertEquals(serializeMarkdown(doc(paragraph(...trailing), paragraph(text("b")))), "a\n\nb");
    assertEquals(serializeMarkdown(doc(list(item(...trailing), item(text("b"))))), "- a\n- b");
    assertEquals(
        serializeMarkdown(doc(inQuote(paragraph(...trailing)), paragraph(text("b")))),
        "> a\n\nb",
    );
    assertEquals(serializeMarkdown(doc(list(item(...trailing)))), "- a");
});

Deno.test("an ordered list that gains a digit indents its continuation lines to match", () => {
    const item = (...paragraphs: Node[]): Node => schema.nodes.list_item.create(null, paragraphs);
    const list = schema.nodes.ordered_list.create(
        { order: 9 },
        [item(paragraph(text("a")), paragraph(text("b"))), item(paragraph(text("c")))],
    );
    const markdown = rendersAsItself(doc(list));

    assertEquals(markdown, " 9. a\n\n    b\n10. c");
    assertEquals(serializeMarkdown(parseMarkdown(markdown)), markdown);
    assert(parseMarkdown(markdown).eq(doc(list)));
});

Deno.test("normalising Markdown tidies its syntax and keeps what it says", () => {
    assertEquals(normaliseMarkdown("* one\n* two\n\n\n__bold__"), "- one\n- two\n\n**bold**");
});
