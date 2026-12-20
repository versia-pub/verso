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

/** The accent colours offered beside the colour picker, each already the accent the palette makes of it. */
export const accentSwatches: readonly { readonly hex: string; readonly name: string }[] = [
    { hex: "#e6a9fe", name: "Lilac" },
    { hex: "#f3aec0", name: "Pink" },
    { hex: "#ffac9e", name: "Coral" },
    { hex: "#f8b384", name: "Orange" },
    { hex: "#f4d57f", name: "Yellow" },
    { hex: "#90d8a9", name: "Green" },
    { hex: "#6cd9d8", name: "Teal" },
    { hex: "#8acef9", name: "Blue" },
    { hex: "#b3c0ff", name: "Periwinkle" },
    { hex: "#c4c4c4", name: "Grey" },
];

/** The name of `theme` as the theme setting shows it. */
export const themeLabel = (theme: PreferenceValues["theme"]): string =>
    themeOptions.find(({ value }) => value === theme)?.label ?? theme;
