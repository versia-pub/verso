import { assertEquals, assertThrows } from "@std/assert";
import { account as alice } from "../../../../client-api/testing.ts";
import { notification, notificationGroup, status } from "../api/testing.ts";
import { groupCursors, GROUPED_TYPES, groupKeyOf, joinGroup } from "./groups.ts";

const bob = { ...alice, id: "2" };
const carol = { ...alice, id: "3" };

Deno.test("a grouped type has its group key and any other type is on its own", () => {
    const sent = notification({ id: "20", type: "favourite", group_key: "fav-10" });
    const request = notification({ id: "21", type: "follow_request", group_key: "stored" });

    assertEquals(groupKeyOf(sent, GROUPED_TYPES), "fav-10");
    assertEquals(groupKeyOf(request, GROUPED_TYPES), "ungrouped-21");
    assertEquals(groupKeyOf(sent, []), "ungrouped-20");
});

Deno.test("a notification of a new group makes a group of one", () => {
    const sent = notification({ id: "20", type: "reblog", group_key: "boost-10" });

    assertEquals(joinGroup(undefined, sent, "boost-10"), {
        group_key: "boost-10",
        notifications_count: 1,
        type: "reblog",
        most_recent_notification_id: "20",
        page_min_id: "20",
        page_max_id: "20",
        latest_page_notification_at: sent.created_at,
        sample_account_ids: ["1"],
    });
});

Deno.test("a new group has the status and report of its notification", () => {
    const sent = notification({ type: "mention", status: status({ id: "11" }) });
    const group = joinGroup(undefined, sent, "ungrouped-20");

    assertEquals(group?.status_id, "11");
    assertEquals("report" in (group ?? {}), false);
    assertEquals("emojis" in (group ?? {}), false);
});

Deno.test("a notification joining a group counts, moves its account first and keeps others", () => {
    const group = notificationGroup({
        group_key: "fav-10",
        notifications_count: 2,
        most_recent_notification_id: "20",
        page_min_id: "15",
        page_max_id: "20",
        sample_account_ids: ["2", "1"],
    });
    const sent = notification({ id: "21", group_key: "fav-10", account: carol });

    const joined = joinGroup(group, sent, "fav-10");

    assertEquals(joined?.notifications_count, 3);
    assertEquals(joined?.most_recent_notification_id, "21");
    assertEquals(joined?.page_max_id, "21");
    assertEquals(joined?.page_min_id, "15");
    assertEquals(joined?.latest_page_notification_at, sent.created_at);
    assertEquals(joined?.sample_account_ids, ["3", "2", "1"]);
});

Deno.test("an account that is in the sample already is moved, not repeated", () => {
    const group = notificationGroup({
        notifications_count: 3,
        sample_account_ids: ["1", "2", "3"],
    });

    const joined = joinGroup(group, notification({ id: "21", account: carol }), group.group_key);

    assertEquals(joined?.sample_account_ids, ["3", "1", "2"]);
});

Deno.test("the sample grows up to eight accounts and then drops the oldest", () => {
    const ids = ["1", "2", "3", "4", "5", "6", "7", "8"];
    const full = notificationGroup({ notifications_count: 20, sample_account_ids: ids });
    const small = notificationGroup({ notifications_count: 1, sample_account_ids: ["1"] });

    const joinedFull = joinGroup(full, notification({ id: "21", account: bob }), full.group_key);
    const joinedSmall = joinGroup(small, notification({ id: "21", account: bob }), small.group_key);

    assertEquals(joinedFull?.sample_account_ids, ["2", "1", "3", "4", "5", "6", "7", "8"]);
    assertEquals(joinedSmall?.sample_account_ids, ["2", "1"]);
});

Deno.test("a notification that is not newer than the group's newest changes nothing", () => {
    const group = notificationGroup({ most_recent_notification_id: "20" });

    assertEquals(joinGroup(group, notification({ id: "20" }), group.group_key), undefined);
    assertEquals(joinGroup(group, notification({ id: "19" }), group.group_key), undefined);
});

Deno.test("a reaction puts its emoji first, once, with a url for a custom one only", () => {
    const group = notificationGroup({
        type: "reaction",
        emojis: [{ emoji: ":blob:", emoji_url: "https://e.example/blob.png" }, {
            emoji: "🎉",
            emoji_url: null,
        }],
    });
    const react = (id: string, emoji: string, emoji_url?: string | null) =>
        notification({
            id,
            type: "reaction",
            emoji,
            ...(emoji_url === undefined ? {} : { emoji_url }),
        });

    const unicode = joinGroup(group, react("21", "🎉"), group.group_key);
    const custom = joinGroup(
        unicode,
        react("22", ":cat:", "https://e.example/cat.png"),
        group.group_key,
    );
    const again = joinGroup(
        custom,
        react("23", ":blob:", "https://e.example/blob.png"),
        group.group_key,
    );

    assertEquals(unicode?.emojis?.map(({ emoji }) => emoji), ["🎉", ":blob:"]);
    assertEquals(custom?.emojis?.[0], { emoji: ":cat:", emoji_url: "https://e.example/cat.png" });
    assertEquals(again?.emojis?.map(({ emoji }) => emoji), [":blob:", ":cat:", "🎉"]);
});

Deno.test("the same custom emoji twice is listed once", () => {
    const react = (id: string) =>
        notification({
            id,
            type: "reaction",
            emoji: ":cat:",
            emoji_url: "https://e.example/cat.png",
        });

    const once = joinGroup(undefined, react("20"), "r");
    const twice = joinGroup(once, react("21"), "r");

    assertEquals(twice?.emojis, [{ emoji: ":cat:", emoji_url: "https://e.example/cat.png" }]);
    assertEquals(twice?.notifications_count, 2);
});

Deno.test("a new reaction group has its emoji", () => {
    const sent = notification({ type: "reaction", emoji: "🎉", emoji_url: null });

    assertEquals(joinGroup(undefined, sent, "r")?.emojis, [{ emoji: "🎉", emoji_url: null }]);
});

Deno.test("cursors are the page ids of a group, or else its newest notification", () => {
    const groups = new Map([
        ["a", notificationGroup({ group_key: "a", page_min_id: "5", page_max_id: "9" })],
        ["b", notificationGroup({ group_key: "b", most_recent_notification_id: "7" })],
    ]);
    const cursors = groupCursors((key) => groups.get(key));

    assertEquals([cursors.older("a"), cursors.newer("a")], ["5", "9"]);
    assertEquals([cursors.older("b"), cursors.newer("b")], ["7", "7"]);
    assertThrows(() => cursors.older("c"), Error, "c");
});

Deno.test("a ninth account joining a group of eight keeps eight and drops the oldest", () => {
    const ids = ["1", "2", "3", "4", "5", "6", "7", "8"];
    const group = notificationGroup({ notifications_count: 8, sample_account_ids: ids });

    const joined = joinGroup(
        group,
        notification({ id: "21", account: { ...alice, id: "9" } }),
        "k",
    );

    assertEquals(joined?.notifications_count, 9);
    assertEquals(joined?.sample_account_ids, ["9", "1", "2", "3", "4", "5", "6", "7"]);
});
