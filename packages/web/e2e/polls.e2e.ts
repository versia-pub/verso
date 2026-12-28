import type { Browser, Page, WebSocketRoute } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";

type PollOptions = { multiple?: boolean; hide_totals?: boolean };

/** Signs `author` in as a new account and posts a poll of Red, Blue and Green. */
const postPoll = async (author: Page, options: PollOptions = {}) => {
    const username = newUsername("pollster");
    await logIn(author, username);
    const text = crypto.randomUUID().slice(0, 8);
    const response = await author.request.post("/api/v1/statuses", {
        headers: { Authorization: `Bearer ${await tokenOf(author)}` },
        data: {
            // The tag is a link just before the poll, for a keyboard to start from.
            status: `${text} #polls`,
            visibility: "public",
            poll: { options: ["Red", "Blue", "Green"], expires_in: 3600, ...options },
        },
    });
    expect(response.ok()).toBe(true);
    const { id, poll } = await response.json();

    return { username, text, path: `/@${username}/${id}`, pollId: poll.id as string };
};

/** A poll by someone else, and `page` signed in as an account that can vote in it. */
const pollForViewer = async (browser: Browser, page: Page, options?: PollOptions) => {
    const author = await browser.newPage();
    const poll = await postPoll(author, options);
    await author.close();
    await logIn(page, newUsername("voter"));

    return poll;
};

/** The post with `text` and the parts of its poll. */
const partsOf = (page: Page, text: string) => {
    const article = page.getByRole("article").filter({ hasText: text });
    const results = article.getByRole("list", { name: "Poll results" });

    return {
        article,
        results,
        rows: results.getByRole("listitem"),
        radio: (name: string) => article.getByRole("radio", { name }),
        vote: article.getByRole("button", { name: "Vote", exact: true }),
        seeResults: article.getByRole("button", { name: "See results" }),
    };
};

/** Opens the post at `path`, and returns a way to send its page an update with a changed poll. */
const openForUpdates = async (page: Page, path: string) => {
    const routes: WebSocketRoute[] = [];
    await page.routeWebSocket(/\/api\/v1\/streaming/, (route) => {
        routes.push(route);
        route.connectToServer();
    });
    await page.goto(path);
    await expect.poll(() => routes.length).toBe(1);

    return async (change: Record<string, unknown>): Promise<void> => {
        const response = await page.request.get(`/api/v1/statuses/${path.split("/").at(-1)}`, {
            headers: { Authorization: `Bearer ${await tokenOf(page)}` },
        });
        const status = await response.json();
        const payload = JSON.stringify({ ...status, poll: { ...status.poll, ...change } });
        routes[0].send(JSON.stringify({ stream: ["user"], event: "status.update", payload }));
    };
};

test("a vote shows the bars with the choice marked and focused, and survives a reload", async ({ page, browser }) => {
    const { path, text } = await pollForViewer(browser, page);
    await page.goto(path);
    const { article, results, rows, vote } = partsOf(page, text);
    await expect(vote).toBeDisabled();

    await article.getByText("Blue").click();
    await vote.click();

    await expect(results).toBeFocused();
    await expect(rows).toHaveText([/^\s*Red\s*0%/, /Blue\s*Your vote\s*100%/, /Green\s*0%/]);
    await expect(article.getByRole("radio")).toHaveCount(0);
    await expect(article).toContainText("1 vote");

    await page.reload();

    await expect(rows.nth(1)).toContainText("Your vote");
    await expect(article.getByRole("radio")).toHaveCount(0);
});

test("a keyboard alone can choose and vote", async ({ page, browser }) => {
    const { path, text } = await pollForViewer(browser, page);
    await page.goto(path);
    const { article, results, rows, radio } = partsOf(page, text);
    await expect(radio("Red")).toBeVisible();
    await article.getByRole("link", { name: "#polls" }).focus();

    await page.keyboard.press("Tab");
    await expect(radio("Red")).toBeFocused();
    await page.keyboard.press("Space");
    await expect(radio("Red")).toBeChecked();
    await page.keyboard.press("ArrowDown");
    await expect(radio("Blue")).toBeChecked();
    await page.keyboard.press("Enter");

    await expect(results).toBeFocused();
    await expect(rows.nth(1)).toContainText("Your vote");
});

test("a poll of several choices takes them all", async ({ page, browser }) => {
    const { path, text } = await pollForViewer(browser, page, { multiple: true });
    await page.goto(path);
    const { article, rows, vote } = partsOf(page, text);
    await expect(article.getByRole("group", { name: "Poll, choose any number" })).toBeVisible();

    await article.getByText("Red").click();
    await article.getByText("Blue").click();
    await article.getByText("Green").click();
    await article.getByRole("checkbox", { name: "Blue" }).press("Space");
    await vote.click();

    await expect(rows).toHaveText([/Red\s*Your vote/, /^\s*Blue\s*0%/, /Green\s*Your vote/]);
});

test("See results and back keeps the choice", async ({ page, browser }) => {
    const { path, text } = await pollForViewer(browser, page);
    await page.goto(path);
    const { article, results, radio, vote, seeResults } = partsOf(page, text);
    await article.getByText("Blue").click();

    await seeResults.click();

    await expect(results).toBeVisible();
    await expect(vote).toHaveCount(0);
    const back = article.getByRole("button", { name: "Back to voting" });
    await expect(back).toBeFocused();

    await back.click();

    await expect(radio("Blue")).toBeChecked();
    await expect(vote).toBeEnabled();
});

test("a poll that ends while someone is choosing moves focus to its results", async ({ page, browser }) => {
    const { path, text } = await pollForViewer(browser, page);
    const update = await openForUpdates(page, path);
    const { article, results, radio } = partsOf(page, text);
    await article.getByText("Blue").click();
    await expect(radio("Blue")).toBeFocused();

    await update({ expired: true });

    await expect(results).toBeFocused();
    await expect(article).toContainText("Closed");
});

test("a poll cut to one choice votes for the one it shows", async ({ page, browser }) => {
    const { path, text } = await pollForViewer(browser, page, { multiple: true });
    const update = await openForUpdates(page, path);
    const { article, vote } = partsOf(page, text);
    await article.getByText("Blue").click();
    await article.getByText("Red").click();

    await update({ multiple: false });

    await expect(article.getByRole("radio", { checked: true })).toHaveCount(1);
    const index = await article.getByRole("radio").evaluateAll((radios) =>
        radios.findIndex((radio) => radio instanceof HTMLInputElement && radio.checked)
    );
    const sent = page.waitForRequest("**/api/v1/polls/*/votes");
    await vote.click();

    expect((await sent).postDataJSON()).toEqual({ choices: [index] });
});

test("a choice stays when its post goes far off screen and comes back", async ({ page, browser }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    const author = await browser.newPage();
    const { username, text } = await postPoll(author);
    const token = await tokenOf(author);
    await Promise.all(
        Array.from(
            { length: 19 },
            (_, i) => post(author, token, `filler ${i}`, { visibility: "unlisted" }),
        ),
    );
    await author.close();
    await logIn(page, newUsername("voter"));
    await page.goto(`/@${username}`);
    const rows = page.locator(".feed-row");
    await expect(rows).toHaveCount(20);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const { article, radio } = partsOf(page, text);
    await article.getByText("Blue").click();
    // A row holding focus stays anyway.
    await radio("Blue").blur();

    await page.evaluate(() => scrollTo(0, 0));

    // The row above the poll is as far off, and empties.
    await expect(rows.nth(18).locator("article")).toHaveCount(0);
    await expect(radio("Blue")).toBeChecked();
});

test("a poll that hides its totals says so before and after the vote", async ({ page, browser }) => {
    const { path, text } = await pollForViewer(browser, page, { hide_totals: true });
    await page.goto(path);
    const { article, results, rows, vote, seeResults } = partsOf(page, text);
    await expect(vote).toBeVisible();
    await expect(seeResults).toHaveCount(0);
    await expect(article).toContainText("Results show at the end");

    await article.getByText("Blue").click();
    await vote.click();

    await expect(rows.nth(1)).toContainText("Your vote");
    await expect(results).not.toContainText("%");
    await expect(article).toContainText("Results show at the end");
});

test.describe("when the vote fails", () => {
    test.use({ ignoredConsoleErrors: [/status of 500/] });

    test("the choice stays, locked until then, and a toast says so", async ({ page, browser }) => {
        const { path, text } = await pollForViewer(browser, page);
        let requests = 0;
        let fail = () => {};
        const failing = new Promise<void>((resolve) => (fail = resolve));
        await page.route("**/api/v1/polls/*/votes", async (route) => {
            requests++;
            await failing;
            await route.fulfill({ status: 500 });
        });
        await page.goto(path);
        const { article, radio, vote } = partsOf(page, text);
        await article.getByText("Blue").click();

        await vote.click();

        await expect(vote).toHaveAttribute("aria-disabled", "true");
        await expect(vote).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(vote).toBeFocused();
        // A click on another row, then an arrow key from there, which wraps to the first.
        await article.getByText("Green").click({ force: true });
        await expect(radio("Blue")).toBeChecked();
        await page.keyboard.press("ArrowDown");
        await expect(radio("Blue")).toBeChecked();

        fail();

        await expect(page.getByRole("alert")).toContainText("Couldn't vote.");
        await expect(radio("Blue")).toBeChecked();
        await expect(vote).toBeEnabled();
        expect(requests).toBe(1);
    });
});

test.describe("when already voted elsewhere", () => {
    test.use({ ignoredConsoleErrors: [/status of 422/] });

    test("voting shows the results and says why", async ({ page, browser }) => {
        const { path, text, pollId } = await pollForViewer(browser, page);
        // Without the stream, the other vote can't update the page first.
        await page.routeWebSocket(/\/api\/v1\/streaming/, () => {});
        await page.goto(path);
        const { article, results, rows, vote } = partsOf(page, text);
        await article.getByText("Blue").click();
        const other = await page.request.post(`/api/v1/polls/${pollId}/votes`, {
            headers: { Authorization: `Bearer ${await tokenOf(page)}` },
            data: { choices: [0] },
        });
        expect(other.ok()).toBe(true);

        await vote.click();

        await expect(page.locator(".toasts__item").filter({ visible: true }))
            .toHaveText("You've already voted in this poll.");
        await expect(results).toBeFocused();
        await expect(rows.nth(0)).toContainText("Your vote");
        await expect(rows.nth(1)).not.toContainText("Your vote");
    });
});

test("the author and a visitor see results and no form", async ({ page, browser }) => {
    const { path, text } = await postPoll(page);
    const visitor = await (await browser.newContext()).newPage();

    for (const viewer of [page, visitor]) {
        await viewer.goto(path);
        const { article, rows, vote, seeResults } = partsOf(viewer, text);

        await expect(rows).toHaveCount(3);
        await expect(article.getByRole("radio")).toHaveCount(0);
        await expect(vote).toHaveCount(0);
        await expect(seeResults).toHaveCount(0);
    }

    await visitor.context().close();
});

test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test("a click between two options doesn't open the post", async ({ page, browser }) => {
        const { username, text } = await pollForViewer(browser, page);
        await page.goto(`/@${username}`);
        const { article, radio } = partsOf(page, text);
        const row = (name: string) => article.locator("label").filter({ hasText: name });
        const red = await row("Red").boundingBox();
        const blue = await row("Blue").boundingBox();
        if (red === null || blue === null) throw new Error("Not on screen");

        // A mouse, as Chromium moves a touch in so narrow a gap onto a row.
        await page.mouse.click(red.x + red.width / 2, (red.y + red.height + blue.y) / 2);
        await row("Green").click();

        await expect(radio("Green")).toBeChecked();
        await expect(page).toHaveURL((url) => url.pathname === `/@${username}`);
    });
});
