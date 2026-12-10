import type { Notification, Status } from "../src/lib/api/mod.ts";
import { createClient } from "../src/lib/api/mod.ts";
import { expect, logIn, newUsername, test, tokenOf } from "./fixtures.ts";

/** What the seeds make notifications of, besides the ones a poll's end waits for. */
const types = [
    "favourite",
    "reblog",
    "reaction",
    "mention",
    "quote",
    "follow",
    "follow_request",
    "status",
    "update",
    "quoted_update",
] as const;

test("every seed runs against the real server, twice, and makes what the menu promises", async ({ page, baseURL }) => {
    test.setTimeout(240_000);
    if (baseURL === undefined) throw new Error("There is no base URL");

    // Playwright can't require fast-png, an ES module, so the seeds load as modules.
    const { createCast } = await import("../src/lib/dev/cast.ts");
    const { createSignIn } = await import("../src/lib/dev/sign-in.ts");
    const { runEverything } = await import("../src/lib/dev/seeds.ts");

    await logIn(page, newUsername("viewer"));
    const client = createClient(baseURL, { token: await tokenOf(page) });
    const me = await client.accounts.verifyCredentials();
    const visit = async (url: URL) => (await page.request.get(url.href)).url();
    const cast = createCast({
        origin: baseURL,
        signIn: createSignIn({ origin: baseURL, visit }),
    });
    const stage = { client, me, cast };
    const failed = async () =>
        (await runEverything(stage)).map(({ seed, error }) => `${seed.id}: ${String(error)}`);

    expect(await failed()).toEqual([]);

    const notified = async (): Promise<Set<Notification["type"]>> => {
        const seen = new Set<Notification["type"]>();
        for await (const notification of await client.notifications.list({ limit: 40 })) {
            seen.add(notification.type);
        }

        return seen;
    };
    await expect.poll(async () => {
        const seen = await notified();

        return types.filter((type) => !seen.has(type));
    }, { timeout: 30_000 }).toEqual([]);

    expect((await client.followRequests.list()).items.length).toBeGreaterThanOrEqual(9);

    const home: Status[] = [];
    for await (const status of await client.timelines.home({ limit: 40 })) home.push(status);
    const post = (text: string): Status => {
        const found = home.find((status) => status.content.includes(text));
        if (found === undefined) throw new Error(`No post in home says "${text}"`);

        return found;
    };
    expect(post("Four pictures.").media_attachments).toHaveLength(4);
    expect(post("One wide picture").media_attachments[0].description).toContain("wide fade");
    expect(post("One square sensitive picture.").sensitive).toBe(true);
    expect(post("Pick one drink.").poll?.votes_count).toBe(3);
    expect(post("This poll has ended.").poll).toMatchObject({ expired: true, votes_count: 3 });
    expect(post("Quoting a quote.").quote).toBeTruthy();
    expect(post("waits behind the warning").spoiler_text).toBe("Spoilers for a film");
    expect(post("Custom emojis").emojis).toHaveLength(2);
    expect(post("Spring is too wet").in_reply_to_id).not.toBeNull();

    expect((await cast.member("custom")).account.emojis).toHaveLength(1);
    expect((await cast.member("emoji")).account.display_name).toContain("👩🏽‍💻");

    expect(await failed()).toEqual([]);

    // The job that ends polls runs every minute.
    await expect.poll(async () => (await notified()).has("poll"), { timeout: 120_000 }).toBe(true);
});

test("the built app has no debug menu", async ({ page }) => {
    await logIn(page, newUsername("nodebug"));

    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("button", { name: "Debug menu" })).toHaveCount(0);
});
