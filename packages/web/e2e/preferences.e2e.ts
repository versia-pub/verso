import { expect, test } from "./fixtures.ts";
import { member } from "./profile-fixtures.ts";

test("settings saved on the account apply on a new page load, and the custom CSS is there before the app", async ({ browser }) => {
    const { page, token } = await member(browser, "prefs");

    const saved = await page.request.put("/api/v1/web_preferences", {
        headers: { Authorization: `Bearer ${token}` },
        data: {
            version: 1,
            values: { accent: "#ff8800", customCss: "body { outline: 3px solid red; }" },
        },
    });
    expect(saved.ok(), await saved.text()).toBe(true);

    await page.goto("/");

    const root = page.locator("html");
    await expect.poll(() =>
        root.evaluate((html) => getComputedStyle(html).getPropertyValue("--accent").trim())
    ).toBe("#ff8800");
    await expect(page.locator("body")).toHaveCSS("outline-width", "3px");
    await expect(page.locator("style#verso-custom-css")).toHaveCount(1);

    // The app keeps the snapshot while the account is still being checked.
    await page.route("**/api/v1/accounts/verify_credentials", () => {});
    await page.reload();
    await expect(page.locator(".app-shell")).toBeAttached();
    expect(await root.evaluate((html) => html.style.getPropertyValue("--accent"))).toBe("#ff8800");
    await expect(page.locator("style#verso-custom-css")).toHaveCount(1);
    await page.unroute("**/api/v1/accounts/verify_credentials");

    // With the app held back, only the page's own script can have put the style there.
    await page.route("**/_web/**/*.js", () => {});
    await page.reload({ waitUntil: "domcontentloaded" });

    await expect(page.locator("style#verso-custom-css")).toHaveCount(1);
    await expect(page.locator("body")).toHaveCSS("outline-width", "3px");
    expect(await root.evaluate((html) => html.style.getPropertyValue("--accent"))).toBe("#ff8800");
});

test("a theme kept on the device survives a reload and applies before the app starts", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() =>
        localStorage.setItem(
            "verso.preferences",
            JSON.stringify({ scopes: {}, values: { theme: "dark", textSize: 20 } }),
        )
    );

    await page.reload();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveCSS("font-size", "20px");

    await page.route("**/_web/**/*.js", () => {});
    await page.reload({ waitUntil: "domcontentloaded" });

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveCSS("font-size", "20px");
});
