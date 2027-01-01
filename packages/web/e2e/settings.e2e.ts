import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { forgetLaunch } from "./launch-fixtures.ts";
import { member } from "./profile-fixtures.ts";
import { hold } from "./skeleton-fixtures.ts";

const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

/** A signed-in page of `size`, which a new context doesn't take from the test's `use`. */
const signedIn = async (
    browser: Browser,
    size: { width: number; height: number },
): Promise<Page> => {
    const { page } = await member(browser, "settings");
    await page.setViewportSize(size);

    return page;
};

test.describe("on a wide screen", () => {
    test("lists the sections in a menu in place of the main entries, with no aside", async ({ browser }) => {
        const page = await signedIn(browser, desktop);

        await page.goto("/settings");

        const menu = page.getByRole("banner").getByRole("navigation", { name: "Settings" });

        await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
        await expect(menu.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/");
        await expect(menu.getByRole("heading", { name: "You" })).toHaveCount(0);
        await expect(menu.getByRole("link", { name: "Appearance" }))
            .toHaveAttribute("aria-current", "location");
        await expect(page.getByRole("complementary")).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Appearance", level: 2 })).toBeVisible();
    });

    test("opens a section's address on its card and marks it in the menu", async ({ browser }) => {
        const page = await signedIn(browser, desktop);

        await page.goto("/settings/appearance");

        const card = page.getByRole("region", { name: "Appearance" });
        const menu = page.getByRole("navigation", { name: "Settings" });

        await expect(card).toBeInViewport();
        await expect(menu.getByRole("link", { name: "Appearance" }))
            .toHaveAttribute("aria-current", "location");
        await expect(page).toHaveURL(/\/settings\/appearance$/);
    });

    test("shows no card for a section that doesn't exist", async ({ browser }) => {
        const page = await signedIn(browser, desktop);

        await page.goto("/settings/nope");

        await expect(page.getByRole("region", { name: "Appearance" })).toHaveCount(0);
    });

    test("changing the theme crossfades the page, unless motion is reduced", async ({ browser }) => {
        const page = await signedIn(browser, desktop);
        await page.addInitScript(() => {
            const start = document.startViewTransition.bind(document);
            document.startViewTransition = (update) => {
                const { dataset } = document.documentElement;
                dataset.fades = String(Number(dataset.fades ?? 0) + 1);

                return start(update);
            };
        });
        const fades = () =>
            page.evaluate(() => Number(document.documentElement.dataset.fades ?? 0));
        await page.emulateMedia({ reducedMotion: "no-preference" });
        // A theme picked while the session loads is the first one applied, which has no fade.
        const verified = page.waitForResponse((response) =>
            new URL(response.url()).pathname === "/api/v1/accounts/verify_credentials"
        );
        await page.goto("/settings/appearance");
        await verified;
        await expect(page.getByRole("radio", { name: "Light" })).toBeVisible();

        await page.getByRole("radio", { name: "Dark" }).check();

        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
        await expect.poll(fades).toBe(1);

        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.getByRole("radio", { name: "Light" }).check();

        await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
        expect(await fades()).toBe(1);
    });

    test("changing the theme applies it to the page", async ({ browser }) => {
        const page = await signedIn(browser, desktop);
        await page.goto("/settings/appearance");

        await page.getByRole("radio", { name: "Dark" }).check();

        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

        await page.reload();

        await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    });

    test("a setting the device can't keep goes back, and Retry changes it", async ({ page }) => {
        await page.goto("/settings/appearance");
        const dark = page.getByRole("radio", { name: "Dark" });
        const system = page.getByRole("radio", { name: "System" });
        await expect(system).toBeChecked();
        await page.evaluate(() => {
            const keep = Storage.prototype.setItem;
            Storage.prototype.setItem = () => {
                throw new DOMException("Full", "QuotaExceededError");
            };
            addEventListener("room", () => Storage.prototype.setItem = keep);
        });

        await dark.click({ force: true });

        const failure = page.locator(".toasts__item", { hasText: "Couldn’t change that setting." });
        await expect(failure).toBeVisible();
        await expect(system).toBeChecked();

        await page.evaluate(() => dispatchEvent(new Event("room")));
        await failure.getByRole("button", { name: "Retry" }).click();

        await expect(dark).toBeChecked();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    });

    test("a setting's scope chip moves it between this device and every device, and keeps it there", async ({ browser }) => {
        const page = await signedIn(browser, desktop);
        await page.goto("/settings/appearance");

        await expect(page.getByRole("button", { name: "Theme: This device" })).toBeVisible();

        await page.getByRole("button", { name: "Theme: This device" }).click();

        await expect(page.getByRole("button", { name: "Theme: All devices" })).toBeVisible();

        await page.reload();

        await expect(page.getByRole("button", { name: "Theme: All devices" })).toBeVisible();

        await page.getByRole("button", { name: "Theme: All devices" }).click();

        await expect(page.getByRole("button", { name: "Theme: This device" })).toBeVisible();
    });

    test("the text size and the accent colour change the page", async ({ browser }) => {
        const page = await signedIn(browser, desktop);
        await page.goto("/settings/appearance");

        await page.getByRole("spinbutton", { name: "Text size" }).fill("20");
        await page.keyboard.press("Enter");

        await expect(page.locator("html")).toHaveCSS("font-size", "20px");

        await page.getByRole("button", { name: "Increase text size" }).click();

        await expect(page.locator("html")).toHaveCSS("font-size", "21px");

        await page.getByRole("spinbutton", { name: "Text size" }).fill("99");
        await page.keyboard.press("Enter");

        await expect(page.locator("html")).toHaveCSS("font-size", "24px");
        await expect(page.getByRole("button", { name: "Increase text size" })).toBeDisabled();
        await expect(page.getByRole("spinbutton", { name: "Text size" })).toHaveValue("24");

        await page.getByRole("spinbutton", { name: "Text size" }).fill("");
        await page.keyboard.press("Tab");

        await expect(page.getByRole("spinbutton", { name: "Text size" })).toHaveValue("24");

        await page.getByRole("radio", { name: "Blue" }).check();

        const inline = (property: string) =>
            page.locator("html").evaluate(
                (html, name) => html.style.getPropertyValue(name),
                property,
            );

        await expect.poll(() => inline("--accent")).toBe("#8acef9");
    });

    test("tells the viewer when their settings can't be saved, and stops once they can", async ({ browser }) => {
        const page = await signedIn(browser, desktop);
        await page.goto("/settings/appearance");

        await expect(page.getByRole("main").getByText("You’re offline.")).toHaveCount(0);

        // The Nix sandbox has no network, so `setOffline(false)` there never fires `online`.
        await page.route(
            "**/api/v1/web_preferences",
            (route) => route.abort("internetdisconnected"),
        );
        await page.getByRole("radio", { name: "Blue" }).check();

        await expect(page.getByRole("main").getByText("You’re offline.")).toBeVisible();

        await page.unroute("**/api/v1/web_preferences");
        await page.evaluate(() => dispatchEvent(new Event("online")));

        await expect(page.getByRole("main").getByText("You’re offline.")).toHaveCount(0);
    });

    test("keeps a setting changed while the account is checked", async ({ browser }) => {
        const { page, token } = await member(browser, "settings-early");
        await page.setViewportSize(desktop);
        await forgetLaunch(page);
        const release = await hold(page, "**/api/v1/accounts/verify_credentials");
        await page.goto("/settings/appearance");
        const blue = page.getByRole("radio", { name: "Blue" });

        await blue.check();
        release();

        await expect.poll(async () => {
            const saved = await page.request.get("/api/v1/web_preferences", {
                headers: { Authorization: `Bearer ${token}` },
            });

            return (await saved.json()).values?.accent;
        }).toBe("#8acef9");
        await expect(blue).toBeChecked();
    });

    test("offers to try again when a save fails, and the server has the setting after it", async ({ browser }) => {
        const { page, token } = await member(browser, "settings-retry");
        await page.setViewportSize(desktop);
        await page.goto("/settings/appearance");
        await page.route(
            "**/api/v1/web_preferences",
            (route) =>
                route.request().method() === "PUT"
                    ? route.fulfill({ status: 500, json: { error: "boom" } })
                    : route.fallback(),
        );

        await page.getByRole("radio", { name: "Blue" }).check();

        const notice = page.getByRole("main").getByText("Couldn’t save your settings.");
        await expect(notice).toBeVisible();

        await page.unroute("**/api/v1/web_preferences");

        let release!: () => void;
        const held = new Promise<void>((resolve) => release = resolve);
        await page.route("**/api/v1/web_preferences", async (route) => {
            if (route.request().method() !== "PUT") return route.fallback();

            await held;

            return route.fallback();
        });
        await page.getByRole("button", { name: "Retry", exact: true }).click();

        const busy = page.getByRole("button", { name: "Retrying…" });
        await expect(busy).toHaveAttribute("aria-disabled", "true");
        await expect(notice).toBeVisible();

        release();

        await expect(notice).toHaveCount(0);

        const saved = await page.request.get("/api/v1/web_preferences", {
            headers: { Authorization: `Bearer ${token}` },
        });
        expect((await saved.json()).values.accent).toBe("#8acef9");
    });

    test("a signed-out visitor can change the settings kept on the device, without scope chips", async ({ page }) => {
        await page.goto("/settings");

        await expect(page.getByRole("region", { name: "Appearance" })).toBeVisible();
        await expect(page.getByRole("button", { name: /^Theme:/ })).toHaveCount(0);

        await page.getByRole("radio", { name: "Dark" }).check();

        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    });
});

test.describe("on a phone", () => {
    test("lists the sections, drills into one, and comes back", async ({ browser }) => {
        const page = await signedIn(browser, phone);

        await page.goto("/settings");

        const row = page.getByRole("main").getByRole("link", { name: /Appearance/ });

        await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
        await expect(row).toContainText("System");
        await expect(page.locator(".top-bar__title", { hasText: "Settings" })).toBeVisible();
        await expect(page.getByRole("banner").getByRole("button", { name: "Menu" })).toBeVisible();
        await expect(page.getByRole("region", { name: "Appearance" })).toBeHidden();

        await row.click();

        await expect(page).toHaveURL(/\/settings\/appearance$/);
        await expect(page.getByRole("region", { name: "Appearance" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Appearance" })).toHaveCount(1);
        await expect(page.locator(".top-bar__title", { hasText: "Appearance" }))
            .toBeVisible();
        await expect(page.getByRole("banner").getByRole("button", { name: "Menu" })).toHaveCount(0);
        await expect(page.getByRole("link", { name: /Appearance/ })).toHaveCount(0);

        await page.getByRole("link", { name: "Back to Settings" }).click();

        await expect(page).toHaveURL(/\/settings$/);
        await expect(row).toBeVisible();
    });

    test("keeps the text size stepper under the pointer while the page rescales", async ({ browser }) => {
        const page = await signedIn(browser, phone);
        await page.goto("/settings/appearance");

        const input = page.getByRole("spinbutton", { name: "Text size" });
        await input.fill("24");
        await input.press("Enter");
        await expect(page.locator("html")).toHaveCSS("font-size", "24px");

        const top = () => input.evaluate((node) => node.getBoundingClientRect().top);
        // The page is scrolled with room left below, which a smaller page would otherwise take back.
        await input.evaluate((node) => scrollBy(0, node.getBoundingClientRect().top - 550));
        const before = await top();

        await page.getByRole("button", { name: "Decrease text size" }).click();
        await expect(page.locator("html")).toHaveCSS("font-size", "23px");

        expect(Math.abs(await top() - before)).toBeLessThanOrEqual(3);

        await page.getByRole("button", { name: "Decrease text size" }).click();
        await page.getByRole("button", { name: "Decrease text size" }).click();
        await expect(page.locator("html")).toHaveCSS("font-size", "21px");

        expect(Math.abs(await top() - before)).toBeLessThanOrEqual(3);
    });
});
