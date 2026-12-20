/**
 * The choices the appearance settings offer.
 * @module
 */
import type { PreferenceValues } from "../../session/preferences/mod.ts";

/** The themes, in the order they're offered. */
export const themeOptions: readonly {
    readonly value: PreferenceValues["theme"];
    readonly label: string;
}[] = [
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
    { value: "system", label: "System" },
];

/** The accent colours offered beside the colour picker. */
export const accentSwatches: readonly { readonly hex: string; readonly name: string }[] = [
    { hex: "#e6a9fe", name: "Lilac" },
    { hex: "#8fd3ff", name: "Blue" },
    { hex: "#ffb98a", name: "Orange" },
    { hex: "#9be3b4", name: "Green" },
    { hex: "#ffe08a", name: "Yellow" },
    { hex: "#f7b2c4", name: "Pink" },
];

/** The name of `theme` as the theme setting shows it. */
export const themeLabel = (theme: PreferenceValues["theme"]): string =>
    themeOptions.find(({ value }) => value === theme)?.label ?? theme;
