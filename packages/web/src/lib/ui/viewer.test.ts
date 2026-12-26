import { assertEquals } from "@std/assert";
import { credentialAccount } from "../api/testing.ts";
import { viewerOf } from "./viewer.ts";

Deno.test("the viewer goes by their stored handle until their account has loaded", () => {
    const current = { id: "1", acct: "alice", token: "t" };
    const account = credentialAccount({ display_name: "Alice" });

    assertEquals(viewerOf({ account: undefined, current: undefined }), undefined);
    assertEquals(viewerOf({ account: undefined, current }), { name: "alice" });
    assertEquals(viewerOf({ account, current }), { name: "Alice", src: account.avatar_static });
});
