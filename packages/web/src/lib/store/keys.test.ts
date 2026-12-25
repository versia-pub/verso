import { assertEquals } from "@std/assert";
import { accountKey, groupKey, statusIdOf, statusKey } from "./keys.ts";

Deno.test("only a status key has a status id", () => {
    const keys = [statusKey("1"), accountKey("1"), "statuses:1", groupKey("status:1")];

    assertEquals(keys.map(statusIdOf), ["1", undefined, undefined, undefined]);
});
