/**
 * The settings that change how the app looks, profile backgrounds included.
 * @module
 */
import { z } from "zod";
import { definePreference } from "./define.ts";

/** The appearance settings. */
export const appearance = {
    theme: definePreference({
        schema: z.enum(["system", "light", "dark"]),
        default: "system",
        scope: "device",
    }),
    accent: definePreference({
        schema: z.string().regex(/^#[0-9a-f]{6}$/i).transform((hex) => hex.toLowerCase()),
        default: "#e6a9fe",
        scope: "all",
    }),
    textSize: definePreference({
        schema: z.number().int().min(12).max(24),
        default: 16,
        scope: "device",
    }),
    customCss: definePreference({
        schema: z.string().max(65_536),
        default: "",
        scope: "all",
    }),
    hideBackgrounds: definePreference({
        schema: z.boolean(),
        default: false,
        scope: "all",
    }),
};
