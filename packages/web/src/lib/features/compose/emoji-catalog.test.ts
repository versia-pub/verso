import { assertEquals, assertRejects } from "@std/assert";
import type { CustomEmoji } from "../../api/mod.ts";
import {
    type CompactEmoji,
    EmojiCatalog,
    type EmojiCatalogApi,
    type EmojiMessages,
    rowsOf,
} from "./emoji-catalog.ts";

const customEmoji = (shortcode: string, fields: Partial<CustomEmoji> = {}): CustomEmoji => ({
    shortcode,
    url: `https://social.example/emojis/${shortcode}.png`,
    static_url: `https://social.example/emojis/${shortcode}.png`,
    visible_in_picker: true,
    category: null,
    ...fields,
});

const messages: EmojiMessages = {
    groups: [
        { key: "people-body", message: "people & body", order: 1 },
        { key: "smileys-emotion", message: "smileys & emotion", order: 0 },
        { key: "component", message: "components", order: 2 },
        { key: "flags", message: "flags", order: 9 },
    ],
};

const compact: CompactEmoji[] = [
    {
        hexcode: "1F44B",
        label: "waving hand",
        unicode: "👋",
        group: 1,
        order: 189,
        tags: ["hello", "hi"],
        skins: [{ hexcode: "1F44B-1F3FB", unicode: "👋🏻" }],
    },
    {
        hexcode: "1F60A",
        label: "smiling face with smiling eyes",
        unicode: "😊",
        group: 0,
        order: 5,
        tags: ["blush", "eye"],
    },
    {
        hexcode: "1F600",
        label: "grinning face",
        unicode: "😀",
        group: 0,
        order: 1,
        tags: ["smile", "face"],
    },
    { hexcode: "1F3FB", label: "light skin tone", unicode: "🏻", group: 2, order: 100 },
    { hexcode: "1F1E6", label: "regional indicator A", unicode: "🇦" },
];

const shortcodes = { "1F44B": "wave", "1F60A": ["blush", "smile_eyes"], "1F600": "grinning" };

const setup = (list: (CustomEmoji[] | Error)[] = [[]]) => {
    const counts = { list: 0, compact: 0, messages: 0, shortcodes: 0 };
    const api: EmojiCatalogApi = {
        emojis: {
            list: () => {
                counts.list++;
                const next = (list.length > 1 ? list.shift() : undefined) ?? list[0];

                return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
            },
        },
    };
    const catalog = new EmojiCatalog(api, {
        loadCompact: () => (counts.compact++, Promise.resolve(compact)),
        loadMessages: () => (counts.messages++, Promise.resolve(messages)),
        loadShortcodes: () => (counts.shortcodes++, Promise.resolve(shortcodes)),
    });

    return { catalog, counts };
};

Deno.test("the Unicode groups come in emojibase order, each emoji in its order", async () => {
    const sections = await setup().catalog.sections();

    assertEquals(sections.map(({ id, label }) => [id, label]), [
        ["smileys-emotion", "Smileys & emotion"],
        ["people-body", "People & body"],
    ]);
    assertEquals(sections[0].emoji.map(({ text }) => text), ["😀", "😊"]);
    assertEquals(sections[0].emoji[1], {
        shortcode: "blush",
        label: "smiling face with smiling eyes",
        text: "😊",
        toned: compact[1],
    });
});

Deno.test("components and emoji without a group are left out", async () => {
    const texts = (await setup().catalog.sections()).flatMap(({ emoji }) =>
        emoji.map(({ text }) => text)
    );

    assertEquals(texts.includes("🏻"), false);
    assertEquals(texts.includes("🇦"), false);
});

Deno.test("custom emoji come first by category, the uncategorised first, hidden ones left out", async () => {
    const { catalog } = setup([[
        customEmoji("zed", { category: "Zoo" }),
        customEmoji("plain"),
        customEmoji("apple", { category: "Food" }),
        customEmoji("hidden", { visible_in_picker: false }),
        customEmoji("zebra", { category: "Zoo" }),
    ]]);
    const sections = await catalog.sections();

    assertEquals(sections.slice(0, 3).map(({ id, label }) => [id, label]), [
        ["custom", "Custom"],
        ["custom:Food", "Food"],
        ["custom:Zoo", "Zoo"],
    ]);
    assertEquals(sections[2].emoji.map(({ shortcode }) => shortcode), ["zed", "zebra"]);
    assertEquals(sections[0].emoji[0], {
        shortcode: "plain",
        label: "plain",
        text: ":plain:",
        url: "https://social.example/emojis/plain.png",
    });
    assertEquals(sections.length, 5);
});

Deno.test("search finds custom emoji by shortcode and Unicode ones by shortcode, name or tag", async () => {
    const { catalog } = setup([[
        customEmoji("blobsmile"),
        customEmoji("hiddensmile", { visible_in_picker: false }),
    ]]);
    const texts = async (query: string) => (await catalog.search(query)).map(({ text }) => text);

    assertEquals(await texts("smile"), ["😊", ":blobsmile:", "😀"]);
    assertEquals(await texts("hello"), ["👋"]);
    assertEquals(await texts("GRINNING"), ["😀"]);
    assertEquals(await texts("waving"), ["👋"]);
    assertEquals(await texts("Waving  hand"), ["👋"]);
    assertEquals(await texts("nothing"), []);
    assertEquals(await texts("  "), []);
});

Deno.test("a match on a name ranks above one on a tag", async () => {
    const { catalog } = setup();

    assertEquals((await catalog.search("face")).map(({ text }) => text), ["😀", "😊"]);
});

Deno.test("a Unicode emoji found by a shortcode has it, and by a name or tag keeps its first", async () => {
    const { catalog } = setup();
    const shortcodeOf = async (query: string) => (await catalog.search(query))[0].shortcode;

    assertEquals(await shortcodeOf("smile_eyes"), "smile_eyes");
    assertEquals(await shortcodeOf("smiling_face"), "blush");
    assertEquals(await shortcodeOf("hello"), "wave");
});

Deno.test("the data is loaded once and shared, and a failed load is tried again", async () => {
    const { catalog, counts } = setup([new Error("down"), []]);

    await assertRejects(() => catalog.sections(), Error, "down");
    await catalog.sections();
    await catalog.search("a");

    assertEquals(counts, { list: 2, compact: 1, messages: 1, shortcodes: 1 });
});

Deno.test("a failed Unicode load is tried again", async () => {
    let loads = 0;
    const catalog = new EmojiCatalog({ emojis: { list: () => Promise.resolve([]) } }, {
        loadCompact: () =>
            ++loads === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(compact),
        loadMessages: () => Promise.resolve(messages),
        loadShortcodes: () => Promise.resolve(shortcodes),
    });

    await assertRejects(() => catalog.search("wave"), Error, "offline");
    assertEquals((await catalog.search("wave")).length, 1);
});

Deno.test("the real data has sections, and finds an emoji by shortcode", async () => {
    const catalog = new EmojiCatalog({ emojis: { list: () => Promise.resolve([]) } });
    const sections = await catalog.sections();

    assertEquals(sections[0].label, "Smileys & emotion");
    assertEquals(sections.some(({ id }) => id === "component"), false);
    assertEquals((await catalog.search("thumbsu"))[0].text, "👍");
});

Deno.test("the real data gives a text-style emoji its emoji presentation selector", async () => {
    const catalog = new EmojiCatalog({ emojis: { list: () => Promise.resolve([]) } });
    const heart = (await catalog.search("heart")).find(({ shortcode }) => shortcode === "heart");

    assertEquals(heart?.text, "\u2764\uFE0F");
});

Deno.test("rows hold the given number of items, the last maybe fewer", () => {
    assertEquals(rowsOf([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
    assertEquals(rowsOf([1, 2], 5), [[1, 2]]);
    assertEquals(rowsOf([], 3), []);
});

Deno.test("fewer than one column is one column", () => {
    assertEquals(rowsOf([1, 2], 0), [[1], [2]]);
    assertEquals(rowsOf([1, 2], -3), [[1], [2]]);
    assertEquals(rowsOf([1, 2, 3], 2.9), [[1, 2], [3]]);
});
