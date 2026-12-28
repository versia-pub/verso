import type { Page } from "@playwright/test";
import { posted } from "./edit-history-fixtures.ts";
import { expect, logIn, newText, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { followed } from "./lists-fixtures.ts";
import { settled, uploadRed } from "./media-fixtures.ts";
import { openMenu, postWith } from "./post-menu-fixtures.ts";
import { member } from "./profile-fixtures.ts";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** Measures each control in `root` against design.md's "Touch": 44px each way, no two overlapping. */
const audit = (page: Page, root: string): Promise<{ measured: string[]; failures: string[] }> =>
    page.evaluate((root) => {
        const pressable = "a[href], button, input, select, textarea, summary, label";

        /** What a press on `element` presses. An input inside a label counts as the label. */
        const controlAt = (element: Element | null): Element | null => {
            const label = element?.closest("label");

            return label?.control ? label : element?.closest(pressable) ?? null;
        };

        /** The element's box, joined with its absolutely positioned `::after`. */
        const areaOf = (element: Element) => {
            const box = element.getBoundingClientRect();
            const after = getComputedStyle(element, "::after");
            if (after.content === "none" || after.position !== "absolute") return box;

            // The insets count from the padding box.
            const own = getComputedStyle(element);
            const inset = (side: "Top" | "Right" | "Bottom" | "Left") =>
                parseFloat(own[`border${side}Width`]) +
                parseFloat(after[side.toLowerCase() as "top" | "right" | "bottom" | "left"]);

            return {
                left: Math.min(box.left, box.left + inset("Left")),
                top: Math.min(box.top, box.top + inset("Top")),
                right: Math.max(box.right, box.right - inset("Right")),
                bottom: Math.max(box.bottom, box.bottom - inset("Bottom")),
            };
        };

        const nameOf = (element: Element) => {
            const classes = [...element.classList].filter((c) => !/^(svelte|hit-area)/.test(c));
            const text = element.getAttribute("aria-label") ?? element.textContent ?? "";

            return `${[element.tagName.toLowerCase(), ...classes].join(".")} "${
                text.replace(/\s+/g, " ").trim().slice(0, 30)
            }"`;
        };

        const floats = (element: Element): boolean =>
            ["fixed", "sticky"].includes(getComputedStyle(element).position) ||
            (element.parentElement !== null && floats(element.parentElement));

        const isName = (element: Element) =>
            element.matches(".status-author__name, :has(.status-author__name)");
        const isTime = (element: Element) => element.matches(".status-header__link");

        const controls = [...document.querySelectorAll(`${root} :is(${pressable})`)]
            .filter((element) => {
                const { width, height } = element.getBoundingClientRect();

                // A visually hidden control shows only on focus, and a field's label only names it.
                return controlAt(element) === element && width > 1 && height > 1 &&
                    element.checkVisibility({ visibilityProperty: true }) &&
                    !element.matches(
                        ":disabled, [inert], [inert] *, .field__label, .visually-hidden",
                    );
            })
            // All areas are taken here, at one scroll position.
            .map((element) => ({ element, area: areaOf(element), floating: floats(element) }))
            // What floats is measured first, before scrolling can move it out of the way.
            .sort((a, b) => Number(b.floating) - Number(a.floating));

        const failures: string[] = [];

        for (const { element } of controls) {
            if (
                isName(element) ||
                element.matches(".status-content a, .status-focal-meta *") &&
                    getComputedStyle(element).display.startsWith("inline")
            ) continue;

            element.scrollIntoView({ block: "center", inline: "nearest" });
            const box = element.getBoundingClientRect();
            const x = box.left + box.width / 2;
            const y = box.top + box.height / 2;
            const hits = (left: number, top: number): boolean => {
                const hit = controlAt(document.elementFromPoint(left, top));

                return hit === element || (hit !== null && isTime(element) && isName(hit));
            };
            const reach = (dx: number, dy: number): number => {
                let steps = 0;
                while (steps < 100 && hits(x + dx * (steps + 0.5), y + dy * (steps + 0.5))) {
                    steps += 0.5;
                }

                return steps;
            };

            const width = reach(-1, 0) + reach(1, 0);
            const height = reach(0, -1) + reach(0, 1);
            // 1px less for rounding. A post's actions may be narrow.
            const narrowest = element.matches(".status-actions__action") ? 27 : 43;
            if (width < narrowest || height < 43) {
                failures.push(`${nameOf(element)} ${width}x${height}`);
            }
        }

        controls.forEach((first, index) => {
            for (const second of controls.slice(index + 1)) {
                const [a, b] = [first.element, second.element];
                if (
                    first.floating !== second.floating || a.contains(b) || b.contains(a) ||
                    isName(a) && isTime(b) || isTime(a) && isName(b) ||
                    // ALT is drawn on top of the picture.
                    a.matches(".status-media__open") && b.matches(".status-media__alt")
                ) continue;

                const width = Math.min(first.area.right, second.area.right) -
                    Math.max(first.area.left, second.area.left);
                const height = Math.min(first.area.bottom, second.area.bottom) -
                    Math.max(first.area.top, second.area.top);
                if (width > 0.6 && height > 0.6) {
                    failures.push(
                        `overlap ${nameOf(a)} + ${nameOf(b)} ${width.toFixed(1)}x${
                            height.toFixed(1)
                        }`,
                    );
                }
            }
        });

        return { measured: controls.map(({ element }) => nameOf(element)), failures };
    }, root);

/** Fails on a control that breaks the rule, or if one of `expected` wasn't there to measure. */
const expectTouchable = async (page: Page, root: string, expected: string[]): Promise<void> => {
    await settled(page);

    const { measured, failures } = await audit(page, root);

    for (const part of expected) {
        expect(measured).toContainEqual(expect.stringContaining(part));
    }
    expect(failures).toEqual([]);
};

const boost = async (page: Page, token: string, id: string): Promise<void> => {
    const response = await page.request.post(`/api/v1/statuses/${id}/reblog`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.ok(), await response.text()).toBe(true);
};

test("a timeline's controls can each be pressed by a finger", async ({ page, browser }) => {
    await logIn(page, newUsername("touch"));
    const token = await tokenOf(page);
    const author = await followed(page, browser, token);
    const media = await uploadRed(author.page, author.token);
    await post(author.page, author.token, newText("picture"), { media_ids: [media] });
    await post(author.page, author.token, newText("warned"), { spoiler_text: "Spoilers" });
    const reacted = await post(author.page, author.token, newText("reacted"));
    // Enough of them to wrap.
    for (const emoji of ["👍", "🎉", "🚀", "👀", "😂", "🔥", "🙏", "💯"]) {
        const response = await author.page.request.post(
            `/api/v1/statuses/${reacted.id}/react/${encodeURIComponent(emoji)}`,
            { headers: { Authorization: `Bearer ${author.token}` } },
        );
        expect(response.ok(), await response.text()).toBe(true);
    }
    // A boost alone, one that shows the post it answers, and one with an answer below it.
    const alone = await post(author.page, author.token, newText("alone"));
    await boost(page, token, alone.id);
    const asked = await post(author.page, author.token, newText("asked"));
    const answer = await post(author.page, author.token, newText("answer"), {
        in_reply_to_id: asked.id,
    });
    await boost(page, token, answer.id);
    const above = await post(author.page, author.token, newText("above"));
    await post(author.page, author.token, newText("below"), { in_reply_to_id: above.id });
    await boost(page, token, above.id);

    // Tall enough for every post, as the timeline draws only those near the window.
    await page.setViewportSize({ width: 390, height: 3000 });
    await page.goto("/");
    await expect(page.getByText("You boosted")).toHaveCount(3);
    await expect(page.locator(".thread-status__parent .status-line")).toHaveCount(1);
    await expect(page.locator(".status__layout--boost.status__layout--join-below")).toHaveCount(1);
    await expect(page.getByRole("group", { name: "Reactions" })).toBeVisible();

    await expectTouchable(page, "body", [
        ".status-media__alt",
        ".status-reactions__reaction",
        ".status-actions__action",
        "You boosted",
        "Show post",
    ]);
});

test("a thread's controls can each be pressed by a finger", async ({ page, browser }) => {
    await logIn(page, newUsername("touch"));
    const author = await member(browser, "author");
    const text = newText("edited");
    const id = await posted(author.page, author.token, [{ status: "draft" }, { status: text }]);
    const reply = newText("reply");
    await post(author.page, author.token, reply, { in_reply_to_id: id });

    await page.goto(`/@${author.username}/${id}`);
    await expect(postWith(page, reply)).toBeVisible();

    await expectTouchable(page, "body", [
        "status-focal-meta__edited",
        ".status-actions__action",
        ".status__avatar",
    ]);
});

test("the report dialog's controls can each be pressed by a finger", async ({ page, browser }) => {
    await logIn(page, newUsername("touch"));
    const author = await member(browser, "author");
    const text = newText("reported");
    const { id } = await post(author.page, author.token, text);
    await page.goto(`/@${author.username}/${id}`);

    const menu = await openMenu(postWith(page, text));
    await menu.getByRole("button", { name: "Report post…" }).click();
    await expect(page.getByRole("dialog", { name: "Report post" })).toBeVisible();

    await expectTouchable(page, "dialog[open]", ['"Spam', "textarea", '"Report post"']);
});

test("the emoji picker's controls can each be pressed by a finger", async ({ page }) => {
    await logIn(page, newUsername("touch"));
    const text = newText("reacted");
    await post(page, await tokenOf(page), text);
    await page.goto("/");

    await postWith(page, text).getByRole("button", { name: /^React to / }).click();
    await expect(page.getByRole("gridcell").first()).toBeVisible();

    // Two rows of emoji, as the grid drops those that scroll away.
    const parts =
        ".emoji-search, .emoji-jump-bar, [aria-rowindex='2'], [aria-rowindex='3'], .emoji-preview";
    await expectTouchable(page, `.emoji-panel:popover-open :is(${parts})`, [
        '"Search emoji"',
        '"Flags"',
        '"grinning face"',
        "Skin tone",
    ]);
});

test("the media viewer's controls can each be pressed by a finger", async ({ page }) => {
    const username = newUsername("touch");
    await logIn(page, username);
    const token = await tokenOf(page);
    const media = [await uploadRed(page, token), await uploadRed(page, token)];
    const { id } = await post(page, token, newText("pictures"), { media_ids: media });
    await page.goto(`/@${username}/${id}`);

    await page.getByRole("button", { name: "A red square" }).first().click();
    await expect(page.getByRole("dialog", { name: "Media" })).toBeVisible();
    // Until the view transition ends, a press lands on the page's root.
    await expect(page.locator("html")).not.toHaveClass(/media-opening/);

    await expectTouchable(page, "dialog[open]", [
        '"Close"',
        '"Zoom out"',
        '"Zoom in"',
        '"Open original',
    ]);
});
