import { assertEquals, assertRejects } from "@std/assert";
import { addAccount, currentAccount, listAccounts } from "./accounts.ts";
import { logout, restore } from "./session.ts";
import { credentials, testContext } from "./testing.ts";

const alice = { id: "1", acct: "alice", token: "token-a" };
const bob = { id: "2", acct: "bob", token: "token-b" };
const verify = "GET /api/v1/accounts/verify_credentials";

Deno.test("restoring with no account gives none, without asking the instance", async () => {
    const context = testContext();

    assertEquals(await restore(context), undefined);
    assertEquals(context.seen, []);
});

Deno.test("restoring checks the current account's token", async () => {
    const context = testContext({ [verify]: credentials("2", "bob") });
    addAccount(context, alice);
    addAccount(context, bob);

    const account = await restore(context);

    assertEquals(account?.acct, "bob");
    assertEquals(context.seen.length, 1);
});

Deno.test("restoring forgets an account whose token is refused and tries the next", async () => {
    let asked = 0;
    const context = testContext({
        [verify]: () =>
            ++asked === 1
                ? { status: 401, body: { error: "The access token is invalid" } }
                : credentials("1", "alice"),
    });
    addAccount(context, alice);
    addAccount(context, bob);

    const account = await restore(context);

    assertEquals(account?.acct, "alice");
    assertEquals(listAccounts(context), [alice]);
    assertEquals(currentAccount(context), alice);
});

Deno.test("restoring with every token refused leaves no accounts", async () => {
    const context = testContext({ [verify]: { status: 401, body: { error: "invalid" } } });
    addAccount(context, alice);
    addAccount(context, bob);

    assertEquals(await restore(context), undefined);
    assertEquals(listAccounts(context), []);
});

Deno.test("restoring keeps the account when the instance fails another way", async () => {
    const context = testContext({ [verify]: { status: 500, body: { error: "Oops" } } });
    addAccount(context, alice);

    await assertRejects(() => restore(context), Error, "500");
    assertEquals(listAccounts(context), [alice]);
});

Deno.test("restoring tries again after a failure, waiting 1 s then 2 s", async () => {
    let asked = 0;
    const context = testContext({
        [verify]: () =>
            ++asked < 3 ? { status: 503, body: { error: "Busy" } } : credentials("1", "alice"),
    });
    addAccount(context, alice);

    const account = await restore(context);

    assertEquals(account?.acct, "alice");
    assertEquals(asked, 3);
    assertEquals(context.sleeps, [1000, 2000]);
});

Deno.test("restoring gives up with the last error after three failures", async () => {
    let asked = 0;
    const context = testContext({
        [verify]: () => ({ status: 500 + ++asked, body: { error: "Oops" } }),
    });
    addAccount(context, alice);

    await assertRejects(() => restore(context), Error, "503");
    assertEquals(asked, 3);
    assertEquals(context.sleeps, [1000, 2000]);
});

Deno.test("restoring doesn't wait or retry when a token is refused", async () => {
    let asked = 0;
    const context = testContext({
        [verify]: () => (++asked, { status: 401, body: { error: "invalid" } }),
    });
    addAccount(context, alice);
    addAccount(context, bob);

    await restore(context);

    assertEquals(asked, 2);
    assertEquals(context.sleeps, []);
});

Deno.test("logging out forgets the account and revokes its token", async () => {
    const context = testContext({ "POST /oauth/revoke": {} });
    addAccount(context, alice);
    addAccount(context, bob);

    await logout(context, "2");

    assertEquals(listAccounts(context), [alice]);
    assertEquals(currentAccount(context), alice);
    const body = new URLSearchParams(context.seen[0].body);
    assertEquals(body.get("token"), "token-b");
    assertEquals(body.get("client_id"), "verso-web");
});

Deno.test("logging out of an account that is not current keeps the current one", async () => {
    const context = testContext({ "POST /oauth/revoke": {} });
    addAccount(context, alice);
    addAccount(context, bob);

    await logout(context, "1");

    assertEquals(listAccounts(context), [bob]);
    assertEquals(currentAccount(context), bob);
});

Deno.test("logging out of the current account makes the next stored one current", async () => {
    const context = testContext({ "POST /oauth/revoke": {} });
    addAccount(context, alice);
    addAccount(context, bob);

    await logout(context, "2");

    assertEquals(currentAccount(context), alice);
});

Deno.test("revoking sends no authorization header", async () => {
    const context = testContext({ "POST /oauth/revoke": {} });
    addAccount(context, alice);

    await logout(context, "1");

    assertEquals(context.seen[0].headers.has("authorization"), false);
});

Deno.test("an account stays forgotten when revoking its token fails", async () => {
    const context = testContext({
        "POST /oauth/revoke": { status: 500, body: { error: "Oops" } },
    });
    addAccount(context, alice);

    await assertRejects(() => logout(context, "1"), Error, "500");
    assertEquals(listAccounts(context), []);
});

Deno.test("logging out of an unknown account fails", async () => {
    const context = testContext();

    await assertRejects(() => logout(context, "9"), Error, "no signed-in account 9");
    assertEquals(context.seen, []);
});
