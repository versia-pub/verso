import { assertEquals, assertThrows } from "@std/assert";
import type { KeyValueStore } from "../../session/context.ts";
import { memoryStore } from "../../session/testing.ts";
import { recentEmoji, withRecent } from "./recent-emoji.ts";
import type { Emoji } from "./emoji-catalog.ts";

const unicode = (shortcode: string, text: string): Emoji => ({
    shortcode,
    label: shortcode,
    text,
});

const custom = (shortcode: string): Emoji => ({
    shortcode,
    label: shortcode,
    text: `:${shortcode}:`,
    url: `https://social.example/emojis/${shortcode}.png`,
});

/** Uses `emoji` for the account: puts it first among the stored ones. */
const use = (store: KeyValueStore, accountId: string, emoji: Emoji): void => {
    const recent = recentEmoji(store, accountId);

    recent.set(withRecent(recent.get(), emoji));
};

Deno.test("there are no recent emoji until one is used", () => {
    assertEquals(recentEmoji(memoryStore(), "1").get(), []);
});

Deno.test("the latest used comes first, and using one again moves it to the front", () => {
    const store = memoryStore();
    const sun = unicode("sunny", "☀️");
    const blob = custom("blobcat");

    use(store, "1", sun);
    use(store, "1", blob);
    use(store, "1", unicode("blush", "😊"));
    use(store, "1", sun);

    const recent = recentEmoji(store, "1").get();

    assertEquals(recent.map(({ text }) => text), ["☀️", "😊", ":blobcat:"]);
    assertEquals(recent[2], blob);
});

Deno.test("only the latest 32 are kept", () => {
    const store = memoryStore();

    for (let i = 0; i < 40; i++) use(store, "1", custom(`e${i}`));

    const recent = recentEmoji(store, "1").get();

    assertEquals(recent.length, 32);
    assertEquals(recent[0].shortcode, "e39");
    assertEquals(recent[31].shortcode, "e8");
});

Deno.test("an emoji is kept as what shows it, without its skin tone variants", () => {
    const extra: Emoji = { ...custom("a"), toned: { hexcode: "1", unicode: "x" } };

    assertEquals(withRecent([], extra), [custom("a")]);
    assertEquals(withRecent([extra], unicode("b", "b")), [unicode("b", "b"), custom("a")]);
});

Deno.test("a label that differs from the shortcode is kept", () => {
    const wave: Emoji = { shortcode: "wave", label: "waving hand", text: "👋" };

    assertEquals(withRecent([], wave), [wave]);
});

Deno.test("entries with the same shortcode but different text both stay", () => {
    const wave = unicode("wave", "👋");
    const toned = unicode("wave", "👋🏽");

    assertEquals(withRecent([wave], toned), [toned, wave]);
});

Deno.test("a list is not changed by adding to it", () => {
    const list = [custom("a")];

    withRecent(list, custom("b"));

    assertEquals(list, [custom("a")]);
});

Deno.test("recent emoji are kept apart from other stored data", () => {
    const store = memoryStore({ other: "x" });

    use(store, "1", custom("a"));
    assertEquals(store.items.get("other"), "x");
});

Deno.test("each account has its own recent emoji", () => {
    const store = memoryStore();

    use(store, "1", custom("a"));
    use(store, "2", custom("b"));

    assertEquals(recentEmoji(store, "1").get().map(({ text }) => text), [":a:"]);
    assertEquals(recentEmoji(store, "2").get().map(({ text }) => text), [":b:"]);
});

Deno.test("entries stored with a unicode field and no label still load", () => {
    const old = JSON.stringify([
        { shortcode: "sunny", text: "☀️", unicode: "☀️" },
        { shortcode: "b", label: "Bee", text: ":b:", url: "https://social.example/b.png" },
    ]);

    assertEquals(recentEmoji(memoryStore({ "verso.recent-emoji.1": old }), "1").get(), [
        { shortcode: "sunny", label: "sunny", text: "☀️" },
        { shortcode: "b", label: "Bee", text: ":b:", url: "https://social.example/b.png" },
    ]);
});

Deno.test("what is stored but is not an emoji is left out, and bad data reads as none", () => {
    const good = { shortcode: "a", text: ":a:", url: "https://social.example/a.png" };
    const mixed = JSON.stringify([
        good,
        { shortcode: 2, text: "b" },
        { shortcode: 1, text: "c", unicode: "c" },
        "d",
        null,
    ]);

    assertEquals(recentEmoji(memoryStore({ "verso.recent-emoji.1": mixed }), "1").get(), [
        { shortcode: "a", label: "a", text: ":a:", url: "https://social.example/a.png" },
    ]);

    for (const raw of ["{", "", '{"a":1}', "3"]) {
        assertEquals(recentEmoji(memoryStore({ "verso.recent-emoji.1": raw }), "1").get(), []);
    }
});

Deno.test("saving recent emoji throws if the storage can't be written", () => {
    const store = {
        ...memoryStore(),
        setItem: () => {
            throw new DOMException("full", "QuotaExceededError");
        },
    };

    assertThrows(() => recentEmoji(store, "1").set([custom("a")]), DOMException);
});
