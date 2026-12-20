import { assertEquals } from "@std/assert";
import { backTakesHistory } from "./back.ts";

const click = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

Deno.test("a plain click goes back in the history when this origin has an entry behind", () => {
    assertEquals(backTakesHistory(click, 1), true);
    assertEquals(backTakesHistory(click, 0), false);
    assertEquals(backTakesHistory(click, undefined), false);
});

Deno.test("a click with another button or a modifier follows the link", () => {
    assertEquals(backTakesHistory({ ...click, button: 1 }, 1), false);
    assertEquals(backTakesHistory({ ...click, button: 2 }, 1), false);
    assertEquals(backTakesHistory({ ...click, altKey: true }, 1), false);
    assertEquals(backTakesHistory({ ...click, metaKey: true }, 1), false);
    assertEquals(backTakesHistory({ ...click, ctrlKey: true }, 1), false);
    assertEquals(backTakesHistory({ ...click, shiftKey: true }, 1), false);
});
