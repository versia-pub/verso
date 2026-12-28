import { assertEquals, assertNotStrictEquals, assertStrictEquals, assertThrows } from "@std/assert";
import type { PageQuery, Status } from "../api/mod.ts";
import { account as serverAccount } from "../../../../client-api/testing.ts";
import {
    groupResults,
    notification,
    notificationGroup,
    relationship,
    status,
} from "../api/testing.ts";
import { GROUPED_TYPES } from "./groups.ts";
import { ACCOUNTS_KEY } from "./keys.ts";
import { Store } from "./store.ts";

const alice = serverAccount;
const bob = { ...serverAccount, id: "2", username: "bob", acct: "bob" };

const counted = (store: Store, key: string) => {
    const seen = { count: 0 };
    store.listen(key, () => seen.count++);

    return seen;
};

Deno.test("a stored status comes back as the server sent it, with its account", () => {
    const store = new Store();
    const sent = status({ account: bob });

    store.addStatus(sent);

    assertEquals(store.status("10"), sent);
    assertEquals(store.account("2"), bob);
});

Deno.test("a boost stores the boosted status and its account by id", () => {
    const store = new Store();
    const boosted = status({ id: "11", account: bob });
    const sent = status({ id: "12", reblog: boosted });

    store.addStatus(sent);

    assertEquals(store.status("12"), sent);
    assertEquals(store.status("11"), boosted);
    assertEquals(store.account("2"), bob);
});

Deno.test("a full quote stores the quoted status, and a shallow one is kept as it is", () => {
    const store = new Store();
    const quoted = status({ id: "11", account: bob });
    const full = status({ id: "12", quote: { state: "accepted", quoted_status: quoted } });
    const hidden = status({ id: "13", quote: { state: "pending", quoted_status: null } });
    const shallow = status({ id: "14", quote: { state: "accepted", quoted_status_id: "11" } });

    store.addStatuses([full, hidden, shallow]);

    assertEquals(store.status("12"), full);
    assertEquals(store.status("11"), quoted);
    assertEquals(store.status("13"), hidden);
    assertEquals(store.status("14"), shallow);
    assertEquals("quote" in (store.status("10") ?? {}), false);
});

Deno.test("a status is the same object until something in it changes", () => {
    const store = new Store();
    const boost = status({ id: "12", reblog: status({ id: "11" }) });
    store.addStatus(boost);
    const before = store.status("12");

    store.addStatus(boost);

    assertStrictEquals(store.status("12"), before);

    store.addAccount({ ...alice, display_name: "Alice B." });

    assertNotStrictEquals(store.status("12"), before);
    assertEquals(store.status("12")?.reblog?.account.display_name, "Alice B.");
});

Deno.test("a status's listeners fire when it, its account, its boost or its quote changes", () => {
    const store = new Store();
    const quoted = status({ id: "11", account: bob });
    store.addStatus(status({ id: "12", quote: { state: "accepted", quoted_status: quoted } }));
    store.addStatus(status({ id: "13", reblog: quoted }));
    const quoting = counted(store, "status:12");
    const boosting = counted(store, "status:13");
    store.addStatus(status());
    const itself = counted(store, "status:10");

    const renamed = { ...bob, display_name: "Bobby" };
    store.addAccount(renamed);

    assertEquals([quoting.count, boosting.count], [1, 1]);

    store.addStatus({ ...quoted, account: renamed, favourites_count: 1 });

    assertEquals([quoting.count, boosting.count], [2, 2]);

    store.addAccount({ ...alice, display_name: "Alice B." });

    assertEquals(itself.count, 1);
});

Deno.test("listeners don't fire when an entity is added again unchanged", () => {
    const store = new Store();
    const sent = status({ id: "12", reblog: status({ id: "11" }) });
    store.addStatus(sent);
    const keys = ["status:11", "status:12", "account:1"].map((key) => counted(store, key));

    store.addStatus(sent);

    assertEquals(keys.map(({ count }) => count), [0, 0, 0]);
});

Deno.test("a listener stops being called once it is removed", () => {
    const store = new Store();
    let count = 0;
    const stop = store.listen("account:1", () => count++);

    store.addAccount(alice);
    stop();
    store.addAccount({ ...alice, display_name: "Alice B." });

    assertEquals(count, 1);
});

Deno.test("removing a status removes its boosts, and drops them from status feeds", async () => {
    const store = new Store();
    const target = status({ id: "11" });
    const other = status({ id: "13" });
    const feed = store.feed("home", () =>
        Promise.resolve([
            status({ id: "12", reblog: target }),
            other,
            target,
        ]));
    await feed.loadNewest();
    const removed = counted(store, "status:12");

    store.removeStatus("11");

    assertEquals(feed.ids, ["13"]);
    assertEquals(store.status("11"), undefined);
    assertEquals(store.status("12"), undefined);
    assertEquals(store.status("13"), other);
    assertEquals(removed.count, 1);
});

Deno.test("removing a status leaves group feeds alone and unquotes its quoters", async () => {
    const store = new Store();
    const quoted = status({ id: "11" });
    store.addStatus(status({ id: "12", quote: { state: "accepted", quoted_status: quoted } }));
    const feed = store.groupFeed(
        "notifications",
        () =>
            Promise.resolve(groupResults({
                notification_groups: [notificationGroup({ group_key: "g", status_id: "11" })],
            })),
    );
    await feed.loadNewest();

    store.removeStatus("11");

    assertEquals(feed.ids, ["g"]);
    assertEquals(store.status("12")?.quote, { state: "accepted", quoted_status: null });
});

Deno.test("a feed adds what it loads to the store, and is made once per name", async () => {
    const store = new Store();
    const feed = store.feed("home", () => Promise.resolve([status({ id: "11" })]));

    await feed.loadNewest();

    assertEquals(store.status("11")?.id, "11");
    assertStrictEquals(store.feed("home", () => Promise.resolve([])), feed);
});

Deno.test("a feed's listeners fire when it changes", async () => {
    const store = new Store();
    const feed = store.groupFeed(
        "notifications",
        () => Promise.resolve(groupResults({ notification_groups: [notificationGroup()] })),
    );
    const seen = counted(store, "feed:notifications");

    await feed.loadNewest();

    assertEquals(store.group("ungrouped-20")?.group_key, "ungrouped-20");
    assertEquals(seen.count, 2);
});

Deno.test("a second call to an unsubscribe function leaves a listener added since", () => {
    const store = new Store();
    const stop = store.listen("account:1", () => {});
    stop();
    let count = 0;
    store.listen("account:1", () => count++);

    stop();
    store.addAccount(alice);

    assertEquals(count, 1);
});

Deno.test("removing a status stops later changes of what it held from reaching its key", () => {
    const store = new Store();
    store.addStatus(status({ id: "11", account: bob }));
    const removed = counted(store, "status:11");
    store.removeStatus("11");
    const before = removed.count;

    store.addAccount({ ...bob, display_name: "Robert" });

    assertEquals(removed.count, before);
});

Deno.test("adding a status with a new account and boost tells each key once, after all are stored", () => {
    const store = new Store();
    const seen: string[] = [];
    const rebuilt: (string | undefined)[] = [];
    for (const key of ["account:2", "status:11", "status:12"]) {
        store.listen(key, () => {
            seen.push(key);
            rebuilt.push(store.status("12")?.reblog?.id);
        });
    }

    store.addStatus(status({ id: "12", reblog: status({ id: "11", account: bob }) }));

    assertEquals([...seen].sort(), ["account:2", "status:11", "status:12"]);
    assertEquals(rebuilt, ["11", "11", "11"]);
});

Deno.test("a feed name is for one kind of feed", () => {
    const store = new Store();
    store.feed("home", () => Promise.resolve([]));

    assertThrows(
        () => store.groupFeed("home", () => Promise.resolve(groupResults())),
        Error,
        "home",
    );
});

const bobPartial = {
    id: "2",
    acct: "bob",
    url: bob.url,
    avatar: bob.avatar,
    avatar_static: bob.avatar_static,
    locked: false,
    bot: false,
};

Deno.test("a page of groups stores its accounts, statuses and groups, and gives the keys in order", () => {
    const store = new Store();
    const groups = [
        notificationGroup({ group_key: "b", status_id: "11", sample_account_ids: ["2", "1"] }),
        notificationGroup({ group_key: "a" }),
    ];

    const keys = store.addGroups(groupResults({
        accounts: [alice, bob],
        statuses: [status({ id: "11" })],
        notification_groups: groups,
    }));

    assertEquals(keys, ["b", "a"]);
    assertEquals(store.group("b"), groups[0]);
    assertEquals(store.status("11")?.id, "11");
    assertEquals(store.account("2"), bob);
    assertEquals(store.group("none"), undefined);
});

Deno.test("a partial account gives its avatar until the full account is stored", () => {
    const store = new Store();

    store.addGroups(groupResults({ accounts: [alice], partial_accounts: [bobPartial] }));

    assertEquals(store.account("2"), undefined);
    assertEquals(store.avatarAccount("2"), bobPartial);

    store.addAccount(bob);

    assertEquals(store.avatarAccount("2"), bob);

    store.addGroups(groupResults({ accounts: [alice], partial_accounts: [bobPartial] }));

    assertEquals(store.avatarAccount("2"), bob);
});

Deno.test("a group's listeners fire when it, its accounts or its status change", () => {
    const store = new Store();
    store.addGroups(groupResults({
        statuses: [status({ id: "11" })],
        partial_accounts: [bobPartial],
        notification_groups: [
            notificationGroup({ group_key: "g", status_id: "11", sample_account_ids: ["1", "2"] }),
        ],
    }));
    const seen = counted(store, "group:g");

    store.addStatus(status({ id: "11", favourites_count: 1 }));
    store.addAccount({ ...alice, display_name: "Alice B." });
    store.addGroups(groupResults({
        accounts: [alice],
        partial_accounts: [{ ...bobPartial, avatar: "https://x.example/b.png" }],
    }));

    assertEquals(seen.count, 3);
});

Deno.test("a group added again unchanged does not tell its listeners", () => {
    const store = new Store();
    const results = groupResults({ notification_groups: [notificationGroup({ group_key: "g" })] });
    store.addGroups(results);
    const seen = counted(store, "group:g");

    store.addGroups(results);

    assertEquals(seen.count, 0);
});

Deno.test("a live notification makes a group, or joins the one of its key", () => {
    const store = new Store();
    const first = notification({ id: "20", group_key: "fav-10", status: status({ id: "11" }) });
    const second = notification({ id: "21", group_key: "fav-10", account: bob });
    const seen = counted(store, "group:fav-10");

    const added = store.addLiveNotification(first, GROUPED_TYPES);
    store.addLiveNotification(second, GROUPED_TYPES);

    assertEquals(added, { key: "fav-10", created: true });
    assertEquals(store.group("fav-10")?.notifications_count, 2);
    assertEquals(store.group("fav-10")?.sample_account_ids, ["2", "1"]);
    assertEquals(store.group("fav-10")?.status_id, "11");
    assertEquals(store.account("2"), bob);
    assertEquals(seen.count, 2);
});

Deno.test("a live mention or a type that is not grouped makes a group of its own", () => {
    const store = new Store();

    const mention = store.addLiveNotification(
        notification({ id: "20", type: "mention", group_key: "stored" }),
        GROUPED_TYPES,
    );
    const request = store.addLiveNotification(
        notification({ id: "21", type: "follow_request", group_key: "stored" }),
        GROUPED_TYPES,
    );

    assertEquals([mention?.key, request?.key], ["ungrouped-20", "ungrouped-21"]);
    assertEquals(store.group("stored"), undefined);
});

Deno.test("a live notification that its group has is ignored", () => {
    const store = new Store();
    const sent = notification({ id: "20", group_key: "fav-10" });
    store.addLiveNotification(sent, GROUPED_TYPES);
    const seen = counted(store, "group:fav-10");

    assertEquals(store.addLiveNotification(sent, GROUPED_TYPES), undefined);
    assertEquals(seen.count, 0);
    assertEquals(store.group("fav-10")?.notifications_count, 1);
});

Deno.test("a group feed pages by the cursors of its groups", async () => {
    const store = new Store();
    const queries: PageQuery[] = [];
    const pages = [
        [notificationGroup({ group_key: "b", page_min_id: "15", page_max_id: "18" })],
        [notificationGroup({ group_key: "a", page_min_id: "5", page_max_id: "9" })],
        [],
    ];
    const feed = store.groupFeed("notifications", (query) => {
        queries.push(query);
        return Promise.resolve(groupResults({ notification_groups: pages.shift() ?? [] }));
    });

    await feed.loadNewest();
    await feed.loadOlder();
    await feed.catchUp();

    assertEquals(feed.ids, ["b", "a"]);
    assertEquals(queries, [{}, { max_id: "15" }, { min_id: "18" }]);
});

Deno.test("an older page of groups already shown pages on from the page's own groups", async () => {
    const store = new Store();
    const queries: PageQuery[] = [];
    const pages = [
        [
            notificationGroup({
                group_key: "b",
                most_recent_notification_id: "20",
                page_min_id: "15",
            }),
            notificationGroup({
                group_key: "a",
                most_recent_notification_id: "12",
                page_min_id: "10",
            }),
        ],
        [notificationGroup({
            group_key: "b",
            most_recent_notification_id: "08",
            page_min_id: "05",
        })],
        [],
    ];
    const feed = store.groupFeed("notifications", (query) => {
        queries.push(query);
        return Promise.resolve(groupResults({ notification_groups: pages.shift() ?? [] }));
    });

    await feed.loadNewest();
    await feed.loadOlder();
    await feed.loadOlder();

    assertEquals(feed.ids, ["b", "a"]);
    assertEquals(feed.done, true);
    assertEquals(queries, [{}, { max_id: "10" }, { max_id: "05" }]);
    assertEquals(store.group("b")?.most_recent_notification_id, "20");
    assertEquals(store.group("b")?.page_min_id, "05");
});

Deno.test("a live group is queued in a group feed, and a duplicate is not", async () => {
    const store = new Store();
    const feed = store.groupFeed(
        "notifications",
        () =>
            Promise.resolve(groupResults({
                notification_groups: [
                    notificationGroup({ group_key: "b", most_recent_notification_id: "18" }),
                    notificationGroup({ group_key: "a", most_recent_notification_id: "09" }),
                ],
            })),
    );
    await feed.loadNewest();

    for (const id of ["19", "20"]) {
        const added = store.addLiveNotification(
            notification({ id, group_key: "a", type: "follow" }),
            GROUPED_TYPES,
        );
        if (added !== undefined) feed.push(added.key);
    }

    assertEquals(feed.incoming, ["a"]);

    feed.showIncoming();

    assertEquals(feed.ids, ["a", "b"]);
});

Deno.test("a live group of a page not loaded yet is replaced by the server's when it loads", () => {
    const store = new Store();
    store.addLiveNotification(notification({ id: "20", group_key: "fav-10" }), GROUPED_TYPES);

    store.addGroups(groupResults({
        notification_groups: [
            notificationGroup({ group_key: "fav-10", notifications_count: 5 }),
        ],
    }));

    assertEquals(store.group("fav-10")?.notifications_count, 5);
});

Deno.test("a page loaded while a live notification joined its group does not roll the group back", async () => {
    const store = new Store();
    const old = notificationGroup({
        group_key: "fav-10",
        notifications_count: 2,
        most_recent_notification_id: "20",
        page_max_id: "20",
    });
    const results = groupResults({ notification_groups: [old] });
    let resolve: (results: ReturnType<typeof groupResults>) => void = () => {};
    let first = true;
    const feed = store.groupFeed("notifications", () => {
        if (first) return Promise.resolve(results);

        return new Promise((done) => resolve = done);
    });
    await feed.loadNewest();
    first = false;
    const loading = feed.loadNewest();
    const live = notification({ id: "21", group_key: "fav-10", account: bob });
    store.addLiveNotification(live, GROUPED_TYPES);

    resolve(results);
    await loading;

    assertEquals(store.group("fav-10")?.most_recent_notification_id, "21");
    assertEquals(store.group("fav-10")?.notifications_count, 3);
    assertEquals(store.addLiveNotification(live, GROUPED_TYPES), undefined);
});

Deno.test("a group pushed live while the newest page loads is still incoming after it", async () => {
    const store = new Store();
    let resolve: (results: ReturnType<typeof groupResults>) => void = () => {};
    const feed = store.groupFeed("notifications", () => new Promise((done) => resolve = done));
    const loading = feed.loadNewest();
    const added = store.addLiveNotification(
        notification({ id: "30", type: "mention" }),
        GROUPED_TYPES,
    );
    if (added !== undefined) feed.push(added.key);

    resolve(groupResults({ notification_groups: [notificationGroup({ group_key: "a" })] }));
    await loading;

    assertEquals(feed.ids, ["a"]);
    assertEquals(feed.incoming, ["ungrouped-30"]);
});

Deno.test("an account dropped from a group's sample no longer tells the group", () => {
    const store = new Store();
    store.addGroups(groupResults({
        accounts: [alice, bob],
        notification_groups: [
            notificationGroup({ group_key: "g", sample_account_ids: ["1", "2"] }),
        ],
    }));
    const seen = counted(store, "group:g");

    store.addGroups(groupResults({
        accounts: [alice, bob],
        notification_groups: [notificationGroup({
            group_key: "g",
            most_recent_notification_id: "21",
            sample_account_ids: ["1"],
        })],
    }));
    store.addAccount({ ...bob, display_name: "Bobby" });

    assertEquals(seen.count, 1);

    store.addAccount({ ...alice, display_name: "Alice B." });

    assertEquals(seen.count, 2);
});

Deno.test("loading an older page after the last group moved live asks from the same cursor", async () => {
    const store = new Store();
    const queries: PageQuery[] = [];
    const pages = [
        [
            notificationGroup({
                group_key: "b",
                page_min_id: "15",
                most_recent_notification_id: "18",
            }),
            notificationGroup({
                group_key: "a",
                page_min_id: "5",
                most_recent_notification_id: "09",
            }),
        ],
        [notificationGroup({
            group_key: "z",
            page_min_id: "1",
            most_recent_notification_id: "03",
        })],
    ];
    const feed = store.groupFeed("notifications", (query) => {
        queries.push(query);
        return Promise.resolve(groupResults({ notification_groups: pages.shift() ?? [] }));
    });
    await feed.loadNewest();
    const added = store.addLiveNotification(
        notification({ id: "25", type: "follow", group_key: "a", account: bob }),
        GROUPED_TYPES,
    );
    if (added !== undefined) feed.push(added.key);
    feed.showIncoming();

    await feed.loadOlder();

    assertEquals(queries.at(-1), { max_id: "5" });
    assertEquals(feed.ids, ["a", "b", "z"]);
});

Deno.test("a partial account that a full one is stored for is ignored, and a group reads either", () => {
    const store = new Store();
    store.addGroups(groupResults({
        accounts: [alice, bob],
        notification_groups: [
            notificationGroup({ group_key: "g", sample_account_ids: ["1", "2"] }),
        ],
    }));
    const seen = counted(store, "account:2");

    store.addGroups(groupResults({ accounts: [alice], partial_accounts: [bobPartial] }));

    const group = store.group("g");
    const read = group?.sample_account_ids.map((id) => store.avatarAccount(id));

    assertEquals(seen.count, 0);
    assertEquals(read, [alice, bob]);
});

Deno.test("a live notification stores its status", () => {
    const store = new Store();

    store.addLiveNotification(
        notification({ id: "20", type: "mention", status: status({ id: "11" }) }),
        GROUPED_TYPES,
    );

    assertEquals(store.status("11")?.id, "11");
});

Deno.test("marking statuses missing tells their listeners and reads as missing", () => {
    const store = new Store();
    const nine = counted(store, "status:9");
    const ten = counted(store, "status:10");

    store.markMissing(["9", "10"]);

    assertEquals([store.missing("9"), store.missing("10"), store.missing("11")], [
        true,
        true,
        false,
    ]);
    assertEquals([nine.count, ten.count], [1, 1]);
});

Deno.test("a removed status is missing", () => {
    const store = new Store();
    store.addStatus(status({ id: "10" }));

    store.removeStatus("10");

    assertEquals(store.missing("10"), true);
});

Deno.test("adding a missing status again clears it and tells its listeners", () => {
    const store = new Store();
    store.markMissing(["10"]);
    const seen = counted(store, "status:10");

    store.addStatus(status({ id: "10" }));

    assertEquals(store.missing("10"), false);
    assertEquals(seen.count, 1);
});

Deno.test("marking a stored status missing leaves it stored and not missing", () => {
    const store = new Store();
    store.addStatus(status({ id: "10" }));

    store.markMissing(["10"]);

    assertEquals(store.missing("10"), false);
    assertEquals(store.status("10")?.id, "10");
});

Deno.test("removing a status with a boost marks the boost missing too", () => {
    const store = new Store();
    store.addStatus(status({ id: "12", reblog: status({ id: "11" }) }));

    store.removeStatus("11");

    assertEquals([store.missing("11"), store.missing("12")], [true, true]);
});

Deno.test("a stored relationship is read back, and one never stored is undefined", () => {
    const store = new Store();

    store.addRelationship(relationship({ id: "2", following: true }));

    assertEquals(store.relationship("2")?.following, true);
    assertEquals(store.relationship("3"), undefined);
});

Deno.test("storing a relationship tells its listeners only when it differs", () => {
    const store = new Store();
    const seen = counted(store, "relationship:2");

    store.addRelationship(relationship());
    store.addRelationship(relationship());
    store.addRelationship(relationship({ following: true }));

    assertEquals(seen.count, 2);
});

Deno.test("storing relationships tells the listeners of those that differ, once each", () => {
    const store = new Store();
    store.addRelationship(relationship({ id: "2" }));
    const same = counted(store, "relationship:2");
    const changed = counted(store, "relationship:3");

    store.addRelationships([relationship({ id: "2" }), relationship({ id: "3", muting: true })]);

    assertEquals([same.count, changed.count], [0, 1]);
    assertEquals(store.relationship("3")?.muting, true);
});

Deno.test("an existing feed is found by name, and none is made for an unknown name", () => {
    const store = new Store();
    const feed = store.feed("home", () => Promise.resolve([]));

    assertStrictEquals(store.existingFeed("home"), feed);
    assertEquals(store.existingFeed("local"), undefined);
    assertEquals(store.existingFeed("local"), undefined);
});

Deno.test("an account is found by its acct, whatever the case", () => {
    const store = new Store();
    const remote = { ...serverAccount, id: "3", username: "carol", acct: "Carol@C.example" };
    store.addAccount(alice);
    store.addAccount(remote);

    assertEquals(store.accountByAcct("carol@c.example"), remote);
    assertEquals(store.accountByAcct("CAROL@c.EXAMPLE"), remote);
    assertEquals(store.accountByAcct(alice.acct.toUpperCase()), alice);
});

Deno.test("an account is not found by an acct with another domain or none stored", () => {
    const store = new Store();
    store.addAccount({ ...serverAccount, id: "3", acct: "carol@c.example" });

    assertEquals(store.accountByAcct("carol"), undefined);
    assertEquals(store.accountByAcct("carol@d.example"), undefined);
    assertEquals(new Store().accountByAcct("carol@c.example"), undefined);
});

Deno.test("the accounts key fires when an account is added or renamed, not when it only changes", () => {
    const store = new Store();
    const seen = counted(store, ACCOUNTS_KEY);

    store.addAccount(alice);
    store.addAccount(alice);
    store.addAccount({ ...alice, display_name: "Alice B" });
    assertEquals(seen.count, 1);

    store.addAccount({ ...alice, acct: "alice@a.example" });
    assertEquals(seen.count, 2);
});

/** A home feed with posts and boosts by and of bob, shown and incoming, among those of others. */
const mixedFeed = async (store: Store, name = "home", keepsHidden = false) => {
    const bobs = status({ id: "1", account: bob });
    const page = [
        status({ id: "9" }),
        status({ id: "8", account: bob }),
        status({ id: "7", account: bob, reblog: status({ id: "2" }) }),
        status({ id: "6", reblog: bobs }),
        status({ id: "5", quote: { state: "accepted", quoted_status: bobs } }),
    ];
    const feed = store.feed(name, () => Promise.resolve(page), { keepsHidden });
    await feed.loadNewest();
    for (const incoming of [status({ id: "20" }), status({ id: "21", account: bob })]) {
        feed.push(store.addStatus(incoming));
    }

    return feed;
};

Deno.test("hiding an author drops its posts, its boosts and the boosts of its posts", async () => {
    const store = new Store();
    const feed = await mixedFeed(store);

    store.hideAuthor("2");

    assertEquals(feed.ids, ["9", "5"]);
    assertEquals(feed.incoming, ["20"]);
    for (const id of ["8", "7", "6", "1", "21"]) assertEquals(store.status(id)?.id, id);
    assertEquals(store.missing("8"), false);
});

Deno.test("showing an author again puts back what was hidden, but not what was deleted", async () => {
    const store = new Store();
    const feed = await mixedFeed(store);
    store.hideAuthor("2");
    feed.push(store.addStatus(status({ id: "22" })));
    store.removeStatus("7");

    store.showAuthor("2");

    assertEquals(feed.ids, ["9", "8", "6", "5"]);
    assertEquals(feed.incoming, ["22", "21", "20"]);
});

Deno.test("new posts shown while an author is hidden have its own among them after", async () => {
    const store = new Store();
    const feed = await mixedFeed(store);
    store.hideAuthor("2");
    feed.showIncoming();
    const hidden = feed.ids;

    store.showAuthor("2");

    assertEquals(hidden, ["20", "9", "5"]);
    assertEquals(feed.ids, ["21", "20", "9", "8", "7", "6", "5"]);
});

Deno.test("a boost stays hidden until both its booster and its author are shown", async () => {
    const store = new Store();
    const carl = { ...bob, id: "3", acct: "carl" };
    const boost = status({ id: "8", account: bob, reblog: status({ id: "2", account: carl }) });
    const feed = store.feed("home", () => Promise.resolve([status({ id: "9" }), boost]));
    await feed.loadNewest();
    store.hideAuthor("2");
    store.hideAuthor("3");

    store.showAuthor("2");
    const half = feed.ids;
    store.showAuthor("3");

    assertEquals([half, feed.ids], [["9"], ["9", "8"]]);
});

Deno.test("a hidden post shows once the server sends it again", async () => {
    const store = new Store();
    const feed = await mixedFeed(store);
    store.hideAuthor("2");

    await feed.loadNewest();

    assertEquals(feed.ids, ["9", "8", "7", "6", "5"]);
});

Deno.test("hiding an author leaves a feed that keeps hidden posts", async () => {
    const store = new Store();
    const feed = await mixedFeed(store, "account:2:posts", true);

    store.hideAuthor("2");

    assertEquals(feed.ids, ["9", "8", "7", "6", "5"]);
    assertEquals(feed.incoming, ["21", "20"]);
});

Deno.test("a feed keeps hidden posts if any caller asked for it to, first or later", async () => {
    const store = new Store();
    const page = () => Promise.resolve([status({ id: "8", account: bob })]);
    const first = store.feed("first", page, { keepsHidden: true });
    store.feed("first", page);
    const later = store.feed("later", page);
    store.feed("later", page, { keepsHidden: true });
    await Promise.all([first.loadNewest(), later.loadNewest()]);

    store.hideAuthor("2");

    assertEquals([first.ids, later.ids], [["8"], ["8"]]);
});

Deno.test("hiding an author leaves group feeds alone, even one with the id of its post", async () => {
    const store = new Store();
    store.addStatus(status({ id: "11", account: bob }));
    const feed = store.groupFeed(
        "notifications",
        () =>
            Promise.resolve(groupResults({
                notification_groups: [notificationGroup({ group_key: "11", status_id: "11" })],
            })),
    );
    await feed.loadNewest();

    store.hideAuthor("2");

    assertEquals(feed.ids, ["11"]);
});

Deno.test("older posts load from the last one, also if its author is hidden", async () => {
    const store = new Store();
    const queries: PageQuery[] = [];
    const pages = [[status({ id: "9" }), status({ id: "8", account: bob })], [status({ id: "7" })]];
    const feed = store.feed("home", (query) => {
        queries.push(query);

        return Promise.resolve(pages.shift() ?? []);
    });
    await feed.loadNewest();

    store.hideAuthor("2");
    await feed.loadOlder();

    assertEquals(queries, [{}, { max_id: "8" }]);
    assertEquals(feed.ids, ["9", "7"]);
});

Deno.test("a feed emptied by hiding an author isn't done, and loads older posts", async () => {
    const store = new Store();
    const queries: PageQuery[] = [];
    const pages = [[status({ id: "8", account: bob })], [status({ id: "7" })]];
    const feed = store.feed("home", (query) => {
        queries.push(query);

        return Promise.resolve(pages.shift() ?? []);
    });
    await feed.loadNewest();

    store.hideAuthor("2");
    assertEquals([feed.ids, feed.done], [[], false]);
    await feed.loadOlder();

    assertEquals(queries, [{}, { max_id: "8" }]);
    assertEquals(feed.ids, ["7"]);
});
Deno.test("hiding an author with no posts changes nothing", async () => {
    const store = new Store();
    await mixedFeed(store);
    const seen = counted(store, "feed:home");

    store.hideAuthor("3");

    assertEquals(seen.count, 0);
});

Deno.test("a status that comes again keeps its place, unless the feed requeues", async () => {
    const store = new Store();
    const answers = (): () => Promise<readonly Status[]> => {
        const pages = [["1", "2"], ["2"], []];

        return () => Promise.resolve((pages.shift() ?? []).map((id) => status({ id })));
    };
    const keeping = store.feed("keeping", answers());
    const requeuing = store.feed("requeuing", answers(), { requeues: true });

    for (const feed of [keeping, requeuing]) {
        await feed.loadNewest();
        await feed.catchUp();
        feed.showIncoming();
    }

    assertEquals([keeping.ids, requeuing.ids], [["1", "2"], ["2", "1"]]);
});
