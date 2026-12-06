/**
 * The `admin.report` notifications moderators get when a local user files a report.
 * @module
 */
import { assert, assertEquals } from "@std/assert";
import { createLocalAccount, createRole, giveRole } from "../accounts/testing.ts";
import { tokenFor } from "../auth/testing.ts";
import { follow } from "../graph/follows.ts";
import { insertReport } from "../reports/report_queries.ts";
import { fileReport, resolve } from "../reports/reports.ts";
import { createInstance } from "../instances/testing.ts";
import { createTestApp } from "../testing/app.ts";
import { createTestContext } from "../testing/context.ts";
import { groupedNotificationRoutes } from "./grouped_routes.ts";
import { defaultPolicy, savePolicy } from "./policy_queries.ts";
import { notificationRoutes } from "./routes.ts";
import { notificationsOf } from "./testing.ts";

type Shown = {
    id: string;
    type: string;
    group_key: string;
    account: { id: string };
    fallback?: { title: string; summary: string; description: string | null };
    report?: { id: string; comment: string; target_account: { id: string } };
    status?: unknown;
};

type Group = {
    group_key: string;
    type: string;
    status_id?: string;
    fallback?: Shown["fallback"];
    report?: Shown["report"];
};

/**
 * alice, bob and carol, who file reports of dave and erin; mod and mod2, who may read reports,
 * helper, who may not, and gone, a suspended moderator. carol is a moderator too.
 */
const open = async () => {
    const test = await createTestContext();
    const app = createTestApp(
        test.ctx,
        [...notificationRoutes, ...groupedNotificationRoutes],
        { checkResponses: true },
    );
    const ids = ["alice", "bob", "carol", "dave", "erin", "mod", "mod2", "helper", "gone"];
    for (const id of ids) await createLocalAccount(test.ctx, id);

    await createRole(test.ctx, "Moderator", ["reports"]);
    await createRole(test.ctx, "Helper", ["feeds"]);
    for (const id of ["carol", "mod", "mod2", "gone"]) await giveRole(test.ctx, id, "Moderator");
    await giveRole(test.ctx, "helper", "Helper");
    await test.ctx.db.updateTable("accounts").set({ suspended_at: test.ctx.clock.now() })
        .where("id", "=", "gone").execute();

    /** Has `by` report `target`, a second after the last report, and returns the report's id. */
    const report = async (by: string, target: string) => {
        test.clock.advance(1000);
        const row = await fileReport(test.ctx, by, {
            targetId: target,
            noteIds: [],
            comment: `About ${target}`,
            ruleIds: [],
            forward: false,
        }, new Set());
        assert(row);

        return row.id;
    };

    const request = async (path: string, as = "mod") => {
        const response = await app.request(path, {
            headers: { authorization: `Bearer ${await tokenFor(test.ctx, as)}` },
        });
        assertEquals(response.status, 200);

        return await response.json();
    };

    return { ...test, report, request };
};

const supports = (types: string[]) => types.map((type) => `supported_types[]=${type}`).join("&");

Deno.test("moderators who may read reports are notified of a report, but not the reporter, or others", async () => {
    await using test = await open();

    const first = await test.report("alice", "dave");
    // carol is a moderator herself.
    await test.report("carol", "erin");

    for (const id of ["mod", "mod2"]) {
        assertEquals(await notificationsOf(test.ctx, id), [
            "admin.report carol",
            "admin.report alice",
        ]);
    }
    for (const id of ["alice", "bob", "carol", "dave", "helper", "gone"]) {
        assertEquals(
            await notificationsOf(test.ctx, id),
            id === "carol" ? ["admin.report alice"] : [],
        );
    }

    const [, notification]: Shown[] = await test.request("/api/v1/notifications");
    assertEquals(notification.account.id, "alice");
    assertEquals(notification.group_key, `ungrouped-${notification.id}`);
    assertEquals(notification.status, undefined);
    assertEquals(
        [
            notification.report?.id,
            notification.report?.comment,
            notification.report?.target_account.id,
        ],
        [first, "About dave", "dave"],
    );
});

Deno.test("a report is only notified of while no other report of the account is unresolved", async () => {
    await using test = await open();

    const first = await test.report("alice", "dave");
    const second = await test.report("bob", "dave");
    // Another account's reports don't count.
    await test.report("bob", "erin");
    assertEquals(await notificationsOf(test.ctx, "mod"), [
        "admin.report bob",
        "admin.report alice",
    ]);

    // The second is still unresolved.
    await resolve(test.ctx, first);
    const third = await test.report("alice", "dave");
    assertEquals((await notificationsOf(test.ctx, "mod")).length, 2);

    await resolve(test.ctx, second);
    await resolve(test.ctx, third);
    await test.report("carol", "dave");
    assertEquals(await notificationsOf(test.ctx, "mod"), [
        "admin.report carol",
        "admin.report bob",
        "admin.report alice",
    ]);
});

Deno.test("an unresolved report from another instance doesn't keep a local one quiet", async () => {
    await using test = await open();
    await insertReport(test.ctx, {
        id: test.ctx.ids(),
        account_id: null,
        instance_id: await createInstance(test.ctx, "remote.example"),
        digest: "digest",
        target_account_id: "dave",
        category: "other",
        comment: "",
        note_ids: [],
        rule_ids: null,
        forwarded: false,
        created_at: test.ctx.clock.now(),
        resolved_at: null,
        resolved_by_account_id: null,
        updated_at: null,
    });

    await test.report("alice", "dave");

    assertEquals(await notificationsOf(test.ctx, "mod"), ["admin.report alice"]);
});

Deno.test("a notification policy doesn't filter or drop a report", async () => {
    await using test = await open();
    await savePolicy(test.ctx, "mod", {
        ...defaultPolicy,
        for_not_following: "drop",
        for_not_followers: "drop",
        for_new_accounts: "drop",
        for_private_mentions: "drop",
        for_limited_accounts: "drop",
    });
    await savePolicy(test.ctx, "mod2", {
        ...defaultPolicy,
        for_not_following: "filter",
        for_not_followers: "filter",
        for_new_accounts: "filter",
    });

    await test.report("alice", "dave");

    for (const id of ["mod", "mod2"]) {
        const [row] = await test.ctx.db.selectFrom("notifications").selectAll()
            .where("account_id", "=", id).execute();
        assertEquals([row?.type, row?.filtered, row?.group_key], ["admin.report", false, null]);

        assertEquals((await test.request("/api/v1/notifications", id)).length, 1);
    }
});

Deno.test("grouped notifications carry the report, and types filter to it", async () => {
    await using test = await open();
    await follow(test.ctx, "bob", "mod");
    const reported = await test.report("alice", "dave");

    const results = await test.request("/api/v2/notifications");
    const [group, followed] = results.notification_groups as Group[];
    assertEquals([group.type, group.group_key.startsWith("ungrouped-"), group.status_id], [
        "admin.report",
        true,
        undefined,
    ]);
    assertEquals(group.report?.id, reported);
    assertEquals(followed.type, "follow");
    assertEquals(followed.report, undefined);
    assertEquals(results.accounts.map((account: { id: string }) => account.id), ["alice", "bob"]);

    const only = await test.request("/api/v2/notifications?types[]=admin.report");
    assertEquals(only.notification_groups.map((each: Group) => each.type), ["admin.report"]);
    const v1: Shown[] = await test.request("/api/v1/notifications?types[]=admin.report");
    assertEquals(v1.map((each) => each.type), ["admin.report"]);

    const rest: Shown[] = await test.request("/api/v1/notifications?exclude_types[]=admin.report");
    assertEquals(rest.map((each) => each.type), ["follow"]);
});

Deno.test("a client that doesn't support reports gets a fallback naming who reported whom", async () => {
    await using test = await open();
    const reported = await test.report("alice", "dave");

    const named = (id: string) => `<a href="https://social.example/@${id}">@${id}</a>`;
    const fallback = {
        title: `${named("alice")} reported ${named("dave")}`,
        summary: "Your app doesn't support this kind of notification.",
        description: null,
    };

    const [one]: Shown[] = await test.request(`/api/v1/notifications?${supports(["mention"])}`);
    assertEquals([one.report?.id, one.fallback], [reported, fallback]);

    const [group]: Group[] =
        (await test.request(`/api/v2/notifications?${supports(["mention"])}`)).notification_groups;
    assertEquals([group.report?.id, group.fallback], [reported, fallback]);

    const [supported]: Shown[] = await test.request(
        `/api/v1/notifications?${supports(["admin.report"])}`,
    );
    assertEquals(supported.fallback, undefined);
    const [asked]: Shown[] = await test.request("/api/v1/notifications");
    assertEquals(asked.fallback, undefined);
});

Deno.test("a notification is deleted with its report, and a resolved report's is kept", async () => {
    await using test = await open();
    const first = await test.report("alice", "dave");
    await resolve(test.ctx, first);

    const [kept]: Shown[] = await test.request("/api/v1/notifications");
    assertEquals([kept.report?.id, kept.report?.comment], [first, "About dave"]);

    await test.ctx.db.deleteFrom("reports").where("id", "=", first).execute();

    assertEquals(await notificationsOf(test.ctx, "mod"), []);
    assertEquals(await test.request("/api/v1/notifications"), []);
});

Deno.test("moderators are notified a page at a time, however many there are", async () => {
    await using test = await open();
    const count = 250;
    for (let n = 0; n < count; n++) {
        const id = `m${String(n).padStart(3, "0")}`;
        await createLocalAccount(test.ctx, id);
        await giveRole(test.ctx, id, "Moderator");
    }

    await test.report("alice", "dave");

    const { count: notified } = await test.ctx.db.selectFrom("notifications")
        .select((eb) => eb.fn.countAll<number | string | bigint>().as("count"))
        .executeTakeFirstOrThrow();
    // Those of the setup, and the new ones.
    assertEquals(Number(notified), count + 3);
});
