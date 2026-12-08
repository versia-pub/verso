import { assertEquals } from "@std/assert";
import type { PickerEmoji } from "./emoji-catalog.ts";
import { pickedEmoji } from "./emoji-pick.ts";

const wave: PickerEmoji = {
    shortcode: "wave",
    label: "waving hand",
    text: "👋",
    unicode: "👋",
    toned: { hexcode: "1F44B", unicode: "👋", skins: [{ hexcode: "1F44B-1F3FD", unicode: "👋🏽" }] },
};

const heart: PickerEmoji = { shortcode: "heart", label: "heart", text: "❤️", unicode: "❤️" };

const blob: PickerEmoji = {
    shortcode: "blob",
    label: "blob",
    text: ":blob:",
    url: "https://social.example/blob.png",
};

Deno.test("a Unicode emoji is picked in the skin tone", () => {
    assertEquals(pickedEmoji(wave, 3), {
        kind: "emoji",
        shortcode: "wave",
        text: "👋🏽",
        unicode: "👋🏽",
    });
    assertEquals(pickedEmoji(wave, "default").text, "👋");
});

Deno.test("an emoji without variants is picked as it is, whatever the tone", () => {
    assertEquals(pickedEmoji(heart, 4).text, "❤️");
    assertEquals(pickedEmoji(wave, 5).text, "👋");
});

Deno.test("a custom emoji keeps its code and picture", () => {
    assertEquals(pickedEmoji(blob, 2), {
        kind: "emoji",
        shortcode: "blob",
        text: ":blob:",
        url: "https://social.example/blob.png",
    });
});
