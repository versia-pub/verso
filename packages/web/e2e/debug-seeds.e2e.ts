import type { Notification, Status } from "../src/lib/api/mod.ts";
import { createClient } from "../src/lib/api/mod.ts";
import { expect, logIn, newUsername, test, tokenOf } from "./fixtures.ts";
import { controlPort } from "./ports.ts";

// Home can ask for a remote avatar the server hasn't cached, and `remote.test` can't be reached.
test.use({ ignoredConsoleErrors: [/net::ERR_/] });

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

test("every seed runs against the real server and makes what the menu promises", async ({ page, baseURL }) => {
    test.setTimeout(240_000);
    if (baseURL === undefined) throw new Error("There is no base URL");

    // Playwright can't require fast-png, an ES module, so the seeds load as modules.
    const { createCast } = await import("../src/lib/dev/cast.ts");
    const { createSignIn } = await import("../src/lib/dev/sign-in.ts");
    const { remoteDomain } = await import("../src/lib/dev/domains.ts");
    const { createRemoteCast } = await import("../src/lib/dev/remote-cast.ts");
    const { createPhotos } = await import("../src/lib/dev/photos.ts");
    const { runEverything } = await import("../src/lib/dev/seeds.ts");

    await logIn(page, newUsername("viewer"));
    const client = createClient(baseURL, { token: await tokenOf(page) });
    const me = await client.accounts.verifyCredentials();
    const visit = async (url: URL) => (await page.request.get(url.href)).url();
    const control = `http://localhost:${controlPort}`;
    const photos = createPhotos(control);
    const cast = createCast({
        origin: baseURL,
        signIn: createSignIn({ origin: baseURL, visit }),
        photos,
    });
    const remote = createRemoteCast(control);
    const stage = { client, me, cast, remote, photos };
    const failed = (await runEverything(stage)).map(({ seed, error }) =>
        `${seed.id}: ${String(error)}`
    );

    expect(failed).toEqual([]);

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

    // The second instance's follows, replies, likes and boosts of the viewer's posts.
    await expect.poll(async () => {
        const seen = new Set<string>();
        for await (const notification of await client.notifications.list({ limit: 40 })) {
            if (notification.account.acct.endsWith(`@${remoteDomain}`)) seen.add(notification.type);
        }

        // The requests seeds have locked the viewer by now, so a follow is a request.
        return ["favourite", "reblog", "mention", "follow_request"].filter((type) =>
            !seen.has(type)
        );
    }, { timeout: 60_000 }).toEqual([]);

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
    expect(post("reactions to press").reactions.map(({ name, count, me }) => [name, count, me]))
        .toEqual([["👍", 3, false], ["❤️", 1, false], ["🎉", 2, true]]);

    expect((await cast.member("custom")).account.emojis).toHaveLength(1);
    expect((await cast.member("emoji")).account.display_name).toContain("👩🏽‍💻");

    const plain = await cast.member("plain");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/@${plain.username}`);
    await expect(page.locator("img.page-backdrop")).toBeVisible();

    // What the second instance posts reaches the viewer when it is delivered.
    await expect.poll(async () => {
        const remotePosts: Status[] = [];
        for await (const status of await client.timelines.home({ limit: 40 })) {
            if (status.account.acct.endsWith(`@${remoteDomain}`)) remotePosts.push(status);
        }
        const has = (check: (status: Status) => boolean) => remotePosts.some(check);

        return {
            text: has((status) => status.content.includes("A post from another instance")),
            warning: has((status) => status.spoiler_text === "Remote spoilers"),
            picture: has((status) => status.media_attachments.length === 1),
            poll: has((status) => status.poll?.options.length === 2),
        };
    }, { timeout: 60_000 }).toEqual({ text: true, warning: true, picture: true, poll: true });

    // The job that ends polls runs every minute.
    await expect.poll(async () => (await notified()).has("poll"), { timeout: 120_000 }).toBe(true);
});

test("the built app has no debug menu", async ({ page }) => {
    await logIn(page, newUsername("nodebug"));

    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("button", { name: "Debug menu" })).toHaveCount(0);
});
