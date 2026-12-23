import { assertEquals } from "@std/assert";
import { status } from "../api/testing.ts";
import { parentIdsOf } from "./parents.ts";

const reply = (id: string, parent: string) => status({ id, in_reply_to_id: parent });

Deno.test("a reply gives its parent, and a plain post none", () => {
    const ids = parentIdsOf([reply("2", "1"), status({ id: "3" })]);

    assertEquals(ids, ["1"]);
});

Deno.test("a boost of a reply gives the parent of what is boosted", () => {
    const ids = parentIdsOf([status({ id: "3", reblog: reply("2", "1") })]);

    assertEquals(ids, ["1"]);
});

Deno.test("two replies to one post give it once", () => {
    const ids = parentIdsOf([reply("2", "1"), reply("3", "1")]);

    assertEquals(ids, ["1"]);
});

Deno.test("a parent on the same page is given too", () => {
    const ids = parentIdsOf([reply("2", "1"), status({ id: "1" })]);

    assertEquals(ids, ["1"]);
});
