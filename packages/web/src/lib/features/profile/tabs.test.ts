import { assertEquals } from "@std/assert";
import { sideHref, sideOfRoute, tabHref, tabOfRoute } from "./tabs.ts";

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

Deno.test("a follow list's path is the account's, as the route has it, and its side", () => {
    assertEquals(sideHref("@alice", "followers"), "/@alice/followers");
    assertEquals(sideHref("@bob@b.example", "following"), "/@bob@b.example/following");
});

Deno.test("a route id says which follow list it is, and the tabs aren't", () => {
    assertEquals(sideOfRoute("/[acct=acct]/(profile)/followers"), "followers");
    assertEquals(sideOfRoute("/[acct=acct]/(profile)/following"), "following");
    assertEquals(sideOfRoute("/[acct=acct]/(profile)"), undefined);
    assertEquals(sideOfRoute("/[acct=acct]/(profile)/media"), undefined);
    assertEquals(sideOfRoute(null), undefined);
    assertEquals(sideOfRoute("/[acct=acct]/followers/x"), undefined);
    assertEquals(tabOfRoute("/[acct=acct]/(profile)/followers"), "posts");
});
