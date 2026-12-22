import { assertAlmostEquals, assertEquals } from "@std/assert";

// `svelte/motion` asks the window about reduced motion as it loads.
Object.defineProperty(globalThis, "window", {
    value: { matchMedia: () => ({ matches: false }) },
    configurable: true,
});
const { shadeAt } = await import("./sheet-drag.ts");

Deno.test("the scrim fades from 1 at rest to 0 once the sheet is dragged its height", () => {
    assertEquals(shadeAt(0, 300), 1);
    assertEquals(shadeAt(150, 300), 0.5);
    assertAlmostEquals(shadeAt(0.75, 300), 0.9975);
    assertEquals(shadeAt(300, 300), 0);
    assertEquals(shadeAt(900, 300), 0);
});

Deno.test("the scrim stays for an upward drag and for a sheet with no height", () => {
    assertEquals(shadeAt(-40, 300), 1);
    assertEquals(shadeAt(40, 0), 1);
    assertEquals(shadeAt(0, 0), 1);
});
