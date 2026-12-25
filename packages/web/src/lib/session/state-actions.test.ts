import { assertEquals } from "@std/assert";
import { importRunes } from "../testing/runes.ts";
import { addAccount, currentAccount, listAccounts } from "./accounts.ts";
import type { SessionContext } from "./context.ts";
import { credentials, fakeInstance, type Reply, testContext } from "./testing.ts";

const { Session } = await importRunes<typeof import("./state.svelte.ts")>(
    import.meta.resolve("./state.svelte.ts"),
);

const alice = { id: "1", acct: "alice", token: "token-a" };
const bob = { id: "2", acct: "bob", token: "token-b" };
const verify = "GET /api/v1/accounts/verify_credentials";
const revoke = "POST /oauth/revoke";

/** A session on `context`, which goes nowhere unless `assign` says so. */
const sessionOn = (context: SessionContext, assign: (url: URL) => void = () => {}) =>
    new Session(context, assign);

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** The number of `verify_credentials` requests the instance saw. */
const verifies = (context: { readonly seen: readonly { readonly url: URL }[] }): number =>
    context.seen.filter(({ url }) => url.pathname === "/api/v1/accounts/verify_credentials")
        .length;

/** A context whose `verify_credentials` requests wait until `answer` is called for them. */
const gatedContext = () => {
    const waiting: { readonly token: string; readonly resolve: (reply: Reply) => void }[] = [];
    const base = testContext();
    const { fetch: instanceFetch } = fakeInstance({ [revoke]: {} });
    const fetch = (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
        const url = new URL(input instanceof Request ? input.url : input);
        if (url.pathname !== "/api/v1/accounts/verify_credentials") {
            return instanceFetch(input, init);
        }

        const token = new Headers(init?.headers).get("authorization") ?? "";

        return new Promise((resolve) => {
            waiting.push({
                token,
                resolve: ({ status = 200, body = {} }) => resolve(Response.json(body, { status })),
            });
        });
    };

    return {
        context: { ...base, fetch },
        /** Lets requests that are about to be made get made. */
        flush,
        /** Answers the oldest waiting request that was made with `token`. */
        answer: async (token: string, reply: Reply): Promise<void> => {
            await flush();
            const index = waiting.findIndex((request) => request.token.endsWith(token));
            if (index < 0) throw new Error(`No request waits for ${token}`);

            waiting.splice(index, 1)[0].resolve(reply);
            await flush();
        },
    };
};

Deno.test("starting checks the stored accounts once, however often it is called", async () => {
    const context = testContext({ [verify]: credentials("2", "bob") });
    addAccount(context, alice);
    addAccount(context, bob);
    const session = sessionOn(context);

    await Promise.all([session.start(), session.start()]);
    await session.start();

    assertEquals(verifies(context), 1);
    assertEquals(session.account?.acct, "bob");
    assertEquals(session.currentId, "2");
    assertEquals(session.accounts, [alice, bob]);
    assertEquals(session.loading, false);
});

Deno.test("starting with no accounts ends loading without asking the instance", async () => {
    const context = testContext();
    const session = sessionOn(context);

    await session.start();

    assertEquals(verifies(context), 0);
    assertEquals(session.loading, false);
    assertEquals(session.currentId, undefined);
});

Deno.test("an action is pending until it ends", async () => {
    const { context, answer } = gatedContext();
    addAccount(context, alice);
    const session = sessionOn(context);

    const started = session.start();
    assertEquals(session.pending, true);
    await answer("token-a", credentials("1", "alice"));

    assertEquals(session.pending, false);
    await started;
});

Deno.test("switching checks only the account switched to", async () => {
    const context = testContext({ [verify]: credentials("1", "alice") });
    addAccount(context, alice);
    addAccount(context, bob);
    const session = sessionOn(context);

    await session.switchTo("1");

    assertEquals(verifies(context), 1);
    assertEquals(context.seen[0].headers.get("authorization")?.endsWith("token-a"), true);
    assertEquals(session.account?.acct, "alice");
    assertEquals(session.currentId, "1");
});

Deno.test("switching to an unknown account reports the error and keeps the current one", async () => {
    const context = testContext({ [verify]: credentials("2", "bob") });
    addAccount(context, bob);
    const session = sessionOn(context);
    await session.start();

    await session.switchTo("9");

    assertEquals(session.error, "There is no signed-in account 9");
    assertEquals(session.currentId, "2");
    assertEquals(session.account?.acct, "bob");
    assertEquals(session.pending, false);
});

Deno.test("logging out of an account that isn't current makes no check", async () => {
    const context = testContext({ [verify]: credentials("2", "bob"), [revoke]: {} });
    addAccount(context, alice);
    addAccount(context, bob);
    const session = sessionOn(context);
    await session.start();

    await session.logout("1");

    assertEquals(verifies(context), 1);
    assertEquals(session.accounts, [bob]);
    assertEquals(session.account?.acct, "bob");
    assertEquals(session.error, undefined);
});

Deno.test("logging out of the current account checks the next one", async () => {
    let asked = 0;
    const context = testContext({
        [verify]: () => credentials(++asked === 1 ? "2" : "1", asked === 1 ? "bob" : "alice"),
        [revoke]: {},
    });
    addAccount(context, alice);
    addAccount(context, bob);
    const session = sessionOn(context);
    await session.start();

    await session.logout("2");

    assertEquals(verifies(context), 2);
    assertEquals(session.account?.acct, "alice");
    assertEquals(session.currentId, "1");
});

Deno.test("logging out of the only account leaves nobody signed in", async () => {
    const context = testContext({ [verify]: credentials("1", "alice"), [revoke]: {} });
    addAccount(context, alice);
    const session = sessionOn(context);
    await session.start();

    await session.logout("1");

    assertEquals(session.account, undefined);
    assertEquals(session.currentId, undefined);
    assertEquals(session.accounts, []);
});

Deno.test("logging out drops the account a task before its token is revoked", async () => {
    const context = testContext({ [verify]: credentials("2", "bob"), [revoke]: {} });
    addAccount(context, alice);
    addAccount(context, bob);
    const session = sessionOn(context);
    await session.start();
    const revoked = (): boolean => context.seen.some(({ url }) => url.pathname === "/oauth/revoke");

    const loggedOut = session.logout("2");
    // Effects that close the account's connection run in these microtasks.
    for (let tick = 0; tick < 100; tick++) await undefined;

    assertEquals([session.currentId, revoked()], ["1", false]);

    await loggedOut;

    assertEquals(revoked(), true);
});

Deno.test("a failed revoke is reported, and the account stays forgotten", async () => {
    const context = testContext({
        [verify]: credentials("1", "alice"),
        [revoke]: { status: 500, body: { error: "Oops" } },
    });
    addAccount(context, alice);
    addAccount(context, bob);
    const session = sessionOn(context);
    await session.start();

    await session.logout("2");

    assertEquals(session.error?.includes("500"), true);
    assertEquals(session.accounts, [alice]);
});

Deno.test("a failed check at start keeps the stored accounts and reports the error", async () => {
    const context = testContext({ [verify]: { status: 503, body: { error: "Busy" } } });
    addAccount(context, alice);
    const session = sessionOn(context);

    await session.start();

    assertEquals(session.account, undefined);
    assertEquals(session.error?.includes("503"), true);
    assertEquals(session.currentId, "1");
    assertEquals(session.accounts, [alice]);
    assertEquals(session.loading, false);
});

Deno.test("a failed check keeps the account already held", async () => {
    let fail = false;
    const context = testContext({
        [verify]: () => fail ? { status: 503, body: { error: "Busy" } } : credentials("1", "alice"),
    });
    addAccount(context, alice);
    const session = sessionOn(context);
    await session.start();

    fail = true;
    await session.retry();

    assertEquals(session.account?.acct, "alice");
    assertEquals(session.error?.includes("503"), true);
});

Deno.test("a failed check of a switched-to account doesn't keep the previous one", async () => {
    let failing = false;
    const context = testContext({
        [verify]: () =>
            failing ? { status: 503, body: { error: "Busy" } } : credentials("1", "alice"),
    });
    addAccount(context, bob);
    addAccount(context, alice);
    const session = sessionOn(context);
    await session.start();

    failing = true;
    await session.switchTo("2");

    assertEquals(session.currentId, "2");
    assertEquals(session.account, undefined);
    assertEquals(session.error?.includes("503"), true);
});

Deno.test("retrying checks the current account again and clears the error", async () => {
    let asked = 0;
    const context = testContext({
        [verify]: () =>
            ++asked <= 3 ? { status: 503, body: { error: "Busy" } } : credentials("1", "alice"),
    });
    addAccount(context, alice);
    const session = sessionOn(context);
    await session.start();

    await session.retry();

    assertEquals(session.account?.acct, "alice");
    assertEquals(session.error, undefined);
});

Deno.test("an error from logging in is reported, and the next action clears it", async () => {
    const context = testContext({ [verify]: credentials("1", "alice") });
    context.pending.setItem = () => {
        throw new Error("Storage is full");
    };
    addAccount(context, alice);
    const session = sessionOn(context);

    await session.login("/");

    assertEquals(session.error, "Storage is full");

    await session.start();

    assertEquals(session.error, undefined);
});

Deno.test("logging in sends the user to the instance's authorization page", async () => {
    const context = testContext();
    const sent: URL[] = [];
    const session = sessionOn(context, (url) => sent.push(url));

    await session.login("/lists");

    assertEquals(sent.length, 1);
    assertEquals(sent[0].pathname, "/oauth/authorize");
    assertEquals(session.error, undefined);
});

Deno.test("when switches overlap, the last one wins whichever check ends last", async () => {
    const { context, answer, flush } = gatedContext();
    addAccount(context, alice);
    addAccount(context, bob);
    const session = sessionOn(context);

    const toAlice = session.switchTo("1");
    await flush();
    const toBob = session.switchTo("2");
    await answer("token-b", credentials("2", "bob"));

    assertEquals(session.account?.acct, "bob");
    assertEquals(session.pending, false);

    await answer("token-a", credentials("1", "alice"));
    await Promise.all([toAlice, toBob]);

    assertEquals(session.account?.acct, "bob");
    assertEquals(session.currentId, "2");
    assertEquals(currentAccount(context)?.id, "2");
});

Deno.test("an older action that fails after a newer one reports no error", async () => {
    const { context, answer, flush } = gatedContext();
    addAccount(context, alice);
    addAccount(context, bob);
    const session = sessionOn(context);

    const toAlice = session.switchTo("1");
    await flush();
    const toBob = session.switchTo("2");
    await answer("token-b", credentials("2", "bob"));
    for (let attempt = 0; attempt < 3; attempt++) {
        await answer("token-a", { status: 503, body: { error: "Busy" } });
    }
    await Promise.all([toAlice, toBob]);

    assertEquals(session.error, undefined);
    assertEquals(session.account?.acct, "bob");
});

Deno.test("logging out another account during a switch still ends on the account switched to", async () => {
    const { context, answer } = gatedContext();
    addAccount(context, alice);
    addAccount(context, bob);
    const session = sessionOn(context);

    const toAlice = session.switchTo("1");
    const loggingOut = session.logout("2");
    await answer("token-a", credentials("1", "alice"));
    await answer("token-a", credentials("1", "alice"));
    await Promise.all([toAlice, loggingOut]);

    assertEquals(session.account?.acct, "alice");
    assertEquals(session.accounts, [alice]);
    assertEquals(session.pending, false);
    assertEquals(listAccounts(context), [alice]);
});
