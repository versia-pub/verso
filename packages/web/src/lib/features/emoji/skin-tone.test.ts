import { assertEquals } from "@std/assert";
import { memoryStore } from "../../session/testing.ts";
import { type SkinTone, skinTone, skinTones, withTone } from "./skin-tone.ts";

const wave = {
    hexcode: "1F44B",
    unicode: "👋",
    skins: [
        { hexcode: "1F44B-1F3FB", unicode: "👋🏻" },
        { hexcode: "1F44B-1F3FC", unicode: "👋🏼" },
        { hexcode: "1F44B-1F3FD", unicode: "👋🏽" },
        { hexcode: "1F44B-1F3FE", unicode: "👋🏾" },
        { hexcode: "1F44B-1F3FF", unicode: "👋🏿" },
    ],
};

const women = {
    hexcode: "1F46D",
    unicode: "👭",
    skins: [
        { hexcode: "1F469-1F3FB-200D-1F91D-200D-1F469-1F3FC", unicode: "mixed" },
        { hexcode: "1F46D-1F3FB", unicode: "👭🏻" },
        { hexcode: "1F469-1F3FC-200D-1F91D-200D-1F469-1F3FC", unicode: "both medium-light" },
        { hexcode: "1F46D-1F3FC", unicode: "👭🏼" },
    ],
};

Deno.test("each tone gives the variant with its modifier", () => {
    assertEquals(skinTones.map((tone) => withTone(wave, tone)), [
        "👋",
        "👋🏻",
        "👋🏼",
        "👋🏽",
        "👋🏾",
        "👋🏿",
    ]);
});

Deno.test("a variant without a tone modifier is never picked", () => {
    const odd = { ...wave, skins: [{ hexcode: "1F44B-FE0F", unicode: "odd" }] };

    assertEquals(withTone(odd, 2), "👋");
    assertEquals(withTone(odd, "default"), "👋");
});

Deno.test("a variant of several people counts only if all its modifiers are the tone's", () => {
    assertEquals(withTone(women, 1), "👭🏻");
    assertEquals(withTone(women, 2), "both medium-light");
    assertEquals(withTone({ ...women, skins: women.skins.slice(0, 1) }, 1), "👭");
});

Deno.test("an emoji with no variant for the tone stays as it is", () => {
    assertEquals(withTone({ hexcode: "1F600", unicode: "😀" }, 3), "😀");
    assertEquals(withTone({ ...wave, skins: [] }, 3), "👋");
    assertEquals(withTone({ ...wave, skins: wave.skins.slice(0, 1) }, 5), "👋");
});

Deno.test("a skin tone is saved on the device, and is default until then", () => {
    const store = memoryStore();

    assertEquals(skinTone(store).get(), "default");

    for (const tone of skinTones) {
        skinTone(store).set(tone);
        assertEquals(skinTone(store).get(), tone);
    }
    assertEquals(store.items.get("verso.skin-tone"), "5");
});

Deno.test("a stored tone that is not one reads as default", () => {
    for (const raw of ["6", "0", '"3"', "null", "{", "", '"dark"', "[1]"]) {
        assertEquals(
            skinTone(memoryStore({ "verso.skin-tone": raw })).get(),
            "default" satisfies SkinTone,
        );
    }
});
