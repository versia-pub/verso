import { assertEquals } from "@std/assert";
import { addAccount, currentAccount, listAccounts } from "./accounts.ts";
import type { SessionContext } from "./context.ts";
import { SessionController, type SessionSnapshot } from "./controller.ts";
import { credentials, fakeInstance, type Reply, testContext } from "./testing.ts";

const alice = { id: "1", acct: "alice", token: "token-a" };
const bob = { id: "2", acct: "bob", token: "token-b" };
const verify = "GET /api/v1/accounts/verify_credentials";
const revoke = "POST /oauth/revoke";

/** A controller on `context`, with the snapshots it reported. */
const controllerOn = (context: SessionContext, assign: (url: URL) => void = () => {}) => {
    const snapshots: SessionSnapshot[] = [];
    const controller = new SessionController(context, assign, (s) => snapshots.push(s));

    return { controller, snapshots };
};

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
    const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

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
    const { controller } = controllerOn(context);

    await Promise.all([controller.start(), controller.start()]);
    await controller.start();

    assertEquals(verifies(context), 1);
    assertEquals(controller.snapshot.account?.acct, "bob");
    assertEquals(controller.snapshot.currentId, "2");
    assertEquals(controller.snapshot.accounts, [alice, bob]);
    assertEquals(controller.snapshot.loading, false);
});

Deno.test("starting with no accounts ends loading without asking the instance", async () => {
    const context = testContext();
    const { controller } = controllerOn(context);

    await controller.start();

    assertEquals(verifies(context), 0);
    assertEquals(controller.snapshot.loading, false);
    assertEquals(controller.snapshot.currentId, undefined);
});

Deno.test("every change is reported with the new snapshot", async () => {
    const context = testContext({ [verify]: credentials("1", "alice") });
    addAccount(context, alice);
    const { controller, snapshots } = controllerOn(context);

    await controller.start();

    assertEquals(snapshots.map(({ pending }) => pending), [true, false]);
    assertEquals(snapshots.at(-1), controller.snapshot);
});

Deno.test("an action is pending until it ends", async () => {
    const { context, answer } = gatedContext();
    addAccount(context, alice);
    const { controller } = controllerOn(context);

    const started = controller.start();
    await answer("token-a", credentials("1", "alice"));

    assertEquals(controller.snapshot.pending, false);
    await started;
});

Deno.test("switching checks only the account switched to", async () => {
    const context = testContext({ [verify]: credentials("1", "alice") });
    addAccount(context, alice);
    addAccount(context, bob);
    const { controller } = controllerOn(context);

    await controller.switchTo("1");

    assertEquals(verifies(context), 1);
    assertEquals(context.seen[0].headers.get("authorization")?.endsWith("token-a"), true);
    assertEquals(controller.snapshot.account?.acct, "alice");
    assertEquals(controller.snapshot.currentId, "1");
});

Deno.test("switching to an unknown account reports the error and keeps the current one", async () => {
    const context = testContext({ [verify]: credentials("2", "bob") });
    addAccount(context, bob);
    const { controller } = controllerOn(context);
    await controller.start();

    await controller.switchTo("9");

    assertEquals(controller.snapshot.error, "There is no signed-in account 9");
    assertEquals(controller.snapshot.currentId, "2");
    assertEquals(controller.snapshot.account?.acct, "bob");
    assertEquals(controller.snapshot.pending, false);
});

Deno.test("logging out of an account that isn't current makes no check", async () => {
    const context = testContext({ [verify]: credentials("2", "bob"), [revoke]: {} });
    addAccount(context, alice);
    addAccount(context, bob);
    const { controller } = controllerOn(context);
    await controller.start();

    await controller.logout("1");

    assertEquals(verifies(context), 1);
    assertEquals(controller.snapshot.accounts, [bob]);
    assertEquals(controller.snapshot.account?.acct, "bob");
    assertEquals(controller.snapshot.error, undefined);
});

Deno.test("logging out of the current account checks the next one", async () => {
    let asked = 0;
    const context = testContext({
        [verify]: () => credentials(++asked === 1 ? "2" : "1", asked === 1 ? "bob" : "alice"),
        [revoke]: {},
    });
    addAccount(context, alice);
    addAccount(context, bob);
    const { controller } = controllerOn(context);
    await controller.start();

    await controller.logout("2");

    assertEquals(verifies(context), 2);
    assertEquals(controller.snapshot.account?.acct, "alice");
    assertEquals(controller.snapshot.currentId, "1");
});

Deno.test("logging out of the only account leaves nobody signed in", async () => {
    const context = testContext({ [verify]: credentials("1", "alice"), [revoke]: {} });
    addAccount(context, alice);
    const { controller } = controllerOn(context);
    await controller.start();

    await controller.logout("1");

    assertEquals(controller.snapshot.account, undefined);
    assertEquals(controller.snapshot.currentId, undefined);
    assertEquals(controller.snapshot.accounts, []);
});

Deno.test("logging out reports the account gone before its token is revoked", async () => {
    const context = testContext({ [verify]: credentials("2", "bob"), [revoke]: {} });
    addAccount(context, alice);
    addAccount(context, bob);
    const revokedWhenGone: boolean[] = [];
    const controller = new SessionController(context, () => {}, (snapshot) => {
        if (snapshot.currentId === "1") {
            revokedWhenGone.push(context.seen.some(({ url }) => url.pathname === "/oauth/revoke"));
        }
    });
    await controller.start();

    await controller.logout("2");

    assertEquals(revokedWhenGone[0], false);
});

Deno.test("a failed revoke is reported, and the account stays forgotten", async () => {
    const context = testContext({
        [verify]: credentials("1", "alice"),
        [revoke]: { status: 500, body: { error: "Oops" } },
    });
    addAccount(context, alice);
    addAccount(context, bob);
    const { controller } = controllerOn(context);
    await controller.start();

    await controller.logout("2");

    assertEquals(controller.snapshot.error?.includes("500"), true);
    assertEquals(controller.snapshot.accounts, [alice]);
});

Deno.test("a failed check at start keeps the stored accounts and reports the error", async () => {
    const context = testContext({ [verify]: { status: 503, body: { error: "Busy" } } });
    addAccount(context, alice);
    const { controller } = controllerOn(context);

    await controller.start();

    assertEquals(controller.snapshot.account, undefined);
    assertEquals(controller.snapshot.error?.includes("503"), true);
    assertEquals(controller.snapshot.currentId, "1");
    assertEquals(controller.snapshot.accounts, [alice]);
    assertEquals(controller.snapshot.loading, false);
});

Deno.test("a failed check keeps the account already held", async () => {
    let fail = false;
    const context = testContext({
        [verify]: () => fail ? { status: 503, body: { error: "Busy" } } : credentials("1", "alice"),
    });
    addAccount(context, alice);
    const { controller } = controllerOn(context);
    await controller.start();

    fail = true;
    await controller.retry();

    assertEquals(controller.snapshot.account?.acct, "alice");
    assertEquals(controller.snapshot.error?.includes("503"), true);
});

Deno.test("a failed check of a switched-to account doesn't keep the previous one", async () => {
    let failing = false;
    const context = testContext({
        [verify]: () =>
            failing ? { status: 503, body: { error: "Busy" } } : credentials("1", "alice"),
    });
    addAccount(context, bob);
    addAccount(context, alice);
    const { controller } = controllerOn(context);
    await controller.start();

    failing = true;
    await controller.switchTo("2");

    assertEquals(controller.snapshot.currentId, "2");
    assertEquals(controller.snapshot.account, undefined);
    assertEquals(controller.snapshot.error?.includes("503"), true);
});

Deno.test("retrying checks the current account again and clears the error", async () => {
    let asked = 0;
    const context = testContext({
        [verify]: () =>
            ++asked <= 3 ? { status: 503, body: { error: "Busy" } } : credentials("1", "alice"),
    });
    addAccount(context, alice);
    const { controller } = controllerOn(context);
    await controller.start();

    await controller.retry();

    assertEquals(controller.snapshot.account?.acct, "alice");
    assertEquals(controller.snapshot.error, undefined);
});

Deno.test("an error from logging in is reported, and the next action clears it", async () => {
    const context = testContext({ [verify]: credentials("1", "alice") });
    context.pending.setItem = () => {
        throw new Error("Storage is full");
    };
    addAccount(context, alice);
    const { controller } = controllerOn(context);

    await controller.login("/");

    assertEquals(controller.snapshot.error, "Storage is full");

    await controller.start();

    assertEquals(controller.snapshot.error, undefined);
});

Deno.test("logging in sends the user to the instance's authorization page", async () => {
    const context = testContext();
    const sent: URL[] = [];
    const { controller } = controllerOn(context, (url) => sent.push(url));

    await controller.login("/lists");

    assertEquals(sent.length, 1);
    assertEquals(sent[0].pathname, "/oauth/authorize");
    assertEquals(controller.snapshot.error, undefined);
});

Deno.test("when switches overlap, the last one wins whichever check ends last", async () => {
    const { context, answer, flush } = gatedContext();
    addAccount(context, alice);
    addAccount(context, bob);
    const { controller } = controllerOn(context);

    const toAlice = controller.switchTo("1");
    await flush();
    const toBob = controller.switchTo("2");
    await answer("token-b", credentials("2", "bob"));

    assertEquals(controller.snapshot.account?.acct, "bob");
    assertEquals(controller.snapshot.pending, false);

    await answer("token-a", credentials("1", "alice"));
    await Promise.all([toAlice, toBob]);

    assertEquals(controller.snapshot.account?.acct, "bob");
    assertEquals(controller.snapshot.currentId, "2");
    assertEquals(currentAccount(context)?.id, "2");
});

Deno.test("an older action that fails after a newer one reports no error", async () => {
    const { context, answer, flush } = gatedContext();
    addAccount(context, alice);
    addAccount(context, bob);
    const { controller } = controllerOn(context);

    const toAlice = controller.switchTo("1");
    await flush();
    const toBob = controller.switchTo("2");
    await answer("token-b", credentials("2", "bob"));
    for (let attempt = 0; attempt < 3; attempt++) {
        await answer("token-a", { status: 503, body: { error: "Busy" } });
    }
    await Promise.all([toAlice, toBob]);

    assertEquals(controller.snapshot.error, undefined);
    assertEquals(controller.snapshot.account?.acct, "bob");
});

Deno.test("logging out another account during a switch still ends on the account switched to", async () => {
    const { context, answer } = gatedContext();
    addAccount(context, alice);
    addAccount(context, bob);
    const { controller } = controllerOn(context);

    const toAlice = controller.switchTo("1");
    const loggingOut = controller.logout("2");
    await answer("token-a", credentials("1", "alice"));
    await answer("token-a", credentials("1", "alice"));
    await Promise.all([toAlice, loggingOut]);

    assertEquals(controller.snapshot.account?.acct, "alice");
    assertEquals(controller.snapshot.accounts, [alice]);
    assertEquals(controller.snapshot.pending, false);
    assertEquals(listAccounts(context), [alice]);
});
