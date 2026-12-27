/**
 * The page's background for the browser's own bars, which can't take it from CSS.
 * @module
 */
import { hexToOklch, oklchToHex } from "./oklch.ts";

/** The page's background colour in each of the system's colour schemes. */
export type ThemeColors = { light: string; dark: string };

/** The `--bg` of an `accent` of `#rrggbb`. It repeats the formula of `tokens.css`. */
export const backgroundOf = (accent: string): ThemeColors => {
    const { c, h } = hexToOklch(accent);

    return {
        light: oklchToHex({ l: 0.974, c: c * 0.065, h }),
        dark: oklchToHex({ l: 0.165, c: c * 0.14, h }),
    };
};
