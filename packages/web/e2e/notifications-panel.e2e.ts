import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { uploadRed } from "./media-fixtures.ts";
import { focus, likeAll, markerOf } from "./notification-fixtures.ts";

test.describe("the panel beside the page", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("lists notifications and switches tabs with the arrow keys", async ({ page, browser }) => {
        const name = newUsername("paneled");
        await logIn(page, name);
        const mine = await post(page, await tokenOf(page), "Liked beside");
        await likeAll(browser, [mine.id]);
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        await post(other, await tokenOf(other), `@${name} hello panel`);
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });
        const all = panel.getByRole("tab", { name: "All" });
        const mentions = panel.getByRole("tab", { name: "Mentions" });

        await expect(all).toHaveAttribute("aria-selected", "true");
        const sentence = panel.locator(".notification-sentence")
            .filter({ hasText: /liked your post/i });
        await expect(sentence).toBeVisible();
        await expect(sentence.locator("time")).toBeVisible();

        await all.focus();
        await page.keyboard.press("ArrowRight");

        await expect(mentions).toBeFocused();
        await expect(mentions).toHaveAttribute("aria-selected", "true");
        await expect(panel.getByRole("tabpanel")).toHaveAccessibleName("Mentions");
        await expect(panel.getByText("hello panel")).toBeVisible();
        await expect(panel.getByText(/liked your post/i)).toHaveCount(0);

        await page.keyboard.press("Home");

        await expect(all).toBeFocused();
        await expect(all).toHaveAttribute("aria-selected", "true");
    });

    test("keeps its foot at the bottom of the window when it has no notifications", async ({ page }) => {
        await logIn(page, newUsername("fewpanel"));

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });
        await expect(panel.getByText("No notifications yet")).toBeVisible();
        const box = await panel.boundingBox();
        const link = await panel.getByRole("link", { name: "All notifications" }).boundingBox();
        const bottom = (box?.y ?? 0) + (box?.height ?? 0);

        // The panel is as far from the bottom of the window as from its top.
        expect(box?.y).toBeGreaterThan(0);
        expect((box?.y ?? 0) + bottom).toBeCloseTo(800, 0);
        expect(bottom - (link?.y ?? 0) - (link?.height ?? 0)).toBeLessThan(20);
    });

    test("shows a mention compactly, with every action", async ({ page, browser }) => {
        const name = newUsername("compact");
        await logIn(page, name);
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        const mention = await post(
            other,
            await tokenOf(other),
            `@${name} first line\n\nsecond line`,
        );
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });
        const row = panel.getByRole("listitem").filter({ hasText: "second line" });

        await expect(row.getByText("second line")).toBeVisible();
        await expect(row.getByRole("article")).toHaveCount(0);
        await expect(row.getByRole("button")).toHaveCount(6);
        await expect(row.getByRole("link", { name: /posted/ })).toHaveAttribute(
            "href",
            new RegExp(mention.id),
        );

        const like = row.getByRole("button", { name: /^Like/ });
        await like.click();

        await expect(like).toHaveAttribute("aria-pressed", "true");

        await row.getByRole("button", { name: /^Reply/ }).click();

        await expect(page.getByRole("dialog", { name: "Reply" })).toBeVisible();
    });

    test("shows the thumbnail of a mention with a picture", async ({ page, browser }) => {
        const name = newUsername("pictured");
        await logIn(page, name);
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        const token = await tokenOf(other);
        await post(other, token, `@${name} see this`, {
            media_ids: [await uploadRed(other, token)],
        });
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });
        const row = panel.getByRole("listitem").filter({ hasText: "see this" });

        await expect(row.getByRole("img", { name: "A red square" })).toBeVisible();
        // A size container with no width of its own would collapse.
        const box = await row.locator(".status-compact").boundingBox();
        expect(box?.width).toBeGreaterThan(150);
    });

    test("shows the options of a mention with a poll", async ({ page, browser }) => {
        const name = newUsername("polled");
        await logIn(page, name);
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        const response = await other.request.post("/api/v1/statuses", {
            headers: { Authorization: `Bearer ${await tokenOf(other)}` },
            data: {
                status: `@${name} which one`,
                poll: { options: ["Tea", "Coffee"], expires_in: 3600 },
            },
        });
        expect(response.ok()).toBe(true);
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });
        const row = panel.getByRole("listitem").filter({ hasText: "which one" });
        const options = row.getByRole("list", { name: "Poll, one choice" });

        await expect(options.getByRole("listitem")).toHaveText(["Tea", "Coffee"]);
    });

    test("cuts long code and shows only the warning of a compact mention", async ({ page, browser }) => {
        const name = newUsername("clipped");
        await logIn(page, name);
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        const token = await tokenOf(other);
        const code = Array.from({ length: 12 }, (_, i) => `line ${i} ${"wide ".repeat(30)}`);
        await post(other, token, `@${name}\n\n\`\`\`\n${code.join("\n")}\n\`\`\``, {
            content_type: "text/markdown",
        });
        await post(other, token, `@${name} the ending`, { spoiler_text: "Finale" });
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });

        await expect(panel.getByText("Finale")).toBeVisible();
        await expect(panel.getByText("the ending")).toHaveCount(0);
        const text = panel.locator(".status-content__excerpt");
        const lines = await text.evaluate((element) =>
            element.clientHeight / parseFloat(getComputedStyle(element).lineHeight)
        );
        expect(lines).toBeLessThan(6);
        const scroll = panel.getByRole("tabpanel");
        expect(await scroll.evaluate((element) => element.scrollWidth - element.clientWidth))
            .toBe(0);

        await page.goto("/notifications");
        await expect(page.getByRole("article")).toHaveCount(2);
    });

    test("is not shown on the notifications page", async ({ page }) => {
        await logIn(page, newUsername("paneless"));

        await page.goto("/");
        await expect(page.getByRole("region", { name: "Notifications" })).toBeVisible();

        await page.goto("/notifications");
        await expect(page.getByRole("link", { name: "Mentions" })).toBeVisible();
        await expect(page.getByRole("region", { name: "Notifications" })).toHaveCount(0);

        await page.goto("/notifications/mentions");
        await expect(page.getByRole("region", { name: "Notifications" })).toHaveCount(0);
    });

    test("marks the notifications read from the top of the All tab", async ({ page, browser }) => {
        // Hidden below 1100px, so the panel is not seen while the notification arrives.
        await page.setViewportSize({ width: 1024, height: 800 });
        await logIn(page, newUsername("paneled"));
        const mine = await post(page, await tokenOf(page), "Read beside");
        await likeAll(browser, [mine.id]);
        await page.getByText("Read beside").first().waitFor();
        await expect(
            page.getByRole("navigation").getByRole("link", {
                name: /^Notifications \(\d+ unread\)/,
            }),
        )
            .toBeVisible();
        // Gives a wrongly sent mark time to arrive.
        await page.waitForTimeout(1000);
        expect(await markerOf(page)).toBeUndefined();

        await page.setViewportSize({ width: 1280, height: 800 });
        await focus(page);

        await expect(
            page.getByRole("region", { name: "Notifications" }).getByText(/liked your post/i),
        )
            .toBeVisible();
        await expect.poll(() => markerOf(page)).toBeDefined();
    });

    test("a live notification waits behind a pill while the panel is scrolled down", async ({ page, browser }) => {
        // Hidden below 1100px, so the panel is not seen while the notifications arrive.
        await page.setViewportSize({ width: 1024, height: 800 });
        await logIn(page, newUsername("paneled"));
        const token = await tokenOf(page);
        const posts = [];
        for (let i = 0; i < 8; i++) posts.push(await post(page, token, `Post ${i}`));
        const fresh = await post(page, token, "Liked live beside");
        await likeAll(browser, posts.map(({ id }) => id));

        await page.setViewportSize({ width: 1280, height: 500 });
        await page.goto("/");
        await focus(page);
        await expect.poll(() => markerOf(page)).toBeDefined();
        const before = await markerOf(page);

        const scroll = page.locator(".notifications-panel__scroll");
        await scroll.evaluate((element) => element.scrollTo(0, element.scrollHeight));
        await expect.poll(() => scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(
            50,
        );
        await likeAll(browser, [fresh.id]);

        const pill = scroll.locator(".feed-list__pill");
        await expect(pill).toBeVisible();
        await expect(pill).toHaveText(/new notification/i);
        // Gives a wrongly sent mark time to arrive.
        await page.waitForTimeout(1000);
        expect(await markerOf(page)).toBe(before);

        await pill.click();

        await expect.poll(() => markerOf(page)).not.toBe(before);
        await expect(pill).toHaveCount(0);
    });
});
