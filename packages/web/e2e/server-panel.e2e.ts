import { Buffer } from "node:buffer";
import type { Locator, Page } from "@playwright/test";
import { describeAs, expect, logIn, newUsername, test, tokenOf } from "./fixtures.ts";

const TITLE = "Under the Stairs";

const PIXEL = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGAAAAAFAAGKM+MEAAAAAElFTkSuQmCC",
    "base64",
);

const card = (page: Page): Locator =>
    page.getByRole("banner").getByRole("button", { name: new RegExp(`^${TITLE}`) });

const panel = (page: Page): Locator => page.getByRole("dialog", { name: TITLE });

const NOTHING = {
    title: TITLE,
    description: "",
    icon: [],
    usage: { users: { active_month: 0 } },
    registrations: {
        enabled: false,
        approval_required: false,
        message: null,
        min_age: null,
        reason_required: null,
        url: null,
    },
    contact: { email: "", account: null },
    rules: [],
};

test("the server's card opens its panel for a visitor, and closing it returns the focus", async ({ page }) => {
    await describeAs(page, { title: TITLE });
    await page.goto("/");
    const close = panel(page).getByRole("button", { name: "Close" });
    await expect(card(page)).toHaveAttribute("aria-expanded", "false");

    await card(page).press("Enter");

    await expect(close).toBeFocused();
    await expect(card(page)).toHaveAttribute("aria-expanded", "true");

    await page.keyboard.press("Escape");

    await expect(panel(page)).toBeHidden();
    await expect(card(page)).toBeFocused();
    await expect(card(page)).toHaveAttribute("aria-expanded", "false");

    await card(page).click();
    await close.click();

    await expect(panel(page)).toBeHidden();
    await expect(card(page)).toBeFocused();

    await card(page).click();
    await expect(close).toBeFocused();
    await page.mouse.click(700, 10);

    await expect(panel(page)).toBeHidden();
    await expect(card(page)).toBeFocused();

    await page.evaluate(() => {
        const main = document.querySelector("main");
        main?.insertAdjacentHTML("afterbegin", '<p id="list" tabindex="-1">There</p>');
        main?.insertAdjacentHTML("afterbegin", '<p id="focusable" tabindex="0">Here</p>');
    });
    await card(page).click();
    await expect(close).toBeFocused();
    await page.locator("#list").click({ position: { x: 400, y: 5 } });

    await expect(panel(page)).toBeHidden();
    await expect(card(page)).toBeFocused();

    // A press on something that takes the focus leaves it there.
    await card(page).click();
    await expect(close).toBeFocused();
    await page.locator("#focusable").click({ position: { x: 400, y: 5 } });

    await expect(panel(page)).toBeHidden();
    await expect(page.locator("#focusable")).toBeFocused();

    // Behind the panel are the links that Tab goes to next.
    await card(page).press("Enter");
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");

    await expect(panel(page)).toBeHidden();
    await expect(card(page)).toBeFocused();
});

test.describe("in French", () => {
    test.use({ locale: "fr-CA" });

    test("the panel shows all a server says about itself, and a link in it closes it", async ({ page }) => {
        const username = newUsername("keeper");
        await logIn(page, username);
        const account = await (await page.request.get("/api/v1/accounts/verify_credentials", {
            headers: { Authorization: `Bearer ${await tokenOf(page)}` },
        })).json();
        await describeAs(page, {
            ...NOTHING,
            description: "Mostly trains.",
            usage: { users: { active_month: 1 } },
            registrations: { ...NOTHING.registrations, message: "<p>Ask a member.</p>" },
            contact: { email: "nour@stairs.example", account },
            rules: [{
                id: "1",
                text: "Add alt text.",
                hint: "Ask if unsure.",
                translations: { fr: { text: "Décrivez les images.", hint: "Demandez." } },
            }],
        });
        await page.reload();

        await card(page).click();

        const about = panel(page);
        await expect(about.getByText("Mostly trains.")).toBeVisible();
        await expect(about.getByRole("term")).toHaveText(["Active", "Joining"]);
        await expect(about.getByRole("definition"))
            .toHaveText(["1 person this month", "Ask a member."]);
        await expect(about.getByRole("listitem")).toHaveText(/Décrivez les images\.\s*Demandez\./);
        await expect(about.getByRole("link", { name: "nour@stairs.example" }))
            .toHaveAttribute("href", "mailto:nour@stairs.example");
        await expect(about.getByText(/^Verso \S+$/)).toBeVisible();

        await about.getByRole("link", { name: username }).click();

        await expect(page).toHaveURL((url) => url.pathname === `/@${username}`);
        await expect(about).toBeHidden();
    });
});

test("a server with nothing set has no empty parts in its panel", async ({ page }) => {
    await describeAs(page, NOTHING);
    await page.goto("/");

    await card(page).click();

    const about = panel(page);
    await expect(about.getByText(/^Verso \S+$/)).toBeVisible();
    await expect(about.getByRole("heading")).toHaveText([TITLE]);
    await expect(about.getByRole("term")).toHaveCount(0);
    await expect(about.getByRole("link")).toHaveCount(0);
    await expect(about.locator("img")).toHaveCount(0);
});

test.describe("when the server's images don't load", () => {
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("the card and the panel do without them", async ({ page, baseURL }) => {
        await page.route("**/e2e-picture.png", (route) => route.fulfill({ status: 404 }));
        await page.route("**/e2e-icon.png", (route) => route.fulfill({ status: 404 }));
        await describeAs(page, {
            ...NOTHING,
            thumbnail: { url: `${baseURL}/e2e-picture.png`, description: "" },
            icon: [{ src: `${baseURL}/e2e-icon.png`, size: "64x64" }],
        });
        await page.goto("/");

        await card(page).click();

        await expect(panel(page).getByRole("button", { name: "Close" })).toBeFocused();
        await expect(panel(page).locator("img")).toHaveCount(0);
        await expect(card(page).locator("img")).toHaveCount(0);
    });
});

test("a server's picture is on its card and its panel", async ({ page, baseURL }) => {
    await page.route(
        "**/e2e-picture.png",
        (route) => route.fulfill({ contentType: "image/png", body: PIXEL }),
    );
    await describeAs(page, {
        ...NOTHING,
        thumbnail: { url: `${baseURL}/e2e-picture.png`, description: "" },
    });
    await page.goto("/");

    await card(page).click();

    await expect(card(page).locator("img")).toHaveAttribute("src", /e2e-picture\.png$/);
    await expect(panel(page).locator("img")).toHaveAttribute("src", /e2e-picture\.png$/);
});
