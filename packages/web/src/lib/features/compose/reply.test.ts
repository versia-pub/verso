import { assertEquals } from "@std/assert";
import type { Status } from "../../api/mod.ts";
import { account } from "../../../../../client-api/testing.ts";
import { status } from "../../api/testing.ts";
import { replyPrefill } from "./reply.ts";

const mention = (id: string, acct: string): Status["mentions"][number] => ({
    id,
    username: acct.split("@")[0],
    acct,
    url: `https://social.example/@${acct}`,
});

const target = (fields: Partial<Status> = {}): Status =>
    status({ account: { ...account, id: "2", acct: "alice" }, ...fields });

Deno.test("with no target the draft is empty and has the preferred visibility", () => {
    assertEquals(replyPrefill(undefined, "1", "unlisted"), { text: "", visibility: "unlisted" });
});

Deno.test("a reply mentions the author, then the others, without the viewer or repeats", () => {
    const post = target({
        mentions: [mention("1", "me"), mention("3", "bob@remote.example"), mention("2", "alice")],
    });

    assertEquals(replyPrefill(post, "1", "public").text, "@alice @bob@remote.example ");
});

Deno.test("a reply to the viewer's own post mentions only the others", () => {
    const post = target({
        account: { ...account, id: "1", acct: "me" },
        mentions: [mention("3", "bob")],
    });

    assertEquals(replyPrefill(post, "1", "public").text, "@bob ");
    assertEquals(replyPrefill(target({ account: post.account }), "1", "public").text, "");
});

Deno.test("a reply is as private as the more private of the post and the preference", () => {
    assertEquals(
        replyPrefill(target({ visibility: "public" }), "1", "private").visibility,
        "private",
    );
    assertEquals(
        replyPrefill(target({ visibility: "direct" }), "1", "public").visibility,
        "direct",
    );
    assertEquals(
        replyPrefill(target({ visibility: "unlisted" }), "1", "public").visibility,
        "unlisted",
    );
    assertEquals(
        replyPrefill(target({ visibility: "private" }), "1", "private").visibility,
        "private",
    );
});
