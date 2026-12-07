import { assertEquals, assertNotEquals } from "@std/assert";
import { pickSplash } from "./splash.ts";

Deno.test("a splash is picked by where the random number falls, the whole list in range", () => {
    const first = pickSplash(() => 0);
    const last = pickSplash(() => 0.999999);

    assertEquals(first, "What's on your mind?");
    assertEquals(last, "You've lost the game!");
    assertNotEquals(pickSplash(() => 0.5), first);
});
