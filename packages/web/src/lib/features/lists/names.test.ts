import { assertEquals } from "@std/assert";
import type { List } from "../../api/mod.ts";
import { backLabel, isTimeline, listHref, timelineName } from "./names.ts";

const lists = {
    find: (id: string): List | undefined =>
        id === "7"
            ? { id, title: "<b>Kitchen</b>", replies_policy: "list", exclusive: false }
            : undefined,
};

Deno.test("a list's page is named by the list's title, and the timelines by their labels", () => {
    assertEquals(timelineName(listHref("7"), lists), "<b>Kitchen</b>");
    assertEquals(timelineName("/explore/local", lists), "Local");
    assertEquals(timelineName("/", undefined), "Home");
});

Deno.test("a list that isn't known, or any other page, has no name", () => {
    assertEquals(timelineName(listHref("8"), lists), undefined);
    assertEquals(timelineName(listHref("7"), undefined), undefined);
    assertEquals(timelineName("/lists", lists), undefined);
    assertEquals(timelineName("/lists/7/edit", lists), undefined);
});

Deno.test("a list's page is a timeline even before its list is known, and the index isn't", () => {
    assertEquals(isTimeline("/lists/8"), true);
    assertEquals(isTimeline("/explore/federated"), true);
    assertEquals(isTimeline("/lists"), false);
    assertEquals(isTimeline("/explore/search"), false);
});

Deno.test("the way back names the timeline, or says only Back without a name", () => {
    assertEquals(backLabel(listHref("7"), lists), "Back to <b>Kitchen</b>");
    assertEquals(backLabel("/explore/local", lists), "Back to Local");
    assertEquals(backLabel(listHref("8"), lists), "Back");
});
