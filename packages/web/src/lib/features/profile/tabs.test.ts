import { assertEquals } from "@std/assert";
import { tabHref, tabOfRoute } from "./tabs.ts";

Deno.test("a tab's path is the account's, as the route has it, and a suffix", () => {
    assertEquals(tabHref("@alice", "posts"), "/@alice");
    assertEquals(tabHref("@alice", "replies"), "/@alice/with_replies");
    assertEquals(tabHref("@bob@b.example", "media"), "/@bob@b.example/media");
});

Deno.test("a route id says which tab it is", () => {
    assertEquals(tabOfRoute("/[acct=acct]/(profile)"), "posts");
    assertEquals(tabOfRoute("/[acct=acct]/(profile)/with_replies"), "replies");
    assertEquals(tabOfRoute("/[acct=acct]/(profile)/media"), "media");
    assertEquals(tabOfRoute(null), "posts");
});
