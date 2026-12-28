import { backgroundOf } from "../src/lib/app/background.ts";
import { accentSwatches } from "../src/lib/features/settings/appearance-options.ts";
import { expect, test } from "./fixtures.ts";

/** Accents someone can type, at the ends of what the formulas have to hold for. */
const typed = ["#000000", "#ffffff", "#101040", "#d22d2d", "#9b0fff", "#008787"];

const steps = ["00", "33", "66", "99", "cc", "ff"];
const grid = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)));

test("text and edges are readable with any accent", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("main")).toBeVisible();

    const accents = [...accentSwatches.map(({ hex }) => hex), ...typed, ...grid];
    const failures = await page.evaluate((accents) => {
        const root = document.documentElement;
        const unset = "rgb(1, 2, 3)";
        const parent = document.body.appendChild(document.createElement("div"));
        parent.style.color = unset;
        const probe = parent.appendChild(document.createElement("div"));
        probe.style.transition = "none";
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("No 2d context");

        const colorOf = (token: string): string => {
            probe.style.color = `var(${token})`;
            const color = getComputedStyle(probe).color;
            // A token that is missing or not a colour leaves the parent's.
            if (color === unset) throw new Error(`${token} is not a colour`);

            return color;
        };

        /** The painted colour of `layers`, the first at the bottom. */
        const paint = (...layers: string[]): number[] => {
            context.clearRect(0, 0, 1, 1);
            for (const layer of layers) {
                // A canvas keeps its last fill when it can't read the next one.
                context.fillStyle = "#010203";
                context.fillStyle = layer;
                if (context.fillStyle === "#010203") throw new Error(`Can't paint ${layer}`);
                context.fillRect(0, 0, 1, 1);
            }

            return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        };

        const luminance = (rgb: number[]): number => {
            const [r, g, b] = rgb.map((byte) => {
                const v = byte / 255;

                return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });

            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };

        const contrast = (a: number[], b: number[]): number => {
            const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);

            return (high + 0.05) / (low + 0.05);
        };

        const failures: string[] = [];
        for (const theme of ["light", "dark"]) {
            root.setAttribute("data-theme", theme);
            for (const accent of accents) {
                root.style.setProperty("--accent", accent);

                const check = (
                    minimum: number,
                    ink: string,
                    ground: string,
                    painted: number[],
                ): void => {
                    const ratio = contrast(paint(colorOf(ink)), painted);
                    if (ratio < minimum) {
                        failures.push(
                            `${theme} ${accent}: ${ink} on ${ground} ${ratio.toFixed(2)}`,
                        );
                    }
                };
                const solid = (token: string): number[] => paint(colorOf(token));
                const tinted = (tint: string, ground = "--surface"): number[] =>
                    paint(colorOf(ground), colorOf(tint));

                for (const ground of ["--accent", "--accent-hover", "--accent-press"]) {
                    check(4.5, "--on-accent", ground, solid(ground));
                }
                check(4.5, "--on-deep", "--deep", solid("--deep"));
                check(4.5, "--on-here", "--here", solid("--here"));

                const inks = ["--text", "--muted", "--link", "--danger"];
                const grounds = ["--bg", "--surface", "--soft"];
                const soft = tinted("--accent-soft");
                for (const ink of inks) {
                    for (const ground of grounds) check(4.5, ink, ground, solid(ground));
                    check(4.5, ink, "--accent-soft", soft);
                }
                // The side nav's current link is tinted over the page, not over a surface.
                const softOnPage = tinted("--accent-soft", "--bg");
                for (const ink of ["--text", "--link"]) {
                    check(4.5, ink, "--accent-soft over --bg", softOnPage);
                }
                check(4.5, "--text", "--accent-strong", tinted("--accent-strong"));
                for (const ground of ["--bg", "--surface"]) {
                    check(4.5, "--mention-lead", ground, solid(ground));
                }

                for (const ink of ["--control-border", "--accent-line"]) {
                    for (const ground of grounds) check(3, ink, ground, solid(ground));
                }
                check(3, "--mention-lead", "--text", solid("--text"));
            }
        }
        parent.remove();

        return failures;
    }, accents);

    expect(failures).toEqual([]);
});

test("the browser's bars have the colour of the page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("main")).toBeVisible();

    for (const accent of ["#e6a9fe", "#ff8800", "#0000ff", "#000000", "#ffffff", "#00ff00"]) {
        const painted = await page.evaluate((accent) => {
            const root = document.documentElement;
            root.style.setProperty("--accent", accent);
            const context = document.createElement("canvas").getContext("2d");
            if (!context) throw new Error("No 2d context");

            return ["light", "dark"].map((theme) => {
                root.setAttribute("data-theme", theme);
                const probe = document.body.appendChild(document.createElement("div"));
                probe.style.color = "var(--bg)";
                context.fillStyle = getComputedStyle(probe).color;
                probe.remove();
                context.fillRect(0, 0, 1, 1);

                return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
            });
        }, accent);

        const { light, dark } = backgroundOf(accent);
        [light, dark].forEach((hex, theme) => {
            painted[theme].forEach((channel, i) => {
                const expected = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
                expect(Math.abs(channel - expected), `${accent} ${hex} ${painted[theme]}`)
                    .toBeLessThanOrEqual(1);
            });
        });
    }
});
