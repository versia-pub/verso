import { expect, type Locator, type Page, test as base } from "@playwright/test";

/** Every test fails on a console error or an uncaught exception in the page. */
export const test = base.extend<{ ignoredConsoleErrors: RegExp[] }>({
    /** Console errors a test expects, like the browser's line for a failed request it forced. */
    ignoredConsoleErrors: [[], { option: true }],
    page: async ({ page, ignoredConsoleErrors }, use) => {
        const problems: string[] = [];
        page.on("console", (message) => {
            const text = message.text();
            if (message.type() === "error" && !ignoredConsoleErrors.some((m) => m.test(text))) {
                problems.push(`console: ${text}`);
            }
        });
        page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));

        await use(page);

        expect(problems).toEqual([]);
    },
});

export { expect };

/** Makes the server show no posts or profiles to visitors, as `anonymous: []` does. */
export const closeToVisitors = async (page: Page): Promise<void> => {
    await page.route("**/api/v2/instance", async (route) => {
        const response = await route.fetch();
        const instance = await response.json();
        instance.configuration.permissions.anonymous = [];
        await route.fulfill({ response, json: instance });
    });
};

/** A username no other test uses, for the dev login, which takes any. */
export const newUsername = (prefix: string): string =>
    `${prefix}_${crypto.randomUUID().slice(0, 8)}`;

/** The side nav's account menu button, named after the current account. */
export const accountMenu = (page: Page, username: string): Locator =>
    page.getByRole("banner").getByRole("button", { name: new RegExp(`@${username}\\b`) });

/**
 * Finishes a login that has started, on the issuer chooser or the dev login's form, and ends on the
 * web app, signed in.
 */
export const finishLogin = async (page: Page, username: string): Promise<void> => {
    const chooser = page.getByRole("button", { name: "Development login" });
    const field = page.getByRole("textbox");

    await chooser.or(field).waitFor();
    if (await chooser.isVisible()) await chooser.click();

    await field.fill(username);
    await page.getByRole("button", { name: "Log in" }).click();

    // The only signed-in control that shows at every width.
    await expect(page.getByRole("button", { name: "New post" })).toBeVisible();
};

/** Logs in as `username` from the web app's home page, through the side nav or the phone's menu. */
export const logIn = async (page: Page, username: string): Promise<void> => {
    await page.goto("/");
    const side = page.locator("header.side-nav").getByRole("button", { name: "Log in" });
    const menu = page.getByRole("button", { name: "Menu", exact: true });

    await side.or(menu).first().waitFor();
    if (await menu.isVisible()) await menu.click();
    const item = page.getByRole("menuitem", { name: "Log in" });
    await page.getByRole("button", { name: "Log in" }).or(item).filter({ visible: true }).click();

    await finishLogin(page, username);
};

/** The current account's access token, from the web app's stored accounts. */
export const tokenOf = (page: Page): Promise<string> =>
    page.evaluate(() => {
        const stored = JSON.parse(localStorage.getItem("verso.accounts") ?? "null");
        const account = stored?.accounts.find((a: { id: string }) => a.id === stored.current);
        if (account === undefined) throw new Error("No signed-in account");

        return account.token as string;
    });

/** Creates a status through the API as the owner of `token` and returns it. */
export const post = async (
    page: Page,
    token: string,
    text: string,
    options: {
        visibility?: string;
        spoiler_text?: string;
        content_type?: string;
        in_reply_to_id?: string;
        quoted_status_id?: string;
    } = {},
): Promise<{ id: string; account: { id: string; acct: string } }> => {
    const response = await page.request.post("/api/v1/statuses", {
        headers: { Authorization: `Bearer ${token}` },
        data: { status: text, visibility: "public", ...options },
    });
    expect(response.ok()).toBe(true);

    return await response.json();
};

/** The newest status of the current account, from the API as the owner of `token`. */
export const latestStatus = async (
    page: Page,
    token: string,
): Promise<{
    content: string;
    language: string | null;
    poll: { options: { title: string }[] } | null;
}> => {
    const headers = { Authorization: `Bearer ${token}` };
    const me = await page.request.get("/api/v1/accounts/verify_credentials", { headers });
    expect(me.ok()).toBe(true);
    const { id } = await me.json();
    const statuses = await page.request.get(`/api/v1/accounts/${id}/statuses`, { headers });
    expect(statuses.ok()).toBe(true);
    const [status] = await statuses.json();

    return status;
};

/** Holds the request for a status by id, such as a reply's parent, until the returned function is called. */
export const holdLookups = async (page: Page): Promise<() => void> => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));

    await page.route(
        (url) => url.pathname === "/api/v1/statuses",
        async (route) => {
            await released;
            await route.continue();
        },
    );

    return release;
};

/** Records from now on whether a parent wrapper animates and where the text of the post with `reply` starts at each frame, and where it starts at the first one with a parent. Returns what it saw so far when called. */
export const recordParent = async (
    page: Page,
    reply: string,
): Promise<() => Promise<{ animated: boolean; tops: number[]; first?: number }>> => {
    await page.evaluate((reply) => {
        const seen = {
            animated: false,
            tops: [] as number[],
            first: undefined as number | undefined,
        };
        Object.assign(globalThis, { seen });

        const look = () => {
            const article = [...document.querySelectorAll("article")].find((element) =>
                element.textContent?.includes(reply)
            );
            const main = article?.querySelector(".status__main");
            const top = main?.getBoundingClientRect().top;
            if (top !== undefined) seen.tops.push(top);
            if (seen.first === undefined && document.querySelector(".thread-status__parent")) {
                seen.first = top;
            }
            for (const parent of document.querySelectorAll(".thread-status__parent")) {
                if (parent.getAnimations().length > 0) seen.animated = true;
            }
            requestAnimationFrame(look);
        };
        look();
    }, reply);

    return () =>
        page.evaluate(() =>
            (globalThis as unknown as {
                seen: { animated: boolean; tops: number[]; first?: number };
            }).seen
        );
};
