import type { Browser, Page } from "@playwright/test";
import { expect, logIn, newUsername, tokenOf } from "./fixtures.ts";

/** Logs in as a new account with a filled-in profile, and gives its username and what it says. */
export const author = async (
    page: Page,
): Promise<{ username: string; name: string; bio: string }> => {
    const username = newUsername("profile");
    const tag = crypto.randomUUID().slice(0, 8);
    await logIn(page, username);

    const update = await page.request.patch("/api/v1/accounts/update_credentials", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
        data: {
            display_name: `Ada ${tag}`,
            note: `Bio ${tag}`,
            fields_attributes: [{ name: "Site", value: "https://example.com" }],
            pronouns: { en: "she/her" },
            location: "Utrecht",
            timezone: "Europe/Amsterdam",
        },
    });
    expect(update.ok(), await update.text()).toBe(true);

    return { username, name: `Ada ${tag}`, bio: `Bio ${tag}` };
};

/** A page signed in as a new account, who is not the author. */
export const viewer = async (browser: Browser): Promise<Page> => {
    const page = await (await browser.newContext()).newPage();
    await logIn(page, newUsername("viewer"));

    return page;
};

/** Makes the account of `token` follow the account `username`. */
export const followAs = async (page: Page, token: string, username: string): Promise<void> => {
    const headers = { Authorization: `Bearer ${token}` };
    const found = await page.request.get(`/api/v1/accounts/lookup?acct=${username}`, { headers });
    expect(found.ok(), await found.text()).toBe(true);

    const { id } = await found.json();
    const followed = await page.request.post(`/api/v1/accounts/${id}/follow`, { headers });
    expect(followed.ok(), await followed.text()).toBe(true);
};

/** A new account, signed in on a page of its own, with its username and access token. */
export const member = async (
    browser: Browser,
    prefix: string,
): Promise<{ page: Page; username: string; token: string }> => {
    const username = newUsername(prefix);
    const page = await (await browser.newContext()).newPage();
    await logIn(page, username);

    return { page, username, token: await tokenOf(page) };
};
