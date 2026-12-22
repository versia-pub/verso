import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";

const phone = { width: 390, height: 800 };
const desktop = { width: 1280, height: 800 };

/** Waits until `inner` is this far from the inside edges of `outer`. */
const expectInset = (
    outer: Locator,
    inner: Locator,
    inset: { top?: number; left: number },
): Promise<void> =>
    expect(async () => {
        const [out, box] = [await outer.boundingBox(), await inner.boundingBox()];
        const border = await outer.evaluate(({ clientLeft, clientTop }) => ({
            clientLeft,
            clientTop,
        }));

        expect(Math.round((box?.x ?? NaN) - (out?.x ?? NaN) - border.clientLeft)).toBe(inset.left);
        if (inset.top === undefined) return;

        expect(Math.round((box?.y ?? NaN) - (out?.y ?? NaN) - border.clientTop)).toBe(inset.top);
    }).toPass({ timeout: 5000 });

const sheet = (page: Page) => page.locator(".sheet");

test("a desktop sheet's first control is as far from its top as from its side", async ({ page }) => {
    await page.setViewportSize(desktop);
    await logIn(page, newUsername("edges"));

    for (
        const [path, control] of [
            ["/", page.getByRole("button", { name: "Timeline: Home" })],
            [
                "/notifications",
                page.getByRole("main").getByRole("link", { name: "All", exact: true }),
            ],
        ] as const
    ) {
        await page.goto(path);

        await expectInset(sheet(page), control, { top: 8, left: 8 });
    }
});

test("a phone's timeline starts right under the top bar's line", async ({ page }) => {
    await page.setViewportSize(phone);
    await logIn(page, newUsername("edges"));
    await post(page, await tokenOf(page), "#edges start here");

    for (const path of ["/", "/tags/edges"]) {
        await page.goto(path);

        const first = sheet(page).locator(".feed-list__list > li").first();
        await expectInset(sheet(page), first, { top: 0, left: 0 });
        await expect(first).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    }
});

for (const [name, viewport, left] of [["phone", phone, 16], ["desktop", desktop, 20]] as const) {
    test(`the welcome text lines up with the posts on a ${name}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto("/");

        await expectInset(sheet(page), page.locator(".welcome__title"), { left });
    });
}

test.describe("when a list can't load", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    for (
        const [name, viewport, left] of [["phone", phone, 16], ["desktop", desktop, 20]] as const
    ) {
        test(`the notice lines up with the rows on a ${name}`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await logIn(page, newUsername("edges"));
            const notice = sheet(page).locator(".list-notice");
            await page.route("**/api/v1/timelines/public*", (route) => route.abort());
            await page.route("**/api/v1/follow_requests*", (route) => route.abort());

            for (const path of ["/explore/local", "/notifications/requests"]) {
                await page.goto(path);

                await expectInset(sheet(page), notice, { left });
            }
        });
    }

    test("the notice lines up with the rows in the notifications panel", async ({ page }) => {
        await page.setViewportSize(desktop);
        await logIn(page, newUsername("edges"));
        await page.route("**/api/v2/notifications?*", (route) => route.abort());
        await page.goto("/");

        const panel = page.getByRole("region", { name: "Notifications" });

        await expectInset(panel, panel.locator(".list-notice"), { left: 20 });
    });
});
