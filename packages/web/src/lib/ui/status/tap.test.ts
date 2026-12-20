import { assertEquals } from "@std/assert";
import { tapOpens, tapTarget } from "./tap.ts";

const plain = { button: 0, insideInteractive: false, hasSelection: false };
const mods = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

Deno.test("tapOpens opens on a plain primary click", () => {
    assertEquals(tapOpens(plain), true);
});

Deno.test("tapOpens ignores other buttons, interactive targets and selections", () => {
    assertEquals(tapOpens({ ...plain, button: 1 }), false);
    assertEquals(tapOpens({ ...plain, insideInteractive: true }), false);
    assertEquals(tapOpens({ ...plain, hasSelection: true }), false);
});

Deno.test("tapTarget picks the tab by modifier", () => {
    assertEquals(tapTarget(mods), "here");
    assertEquals(tapTarget({ ...mods, ctrlKey: true }), "tab");
    assertEquals(tapTarget({ ...mods, metaKey: true }), "tab");
    assertEquals(tapTarget({ ...mods, shiftKey: true }), "none");
    assertEquals(tapTarget({ ...mods, altKey: true }), "none");
});
