import { assertEquals } from "@std/assert";
import { optionHint } from "./poll-hint.ts";

Deno.test("an option shows no hint until it passes 80% of the limit", () => {
    assertEquals(optionHint("a".repeat(40), 50), undefined);
    assertEquals(optionHint("a".repeat(41), 50), { label: "9 left", over: false });
});

Deno.test("an option past the limit says how far over it is", () => {
    assertEquals(optionHint("a".repeat(50), 50), { label: "0 left", over: false });
    assertEquals(optionHint("a".repeat(53), 50), { label: "3 over", over: true });
});
