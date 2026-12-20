import type { Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";

type Recorded = {
    /** The pseudo-elements of the post animated when the transition was ready. */
    groups: string[];
    /** Whether each element named `post` when it started is in a boost. */
    boosts: boolean[];
    finished: boolean;
};

/**
 * Records each `document.startViewTransition` from now on, in `window.transitions`, holding each
 * page update back by `slow` ms, as a busy browser does.
 */
const record = async (page: Page, slow = 0): Promise<void> => {
    await page.addInitScript((slow) => {
        const original = document.startViewTransition?.bind(document);
        const recorded: Recorded[] = [];
        Object.assign(window, { transitions: recorded });
        if (original === undefined) return;

        document.startViewTransition = (callback) => {
            const entry: Recorded = {
                groups: [],
                boosts: [...document.querySelectorAll("[style*='view-transition-name: post']")]
                    .map((element) =>
                        element.closest("article")?.textContent?.includes("boosted") === true
                    ),
                finished: false,
            };
            recorded.push(entry);

            const update = slow > 0 && typeof callback === "function"
                ? async () => {
                    await new Promise((resolve) => setTimeout(resolve, slow));
                    await callback();
                }
                : callback;
            const transition = original(update);
            transition.ready.then(() => {
                entry.groups = document.getAnimations().flatMap((animation) => {
                    const { pseudoElement } = animation.effect as KeyframeEffect;

                    return pseudoElement?.includes("(post)") ? [pseudoElement] : [];
                });
            }, () => {});
            transition.finished.then(() => (entry.finished = true), () => (entry.finished = true));

            return transition;
        };
    }, slow);
};

/** The groups and both pictures of the post, which it has when it exists on both pages. */
const travelled = [
    "::view-transition-group(post)",
    "::view-transition-old(post)",
    "::view-transition-new(post)",
];

const transitions = (page: Page): Promise<Recorded[]> =>
    page.evaluate(() => (globalThis as unknown as { transitions: Recorded[] }).transitions);

/** Waits for every transition started so far to end and its names to be gone. */
const settled = async (page: Page): Promise<void> => {
    await expect.poll(async () => (await transitions(page)).every(({ finished }) => finished))
        .toBe(true);
    await expect(page.locator("[style*='view-transition-name']")).toHaveCount(0);
};

/** Signs in on a desktop-sized window and posts `count` posts with `text` in them, oldest first. */
const posts = async (
    page: Page,
    count: number,
    text = "",
): Promise<{ ids: string[]; texts: string[] }> => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, newUsername("travel"));
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    const texts = Array.from({ length: count }, (_, i) => `post ${tag} ${i} ${text}`);
    const ids: string[] = [];
    for (const each of texts) ids.push((await post(page, token, each)).id);

    return { ids, texts };
};

const open = (page: Page, text: string) =>
    page.getByRole("article").filter({ hasText: text }).getByRole("link", { name: /, posted / })
        .first().click();

test("opening a post from a timeline moves it to the top of its page, and going back moves it again", async ({ page }) => {
    await record(page);
    // A tag of its own, since other tests' posts in a shared timeline can push this one off screen.
    const tag = `travel${crypto.randomUUID().slice(0, 8)}`;
    const { ids, texts } = await posts(page, 1, `#${tag}`);

    await page.goto(`/tags/${tag}`);
    await open(page, texts[0]);
    await expect(page).toHaveURL(new RegExp(`/${ids[0]}$`));
    await settled(page);

    let seen = await transitions(page);
    expect(seen).toHaveLength(1);
    expect(seen[0].groups).toEqual(expect.arrayContaining(travelled));

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/tags/${tag}$`));
    await settled(page);

    seen = await transitions(page);
    expect(seen).toHaveLength(2);
    expect(seen[1].groups).toEqual(expect.arrayContaining(travelled));
});

test("going back lands at the scroll position of the timeline", async ({ page }) => {
    await record(page);
    const { ids, texts } = await posts(page, 14, "words ".repeat(60));

    await page.goto("/");
    const last = page.getByRole("article").filter({ hasText: texts[3] });
    // Posts far from the view are empty until the page is scrolled to them.
    await expect(async () => {
        await page.evaluate(() => globalThis.scrollTo(0, document.body.scrollHeight));
        await last.scrollIntoViewIfNeeded({ timeout: 2000 });
    }).toPass();
    await expect.poll(() => page.evaluate(() => globalThis.scrollY)).toBeGreaterThan(300);
    const before = await page.evaluate(() => globalThis.scrollY);

    await open(page, texts[3]);
    await expect(page).toHaveURL(new RegExp(`/${ids[3]}$`));
    // The URL changes before the post's page shows, and going back before then has nothing to move.
    await settled(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await settled(page);

    expect(Math.abs(await page.evaluate(() => globalThis.scrollY) - before)).toBeLessThanOrEqual(1);
    const seen = await transitions(page);
    expect(seen).toHaveLength(2);
    expect(seen[1].groups).toEqual(expect.arrayContaining(travelled));
    await expect(last).toBeInViewport();
});

test("a post and its boost on screen: the one clicked travels", async ({ page }) => {
    await record(page);
    const { ids, texts } = await posts(page, 1);
    const token = await tokenOf(page);
    const boost = await page.request.post(`/api/v1/statuses/${ids[0]}/reblog`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(boost.ok()).toBe(true);

    await page.goto("/");
    const rows = page.getByRole("article").filter({ hasText: texts[0] });
    await expect(rows).toHaveCount(2);
    const original = rows.filter({ hasNotText: "boosted" });
    const boosted = rows.filter({ hasText: "boosted" });

    await boosted.getByRole("link", { name: /, posted / }).first().click();
    await expect(page).toHaveURL(new RegExp(`/${ids[0]}$`));
    await settled(page);
    await page.goBack();
    await expect(rows).toHaveCount(2);
    await settled(page);
    await original.getByRole("link", { name: /, posted / }).first().click();
    await expect(page).toHaveURL(new RegExp(`/${ids[0]}$`));
    await settled(page);

    const seen = await transitions(page);
    expect(seen.map(({ boosts }) => boosts)).toEqual([[true], [false], [false]]);
    for (const { groups } of seen) expect(groups).toEqual(expect.arrayContaining(travelled));
});

test("moving between tabs starts no transition", async ({ page }) => {
    await record(page);
    await posts(page, 1);

    await page.goto("/explore");
    await page.getByRole("link", { name: "Notifications" }).first().click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByRole("heading", { name: "Notifications", level: 1 })).toBeVisible();

    expect(await transitions(page)).toEqual([]);
});

test.describe("with reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("opening a post starts no transition", async ({ page }) => {
        await record(page);
        const { ids, texts } = await posts(page, 1);

        await page.goto("/");
        await open(page, texts[0]);
        await expect(page).toHaveURL(new RegExp(`/${ids[0]}$`));
        await expect(page.getByRole("article")).toHaveCount(1);

        expect(await transitions(page)).toEqual([]);
    });
});

test("a browser without view transitions still opens a post and goes back", async ({ page }) => {
    await page.addInitScript(() => {
        Reflect.deleteProperty(Document.prototype, "startViewTransition");
    });
    const { ids, texts } = await posts(page, 1);

    await page.goto("/");
    expect(await page.evaluate(() => "startViewTransition" in document)).toBe(false);
    await open(page, texts[0]);
    await expect(page).toHaveURL(new RegExp(`/${ids[0]}$`));
    await expect(page.getByRole("article")).toHaveCount(1);

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
});

test("going back right after opening a post ends on the timeline", async ({ page }) => {
    await record(page);
    const { ids, texts } = await posts(page, 3);

    await page.goto("/");
    await open(page, texts[1]);
    await expect(page).toHaveURL(new RegExp(`/${ids[1]}$`));
    await page.goBack();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("article")).toHaveCount(3);
    await settled(page);

    // The same again, with the second navigation in the middle of the first one's update.
    await open(page, texts[2]);
    await expect(page).toHaveURL(new RegExp(`/${ids[2]}$`));
    await page.goBack();
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/${ids[2]}$`));
    await settled(page);
});

test("going back before a post's page shows stays on the timeline", async ({ page }) => {
    await record(page, 500);
    const { ids, texts } = await posts(page, 3);

    await page.goto("/");
    await open(page, texts[1]);
    await expect(page).toHaveURL(new RegExp(`/${ids[1]}$`));
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await settled(page);

    await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(3);
});
