import { assert, assertEquals } from "@std/assert";
import { hexToOklch, oklchToHex } from "./oklch.ts";

const hueGap = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

Deno.test("a colour inside sRGB survives the round trip through hex", () => {
    assertEquals(oklchToHex(hexToOklch("#e6a9fe")), "#e6a9fe");
    assertEquals(oklchToHex(hexToOklch("#0b0b0b")), "#0b0b0b");
});

Deno.test("a colour outside sRGB loses chroma but keeps its lightness and hue", () => {
    const outside = [
        { l: 0.7, c: 0.4, h: 150 },
        { l: 0.95, c: 0.3, h: 100 },
        { l: 0.5, c: 0.4, h: 300 },
    ];

    for (const color of outside) {
        const mapped = hexToOklch(oklchToHex(color));

        assert(mapped.c < color.c, `${JSON.stringify(color)} ${mapped.c}`);
        assert(Math.abs(mapped.l - color.l) < 0.01, `${JSON.stringify(color)} l ${mapped.l}`);
        assert(hueGap(mapped.h, color.h) < 2, `${JSON.stringify(color)} h ${mapped.h}`);
    }
});

Deno.test("an opacity below one is written as a fourth hex byte", () => {
    assertEquals(oklchToHex({ l: 0, c: 0, h: 0 }, 0.6), "#00000099");
});
