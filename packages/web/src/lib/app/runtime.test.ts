import { assertEquals, assertStrictEquals } from "@std/assert";
import { settle } from "../live/testing.ts";
import { addAccount, switchTo } from "../session/accounts.ts";
import {
    alice,
    bob,
    carol,
    followRequests,
    instanceOf,
    request,
    streaming,
    world,
} from "../testing/runtime.ts";

Deno.test("nothing runs while the first check is going", async () => {
    using app = world();

    await settle();

    assertEquals(app.runtime.current, undefined);
    assertEquals(app.log, []);
});

Deno.test("a signed-out visitor gets a guest, with no connection, actions or notifications", async () => {
    using app = world({ stored: [] });

    await app.session.start();
    await settle();

    const current = app.runtime.current;
    assertEquals(app.log, ["start guest"]);
    assertEquals(current?.client !== undefined && current.store !== undefined, true);
    assertEquals(current?.lookup !== undefined, true);
    assertEquals(
        [current?.live, current?.actions, current?.notifications, current?.lists],
        [undefined, undefined, undefined, undefined],
    );
});

Deno.test("an account that is checked runs with its token, streaming URL and follow requests", async () => {
    using app = world({ url: streaming });

    await app.session.start();
    await settle();

    const current = app.runtime.current;
    assertEquals(app.log, ["start token-a"]);
    assertEquals(app.started[0]?.url, streaming);
    assertEquals(current?.notifications?.requests.count, followRequests);
    assertEquals(current?.live !== undefined && current.actions !== undefined, true);
    assertStrictEquals(current?.store, app.started[0]?.store);
    assertEquals(app.requested.includes("/api/v1/markers"), true);
    // Made for the account, but nothing asks for them until something shows them.
    assertEquals(current?.lists?.task.status, "idle");
});

Deno.test("an account's connection is given what holds live posts back", async () => {
    const delay = () => undefined;
    using app = world({ delay });

    await app.session.start();
    await settle();

    assertStrictEquals(app.started[0]?.delay, delay);
});

Deno.test("an account whose instance hasn't loaded runs without a streaming URL", async () => {
    using app = world();

    await app.session.start();
    await settle();

    assertEquals(app.started[0]?.url, undefined);
});

Deno.test("the instance loading later doesn't restart the account", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const before = app.runtime.current;

    app.instance.value = instanceOf(streaming);
    await settle();

    assertEquals(app.log, ["start token-a"]);
    assertStrictEquals(app.runtime.current, before);
});

Deno.test("checking the same account again doesn't restart it", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const checked = app.session.account;

    await app.session.retry();
    await settle();

    assertEquals(app.session.account !== checked, true);
    assertEquals(app.log, ["start token-a"]);
});

Deno.test("a failed check of the running account leaves it running", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const before = app.runtime.current;

    app.checks.fail = true;
    await app.session.retry();
    await settle();

    assertEquals(app.session.error !== undefined, true);
    assertEquals(app.log, ["start token-a"]);
    assertStrictEquals(app.runtime.current, before);
});

Deno.test("an account that signs in again restarts with its new token", async () => {
    using app = world();
    await app.session.start();
    await settle();

    addAccount(app.context, { ...alice, token: "new-token-a" });
    await app.session.retry();
    await settle();

    assertEquals(app.log, ["start token-a", "stop token-a", "start new-token-a"]);
});

Deno.test("an account that signs in takes over from the guest", async () => {
    using app = world({ stored: [] });
    await app.session.start();
    await settle();

    addAccount(app.context, alice);
    await app.session.retry();
    await settle();

    assertEquals(app.log, ["start guest", "start token-a"]);
    assertStrictEquals(app.runtime.current?.store, app.started[0]?.store);
});

Deno.test("adding or removing another account doesn't restart the running one", async () => {
    using app = world({ stored: [alice, bob], current: alice.id });
    await app.session.start();
    await settle();

    addAccount(app.context, carol);
    switchTo(app.context, alice.id);
    await app.session.retry();
    await settle();
    await app.session.logout(bob.id);
    await settle();

    assertEquals(app.session.accounts.map(({ id }) => id), [alice.id, carol.id]);
    assertEquals(app.log, ["start token-a"]);
});

Deno.test("switching stops the old account before the new one runs", async () => {
    using app = world({ stored: [alice, bob] });
    await app.session.start();
    await settle();

    await app.session.switchTo(bob.id);
    await settle();

    assertEquals(app.log, ["start token-a", "stop token-a", "start token-b"]);
    assertStrictEquals(app.runtime.current?.store, app.started[1]?.store);
});

Deno.test("signing out of the last account stops it and starts a guest", async () => {
    using app = world();
    await app.session.start();
    await settle();

    await app.session.logout(alice.id);
    await settle();

    assertEquals(app.log, ["start token-a", "stop token-a", "start guest"]);
    assertEquals(app.runtime.current?.notifications, undefined);
});

Deno.test("a stored account whose check failed runs nothing", async () => {
    using app = world({ failChecks: true });

    await app.session.start();
    await settle();

    assertEquals([app.session.signedIn, app.session.account], [true, undefined]);
    assertEquals(app.log, []);
    assertEquals(app.runtime.current, undefined);
});

Deno.test("while the account checked isn't the one stored, nothing runs", async () => {
    using app = world({ stored: [alice, bob, carol] });
    await app.session.start();
    await settle();
    const [releaseOlder, releaseNewer] = app.hold(2);

    // The newer switch is stored first, so the older one ends with the account still alice's.
    const older = app.session.switchTo(bob.id);
    const newer = app.session.switchTo(carol.id);
    await settle();
    releaseOlder?.();
    await older;
    await settle();

    assertEquals([app.session.account?.id, app.session.currentId], [alice.id, carol.id]);
    assertEquals(app.log, ["start token-a", "stop token-a"]);
    assertEquals(app.runtime.current, undefined);

    releaseNewer?.();
    await newer;
    await settle();

    assertEquals(app.log, ["start token-a", "stop token-a", "start token-c"]);
    assertEquals(app.session.account?.id, carol.id);
});

Deno.test("a live notification and a new connection reach the account's notifications", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const unreadRequests = () =>
        app.requested.filter((path) => path.endsWith("/unread_count")).length;
    const before = unreadRequests();

    app.started[0]?.onNotification(request());
    await settle();

    assertEquals(app.runtime.current?.notifications?.requests.count, followRequests + 1);
    assertEquals(unreadRequests(), before + 1);

    app.started[0]?.onOpen();
    await settle();

    assertEquals(unreadRequests(), before + 2);
});

Deno.test("the mentions follow the user stream until the account stops", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const stream = app.started[0]?.stream;

    assertEquals(stream?.sent, ["subscribe user"]);

    app.dispose();

    assertEquals(stream?.sent, ["subscribe user", "unsubscribe user"]);
});

Deno.test("an account that has stopped no longer reaches its notifications", async () => {
    using app = world({ stored: [alice, bob] });
    await app.session.start();
    await settle();
    const notifications = app.runtime.current?.notifications;
    await app.session.switchTo(bob.id);
    await settle();
    const before = app.requested.length;

    app.started[0]?.onNotification(request());
    app.started[0]?.onOpen();
    await settle();

    assertEquals(notifications?.requests.count, followRequests);
    assertEquals(app.requested.length, before);
    assertEquals(app.runtime.current?.notifications?.requests.count, followRequests);
});

Deno.test("ending the effect stops the account", async () => {
    using app = world();
    await app.session.start();
    await settle();

    app.dispose();

    assertEquals(app.log, ["start token-a", "stop token-a"]);
});

Deno.test("a failed lookup is reported to the layout", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const error = new Error("down");

    app.started[0]?.onLookupError(error, () => Promise.resolve());

    assertEquals(app.lookupErrors, [error]);
});
