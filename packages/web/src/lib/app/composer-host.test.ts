import { assertEquals, assertStrictEquals } from "@std/assert";
import { settle } from "../live/testing.ts";
import { addAccount } from "../session/accounts.ts";
import { credentials, testContext } from "../session/testing.ts";
import { importRunes } from "../testing/runes.ts";

const { ComposerHost } = await importRunes<typeof import("./composer-host.svelte.ts")>(
    import.meta.resolve("./composer-host.svelte.ts"),
);
const { Session } = await importRunes<typeof import("../session/state.svelte.ts")>(
    import.meta.resolve("../session/state.svelte.ts"),
);
const { inRoot } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

const alice = { id: "1", acct: "alice", token: "token-a" };

/** An element, as far as the host cares: it only hands it back. */
const element = (id: string): Element => ({ id }) as unknown as Element;

/** The fake `document` the host reads the focused element from. */
const fakeDocument: { activeElement: Element | null; readonly body: Element } = {
    activeElement: null,
    body: element("body"),
};

/** A host for a visitor signed in as alice. Disposing ends its effect and the fake `document`. */
const setup = async () => {
    const context = testContext({
        "GET /api/v1/accounts/verify_credentials": credentials("1", "alice"),
        "POST /oauth/revoke": {},
    });
    addAccount(context, alice);
    const session = new Session(context, () => {});
    await session.start();

    fakeDocument.activeElement = null;
    Object.defineProperty(globalThis, "document", {
        value: fakeDocument,
        configurable: true,
        writable: true,
    });
    let host!: InstanceType<typeof ComposerHost>;
    const dispose = inRoot(() => host = new ComposerHost(session));
    await settle();

    return {
        host,
        session,
        focus: (active: Element | null): void => void (fakeDocument.activeElement = active),
        [Symbol.dispose]: (): void => {
            dispose();
            Reflect.deleteProperty(globalThis, "document");
        },
    };
};

Deno.test("opening shows the composer for the target, with the focused element as opener", async () => {
    using app = await setup();
    const { host } = app;
    const opener = element("button");
    app.focus(opener);
    const target = { text: "Hi" };

    host.open(target);

    assertEquals(host.composing?.id, 1);
    assertStrictEquals(host.composing?.target, target);
    assertStrictEquals(host.composing?.opener, opener);
});

Deno.test("the body isn't an opener, as it can't take focus back", async () => {
    using app = await setup();
    const { host } = app;
    app.focus(fakeDocument.body);

    host.open();

    assertEquals(host.composing?.opener, null);
});

Deno.test("it is open from opening until it is closed", async () => {
    using app = await setup();
    const { host } = app;

    const before = host.isOpen;
    host.open();
    const during = host.isOpen;
    host.ended("closed");

    assertEquals([before, during, host.isOpen], [false, true, false]);
});

Deno.test("opening with no target opens an empty one", async () => {
    using app = await setup();
    const { host } = app;

    host.open();

    assertEquals(host.composing?.target, {});
    assertEquals(host.composing?.opener, null);
});

Deno.test("open works when it is passed around on its own", async () => {
    using app = await setup();
    const { host } = app;
    const { open } = host;

    open({ text: "Hi" });

    assertEquals(host.composing?.target, { text: "Hi" });
});

Deno.test("opening again gives a new id and keeps the first opener", async () => {
    using app = await setup();
    const { host } = app;
    const first = element("first");
    app.focus(first);
    host.open({ text: "one" });
    const before = host.composing;

    app.focus(element("inside the dialog"));
    host.open({ text: "two" });

    assertEquals([before?.id, host.composing?.id], [1, 2]);
    assertEquals(host.composing?.target, { text: "two" });
    assertStrictEquals(host.composing?.opener, first);
});

Deno.test("a closed composer is gone, a removed one is not, and both count as a close", async () => {
    using app = await setup();
    const { host } = app;
    host.open();

    host.ended("removed");

    assertEquals(host.composing?.id, 1);
    assertEquals(host.closes, 1);

    host.ended("closed");

    assertEquals(host.composing, undefined);
    assertEquals(host.closes, 2);
});

Deno.test("ended works when it is passed around on its own", async () => {
    using app = await setup();
    const { host } = app;
    const { ended } = host;
    host.open();

    ended("closed");

    assertEquals(host.composing, undefined);
});

Deno.test("signing out of the last account forgets the open composer", async () => {
    using app = await setup();
    const { host, session } = app;
    host.open();

    await session.logout("1");
    await settle();

    assertEquals(session.signedIn, false);
    assertEquals(host.composing, undefined);
});

Deno.test("a composer opened while signed in stays open until then", async () => {
    using app = await setup();
    const { host } = app;

    host.open();
    await settle();

    assertEquals(host.composing?.id, 1);
});
