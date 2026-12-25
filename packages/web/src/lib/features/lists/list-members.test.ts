import { assertEquals } from "@std/assert";
import type { Account } from "../../api/mod.ts";
import { answeringMembers as answering, people, person } from "./testing.ts";

const ids = (accounts: readonly Account[] | undefined) => accounts?.map(({ id }) => id);

Deno.test("knows no members until they load, then has them in the server's order", async () => {
    const { lists, asked } = answering([person("2"), person("1")]);
    const members = lists.members("7");
    assertEquals(members.accounts, undefined);

    await members.task.run();

    assertEquals([ids(members.accounts), members.more], [["2", "1"], false]);
    assertEquals(asked, [["7", { limit: 41 }]]);
    assertEquals(lists.members("7"), members);
});

Deno.test("tells a list of 40 from one with more than that", async () => {
    const { lists } = answering([], people(40), people(41));
    const counts: unknown[] = [];

    for (const id of ["none", "forty", "more"]) {
        const members = lists.members(id);
        await members.task.run();
        counts.push([members.accounts?.length, members.more]);
    }

    assertEquals(counts, [[0, false], [40, false], [40, true]]);
});

Deno.test("shows a member as the store has them now", async () => {
    const { lists, store } = answering([person("1")]);
    await lists.members("7").task.run();

    store.store.addAccount({ ...person("1"), display_name: "Renamed" });

    assertEquals(lists.members("7").accounts?.[0]?.display_name, "Renamed");
});

Deno.test("keeps the members when loading again fails, and tries again the next time", async () => {
    const { lists } = answering([person("1")], new Error("gone"), [person("2")]);
    const members = lists.members("7");
    await members.task.run();

    await members.task.run();
    assertEquals([members.task.status, ids(members.accounts)], ["failed", ["1"]]);

    await members.task.run();
    assertEquals([members.task.status, ids(members.accounts)], ["ready", ["2"]]);
});
