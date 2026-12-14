import { assertEquals } from "@std/assert";
import { accountKey, feedKey, groupKey, relationshipKey, statusIdOf, statusKey } from "./keys.ts";

Deno.test("each builder gives the key the store listens to", () => {
    const keys = [
        statusKey("1"),
        accountKey("2"),
        groupKey("3"),
        feedKey("home"),
        relationshipKey("4"),
    ];

    assertEquals(keys, ["status:1", "account:2", "group:3", "feed:home", "relationship:4"]);
});

Deno.test("statusIdOf gives the id of a status key", () => {
    const id = statusIdOf(statusKey("1"));

    assertEquals(id, "1");
});

Deno.test("statusIdOf gives undefined for an account key", () => {
    const id = statusIdOf(accountKey("1"));

    assertEquals(id, undefined);
});

Deno.test("statusIdOf gives undefined for a key that only starts like a status key", () => {
    const id = statusIdOf("statuses:1");

    assertEquals(id, undefined);
});

Deno.test("statusIdOf gives undefined for a key that has a status key inside it", () => {
    const id = statusIdOf(groupKey("status:1"));

    assertEquals(id, undefined);
});
