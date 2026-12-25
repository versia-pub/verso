import { assertEquals } from "@std/assert";
import { reactionEmojiOf } from "./reaction-emoji.ts";

Deno.test("a Unicode emoji reacts with its character, in the tone picked", () => {
    const picked = { shortcode: "wave", label: "waving hand", text: "👋🏽" };

    assertEquals(reactionEmojiOf(picked), { name: "👋🏽" });
});

Deno.test("a custom emoji reacts with its shortcode without colons, and its picture", () => {
    const picked = {
        shortcode: "blob",
        label: "blob",
        text: ":blob:",
        url: "https://social.example/blob.png",
    };

    assertEquals(reactionEmojiOf(picked), {
        name: "blob",
        url: "https://social.example/blob.png",
    });
});
