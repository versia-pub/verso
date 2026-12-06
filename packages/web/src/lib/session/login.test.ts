import { assertEquals, assertRejects } from "@std/assert";
import { addAccount, currentAccount, listAccounts } from "./accounts.ts";
import { finishLogin, LoginError, startLogin } from "./login.ts";
import { credentials, testContext } from "./testing.ts";

const replies = {
    "POST /oauth/token": {
        body: { access_token: "tok", token_type: "Bearer", scope: "read", created_at: 0 },
    },
    "GET /api/v1/accounts/verify_credentials": credentials("1", "alice"),
};

/** The URL the instance sends the user back to, with `extra` in its query. */
const callback = (extra: Record<string, string>): string =>
    `https://social.example/oauth/web-callback?${new URLSearchParams(extra)}`;

Deno.test("starting a login gives the authorization URL and keeps what finishing needs", async () => {
    const context = testContext();

    const url = await startLogin(context, "/@alice");

    assertEquals(url.origin + url.pathname, "https://social.example/oauth/authorize");
    assertEquals(url.searchParams.get("client_id"), "verso-web");
    assertEquals(url.searchParams.get("redirect_uri"), "https://social.example/oauth/web-callback");
    assertEquals(
        url.searchParams.get("scope"),
        "read write follow push profile admin:read admin:write",
    );
    assertEquals(url.searchParams.get("code_challenge_method"), "S256");
    const pending = JSON.parse(context.pending.getItem("verso.pendingLogin") ?? "");
    assertEquals(pending.state, url.searchParams.get("state"));
    assertEquals(pending.returnTo, "/@alice");
    assertEquals(pending.state.length >= 16, true);
});

Deno.test("finishing a login exchanges the code with the verifier and stores the account", async () => {
    const context = testContext(replies);
    const url = await startLogin(context, "/@alice");
    const { verifier } = JSON.parse(context.pending.getItem("verso.pendingLogin") ?? "");

    const returnTo = await finishLogin(
        context,
        callback({ code: "c0de", state: url.searchParams.get("state") ?? "" }),
    );

    assertEquals(returnTo, "/@alice");
    const exchange = new URLSearchParams(context.seen[0].body);
    assertEquals(exchange.get("code"), "c0de");
    assertEquals(exchange.get("code_verifier"), verifier);
    assertEquals(exchange.get("client_id"), "verso-web");
    assertEquals(currentAccount(context), { id: "1", acct: "alice", token: "tok" });
    assertEquals(context.pending.getItem("verso.pendingLogin"), null);
});

Deno.test("finishing a login as an account that is stored updates its token", async () => {
    const context = testContext(replies);
    const url = await startLogin(context, "/");
    await finishLogin(context, callback({ code: "a", state: url.searchParams.get("state") ?? "" }));
    const again = await startLogin(context, "/");

    await finishLogin(
        context,
        callback({ code: "b", state: again.searchParams.get("state") ?? "" }),
    );

    assertEquals(listAccounts(context).length, 1);
});

Deno.test("a return path that leaves the site is replaced by the home page", async () => {
    for (const returnTo of ["//evil.example/x", "https://evil.example/", "evil", ""]) {
        const context = testContext(replies);
        const url = await startLogin(context, returnTo);

        const result = await finishLogin(
            context,
            callback({ code: "c", state: url.searchParams.get("state") ?? "" }),
        );

        assertEquals(result, "/");
    }
});

Deno.test("a return path that the parser reads as another host is replaced by the home page", async () => {
    for (const returnTo of ["/\\evil.example/x", "/\t/evil.example", "/\n/evil.example"]) {
        const context = testContext(replies);
        const url = await startLogin(context, returnTo);

        const result = await finishLogin(
            context,
            callback({ code: "c", state: url.searchParams.get("state") ?? "" }),
        );

        assertEquals(result, "/");
    }
});

Deno.test("a return path to the callback page is replaced by the home page", async () => {
    for (const returnTo of ["/oauth/web-callback", "/oauth/web-callback?code=x"]) {
        const context = testContext(replies);
        const url = await startLogin(context, returnTo);

        const result = await finishLogin(
            context,
            callback({ code: "c", state: url.searchParams.get("state") ?? "" }),
        );

        assertEquals(result, "/");
    }
});

Deno.test("a return path on the site keeps its query and fragment", async () => {
    const context = testContext(replies);
    const url = await startLogin(context, "/@alice?x=1#y");

    const result = await finishLogin(
        context,
        callback({ code: "c", state: url.searchParams.get("state") ?? "" }),
    );

    assertEquals(result, "/@alice?x=1#y");
});

Deno.test("finishing a login as a new account keeps the stored ones and makes it current", async () => {
    const context = testContext(replies);
    const stored = { id: "2", acct: "bob", token: "token-b" };
    addAccount(context, stored);
    const url = await startLogin(context, "/");

    await finishLogin(context, callback({ code: "c", state: url.searchParams.get("state") ?? "" }));

    assertEquals(listAccounts(context), [stored, { id: "1", acct: "alice", token: "tok" }]);
    assertEquals(currentAccount(context)?.id, "1");
});

Deno.test("a failed code exchange leaves the accounts and clears the pending login", async () => {
    const context = testContext({
        ...replies,
        "POST /oauth/token": { status: 400, body: { error: "invalid_grant" } },
    });
    const stored = { id: "2", acct: "bob", token: "token-b" };
    addAccount(context, stored);
    const url = await startLogin(context, "/");

    await assertRejects(() =>
        finishLogin(context, callback({ code: "c", state: url.searchParams.get("state") ?? "" }))
    );

    assertEquals(listAccounts(context), [stored]);
    assertEquals(currentAccount(context), stored);
    assertEquals(context.pending.getItem("verso.pendingLogin"), null);
});

Deno.test("failed credentials leave the accounts and clear the pending login", async () => {
    const context = testContext({
        ...replies,
        "GET /api/v1/accounts/verify_credentials": { status: 401, body: { error: "invalid" } },
    });
    const stored = { id: "2", acct: "bob", token: "token-b" };
    addAccount(context, stored);
    const url = await startLogin(context, "/");

    await assertRejects(() =>
        finishLogin(context, callback({ code: "c", state: url.searchParams.get("state") ?? "" }))
    );

    assertEquals(listAccounts(context), [stored]);
    assertEquals(context.pending.getItem("verso.pendingLogin"), null);
});

Deno.test("an error answer or one with no code clears the pending login", async () => {
    for (const extra of [{ error: "access_denied" }, {}] as Record<string, string>[]) {
        const context = testContext(replies);
        const url = await startLogin(context, "/");

        await assertRejects(
            () =>
                finishLogin(
                    context,
                    callback({ ...extra, state: url.searchParams.get("state") ?? "" }),
                ),
            LoginError,
        );

        assertEquals(context.pending.getItem("verso.pendingLogin"), null);
    }
});

Deno.test("finishing without a login in progress fails", async () => {
    const context = testContext(replies);

    await assertRejects(
        () => finishLogin(context, callback({ code: "c", state: "s" })),
        LoginError,
        "no login in progress",
    );
    assertEquals(context.seen, []);
});

Deno.test("an answer with another state fails, and the login can't be tried again", async () => {
    const context = testContext(replies);
    const url = await startLogin(context, "/");

    await assertRejects(
        () => finishLogin(context, callback({ code: "c", state: "other" })),
        LoginError,
        "doesn't belong",
    );
    await assertRejects(
        () =>
            finishLogin(
                context,
                callback({ code: "c", state: url.searchParams.get("state") ?? "" }),
            ),
        LoginError,
        "no login in progress",
    );
    assertEquals(context.seen, []);
});

Deno.test("an error from the instance is shown with its description", async () => {
    const context = testContext(replies);
    const url = await startLogin(context, "/");

    await assertRejects(
        () =>
            finishLogin(
                context,
                callback({
                    error: "access_denied",
                    error_description: "No.",
                    state: url.searchParams.get("state") ?? "",
                }),
            ),
        LoginError,
        "access_denied: No.",
    );
    assertEquals(listAccounts(context), []);
});

Deno.test("an answer with no code fails", async () => {
    const context = testContext(replies);
    const url = await startLogin(context, "/");

    await assertRejects(
        () => finishLogin(context, callback({ state: url.searchParams.get("state") ?? "" })),
        LoginError,
        "no code",
    );
});

Deno.test("a login that was stored unreadable counts as none", async () => {
    const context = testContext(replies);
    context.pending.setItem("verso.pendingLogin", "{");

    await assertRejects(
        () => finishLogin(context, callback({ code: "c", state: "s" })),
        LoginError,
        "no login in progress",
    );
});
