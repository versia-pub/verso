import { assertEquals } from "@std/assert";
import { messageOf } from "./errors.ts";

Deno.test("messageOf takes an error's message", () => {
    assertEquals(messageOf(new TypeError("offline")), "offline");
});

Deno.test("messageOf turns anything else into a string", () => {
    assertEquals(messageOf("aborted"), "aborted");
    assertEquals(messageOf(404), "404");
    assertEquals(messageOf(undefined), "undefined");
    assertEquals(messageOf({ message: "offline" }), "[object Object]");
});
