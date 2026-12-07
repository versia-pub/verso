import { assertEquals, assertNotStrictEquals, assertStrictEquals, assertThrows } from "@std/assert";
import { account as serverAccount } from "../../../../client-api/testing.ts";
import { notification, status } from "../api/testing.ts";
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

Deno.test("a notification stores its account and status by id", () => {
    const store = new Store();
    const sent = notification({ account: bob, status: status({ id: "11" }) });

    store.addNotification(sent);

    assertEquals(store.notification("20"), sent);
    assertEquals(store.status("11"), sent.status);
    assertEquals(store.account("2"), bob);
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

Deno.test("a notification is the same object until something in it changes", () => {
    const store = new Store();
    store.addNotification(notification({ status: status({ id: "11" }) }));
    const before = store.notification("20");

    assertStrictEquals(store.notification("20"), before);
});

Deno.test("a newer copy of a status or notification replaces the stored one", () => {
    const store = new Store();
    store.addStatus(status());
    store.addNotification(notification());

    store.addStatus(status({ favourites_count: 3 }));
    store.addNotification(notification({ group_key: "changed" }));

    assertEquals(store.status("10")?.favourites_count, 3);
    assertEquals(store.notification("20")?.group_key, "changed");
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
    const sent = notification({ status: status({ id: "11" }) });
    store.addNotification(sent);
    const keys = ["status:11", "account:1", "notification:20"].map((key) => counted(store, key));

    store.addNotification(sent);

    assertEquals(keys.map(({ count }) => count), [0, 0, 0]);
});

Deno.test("a notification's listeners fire when its account or status changes", () => {
    const store = new Store();
    store.addNotification(notification({ status: status({ id: "11" }) }));
    const seen = counted(store, "notification:20");

    store.addStatus(status({ id: "11", favourites_count: 1 }));
    store.addAccount({ ...alice, display_name: "Alice B." });

    assertEquals(seen.count, 2);
});

Deno.test("a notification's listeners fire when its account is added again with changed data", () => {
    const store = new Store();
    store.addNotification(notification());
    const seen = counted(store, "notification:20");
    const renamed = { ...alice, display_name: "Alice B." };

    store.addNotification(notification({ account: renamed }));

    assertEquals(seen.count, 1);
    assertEquals(store.notification("20")?.account.display_name, "Alice B.");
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

Deno.test("removing a status leaves notification feeds alone and unquotes its quoters", async () => {
    const store = new Store();
    const quoted = status({ id: "11" });
    store.addStatus(status({ id: "12", quote: { state: "accepted", quoted_status: quoted } }));
    const feed = store.notificationFeed(
        "notifications",
        () => Promise.resolve([notification({ id: "11" })]),
    );
    await feed.loadNewest();

    store.removeStatus("11");

    assertEquals(feed.ids, ["11"]);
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
    const feed = store.notificationFeed("notifications", () => Promise.resolve([notification()]));
    const seen = counted(store, "feed:notifications");

    await feed.loadNewest();

    assertEquals(store.notification("20")?.id, "20");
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

    assertThrows(() => store.notificationFeed("home", () => Promise.resolve([])), Error, "home");
});
