import { createClient } from "../src/lib/api/mod.ts";
import { remoteAccess } from "../dev/remote.ts";
import { expect, logIn, newUsername, test, tokenOf } from "./fixtures.ts";
import { remotePort } from "./ports.ts";

// Home shows the remote post live, and the browser can't reach `remote.test` for its media.
test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

test("a local user finds, follows and reads an account on the second instance", async ({ page, baseURL }) => {
    test.setTimeout(90_000);
    if (baseURL === undefined) throw new Error("There is no base URL");

    const remote = remoteAccess(remotePort);
    const username = newUsername("far");
    const text = `Hello from afar ${crypto.randomUUID().slice(0, 8)}`;
    const far = createClient(remote.origin, {
        token: await remote.signIn(username),
        fetch: remote.fetch,
    });

    await logIn(page, newUsername("near"));
    const near = createClient(baseURL, { token: await tokenOf(page) });

    const account = await near.accounts.lookup(`${username}@remote.test`);
    expect(account.acct).toBe(`${username}@remote.test`);

    await near.accounts.follow(account.id);
    await expect.poll(async () => {
        const [relationship] = await near.accounts.relationships([account.id]);

        return relationship.following;
    }, { timeout: 30_000 }).toBe(true);

    // A post reaches only the followers it has when it is made.
    await far.statuses.post({ status: text, visibility: "public" });
    await expect.poll(async () => {
        const statuses = await near.accounts.statuses(account.id);

        return statuses.items.some((status) => status.content.includes(text));
    }, { timeout: 30_000 }).toBe(true);
});
