import { assertEquals } from "@std/assert";
import { paletteFor } from "../../app/palette.ts";
import { preferenceDefinitions } from "../../session/preferences/mod.ts";
import { accentSwatches, themeLabel, themeOptions } from "./appearance-options.ts";

Deno.test("every accent swatch is a colour the accent setting accepts", () => {
    for (const { hex } of accentSwatches) {
        assertEquals(preferenceDefinitions.accent.schema.parse(hex), hex);
    }
});

Deno.test("every accent swatch shows the accent the page gets from it", () => {
    for (const { hex } of accentSwatches) {
        assertEquals(paletteFor(hex)["--accent"], hex);
    }
});

Deno.test("the accent setting's default is among the swatches", () => {
    assertEquals(
        accentSwatches.some(({ hex }) => hex === preferenceDefinitions.accent.default),
        true,
    );
});

Deno.test("the theme options are the values of the theme setting", () => {
    for (const { value } of themeOptions) {
        assertEquals(preferenceDefinitions.theme.schema.parse(value), value);
    }
    assertEquals(themeOptions.map(({ value }) => value).sort(), ["dark", "light", "system"]);
    assertEquals(themeLabel("system"), "System");
});
