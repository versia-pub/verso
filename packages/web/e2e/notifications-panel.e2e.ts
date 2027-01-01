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
        const liked = panel.locator(".notification-summary").filter({ hasText: "Liked beside" });
        await expect(liked).toBeVisible();
        await expect(liked.locator("time")).toBeVisible();

        await all.focus();
        await page.keyboard.press("ArrowRight");

        await expect(mentions).toBeFocused();
        await expect(mentions).toHaveAttribute("aria-selected", "true");
        await expect(panel.getByRole("tabpanel")).toHaveAccessibleName("Mentions");
        await expect(panel.getByText("hello panel")).toBeVisible();
        await expect(panel.getByText("Liked beside")).toHaveCount(0);

        await page.keyboard.press("Home");

        await expect(all).toBeFocused();
        await expect(all).toHaveAttribute("aria-selected", "true");
    });

    test("shows a mention as its words and picture, and pressing the row opens it", async ({ page, browser }) => {
        const name = newUsername("compact");
        await logIn(page, name);
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        const token = await tokenOf(other);
        const mention = await post(other, token, `@${name} see this`, {
            media_ids: [await uploadRed(other, token)],
        });
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });
        const row = panel.getByRole("listitem").filter({ hasText: "see this" });

        await expect(row.getByRole("link", { name: /^Mentioned you:\s*see this$/ })).toBeVisible();
        await expect(row.getByRole("img", { name: "A red square" })).toBeVisible();
        await expect(row.getByRole("article")).toHaveCount(0);
        await expect(row.getByRole("button")).toHaveCount(0);

        // Fails if the row's link covers the name's.
        await row.getByRole("link", { name: /^mira/ }).click({ trial: true });

        // A corner of the row, away from the words that are the link.
        await row.click({ position: { x: 4, y: 4 } });

        await expect(page).toHaveURL(new RegExp(`/${mention.id}$`));
    });

    test("names the viewer's post under a reply, and keeps warned text and poll options out", async ({ page, browser }) => {
        const name = newUsername("clipped");
        await logIn(page, name);
        const mine = await post(page, await tokenOf(page), "Dinner on friday?");
        const other = await browser.newPage();
        await logIn(other, newUsername("mira"));
        const token = await tokenOf(other);
        const code = Array.from({ length: 12 }, (_, i) => `line ${i} ${"wide".repeat(30)}`);
        await post(other, token, `@${name}\n\n\`\`\`\n${code.join("\n")}\n\`\`\``, {
            content_type: "text/markdown",
        });
        await post(other, token, `@${name} the ending`, { spoiler_text: "Finale" });
        const reply = await other.request.post("/api/v1/statuses", {
            headers: { Authorization: `Bearer ${token}` },
            data: {
                status: `@${name} which one`,
                in_reply_to_id: mine.id,
                poll: { options: ["Tea", "Coffee"], expires_in: 3600 },
            },
        });
        expect(reply.ok()).toBe(true);
        await other.close();

        await page.goto("/");
        const panel = page.getByRole("region", { name: "Notifications" });
        const row = panel.getByRole("listitem").filter({ hasText: "which one" });

        await expect(row).toContainText("Dinner on friday?");
        await expect(row.getByText("Tea")).toHaveCount(0);
        await expect(panel.getByText("Finale")).toBeVisible();
        await expect(panel.getByText("the ending")).toHaveCount(0);
        const scroll = panel.getByRole("tabpanel");
        expect(await scroll.evaluate((element) => element.scrollWidth - element.clientWidth))
            .toBe(0);

        // Three whole posts, and the viewer's post above the reply to it.
        await page.goto("/notifications");
        await expect(page.getByRole("article")).toHaveCount(4);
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
        // Hidden below 1160px, so the panel is not seen while the notification arrives.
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
            page.getByRole("region", { name: "Notifications" }).getByText("Read beside"),
        )
            .toBeVisible();
        await expect.poll(() => markerOf(page)).toBeDefined();
    });

    test("a live notification waits behind a pill while the panel is scrolled down", async ({ page, browser }) => {
        // Hidden below 1160px, so the panel is not seen while the notifications arrive.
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
