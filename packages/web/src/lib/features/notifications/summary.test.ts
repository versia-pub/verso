import { assertEquals } from "@std/assert";
import { notificationGroup, status } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { summary } from "./summary.ts";

const VIEWER = "1";
const OTHER = { ...account, id: "2" };

Deno.test("a type with no account to name has no actor", () => {
    const group = notificationGroup({
        type: "severed_relationships",
        sample_account_ids: ["a", "b"],
    });

    assertEquals(summary(group, undefined, VIEWER).actor, undefined);
});

Deno.test("a mention is a reply when the status replies to the viewer", () => {
    const group = notificationGroup({ type: "mention", sample_account_ids: ["a"] });
    const reply = status({ in_reply_to_account_id: VIEWER });
    const elsewhere = status({ in_reply_to_account_id: "7" });
    const root = status({ in_reply_to_account_id: null });

    assertEquals(summary(group, reply, VIEWER).action, "replied");
    assertEquals(summary(group, reply, VIEWER).icon, "reply");
    assertEquals(summary(group, elsewhere, VIEWER).action, "mentioned you");
    assertEquals(summary(group, elsewhere, VIEWER).icon, "at-sign");
    assertEquals(summary(group, root, VIEWER).action, "mentioned you");
    assertEquals(summary(group, undefined, VIEWER).action, "mentioned you");
});

Deno.test("a poll is the viewer's own when their status has it", () => {
    const group = notificationGroup({ type: "poll", sample_account_ids: ["a"] });

    assertEquals(summary(group, status({ account }), VIEWER).action, "Your poll has ended");
    assertEquals(
        summary(group, status({ account: OTHER }), VIEWER).action,
        "A poll you voted in has ended",
    );
    assertEquals(summary(group, undefined, VIEWER).action, "A poll you voted in has ended");
});

Deno.test("a group names its newest account alone", () => {
    const group = notificationGroup({ sample_account_ids: ["a", "b", "c"] });
    const empty = notificationGroup({ sample_account_ids: [] });

    assertEquals(summary(group, undefined, VIEWER).actor, "a");
    assertEquals(summary(empty, undefined, VIEWER).actor, undefined);
});
