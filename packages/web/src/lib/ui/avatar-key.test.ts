import { assertEquals } from "@std/assert";
import { avatarKey } from "./avatar-key.ts";

Deno.test("an account's key drops the @ and the case, so a route parameter matches an acct", () => {
    assertEquals(avatarKey("@Alice"), "alice");
    assertEquals(avatarKey("bob@B.example"), "bob@b.example");
    assertEquals(avatarKey("@bob@b.example"), avatarKey("bob@b.example"));
});
