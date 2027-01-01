import { assertEquals } from "@std/assert";
import { notificationGroup } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { personOf } from "../../ui/person.ts";
import {
    accountCount,
    expandLabel,
    hiddenCount,
    isUnread,
    laterMarker,
    mergePeople,
    newCount,
    newestShownId,
    newNotificationsLabel,
    othersLabel,
    peopleLeft,
    stackOf,
} from "./row.ts";

Deno.test("the stack shows at most three accounts", () => {
    assertEquals(stackOf([]), []);
    assertEquals(stackOf(["a"]), ["a"]);
    assertEquals(stackOf(["a", "b", "c"]), ["a", "b", "c"]);
    assertEquals(stackOf(["a", "b", "c", "d"]), ["a", "b", "c"]);
});

Deno.test("the hidden count is what the shown faces leave out, never negative", () => {
    assertEquals(hiddenCount(0, 0), 0);
    assertEquals(hiddenCount(4, 4), 0);
    assertEquals(hiddenCount(49, 4), 45);
    assertEquals(hiddenCount(1, 3), 0);
    assertEquals(hiddenCount(5, 0), 5);
});

Deno.test("the account count is the sample's, or the notifications' once the sample is full", () => {
    const counted = (notifications_count: number, sampled: number): number =>
        accountCount(
            notificationGroup({
                notifications_count,
                sample_account_ids: Array.from({ length: sampled }, (_, id) => String(id)),
            }),
        );

    assertEquals(counted(2, 1), 1);
    assertEquals(counted(14, 8), 14);
    assertEquals(counted(3, 8), 8);
});

Deno.test("labels count the accounts and the others", () => {
    assertEquals(expandLabel(14), "Show all 14 accounts");
    assertEquals(othersLabel(1), "1 other");
    assertEquals(othersLabel(2), "2 others");
    assertEquals(othersLabel(12), "12 others");
    assertEquals(newNotificationsLabel(1), "1 new notification");
    assertEquals(newNotificationsLabel(3), "3 new notifications");
});

Deno.test("the people left are those of the count, then those listed once all are", () => {
    assertEquals(peopleLeft(14, 8, 4, false), 10);
    assertEquals(peopleLeft(3, 3, 3, false), 0);
    assertEquals(peopleLeft(14, 12, 4, true), 8);
    assertEquals(peopleLeft(14, 12, 12, true), 0);
    // Someone who joined the group since is listed, but not in an older count.
    assertEquals(peopleLeft(5, 6, 4, false), 2);
});

Deno.test("merging people keeps the first of each account, in order", () => {
    const a = personOf("a", { ...account, id: "a" });
    const b = personOf("b", { ...account, id: "b" });
    const c = personOf("c", { ...account, id: "c" });

    assertEquals(mergePeople([a, b], [b, c, a]).map(({ id }) => id), ["a", "b", "c"]);
    assertEquals(mergePeople([], []), []);
});

Deno.test("the newest shown id is the most recent id of the first group", () => {
    const groups = new Map([["a", { most_recent_notification_id: "9" }]]);

    assertEquals(newestShownId(["a", "b"], (key) => groups.get(key)), "9");
    assertEquals(newestShownId(["a"], (key) => groups.get(key)), "9");
});

Deno.test("there is no newest shown id for an empty list or a group the store lacks", () => {
    assertEquals(newestShownId([], () => ({ most_recent_notification_id: "9" })), undefined);
    assertEquals(newestShownId(["a"], () => undefined), undefined);
    assertEquals(
        newestShownId(
            ["a", "b"],
            (key) => key === "b" ? { most_recent_notification_id: "9" } : undefined,
        ),
        undefined,
    );
});

const idGroups = new Map(
    ["9", "7", "5"].map((id) => [id, { most_recent_notification_id: id }]),
);
const countNew = (keys: readonly string[], marker?: { readonly id: string | undefined }) =>
    newCount(keys, (key) => idGroups.get(key), marker);

Deno.test("the new rows are those after the marker: none, some or all", () => {
    const keys = ["9", "7", "5"];

    assertEquals(countNew(keys, { id: "9" }), 0);
    assertEquals(countNew(keys, { id: "7" }), 1);
    assertEquals(countNew(keys, { id: "4" }), 3);
    assertEquals(countNew(keys, { id: undefined }), 3);
    assertEquals(countNew([], { id: "4" }), 0);
});

Deno.test("no row is new while the marker isn't known", () => {
    assertEquals(countNew(["9", "7"], undefined), 0);
});

Deno.test("a read group that moves up behind the pill doesn't make those above it new", () => {
    const moved = new Map([...idGroups, ["5", { most_recent_notification_id: "10" }]]);

    assertEquals(newCount(["9", "7", "5"], (key) => moved.get(key), { id: "9" }), 0);
});

Deno.test("what was marked as read counts only past the marker shown", () => {
    assertEquals(laterMarker({ id: "5" }, "7"), { id: "7" });
    assertEquals(laterMarker({ id: undefined }, "7"), { id: "7" });
    assertEquals(laterMarker({ id: "9" }, "7"), { id: "9" });
    assertEquals(laterMarker(undefined, "7"), undefined);
});

Deno.test("isUnread compares the newest notification of a group with the marker", () => {
    const group = notificationGroup({ most_recent_notification_id: "5" });

    assertEquals(isUnread(group, undefined), true);
    assertEquals(isUnread(group, "4"), true);
    assertEquals(isUnread(group, "5"), false);
    assertEquals(isUnread(group, "6"), false);
});
