import type { Locator } from "@playwright/test";
import { describeAs, expect, test } from "./fixtures.ts";
import { freshViewer, hold, main, rows } from "./skeleton-fixtures.ts";

const boxOf = async (locator: Locator): Promise<number[]> => {
    const box = await locator.boundingBox();

    return box === null ? [] : [box.x, box.y, box.width].map(Math.round);
};

for (const width of [1280, 390]) {
    test(`a signed-out visitor's posts stay put when the welcome arrives at ${width} wide`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        // The placeholder has room for one line of each.
        await describeAs(page, { title: "local.test", description: "" });
        const releaseInstance = await hold(page, "**/api/v2/instance");
        const releasePosts = await hold(page, /\/api\/v1\/timelines\/public/);
        await page.goto("/");
        const first = rows(main(page)).first();
        await expect(main(page).locator(".skeleton .welcome")).toBeVisible();
        const before = await boxOf(first);

        releaseInstance();

        await expect(main(page).locator(".welcome__title")).toBeVisible();
        await expect(main(page).locator(".skeleton .welcome")).toHaveCount(0);
        expect(await boxOf(first)).toEqual(before);
        releasePosts();
    });
}

test("the main column stays put when the account check answers", async ({ page }) => {
    await freshViewer(page);
    await page.setViewportSize({ width: 1280, height: 844 });
    const release = await hold(page, "**/api/v1/accounts/verify_credentials");

    await page.goto("/");

    const panel = page.getByRole("region", { name: "Notifications" });
    await expect(rows(main(page))).toHaveCount(6);
    await expect(rows(panel).first()).toBeAttached();
    const before = await boxOf(main(page));

    release();

    await expect(main(page).getByText("Nothing here yet")).toBeVisible();
    await expect(panel).toBeVisible();
    expect(await boxOf(main(page))).toEqual(before);
});
