import { assertEquals } from "@std/assert";
import type { NotificationType } from "../../api/mod.ts";
import { notificationGroup, status } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { summary } from "./summary.ts";

const VIEWER = "1";
const OTHER = { ...account, id: "2" };

const actorTypes: readonly [NotificationType, string][] = [
    ["favourite", "liked your post"],
    ["reblog", "boosted your post"],
    ["reaction", "reacted to your post"],
    ["follow", "followed you"],
    ["follow_request", "asked to follow you"],
    ["mention", "mentioned you"],
    ["quote", "quoted your post"],
    ["status", "posted"],
    ["update", "edited a post"],
    ["quoted_update", "edited a post you quoted"],
    ["admin.sign_up", "signed up"],
    ["admin.report", "filed a report"],
];

for (const [type, action] of actorTypes) {
    Deno.test(`a ${type} group names its account and says ${action}`, () => {
        const group = notificationGroup({ type, sample_account_ids: ["a"] });

        assertEquals(summary(group, undefined, VIEWER), { actors: ["a"], others: 0, action });
    });
}

const sentences: readonly [NotificationType, string][] = [
    ["poll", "A poll you voted in has ended"],
    ["severed_relationships", "You lost some follows or followers"],
    ["moderation_warning", "A moderator took action on your account"],
];

for (const [type, action] of sentences) {
    Deno.test(`a ${type} group has no actors and says ${action}`, () => {
        const group = notificationGroup({
            type,
            notifications_count: 4,
            sample_account_ids: ["a", "b"],
        });

        assertEquals(summary(group, undefined, VIEWER), { actors: [], others: 0, action });
    });
}

Deno.test("a mention is a reply when the status replies to the viewer", () => {
    const group = notificationGroup({ type: "mention", sample_account_ids: ["a"] });
    const reply = status({ in_reply_to_account_id: VIEWER });
    const elsewhere = status({ in_reply_to_account_id: "7" });
    const root = status({ in_reply_to_account_id: null });

    assertEquals(summary(group, reply, VIEWER).action, "replied");
    assertEquals(summary(group, elsewhere, VIEWER).action, "mentioned you");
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

Deno.test("a group names at most two accounts and counts the rest as others", () => {
    const group = notificationGroup({
        notifications_count: 12,
        sample_account_ids: ["a", "b", "c", "d"],
    });

    assertEquals(summary(group, undefined, VIEWER), {
        actors: ["a", "b"],
        others: 10,
        action: "liked your post",
    });
});

Deno.test("a group with fewer sample accounts than its count has others", () => {
    const group = notificationGroup({ notifications_count: 4, sample_account_ids: ["a"] });

    assertEquals(summary(group, undefined, VIEWER).others, 3);
});

Deno.test("others is never negative", () => {
    const group = notificationGroup({ notifications_count: 1, sample_account_ids: ["a", "b"] });
    const none = notificationGroup({ notifications_count: 0, sample_account_ids: ["a"] });

    assertEquals(summary(group, undefined, VIEWER).others, 0);
    assertEquals(summary(none, undefined, VIEWER).others, 0);
});
