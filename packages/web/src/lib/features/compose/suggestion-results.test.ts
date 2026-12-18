import { assertEquals } from "@std/assert";
import { account } from "../../../../../client-api/testing.ts";
import { type Found, keyOf, suggestionsFor } from "./suggestion-results.ts";
import type { Suggestion } from "./suggestions.ts";

Deno.test("a suggestion's key is its account id, hashtag name or emoji shortcode", () => {
    assertEquals(
        keyOf({ kind: "account", account: { ...account, id: "7" }, text: "@a" }),
        "account:7",
    );
    assertEquals(keyOf({ kind: "hashtag", name: "alice", text: "#alice" }), "hashtag:alice");
    assertEquals(
        keyOf({ kind: "emoji", shortcode: "smile", label: "smile", text: ":smile:" }),
        "emoji::smile:",
    );
});

const items: Suggestion[] = [{ kind: "hashtag", name: "alice", text: "#alice" }];
const found: Found = { kind: "mention", query: "al", from: 3, items };

Deno.test("suggestions are shown only for the match they were found for", () => {
    assertEquals(suggestionsFor(found, { kind: "mention", query: "al", from: 3 }), items);
    assertEquals(suggestionsFor(found, { kind: "mention", query: "alb", from: 3 }), []);
    assertEquals(suggestionsFor(found, { kind: "hashtag", query: "al", from: 3 }), []);
    assertEquals(suggestionsFor(found, { kind: "mention", query: "al", from: 9 }), []);
    assertEquals(suggestionsFor(found, undefined), []);
    assertEquals(suggestionsFor(undefined, { kind: "mention", query: "al", from: 3 }), []);
});
