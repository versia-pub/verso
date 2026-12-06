import { assert, assertFalse } from "@std/assert";
import { can } from "./mod.ts";

Deno.test("a signed-in viewer may do what their account may", () => {
    const account = { permissions: ["read:note"] };

    assert(can("read:note", account, []));
    assertFalse(can("write:note", account, ["write:note"]));
});

Deno.test("a signed-out viewer may do what the instance lets anyone do", () => {
    assert(can("read:note", undefined, ["read:note"]));
    assertFalse(can("write:note", undefined, ["read:note"]));
});
