import { assertEquals } from "@std/assert";
import type { NotificationType } from "../../api/mod.ts";
import { notificationGroup, status } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { summary, summaryText } from "./summary.ts";

const VIEWER = "1";
const OTHER = { ...account, id: "2" };

const names: Record<string, string> = {
    a: "Sana",
    b: "Theo",
    c: "Doe, Jane",
    d: "Rin 🧑‍🚀 \u{1F1EF}\u{1F1F5}",
};
const nameOf = (id: string): string => names[id] ?? id;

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

const text = (count: number, ids: string[], type: NotificationType = "favourite"): string =>
    summaryText(
        summary(
            notificationGroup({ type, notifications_count: count, sample_account_ids: ids }),
            undefined,
            VIEWER,
        ),
        nameOf,
    );

Deno.test("summaryText names one account", () => {
    assertEquals(text(1, ["a"]), "Sana liked your post");
});

Deno.test("summaryText names two accounts with and", () => {
    assertEquals(text(2, ["a", "b"]), "Sana and Theo liked your post");
});

Deno.test("summaryText says 1 other, and others for more", () => {
    assertEquals(text(3, ["a", "b"]), "Sana, Theo and 1 other liked your post");
    assertEquals(text(14, ["a", "b"], "reaction"), "Sana, Theo and 12 others reacted to your post");
    assertEquals(text(1_000_000, ["a", "b"]), "Sana, Theo and 999998 others liked your post");
});

Deno.test("summaryText with one account and others", () => {
    assertEquals(text(4, ["a"], "follow"), "Sana and 3 others followed you");
    assertEquals(text(2, ["a"], "follow"), "Sana and 1 other followed you");
});

Deno.test("summaryText keeps names with a comma or multi-code-unit text as they are", () => {
    assertEquals(text(2, ["c", "d"]), "Doe, Jane and Rin 🧑‍🚀 \u{1F1EF}\u{1F1F5} liked your post");
    assertEquals(
        text(3, ["c", "d"]),
        "Doe, Jane, Rin 🧑‍🚀 \u{1F1EF}\u{1F1F5} and 1 other liked your post",
    );
});

Deno.test("summaryText gives the sentence of a group with no actors as it is", () => {
    assertEquals(text(1, ["a"], "severed_relationships"), "You lost some follows or followers");
});
