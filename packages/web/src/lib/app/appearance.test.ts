import { assert, assertEquals } from "@std/assert";
import { memoryStore } from "../session/testing.ts";
import { preferenceDefinitions } from "../session/preferences/mod.ts";
import {
    type Appearance,
    appearanceOf,
    applyAppearance,
    crossfades,
    defaultBackground,
    saveSnapshot,
    themeColors,
} from "./appearance.ts";
import { paletteFor, paletteProperties } from "./palette.ts";

const defaults: Appearance = {
    theme: preferenceDefinitions.theme.default,
    accent: preferenceDefinitions.accent.default,
    textSize: preferenceDefinitions.textSize.default,
    customCss: preferenceDefinitions.customCss.default,
};

/** Enough of an element for `applyAppearance`: attributes, inline styles and children. */
class FakeElement {
    id = "";
    textContent = "";
    readonly attributes = new Map<string, string>();
    readonly children: FakeElement[] = [];
    readonly properties = new Map<string, string>();
    readonly style = {
        setProperty: (name: string, value: string) => void this.properties.set(name, value),
        removeProperty: (name: string) => void this.properties.delete(name),
    };
    parent: FakeElement | undefined;
    ownerDocument = {
        getElementById: (id: string) => this.children.find((child) => child.id === id) ?? null,
        createElement: () => new FakeElement(),
    };

    get lastElementChild(): FakeElement | null {
        return this.children.at(-1) ?? null;
    }

    setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }

    /** Only the `theme-color` selector of `applyAppearance`. */
    querySelector(selector: string): FakeElement | null {
        const scheme = selector.match(/^meta\[name="theme-color"\]\[media\*="(\w+)"\]$/)?.[1];

        return this.children.find((child) =>
            scheme !== undefined && child.attributes.get("media")?.includes(scheme)
        ) ?? null;
    }

    removeAttribute(name: string): void {
        this.attributes.delete(name);
    }

    append(child: FakeElement): void {
        child.remove();
        child.parent = this;
        this.children.push(child);
    }

    remove(): void {
        this.parent?.children.splice(this.parent.children.indexOf(this), 1);
        this.parent = undefined;
    }
}

const page = () => {
    const root = new FakeElement();
    const head = new FakeElement();

    return {
        root,
        head,
        apply: (appearance: Appearance) =>
            applyAppearance(
                root as unknown as HTMLElement,
                head as unknown as HTMLElement,
                appearance,
            ),
    };
};

/** A page with the two `theme-color` metas of `app.html`, and their contents. */
const pageWithMetas = () => {
    const made = page();
    const metas = (["light", "dark"] as const).map((scheme) => {
        const meta = new FakeElement();
        meta.setAttribute("media", `(prefers-color-scheme: ${scheme})`);
        meta.setAttribute("content", defaultBackground[scheme]);
        made.head.append(meta);

        return meta;
    });

    return { ...made, contents: () => metas.map((meta) => meta.attributes.get("content")) };
};

/** The light and dark `--bg` of an accent's palette. */
const backgroundsOf = (accent: string): string[] => [
    ...paletteFor(accent)["--bg"].match(/#[0-9a-f]{6}/g) ?? [],
];

Deno.test("the theme colours are the accent's background, the forced theme's in both schemes", () => {
    for (const accent of [defaults.accent, "#ff8800"]) {
        const [light, dark] = accent === defaults.accent
            ? [defaultBackground.light, defaultBackground.dark]
            : backgroundsOf(accent);
        const of = (theme: Appearance["theme"]) => themeColors({ ...defaults, accent, theme });

        assertEquals(of("system"), { light, dark });
        assertEquals(of("light"), { light, dark: light });
        assertEquals(of("dark"), { light: dark, dark });
    }
});

Deno.test("the theme-color metas follow the accent and theme, and go back with them", () => {
    const { apply, contents } = pageWithMetas();

    apply({ ...defaults, accent: "#ff8800" });

    assertEquals(contents(), backgroundsOf("#ff8800"));

    apply({ ...defaults, theme: "dark" });

    assertEquals(contents(), [defaultBackground.dark, defaultBackground.dark]);

    apply(defaults);

    assertEquals(contents(), [defaultBackground.light, defaultBackground.dark]);
});

Deno.test("the default background is the one in tokens.css and app.html", async () => {
    const read = (path: string) => Deno.readTextFile(new URL(path, import.meta.url));
    const tokens = await read("../ui/tokens.css");
    const html = await read("../../app.html");

    // The light `:root` first, then the two dark blocks.
    assertEquals(
        Array.from(tokens.matchAll(/--bg: (#[0-9a-f]+);/g), (match) => match[1]),
        [defaultBackground.light, defaultBackground.dark, defaultBackground.dark],
    );
    for (const scheme of ["light", "dark"] as const) {
        const color = defaultBackground[scheme];
        const meta = `media="(prefers-color-scheme: ${scheme})" content="${color}"`;
        assert(html.includes(meta), meta);
    }
});

Deno.test("the appearance is picked from the four settings of a getter", () => {
    const seen: string[] = [];
    const values = { ...defaults, theme: "dark" as const, textSize: 20, hideBackgrounds: true };
    const appearance = appearanceOf((key) => {
        seen.push(key);

        return values[key];
    });

    assertEquals(appearance, { ...defaults, theme: "dark", textSize: 20 });
    assertEquals(seen, ["theme", "accent", "textSize", "customCss"]);
});

Deno.test("the default appearance leaves the page as it is", () => {
    const { root, head, apply } = page();

    apply(defaults);

    assertEquals(root.attributes.size, 0);
    assertEquals(root.properties.size, 0);
    assertEquals(head.children.length, 0);
});

Deno.test("a theme and text size are set on the root and removed when back to the default", () => {
    const { root, apply } = page();

    apply({ ...defaults, theme: "dark", textSize: 20 });

    assertEquals(root.attributes.get("data-theme"), "dark");
    assertEquals(root.properties.get("font-size"), "125%");

    apply({ ...defaults, theme: "light", textSize: 12 });

    assertEquals(root.attributes.get("data-theme"), "light");
    assertEquals(root.properties.get("font-size"), "75%");

    apply(defaults);

    assertEquals(root.attributes.has("data-theme"), false);
    assertEquals(root.properties.size, 0);
});

Deno.test("an accent sets the whole palette on the root and the default accent removes it", () => {
    const { root, apply } = page();

    apply({ ...defaults, accent: "#ff8800" });

    assertEquals(Object.fromEntries(root.properties), paletteFor("#ff8800"));
    assertEquals([...root.properties.keys()].sort(), [...paletteProperties].sort());

    apply({ ...defaults, accent: "#8fd3ff" });

    assertEquals(Object.fromEntries(root.properties), paletteFor("#8fd3ff"));

    apply(defaults);

    assertEquals(root.properties.size, 0);
});

Deno.test("custom CSS is one style element, updated in place and removed when empty", () => {
    const { head, apply } = page();

    apply({ ...defaults, customCss: "a { color: red }" });
    const [style] = head.children;

    assertEquals(style.id, "verso-custom-css");
    assertEquals(style.textContent, "a { color: red }");

    apply({ ...defaults, customCss: "b { color: blue }" });

    assertEquals(head.children, [style]);
    assertEquals(style.textContent, "b { color: blue }");

    apply(defaults);

    assertEquals(head.children.length, 0);
});

Deno.test("custom CSS moves after what was added to the head since", () => {
    const { head, apply } = page();
    apply({ ...defaults, customCss: "a {}" });
    const [style] = head.children;
    const later = new FakeElement();
    head.append(later);

    apply({ ...defaults, customCss: "a {}" });

    assertEquals(head.children, [later, style]);
});

Deno.test("only a change of theme or accent after the first appearance crossfades", () => {
    assertEquals(crossfades(undefined, { ...defaults, theme: "dark" }), false);
    assertEquals(crossfades(defaults, { ...defaults, theme: "dark" }), true);
    assertEquals(crossfades(defaults, { ...defaults, accent: "#8fd3ff" }), true);
    assertEquals(crossfades(defaults, { ...defaults, textSize: 20, customCss: "a {}" }), false);
});

Deno.test("the snapshot is stored as JSON, and a store that fails is ignored", () => {
    const store = memoryStore();
    const appearance = { ...defaults, theme: "dark" as const };

    saveSnapshot(store, appearance);

    assertEquals(JSON.parse(store.items.get("verso.appearance") ?? ""), {
        ...appearance,
        palette: {},
        themeColors: { light: defaultBackground.dark, dark: defaultBackground.dark },
    });

    saveSnapshot(store, { ...appearance, accent: "#ff8800" });

    assertEquals(
        JSON.parse(store.items.get("verso.appearance") ?? "").palette,
        paletteFor("#ff8800"),
    );

    const fail = (): never => {
        throw new DOMException("Full", "QuotaExceededError");
    };
    saveSnapshot({ getItem: fail, setItem: fail, removeItem: fail }, appearance);
});
