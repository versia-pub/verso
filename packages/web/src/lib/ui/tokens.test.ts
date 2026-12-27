/**
 * Only `type.css` assigns type and only `tokens.css` writes colours. Everything else uses them.
 * @module
 */

import { assertEquals } from "@std/assert";
import { type AST, parse, parseCss } from "svelte/compiler";

type Style = { property: string; value: string };

const fontProperty = /^(font(-.+)?|line-height|letter-spacing|text-transform)$/i;

/** Hex, the colour functions and the common names. Mixing tokens with `color-mix()` is fine. */
const colour =
    /(?<!url\(["']?)#[\da-f]{3,8}\b|(?<![\w-])((rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|(white|black|gr[ae]y|silver|red|green|blue|yellow|orange|purple|pink|brown)(?![\w-]))/i;

/** The letter in an avatar follows the avatar's size, and the debug menu isn't in the design. */
const maySetFont = (file: string, property: string): boolean =>
    file === "lib/ui/type.css" || file.startsWith("lib/dev/") ||
    (file === "lib/ui/avatar.svelte" && property === "font-size");

/** In a mask, a colour only says how much shows. */
const mayWriteColour = (file: string, property: string): boolean =>
    file === "lib/ui/tokens.css" || /^(-webkit-)?mask/.test(property);

const isNode = (value: unknown): value is AST.BaseNode =>
    typeof value === "object" && value !== null && "type" in value;

/** Every node in `value`, however deep. */
function* nodesIn(value: unknown): Generator<AST.BaseNode> {
    if (typeof value !== "object" || value === null) return;

    if (isNode(value)) yield value;

    for (const child of Object.values(value)) yield* nodesIn(child);
}

const declarations = (css: unknown): Style[] =>
    [...nodesIn(css)]
        .filter((node): node is AST.CSS.Declaration => node.type === "Declaration")
        .map(({ property, value }) => ({ property, value }));

/** The declarations of a `style` attribute, whose expressions CSS can't parse. */
const attributeStyles = (attribute: string): Style[] =>
    attribute
        .replace(/^style=["']?|["']$/g, "")
        .split(";")
        .map((part) => part.split(/:(.*)/s))
        .filter((parts) => parts.length > 1)
        .map(([property, value]) => ({ property: property.trim(), value: value.trim() }));

/** The styles set in markup: `style:x`, `style="…"`, and `--x` passed to a component. */
const markupStyles = (fragment: AST.Fragment, source: string): Style[] =>
    [...nodesIn(fragment)].flatMap((node) => {
        if (node.type !== "StyleDirective" && node.type !== "Attribute") return [];

        const { name } = node as AST.StyleDirective | AST.Attribute;
        const value = source.slice(node.start, node.end);

        if (node.type === "Attribute" && name === "style") return attributeStyles(value);

        return node.type === "StyleDirective" || name.startsWith("--")
            ? [{ property: name, value }]
            : [];
    });

const stylesOf = (file: string, source: string): Style[] => {
    if (file.endsWith(".css")) return declarations(parseCss(source));

    const { css, fragment } = parse(source, { modern: true });

    return [...declarations(css), ...markupStyles(fragment, source)];
};

/** The styles in `file` that belong in `type.css` or `tokens.css`. */
const strays = (file: string, source: string): string[] =>
    stylesOf(file, source)
        .filter(({ property, value }) =>
            (fontProperty.test(property) && !maySetFont(file, property)) ||
            (colour.test(value) && !mayWriteColour(file, property))
        )
        .map(({ property, value }) => `${file}: ${property}: ${value}`);

const filesIn = async (folder: URL, path = ""): Promise<string[]> => {
    const files: string[] = [];

    for await (const entry of Deno.readDir(new URL(path, folder))) {
        if (entry.isDirectory) files.push(...await filesIn(folder, `${path}${entry.name}/`));
        else if (/\.(svelte|css)$/.test(entry.name)) files.push(path + entry.name);
    }

    return files;
};

Deno.test("no component sets a font or a colour of its own", async () => {
    const src = new URL("../../", import.meta.url);
    const found: string[] = [];

    for (const file of await filesIn(src)) {
        found.push(...strays(file, await Deno.readTextFile(new URL(file, src))));
    }

    assertEquals(found.sort(), []);
});

Deno.test("a font or a colour is found in styles and in markup, and tokens are left alone", () => {
    const source = `
        <p style:color="red" style="line-height: 1; margin: {gap}">#fff</p>
        <p style="{css}; font-size: 2px; color: {open ? 'blue' : 'inherit'}"></p>
        <p style={open ? "background: pink" : ""}></p>
        <Button --button-fill="#fff" style:width={size} />
        <style>
            /* color: #000 */
            .white {
                color: var(--red);
                background: color-mix(in srgb, var(--danger) 10%, transparent);
                mask-image: linear-gradient(#000, transparent);
                animation-name: fade-to-black;
                clip-path: url(#add);

                @media (hover: hover) {
                    &:hover {
                        --edge: oklch(from var(--accent) 0.5 c h);
                        font-weight: 700;
                    }
                }
            }
        </style>
    `;

    assertEquals(strays("a.svelte", source), [
        "a.svelte: --edge: oklch(from var(--accent) 0.5 c h)",
        "a.svelte: font-weight: 700",
        'a.svelte: color: style:color="red"',
        "a.svelte: line-height: 1",
        "a.svelte: font-size: 2px",
        "a.svelte: color: {open ? 'blue' : 'inherit'}",
        'a.svelte: {open ? "background: pink" : ""}',
        'a.svelte: --button-fill: --button-fill="#fff"',
    ]);
});
