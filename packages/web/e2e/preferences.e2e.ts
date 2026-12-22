import { accountMenu, expect, test } from "./fixtures.ts";
import { forgetLaunch } from "./launch-fixtures.ts";
import { member } from "./profile-fixtures.ts";

test("settings saved on the account apply on a new page load, and the custom CSS is there before the app", async ({ browser }) => {
    const { page, username, token } = await member(browser, "prefs");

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
    const inline = (property: string) =>
        root.evaluate((html, name) => html.style.getPropertyValue(name), property);
    await expect.poll(() =>
        root.evaluate((html) => getComputedStyle(html).getPropertyValue("--accent").trim())
    ).not.toBe("#e6a9fe");
    const accent = await inline("--accent");
    const bg = await inline("--bg");
    expect(accent).toMatch(/^#[0-9a-f]{6}$/);
    expect(bg).not.toBe("");
    await expect(page.locator("body")).toHaveCSS("outline-width", "3px");
    await expect(page.locator("style#verso-custom-css")).toHaveCount(1);

    // The app keeps the snapshot while the account is still being checked, and none was saved.
    await forgetLaunch(page);
    await page.route("**/api/v1/accounts/verify_credentials", () => {});
    await page.goto("/");
    await expect(page.locator(".app-shell")).toBeAttached();
    await expect(accountMenu(page, username)).toHaveCount(0);
    expect(await inline("--accent")).toBe(accent);
    expect(await inline("--bg")).toBe(bg);
    await expect(page.locator("style#verso-custom-css")).toHaveCount(1);
    await page.unroute("**/api/v1/accounts/verify_credentials");

    // With the app held back, only the page's own script can have put the style there.
    await page.route("**/_web/**/*.js", () => {});
    await page.reload({ waitUntil: "domcontentloaded" });

    await expect(page.locator("style#verso-custom-css")).toHaveCount(1);
    await expect(page.locator("body")).toHaveCSS("outline-width", "3px");
    expect(await inline("--accent")).toBe(accent);
    expect(await inline("--bg")).toBe(bg);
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

    const themeColors = page.locator('meta[name="theme-color"]');
    const expectDarkBars = async () => {
        await expect(themeColors).toHaveCount(2);
        await expect(themeColors.first()).toHaveAttribute("content", "#120a17");
        await expect(themeColors.last()).toHaveAttribute("content", "#120a17");
    };
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveCSS("font-size", "20px");
    await expectDarkBars();

    await page.route("**/_web/**/*.js", () => {});
    await page.reload({ waitUntil: "domcontentloaded" });

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveCSS("font-size", "20px");
    await expectDarkBars();
});
