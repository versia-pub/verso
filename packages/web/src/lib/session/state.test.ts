import { assertEquals } from "@std/assert";
import { importRunes } from "../testing/runes.ts";
import { addAccount } from "./accounts.ts";
import { credentials, type Reply, testContext } from "./testing.ts";

const { Session } = await importRunes<typeof import("./state.svelte.ts")>(
    import.meta.resolve("./state.svelte.ts"),
);

/** Whether a session expects a signed-in viewer, before and after its check gets `reply`. */
const expectations = async (reply: Reply, stored: boolean): Promise<[boolean, boolean]> => {
    const context = testContext({ "GET /api/v1/accounts/verify_credentials": reply });
    if (stored) addAccount(context, { id: "1", acct: "alice", token: "token-a" });
    const session = new Session(context, () => {});

    const before = session.expectsSignedIn;
    await session.start();

    return [before, session.expectsSignedIn];
};

Deno.test("a stored account is expected to be signed in, and is once its check passes", async () => {
    assertEquals(await expectations(credentials("1", "alice"), true), [true, true]);
});

Deno.test("a stored account the server refuses isn't expected any more", async () => {
    assertEquals(await expectations({ status: 401, body: {} }, true), [true, false]);
});

Deno.test("the stored account is known during the first check, and is gone once refused", async () => {
    const context = testContext({
        "GET /api/v1/accounts/verify_credentials": { status: 401, body: {} },
    });
    addAccount(context, { id: "1", acct: "alice", token: "token-a" });
    const session = new Session(context, () => {});

    const checked = session.start();

    assertEquals(session.current, undefined);
    assertEquals(session.expected?.token, "token-a");

    await checked;

    assertEquals(session.expected, undefined);
});

Deno.test("nobody is expected to be signed in without a stored account", async () => {
    assertEquals(await expectations({}, false), [false, false]);
});
