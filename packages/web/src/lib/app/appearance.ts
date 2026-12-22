/**
 * How the settings change the page: the theme, accent, text size and custom CSS.
 * @module
 */
import type { KeyValueStore } from "../session/context.ts";
import {
    preferenceDefinitions,
    type PreferenceKey,
    type PreferenceValues,
} from "../session/preferences/mod.ts";
import { paletteFor, paletteProperties, type PaletteProperty } from "./palette.ts";

/** The settings that change how the page looks. */
export type Appearance = Pick<PreferenceValues, "theme" | "accent" | "textSize" | "customCss">;

/** The key of the stored `Appearance`, which `app.html` reads before the app starts. */
export const snapshotKey = "verso.appearance";

const customCssId = "verso-custom-css";

/** The page's background colour in each of the system's colour schemes. */
export type ThemeColors = { light: string; dark: string };

/** The default accent's `--bg`, which `tokens.css` and `app.html` repeat. */
export const defaultBackground: ThemeColors = { light: "#f6f1f9", dark: "#120a17" };

/** The appearance `get` gives. */
export const appearanceOf = (
    get: <K extends PreferenceKey>(key: K) => PreferenceValues[K],
): Appearance => ({
    theme: get("theme"),
    accent: get("accent"),
    textSize: get("textSize"),
    customCss: get("customCss"),
});

/**
 * Whether going from `before` to `after` changes the page's colours, which crossfade. Text size and
 * custom CSS apply at once: the text size stepper stays under the pointer, and CSS changes per key.
 */
export const crossfades = (before: Appearance | undefined, after: Appearance): boolean =>
    before !== undefined && (before.theme !== after.theme || before.accent !== after.accent);

/** The palette properties of `accent`, none for the default, whose colours the style sheet has. */
const paletteOf = (accent: string): Partial<Record<PaletteProperty, string>> =>
    accent === preferenceDefinitions.accent.default ? {} : paletteFor(accent);

/**
 * The colours of the browser's own bars for `appearance`. A forced theme has its colour in both
 * schemes. Custom CSS is not read.
 */
export const themeColors = ({ theme, accent }: Appearance): ThemeColors => {
    const bg = paletteOf(accent)["--bg"];
    const pair = bg?.match(/^light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)$/);
    const colors = bg === undefined
        ? defaultBackground
        : { light: pair?.[1] ?? bg, dark: pair?.[2] ?? bg };

    if (theme !== "light" && theme !== "dark") return colors;

    return { light: colors[theme], dark: colors[theme] };
};

/** Puts `appearance` on the page, replacing what an earlier call or `app.html` put there. */
export const applyAppearance = (
    root: HTMLElement,
    head: HTMLElement,
    appearance: Appearance,
): void => {
    if (appearance.theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", appearance.theme);

    for (const property of paletteProperties) root.style.removeProperty(property);
    for (const [property, value] of Object.entries(paletteOf(appearance.accent))) {
        root.style.setProperty(property, value);
    }

    for (const [scheme, color] of Object.entries(themeColors(appearance))) {
        head.querySelector(`meta[name="theme-color"][media*="${scheme}"]`)
            ?.setAttribute("content", color);
    }

    // A percentage, so the browser's own font size setting still counts.
    if (appearance.textSize === preferenceDefinitions.textSize.default) {
        root.style.removeProperty("font-size");
    } else root.style.setProperty("font-size", `${appearance.textSize / 16 * 100}%`);

    applyCustomCss(head, appearance.customCss);
};

const applyCustomCss = (head: HTMLElement, css: string): void => {
    const existing = head.ownerDocument.getElementById(customCssId);

    if (css === "") {
        existing?.remove();

        return;
    }

    const style = existing ?? head.ownerDocument.createElement("style");
    style.id = customCssId;
    if (style.textContent !== css) style.textContent = css;

    // Last, so it wins over the app's styles of the same weight.
    if (head.lastElementChild !== style) head.append(style);
};

/** Keeps `appearance` and its colours for the next page load to apply before the app starts. */
export const saveSnapshot = (store: KeyValueStore, appearance: Appearance): void => {
    try {
        store.setItem(
            snapshotKey,
            JSON.stringify({
                ...appearance,
                palette: paletteOf(appearance.accent),
                themeColors: themeColors(appearance),
            }),
        );
    } catch {
        // The snapshot is only a hint for the first paint, so a full or blocked store costs nothing.
    }
};
