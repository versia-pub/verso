import { assertEquals } from "@std/assert";
import type { EmojiSection } from "./emoji-catalog.ts";
import { emojiChar, toneHand, toneLabel, withRecentSection } from "./picker-view.ts";
import type { EmojiSuggestion } from "./suggestions.ts";

const smileys: EmojiSection = {
    id: "smileys-emotion",
    label: "Smileys",
    emoji: [{ shortcode: "smile", label: "smile", text: "😄" }],
};

const blob: EmojiSuggestion = {
    kind: "emoji",
    shortcode: "blob",
    text: ":blob:",
    url: "https://social.example/blob.png",
};
const wave: EmojiSuggestion = { kind: "emoji", shortcode: "wave", text: "👋🏽", unicode: "👋🏽" };

Deno.test("recent emoji come first as a section of their own, as they were used", () => {
    const [recent, ...rest] = withRecentSection([smileys], [blob, wave]);

    assertEquals(rest, [smileys]);
    assertEquals(recent.id, "recent");
    assertEquals(recent.emoji, [
        {
            shortcode: "blob",
            label: "blob",
            text: ":blob:",
            url: "https://social.example/blob.png",
        },
        { shortcode: "wave", label: "wave", text: "👋🏽", unicode: "👋🏽" },
    ]);
});

Deno.test("recent custom and Unicode emoji keep their order, and the input is left alone", () => {
    const heart: EmojiSuggestion = { kind: "emoji", shortcode: "heart", text: "❤️" };
    const recent = [wave, blob, heart];
    const sections = [smileys];
    const result = withRecentSection(sections, recent);

    assertEquals(result[0].emoji.map((emoji) => emoji.shortcode), ["wave", "blob", "heart"]);
    assertEquals(result[0].emoji[0].url, undefined);
    assertEquals(result[0].emoji[1].unicode, undefined);
    assertEquals("unicode" in result[0].emoji[2], false);
    assertEquals(result.slice(1), sections);
    assertEquals(recent, [wave, blob, heart]);
    assertEquals(sections, [smileys]);
});

Deno.test("with no recent emoji there is no section for them", () => {
    assertEquals(withRecentSection([smileys], []), [smileys]);
});

Deno.test("an emoji with skin tones shows in the tone, one without shows as it is", () => {
    const toned = {
        shortcode: "wave",
        label: "waving hand",
        text: "👋",
        unicode: "👋",
        toned: {
            hexcode: "1F44B",
            unicode: "👋",
            skins: [{ hexcode: "1F44B-1F3FE", unicode: "👋🏾" }],
        },
    };

    assertEquals(emojiChar(toned, 4), "👋🏾");
    assertEquals(emojiChar(toned, "default"), "👋");
    assertEquals(
        emojiChar({ shortcode: "heart", label: "heart", text: "❤️", unicode: "❤️" }, 4),
        "❤️",
    );
});

Deno.test("the hand that stands for a tone carries that tone's modifier", () => {
    assertEquals(toneHand("default"), "✋");
    assertEquals(toneHand(1), "✋🏻");
    assertEquals(toneHand(5), "✋🏿");
    assertEquals(toneLabel("default"), "Default");
    assertEquals(toneLabel(3), "Medium");
});
