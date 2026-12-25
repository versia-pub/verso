import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, test } from "./fixtures.ts";

test.use({ viewport: { width: 320, height: 700 } });

/**
 * Checks that the page doesn't scroll sideways and that no control or text in `scope` reaches past
 * the window or a box that would cut it. A name with an ellipsis, and code in its block, may.
 */
const expectFits = async (page: Page, scope: Locator, what: string): Promise<void> => {
    const scrolled = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const outside = await scope.evaluate((root) => {
        const fits = (element: Element) => {
            const { left, right } = element.getBoundingClientRect();
            const within = (start: number, end: number) =>
                left >= start - 0.5 && right <= end + 0.5;

            for (
                let up = element.parentElement;
                up && up !== document.body;
                up = up.parentElement
            ) {
                const { overflowX, textOverflow } = getComputedStyle(up);
                if (overflowX === "visible") continue;
                if (textOverflow === "ellipsis" || up.matches("pre")) return true;

                const box = up.getBoundingClientRect();
                if (!within(box.left, box.right)) return false;
            }

            return within(0, innerWidth);
        };

        return [...root.querySelectorAll("a, button, input, textarea, p, h1, h2, h3")]
            .filter((element) =>
                element.checkVisibility({ visibilityProperty: true }) &&
                // The closed search field is inert, and folded away.
                element.closest(".visually-hidden, [inert]") === null &&
                !fits(element)
            )
            .map((element) => element.getAttribute("class") || element.textContent);
    });

    expect(scrolled, `${what} scrolls sideways`).toBeLessThanOrEqual(0);
    expect(outside, `${what} is cut or reaches past the window`).toEqual([]);
};

/** Checks that no two of `parts` cover each other. */
const expectApart = async (parts: readonly Locator[]): Promise<void> => {
    const boxes = await Promise.all(parts.map(async (part) => {
        const box = await part.boundingBox();
        if (box === null) throw new Error("Not on screen");

        return box;
    }));

    for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
            const apart = a.x + a.width <= b.x || b.x + b.width <= a.x ||
                a.y + a.height <= b.y || b.y + b.height <= a.y;
            expect(apart, JSON.stringify([a, b])).toBe(true);
        }
    }
};

test("the Appearance settings fit, with the text size clear of its scope", async ({ page }) => {
    await logIn(page, newUsername("looks"));

    for (const [width, size] of [[320, 100], [320, 200], [390, 150]] as const) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto("/settings/appearance");
        await page.addStyleTag({ content: `:root { font-size: ${size}%; }` });

        const row = page.locator(".settings-row").filter({ hasText: "Text size" });
        await expect(row).toBeVisible();
        await expectApart([
            row.locator(".settings-row__text"),
            row.getByRole("button", { name: "Decrease text size" }),
            row.getByRole("spinbutton"),
            row.getByRole("button", { name: "Increase text size" }),
        ]);
        await expectFits(page, page.locator("body"), `Appearance at ${width}px and ${size}%`);
    }
});
