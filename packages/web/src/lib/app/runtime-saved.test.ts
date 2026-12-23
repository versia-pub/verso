import { assertEquals, assertStrictEquals } from "@std/assert";
import { credentialAccount, status } from "../api/testing.ts";
import { settle } from "../live/testing.ts";
import { alice, bob, followRequests, world } from "../testing/runtime.ts";

const known = credentialAccount({ id: alice.id, acct: alice.acct });

Deno.test("services start from the known account without waiting for the check, and stay", async () => {
    using app = world();
    const [release] = app.hold(1);

    const started = app.session.start(known);
    await settle();
    const before = app.runtime.current;

    assertEquals(app.log, ["start token-a"]);
    assertEquals(app.session.confirmed, false);

    release?.();
    await started;
    await settle();

    assertEquals(app.session.confirmed, true);
    assertEquals(app.log, ["start token-a"]);
    assertStrictEquals(app.runtime.current, before);
});

Deno.test("the follow request count follows the checked account", async () => {
    using app = world();
    const [release] = app.hold(1);
    const started = app.session.start(known);
    await settle();
    const before = app.runtime.current?.notifications?.requests.count;

    release?.();
    await started;
    await settle();

    assertEquals(before, known.source?.follow_requests_count ?? 0);
    assertEquals(app.runtime.current?.notifications?.requests.count, followRequests);
});

Deno.test("saved home statuses are shown at once, then the newest are asked for", async () => {
    const asked: string[] = [];
    const { promise: homeHeld, resolve: answerHome } = Promise.withResolvers<void>();
    using app = world({
        savedHome: (accountId) => {
            asked.push(accountId);

            return { home: [status({ id: "1" })], parents: [status({ id: "0" })] };
        },
        home: [status({ id: "2" }), status({ id: "1" })],
        homeHeld,
    });
    const [release] = app.hold(1);

    const started = app.session.start(known);
    await settle();
    const home = () => app.started[0]?.store.store.existingFeed("home");
    const shown = [home()?.ids, home()?.cached, app.requested.includes("/api/v1/timelines/home")];
    const parent = app.started[0]?.store.store.status("0")?.id;
    release?.();
    await started;
    answerHome();
    await settle();

    assertEquals(asked, [alice.id]);
    assertEquals(shown, [["1"], true, true]);
    assertEquals(parent, "0");
    assertEquals([home()?.ids, home()?.incoming, home()?.cached], [["1"], ["2"], false]);
});

Deno.test("a saved parent that was deleted since goes once the newest home arrives", async () => {
    const { promise: homeHeld, resolve: answerHome } = Promise.withResolvers<void>();
    const reply = status({ id: "1", in_reply_to_id: "0" });
    using app = world({
        savedHome: () => ({ home: [reply], parents: [status({ id: "0" })] }),
        home: [reply],
        homeHeld,
    });
    await app.session.start(known);
    await settle();
    const parent = () => app.started[0]?.store.store.status("0")?.id;
    const before = parent();

    answerHome();
    await settle();

    assertEquals([before, parent()], ["0", undefined]);
    assertEquals(app.started[0]?.store.store.existingFeed("home")?.ids, ["1"]);
});

Deno.test("a saved home that the server fails is out of date only once the account is confirmed", async () => {
    using app = world({
        failChecks: true,
        savedHome: () => ({ home: [status({ id: "1" })], parents: [] }),
    });
    app.checks.failHome = true;

    await app.session.start(known);
    await settle();
    const home = () => app.started[0]?.store.store.existingFeed("home");
    const unconfirmed = home()?.stale;
    app.checks.fail = false;
    await app.session.retry();
    await settle();

    assertEquals([unconfirmed, home()?.stale], [false, true]);
    assertEquals([home()?.ids, home()?.cached], [["1"], true]);
});

Deno.test("a saved home is asked for again once the account is confirmed, without a live connection", async () => {
    using app = world({
        failChecks: true,
        savedHome: () => ({ home: [status({ id: "1" })], parents: [] }),
        home: [status({ id: "2" }), status({ id: "1" })],
    });
    app.checks.failHome = true;
    await app.session.start(known);
    await settle();

    app.checks.fail = false;
    app.checks.failHome = false;
    await app.session.retry();
    await settle();

    const home = app.started[0]?.store.store.existingFeed("home");
    assertEquals([home?.incoming, home?.cached, home?.stale], [["2"], false, false]);
});

Deno.test("an account with nothing saved doesn't have its home asked for", async () => {
    using app = world({ stored: [alice, bob], savedHome: () => undefined });

    await app.session.start();
    await settle();

    assertEquals(app.started[0]?.store.store.existingFeed("home")?.settled, false);
    assertEquals(app.requested.includes("/api/v1/timelines/home"), false);
});
