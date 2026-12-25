import type { Page } from "@playwright/test";
import { type Client, createClient, type Status } from "../src/lib/api/mod.ts";
import { remoteAccess } from "../dev/remote.ts";
import { expect, logIn, newUsername, test, tokenOf } from "./fixtures.ts";
import { author, viewer } from "./profile-fixtures.ts";
import { remotePort } from "./ports.ts";

// The browser can't reach `remote.test` for its media.
test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

/** Waits for the status with `text` to reach the account `id` on the near side. */
const arrived = async (near: Client, id: string, text: string): Promise<Status> => {
    let found: Status | undefined;
    await expect.poll(async () => {
        const { items } = await near.accounts.statuses(id);
        found = items.find((item) => item.content.includes(text));

        return found !== undefined;
    }, { timeout: 30_000 }).toBe(true);

    if (found === undefined) throw new Error("The post didn't arrive");

    return found;
};

const openMenu = async (page: Page, acct: string) => {
    await page.getByRole("main").getByRole("button", { name: `More for @${acct}` }).click();

    return page.getByRole("dialog", { name: `More for @${acct}` });
};

test("a mirrored profile and post link to their originals", async ({ page, baseURL }) => {
    test.setTimeout(90_000);
    if (baseURL === undefined) throw new Error("There is no base URL");

    const remote = remoteAccess(remotePort);
    const username = newUsername("mirror");
    const text = `Mirrored ${crypto.randomUUID().slice(0, 8)}`;
    const far = createClient(remote.origin, {
        token: await remote.signIn(username),
        fetch: remote.fetch,
    });

    await logIn(page, newUsername("near"));
    const near = createClient(baseURL, { token: await tokenOf(page) });
    const account = await near.accounts.lookup(`${username}@remote.test`);

    // A post reaches only the followers it has when it is made.
    await near.accounts.follow(account.id);
    await expect.poll(async () => {
        const [relationship] = await near.accounts.relationships([account.id]);

        return relationship.following;
    }, { timeout: 30_000 }).toBe(true);
    await far.statuses.post({ status: text, visibility: "public" });

    const status = await arrived(near, account.id, text);
    const acct = `${username}@remote.test`;
    expect(new URL(account.url).origin).not.toBe(new URL(baseURL).origin);
    expect(new URL(status.url).origin).not.toBe(new URL(baseURL).origin);

    await page.goto(`/@${acct}`);

    const main = page.getByRole("main");
    const domain = main.getByRole("link", { name: /remote\.test \(original profile\)/ });
    await expect(domain).toHaveAttribute("href", account.url);
    await expect(domain).toHaveAttribute("target", "_blank");

    const posts = main.getByRole("list").filter({ hasText: text });
    await expect(posts).toBeVisible();

    const postLink = posts.locator(`a[href="/@${acct}/${status.id}"]`).first();
    await expect(postLink).toBeVisible();
    await postLink.click();
    await expect(page).toHaveURL(`/@${acct}/${status.id}`);
    await expect(main.getByRole("link", { name: "Open original" })).toHaveAttribute(
        "href",
        status.url,
    );
    await page.goBack();
    await expect(posts).toBeVisible();
    await expect(
        main.locator(".list-frame__end").getByRole("link", { name: "Browse the original" }),
    )
        .toHaveAttribute("href", account.url);
    await expect(main.getByText("You're all caught up.")).toHaveCount(0);

    const menu = await openMenu(page, acct);
    await expect(menu.getByRole("link", { name: "Open original" })).toHaveAttribute(
        "href",
        account.url,
    );
    await page.keyboard.press("Escape");

    await page.goto(`/@${acct}/followers`);
    await expect(main.getByRole("list", { name: "Followers" }).getByRole("listitem")).toHaveCount(
        1,
    );
    await expect(
        main.locator(".list-frame__end").getByRole("link", { name: "Browse the original" }),
    )
        .toHaveAttribute("href", account.url);
    await expect(main.getByText("You're all caught up.")).toHaveCount(0);

    await page.goto(`/@${acct}/${status.id}`);
    await expect(main.getByRole("link", { name: "Open original" })).toHaveAttribute(
        "href",
        status.url,
    );
});

test("an empty mirrored list ends with a link to the original", async ({ page, baseURL }) => {
    test.setTimeout(90_000);
    if (baseURL === undefined) throw new Error("There is no base URL");

    const remote = remoteAccess(remotePort);
    const username = newUsername("empty");
    await remote.signIn(username);

    await logIn(page, newUsername("near"));
    const near = createClient(baseURL, { token: await tokenOf(page) });
    const account = await near.accounts.lookup(`${username}@remote.test`);

    await page.goto(`/@${username}@remote.test/followers`);

    const main = page.getByRole("main");
    await expect(main.getByText("No followers yet")).toBeVisible();
    await expect(main.getByRole("link", { name: "Browse the original" })).toHaveAttribute(
        "href",
        account.url,
    );
});

test("a local profile and post have no link to an original", async ({ page, browser }) => {
    const { username } = await author(page);
    const created = await page.request.post("/api/v1/statuses", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
        data: { status: "Local post", visibility: "public" },
    });
    const { id } = await created.json();
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.getByText("Local post")).toBeVisible();
    await expect(main.getByText("You're all caught up.")).toBeVisible();
    await expect(main.getByRole("link", { name: /original/i })).toHaveCount(0);

    const menu = await openMenu(other, username);
    await expect(menu.getByRole("link", { name: "Open original" })).toHaveCount(0);
    await other.keyboard.press("Escape");

    await other.goto(`/@${username}/${id}`);
    await expect(other.getByRole("main").getByText("Local post")).toBeVisible();
    await expect(other.getByRole("link", { name: "Open original" })).toHaveCount(0);
});
