import { assertEquals, assertStrictEquals } from "@std/assert";
import { settle } from "../live/testing.ts";
import { addAccount } from "../session/accounts.ts";
import { credentials, testContext } from "../session/testing.ts";
import { importRunes } from "../testing/runes.ts";

const { DialogHost } = await importRunes<typeof import("./dialog-host.svelte.ts")>(
    import.meta.resolve("./dialog-host.svelte.ts"),
);
const { Session } = await importRunes<typeof import("../session/state.svelte.ts")>(
    import.meta.resolve("../session/state.svelte.ts"),
);
const { inRoot } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

type Target = { readonly name: string };
const first: Target = { name: "first" };
const second: Target = { name: "second" };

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

    let host!: InstanceType<typeof DialogHost<Target>>;
    const dispose = inRoot(() => host = new DialogHost<Target>(session));
    await settle();

    return { host, session, [Symbol.dispose]: dispose };
};

Deno.test("opening shows the dialog for the target", async () => {
    using app = await setup();
    const { host } = app;

    host.open(first);
    await settle();

    assertEquals(host.current?.id, 1);
    assertStrictEquals(host.current?.target, first);
});

Deno.test("opening again replaces the dialog with a new one, even for the same target", async () => {
    using app = await setup();
    const { host } = app;
    host.open(first);

    host.open(second);
    const replaced = host.current;
    host.open(second);

    assertStrictEquals(replaced?.target, second);
    assertEquals([replaced?.id, host.current?.id], [2, 3]);
});

Deno.test("closing forgets the dialog, also when passed around on its own", async () => {
    using app = await setup();
    const { host } = app;
    const { open, close } = host;
    open(first);

    close();

    assertEquals(host.current, undefined);
});

Deno.test("switching to another account closes the dialog", async () => {
    using app = await setup();
    const { host, session } = app;
    host.open(first);

    await session.switchTo("2");
    await settle();

    assertEquals(session.currentId, "2");
    assertEquals(host.current, undefined);
});

Deno.test("signing out closes the dialog", async () => {
    using app = await setup();
    const { host, session } = app;
    host.open(first);

    await session.logout("1");
    await settle();

    assertEquals(host.current, undefined);
});
