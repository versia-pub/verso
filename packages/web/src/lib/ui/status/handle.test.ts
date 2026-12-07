import { assertEquals } from "@std/assert";
import { handleOf, splitAcct } from "./handle.ts";

Deno.test("a local account gets the instance's domain and a remote one keeps its own", () => {
    assertEquals(handleOf("alice", "a.example"), "@alice@a.example");
    assertEquals(handleOf("bob@b.example", "a.example"), "@bob@b.example");
});

Deno.test("an acct is split into its username and its domain", () => {
    assertEquals(splitAcct("alice", "a.example"), { user: "alice", domain: "a.example" });
    assertEquals(splitAcct("bob@b.example", "a.example"), { user: "bob", domain: "b.example" });
});
