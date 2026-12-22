import { assertEquals } from "@std/assert";
import { ApiError } from "./api/mod.ts";
import { isUnreached, messageOf } from "./errors.ts";

Deno.test("messageOf takes an error's message", () => {
    assertEquals(messageOf(new TypeError("offline")), "offline");
});

Deno.test("messageOf turns anything else into a string", () => {
    assertEquals(messageOf("aborted"), "aborted");
    assertEquals(messageOf(404), "404");
    assertEquals(messageOf(undefined), "undefined");
    assertEquals(messageOf({ message: "offline" }), "[object Object]");
});

for (
    const [status, unreached] of [[403, false], [429, false], [499, false], [500, true], [
        503,
        true,
    ]] as const
) {
    Deno.test(`a ${status} ${unreached ? "is" : "isn't"} a failure to reach the server`, () => {
        const error = new ApiError(status, "no", undefined, undefined, undefined, undefined);

        assertEquals(isUnreached(error), unreached);
    });
}

Deno.test("a request with no answer is a failure to reach the server", () => {
    assertEquals(isUnreached(new TypeError("Failed to fetch")), true);
});
