import { assertEquals } from "@std/assert";
import { credentialAccount } from "../api/testing.ts";
import { addAccount, listAccounts, switchTo } from "./accounts.ts";
import { SessionController, type SessionSnapshot } from "./controller.ts";
import { credentials, type Reply, testContext } from "./testing.ts";

const alice = { id: "1", acct: "alice", token: "token-a" };
const bob = { id: "2", acct: "bob", token: "token-b" };
const known = credentialAccount({ id: alice.id, acct: alice.acct });
const down: Reply = { status: 500, body: { error: "down" } };
const refused: Reply = { status: 401, body: { error: "no" } };

/**
 * A controller with `stored` accounts, whose checks wait until `answer` is called for them.
 * Revoking a token answers with the status `revoked`, and going to the login page throws.
 */
const gated = (stored: readonly (typeof alice)[] = [alice], revoked = 200) => {
    const waiting: { readonly token: string; readonly resolve: (reply: Reply) => void }[] = [];
    const context = {
        ...testContext(),
        fetch: (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
            const url = new URL(input instanceof Request ? input.url : input);
            if (url.pathname === "/oauth/revoke") {
                return Promise.resolve(Response.json({}, { status: revoked }));
            }

            const token = new Headers(init?.headers).get("authorization") ?? "";

            return new Promise((resolve) => {
                waiting.push({
                    token,
                    resolve: ({ status = 200, body = {} }) =>
                        resolve(Response.json(body, { status })),
                });
            });
        },
    };
    for (const account of stored) addAccount(context, account);
    if (stored[0] !== undefined) switchTo(context, stored[0].id);

    const snapshots: SessionSnapshot[] = [];
    const controller = new SessionController(
        context,
        () => {
            throw new Error("blocked");
        },
        (s) => snapshots.push(s),
    );
    const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

    return {
        context,
        controller,
        snapshots,
        flush,
        waiting: () => waiting.length,
        /** Answers the oldest waiting check that was made with `token`. */
        answer: async (token: string, reply: Reply): Promise<void> => {
            await flush();
            const index = waiting.findIndex((request) => request.token.endsWith(token));
            const [request] = index < 0 ? [] : waiting.splice(index, 1);
            if (request === undefined) throw new Error(`No request waits for ${token}`);

            request.resolve(reply);
            await flush();
        },
    };
};

/** What a snapshot says of the account. */
const view = ({ account, confirmed, currentId }: SessionSnapshot) => [
    account?.id,
    confirmed,
    currentId,
];

Deno.test("a known current account is reported before it is checked", async () => {
    const { controller, snapshots, answer } = gated();

    const started = controller.start(known);

    const [first] = snapshots;
    assertEquals(first?.account, known);
    assertEquals(first?.accounts, [alice]);
    assertEquals([first?.loading, first?.confirmed, first?.currentId], [false, false, "1"]);

    await answer("token-a", credentials("1", "alice"));
    await started;

    assertEquals(view(controller.snapshot), ["1", true, "1"]);
});

Deno.test("a known account that isn't the current one is ignored", async () => {
    const { controller, snapshots, answer } = gated([bob, alice]);

    const started = controller.start(known);

    assertEquals(snapshots.map(({ account, loading }) => [account, loading]), [[undefined, true]]);
    await answer("token-b", credentials("2", "bob"));
    await started;
});

Deno.test("a known account with nothing stored is ignored", async () => {
    const { controller, snapshots } = gated([]);

    await controller.start(known);

    assertEquals(snapshots.map(({ account }) => account), [undefined, undefined]);
    assertEquals(view(controller.snapshot), [undefined, false, undefined]);
});

Deno.test("a failed check keeps the known account, unconfirmed, until a retry", async () => {
    const { controller, answer } = gated();
    const started = controller.start(known);
    for (let attempt = 0; attempt < 3; attempt++) await answer("token-a", down);
    await started;

    assertEquals(view(controller.snapshot), ["1", false, "1"]);
    assertEquals(controller.snapshot.error !== undefined, true);

    const retried = controller.retry();
    await answer("token-a", credentials("1", "alice"));
    await retried;

    assertEquals(view(controller.snapshot), ["1", true, "1"]);
    assertEquals(controller.snapshot.error, undefined);
});

Deno.test("a login that fails after an unreached check has its own error", async () => {
    const { controller, answer } = gated();
    const started = controller.start(known);
    for (let attempt = 0; attempt < 3; attempt++) await answer("token-a", down);
    await started;

    await controller.login("/");

    assertEquals([controller.snapshot.error, controller.snapshot.unreached], ["blocked", false]);
});

Deno.test("a refused known account falls to the next account", async () => {
    const { context, controller, answer } = gated([alice, bob]);

    const started = controller.start(known);
    await answer("token-a", refused);
    await answer("token-b", credentials("2", "bob"));
    await started;

    assertEquals(view(controller.snapshot), ["2", true, "2"]);
    assertEquals(listAccounts(context), [bob]);
});

Deno.test("a refused known account with no other leaves nobody signed in", async () => {
    const { controller, answer } = gated();

    const started = controller.start(known);
    await answer("token-a", refused);
    await started;

    assertEquals(view(controller.snapshot), [undefined, false, undefined]);
});

Deno.test("signing out of another account during the check checks the current one again", async () => {
    const { controller, answer, flush, waiting } = gated([alice, bob]);
    const started = controller.start(known);
    await flush();

    const signedOut = controller.logout(bob.id);
    await flush();
    await flush();
    const checks = waiting();
    await answer("token-a", credentials("1", "alice"));
    await answer("token-a", credentials("1", "alice"));
    await Promise.all([started, signedOut]);

    assertEquals(checks, 2);
    assertEquals(view(controller.snapshot), ["1", true, "1"]);
});

Deno.test("a failed revoke is reported over the check that fails after it", async () => {
    const { controller, answer } = gated([alice, bob], 403);
    const started = controller.start(known);
    for (let attempt = 0; attempt < 3; attempt++) await answer("token-a", down);
    await started;
    const unreached = [controller.snapshot.unreached];

    const signedOut = controller.logout(bob.id);
    for (let attempt = 0; attempt < 3; attempt++) await answer("token-a", down);
    await signedOut;
    unreached.push(controller.snapshot.unreached);

    assertEquals(unreached, [true, false]);
    assertEquals(controller.snapshot.error?.includes("403"), true);
    assertEquals(view(controller.snapshot), ["1", false, "1"]);
});

Deno.test("switching during the check gives the account switched to", async () => {
    const { controller, answer, flush } = gated([alice, bob]);
    const started = controller.start(known);
    await flush();

    const switched = controller.switchTo(bob.id);
    await answer("token-b", credentials("2", "bob"));
    await answer("token-a", credentials("1", "alice"));
    await Promise.all([started, switched]);

    assertEquals(view(controller.snapshot), ["2", true, "2"]);
});

Deno.test("an account that another tab replaces during its check isn't confirmed", async () => {
    const { context, controller, answer, flush } = gated([alice, bob]);
    const started = controller.start(known);
    await flush();

    switchTo(context, bob.id);
    await answer("token-a", credentials("1", "alice"));
    await started;

    assertEquals(view(controller.snapshot), [undefined, false, "2"]);
});

Deno.test("a refused account is dropped from the snapshot while the next one is checked", async () => {
    const { controller, answer, waiting } = gated([alice, bob]);
    const started = controller.start(known);

    await answer("token-a", refused);

    assertEquals(waiting(), 1);
    assertEquals(view(controller.snapshot), [undefined, false, "2"]);
    assertEquals(controller.snapshot.accounts, [bob]);

    await answer("token-b", credentials("2", "bob"));
    await started;
});

Deno.test("a replaced action's refusal reports only what is stored", async () => {
    const { controller, answer, flush } = gated([alice, bob]);
    const started = controller.start(known);
    await flush();
    const retried = controller.retry();

    await answer("token-a", refused);

    assertEquals(view(controller.snapshot), ["1", false, "2"]);
    assertEquals(controller.snapshot.accounts, [bob]);

    await answer("token-a", refused);
    await answer("token-b", credentials("2", "bob"));
    await answer("token-b", credentials("2", "bob"));
    await Promise.all([started, retried]);
});
