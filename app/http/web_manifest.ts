/**
 * The web app manifest, which lets browsers install the web app under the instance's name.
 * @module
 */
import type { Settings } from "../config/settings.ts";

/** The app's background, for the splash screen and the browser's bars. */
const color = "#120a17";

const icon = (file: string, sizes: string, type: string, purpose: "any" | "maskable") => ({
    src: `/_web/icons/${file}`,
    sizes,
    type,
    purpose,
});

/**
 * The manifest of the instance on `domain`, which names the app if the instance has no name.
 * @see https://www.w3.org/TR/appmanifest/
 */
export const webManifest = (
    instance: Pick<Settings["instance"], "name" | "description">,
    domain: string,
): Record<string, unknown> => {
    const name = instance.name ?? domain;

    return {
        id: "/",
        start_url: "/",
        scope: "/",
        name,
        short_name: name,
        ...(instance.description && { description: instance.description }),
        display: "standalone",
        background_color: color,
        theme_color: color,
        icons: [
            icon("icon.svg", "any", "image/svg+xml", "any"),
            icon("icon-192.png", "192x192", "image/png", "any"),
            icon("icon-512.png", "512x512", "image/png", "any"),
            icon("maskable-512.png", "512x512", "image/png", "maskable"),
        ],
    };
};
