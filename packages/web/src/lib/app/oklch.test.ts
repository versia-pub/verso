import { assertEquals } from "@std/assert";
import { hexToOklch, oklchToHex } from "./oklch.ts";

Deno.test("a colour inside sRGB survives the round trip through hex", () => {
    assertEquals(oklchToHex(hexToOklch("#e6a9fe")), "#e6a9fe");
    assertEquals(oklchToHex(hexToOklch("#0b0b0b")), "#0b0b0b");
});
