import { assertMatch } from "@std/assert";
import { backgroundOf } from "./background.ts";

Deno.test("the background is grey for a grey accent and a colour for every extreme", () => {
    for (const color of Object.values(backgroundOf("#808080"))) {
        assertMatch(color, /^#([0-9a-f]{2})\1\1$/);
    }

    for (const accent of ["#000000", "#ffffff", "#0000ff"]) {
        const { light, dark } = backgroundOf(accent);

        assertMatch(light, /^#[0-9a-f]{6}$/, accent);
        assertMatch(dark, /^#[0-9a-f]{6}$/, accent);
    }
});
