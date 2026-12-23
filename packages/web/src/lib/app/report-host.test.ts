import { assertEquals, assertStrictEquals } from "@std/assert";
import type { ReportTarget } from "../features/report/report.ts";
import { settle } from "../live/testing.ts";
import { addAccount } from "../session/accounts.ts";
import { credentials, testContext } from "../session/testing.ts";
import { importRunes } from "../testing/runes.ts";

const { ReportHost } = await importRunes<typeof import("./report-host.svelte.ts")>(
    import.meta.resolve("./report-host.svelte.ts"),
);
const { Session } = await importRunes<typeof import("../session/state.svelte.ts")>(
    import.meta.resolve("../session/state.svelte.ts"),
);
const { inRoot } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

const target = (id: string, acct: string): ReportTarget => ({
    account: { id, acct, username: acct, display_name: "", emojis: [], avatar_static: "" },
});
const bob = target("7", "bob");
const carol = target("8", "carol@far.example");

/** A host for a viewer signed in as alice, with a second account stored. Disposing ends its effect. */
const setup = async () => {
    const context = testContext({
        "GET /api/v1/accounts/verify_credentials": credentials("1", "alice"),
        "POST /oauth/revoke": {},
    });
    addAccount(context, { id: "2", acct: "dan", token: "token-d" });
    addAccount(context, { id: "1", acct: "alice", token: "token-a" });
    const session = new Session(context, () => {});
    await session.start();

    let host!: InstanceType<typeof ReportHost>;
    const dispose = inRoot(() => host = new ReportHost(session));
    await settle();

    return { host, session, [Symbol.dispose]: dispose };
};

Deno.test("opening shows the report for the target", async () => {
    using app = await setup();
    const { host } = app;

    host.open(bob);
    await settle();

    assertEquals(host.current?.id, 1);
    assertStrictEquals(host.current?.target, bob);
});

Deno.test("opening again replaces the report with a new one, even for the same target", async () => {
    using app = await setup();
    const { host } = app;
    host.open(bob);

    host.open(carol);
    const second = host.current;
    host.open(carol);

    assertStrictEquals(second?.target, carol);
    assertEquals([second?.id, host.current?.id], [2, 3]);
});

Deno.test("closing forgets the report, also when passed around on its own", async () => {
    using app = await setup();
    const { host } = app;
    const { open, close } = host;
    open(bob);

    close();

    assertEquals(host.current, undefined);
});

Deno.test("switching to another account closes the report", async () => {
    using app = await setup();
    const { host, session } = app;
    host.open(bob);

    await session.switchTo("2");
    await settle();

    assertEquals(session.currentId, "2");
    assertEquals(host.current, undefined);
});

Deno.test("signing out closes the report", async () => {
    using app = await setup();
    const { host, session } = app;
    host.open(bob);

    await session.logout("1");
    await settle();

    assertEquals(host.current, undefined);
});
