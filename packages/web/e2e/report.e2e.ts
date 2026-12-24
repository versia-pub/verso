import type { Browser, Locator, Page } from "@playwright/test";
import { expect, logIn, newText, newUsername, post, test } from "./fixtures.ts";
import { opener, openMenu, postWith, remotePost, toast } from "./post-menu-fixtures.ts";
import { member } from "./profile-fixtures.ts";

const reports = "**/api/v1/reports";

/** Adds two server rules to what the instance says. */
const withRules = async (page: Page): Promise<void> => {
    await page.route("**/api/v2/instance", async (route) => {
        const response = await route.fetch();
        const instance = await response.json();
        instance.rules = [
            { id: "1", text: "Be kind", hint: "", translations: {} },
            { id: "2", text: "No adverts", hint: "Nor referral links", translations: {} },
        ];
        await route.fulfill({ response, json: instance });
    });
};

/** Waits for the transitions on `target` to end. */
const settled = async (target: Locator): Promise<void> => {
    await target.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });
};

const openReport = async (target: Locator): Promise<Locator> => {
    const menu = await openMenu(target);
    await menu.getByRole("button", { name: "Report post…" }).click();
    const dialog = target.page().getByRole("dialog", { name: "Report post" });
    await expect(dialog).toBeVisible();

    return dialog;
};

const controlsOf = (dialog: Locator) => ({
    spam: dialog.getByRole("radio", { name: "Spam" }),
    comment: dialog.getByRole("textbox", { name: "Comment (optional)" }),
    send: dialog.getByRole("button", { name: "Report", exact: true }),
});

/** A post of another local account, on its own page, signed in as a new viewer. */
const reportable = async (
    page: Page,
    browser: Browser,
): Promise<{ target: Locator; id: string; accountId: string; username: string; text: string }> => {
    const author = await member(browser, "author");
    const text = newText("reported");
    const { id, account } = await post(author.page, author.token, text);
    await logIn(page, newUsername("reporter"));
    await page.goto(`/@${author.username}/${id}`);

    return {
        target: postWith(page, text),
        id,
        accountId: account.id,
        username: author.username,
        text,
    };
};

test("a report shows the post, sends the reason, comment and post, says so and gives focus back to the menu button", async ({ page, browser }) => {
    const { target, id, accountId, username, text } = await reportable(page, browser);
    const dialog = await openReport(target);
    const { spam, comment, send } = controlsOf(dialog);
    await expect(dialog).toHaveAccessibleDescription(
        new RegExp(`isn't told\\. .*@${username} ${text}$`),
    );
    await expect(spam).toBeFocused();
    await expect(dialog.getByRole("checkbox", { name: /^Also send to/ })).toHaveCount(0);

    await spam.check();
    await comment.fill("  Selling things  ");
    const sent = page.waitForRequest(reports);
    await send.click();

    expect((await sent).postDataJSON()).toEqual({
        account_id: accountId,
        status_ids: [id],
        comment: "Selling things",
        category: "spam",
        forward: false,
    });
    await expect(toast(page, "Report sent.")).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(opener(target)).toBeFocused();
});

test("a warned post shows its warning, set in the warning's own direction, and not its text", async ({ page, browser }) => {
    const author = await member(browser, "warned");
    const text = newText("hidden");
    const warning = "تحذير";
    const { id } = await post(author.page, author.token, text, { spoiler_text: warning });
    await logIn(page, newUsername("reporter"));
    await page.goto(`/@${author.username}/${id}`);

    const dialog = await openReport(page.getByRole("article").first());

    await expect(dialog).toHaveAccessibleDescription(new RegExp(`Content warning: ${warning}$`));
    // The hidden sentence has the warning too.
    await expect(dialog.getByText(warning, { exact: true })).toHaveCSS("direction", "rtl");
    await expect(dialog.getByText(text)).toHaveCount(0);
});

test("the chosen reason keeps its tint under the pointer", async ({ page, browser }) => {
    const { target } = await reportable(page, browser);
    const dialog = await openReport(target);
    const row = dialog.locator(".report-reasons__reason").first();
    const background = () => row.evaluate((element) => getComputedStyle(element).backgroundColor);
    await controlsOf(dialog).spam.check();
    await dialog.getByRole("heading").hover();
    await settled(row);
    const away = await background();

    await row.hover();
    await settled(row);

    expect(await background()).toBe(away);
});

test("nothing is sent without a reason, or a rule for a broken rule, and the error takes focus", async ({ page, browser }) => {
    await withRules(page);
    const { target, id, accountId } = await reportable(page, browser);
    const account = await (await page.request.get(`/api/v1/accounts/${accountId}`)).json();
    const bodies: unknown[] = [];
    // The instance has no such rules, so it would refuse their ids.
    await page.route(reports, async (route) => {
        bodies.push(route.request().postDataJSON());
        await route.fulfill({
            json: {
                id: "1",
                action_taken: false,
                action_taken_at: null,
                category: "violation",
                comment: "",
                forwarded: false,
                created_at: new Date().toISOString(),
                status_ids: [id],
                rule_ids: ["1", "2"],
                target_account: account,
            },
        });
    });
    const dialog = await openReport(target);
    const { spam, comment, send } = controlsOf(dialog);

    await comment.focus();
    await send.click();

    await expect(dialog.getByText("Choose a reason.")).toBeVisible();
    await expect(spam).toBeFocused();
    await expect(dialog.getByRole("radiogroup")).toHaveAccessibleDescription("Choose a reason.");

    await dialog.getByRole("radio", { name: "Breaks a server rule" }).check();
    await comment.focus();
    await send.click();

    const rule = dialog.getByRole("checkbox", { name: "Be kind" });
    await expect(dialog.getByText("Choose at least one rule.")).toBeVisible();
    await expect(rule).toBeFocused();
    expect(bodies).toEqual([]);

    await rule.check();
    await dialog.getByRole("checkbox", { name: /^No adverts/ }).check();
    await send.click();

    await expect(toast(page, "Report sent.")).toBeVisible();
    expect(bodies).toEqual([{
        account_id: accountId,
        status_ids: [id],
        comment: "",
        category: "violation",
        rule_ids: ["1", "2"],
        forward: false,
    }]);
});

test.describe("when the server fails", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("a double press sends once, and the dialog keeps what was typed to send again", async ({ page, browser }) => {
        const { target } = await reportable(page, browser);
        const dialog = await openReport(target);
        const { spam, comment, send } = controlsOf(dialog);
        let release = () => {};
        const released = new Promise<void>((resolve) => (release = resolve));
        let requests = 0;
        await page.route(reports, async (route) => {
            requests++;
            if (requests > 1) return route.continue();

            await released;
            await route.fulfill({ status: 500, json: { error: "No" } });
        });
        await spam.check();
        await comment.fill("Keep me");

        await send.click();
        await expect(send).toHaveAttribute("aria-disabled", "true");
        // Playwright would wait for an `aria-disabled` button to be enabled.
        await send.click({ force: true });
        release();

        await expect(dialog.getByRole("alert").filter({ hasText: /./ })).toHaveText(
            "Couldn't send the report. Try again.",
        );
        await expect(comment).toHaveValue("Keep me");
        await expect(spam).toBeChecked();
        expect(requests).toBe(1);

        await send.click();

        await expect(toast(page, "Report sent.")).toBeVisible();
        await expect(dialog).toBeHidden();
        expect(requests).toBe(2);
    });
});

test("a press on the backdrop closes a report with no comment, and keeps one with a comment", async ({ page, browser }) => {
    const { target } = await reportable(page, browser);
    let dialog = await openReport(target);
    const backdrop = () => page.mouse.click(10, 10);

    await controlsOf(dialog).spam.check();
    await controlsOf(dialog).comment.fill("   ");
    await backdrop();

    await expect(dialog).toBeHidden();

    dialog = await openReport(target);
    await controlsOf(dialog).comment.fill("Half written");
    await backdrop();

    // A closing dialog stays visible while it fades, so its own state is what tells.
    await expect(page.locator("dialog:has(.report-dialog)")).toHaveJSProperty("open", true);
    await expect(controlsOf(dialog).comment).toHaveValue("Half written");
});

test.describe("about a remote account", () => {
    // Its media is at `remote.test`, which the browser can't reach.
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("its report shows the author's whole handle under a long name, and the post's text", async ({ page, baseURL }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width: 390, height: 844 });
        await logIn(page, newUsername("near"));
        const text = newText("remote");
        const far = await remotePost(page, baseURL, text);
        await page.route(`**/api/v1/statuses/${far.id}`, async (route) => {
            const response = await route.fetch();
            const status = await response.json();
            status.account.display_name = "Name ".repeat(20).trim();
            await route.fulfill({ response, json: status });
        });
        await page.goto(`/@${far.acct}/${far.id}`);

        const dialog = await openReport(page.getByRole("article"));
        const subject = dialog.locator(".report-subject");
        const handle = subject.locator(".status-author__handle");
        const cut = await handle.evaluate((element) => element.scrollWidth - element.clientWidth);

        expect(cut).toBe(0);
        await expect(handle).toBeVisible();
        await expect(subject.getByText("remote.test", { exact: true })).toBeVisible();
        await expect(subject.locator(".status-content__excerpt")).toHaveText(text);
        await expect(dialog).toHaveAccessibleDescription(new RegExp(`@${far.acct} ${text}$`));
    });

    test("it can be sent on to that server, and its ends can be scrolled to in a 320 by 256 window", async ({ page, baseURL }) => {
        test.setTimeout(90_000);
        await withRules(page);
        await logIn(page, newUsername("near"));
        const far = await remotePost(page, baseURL, newText("remote"));
        await page.goto(`/@${far.acct}/${far.id}`);
        await page.setViewportSize({ width: 320, height: 256 });
        const dialog = await openReport(page.getByRole("article"));
        const { spam, send } = controlsOf(dialog);
        const forward = dialog.getByRole("checkbox", { name: /^Also send to remote\.test/ });
        await dialog.getByRole("radio", { name: "Breaks a server rule" }).check();

        // A wheel, as a script can also scroll what a person can't.
        const box = await dialog.boundingBox();
        if (box === null) throw new Error("Not on screen");
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, 3000);
        await expect(send).toBeInViewport({ ratio: 0.99 });
        await page.mouse.wheel(0, -3000);
        await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 0.99 });

        await spam.check();
        await forward.check();
        const sent = page.waitForRequest(reports);
        await send.click();

        expect((await sent).postDataJSON()).toMatchObject({
            status_ids: [far.id],
            category: "spam",
            forward: true,
        });
        await expect(toast(page, "Report sent.")).toBeVisible();
    });
});
