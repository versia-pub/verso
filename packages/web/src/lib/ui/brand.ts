/**
 * What the app shows for the instance.
 * @module
 */
import type { Instance } from "../api/mod.ts";

/** The widest of the instance's icons, or `undefined` if it has none. */
export const brandIcon = (icons: Instance["icon"]): string | undefined => {
    const width = (size: string): number => Number.parseInt(size, 10) || 0;

    return icons.reduce<Instance["icon"][number] | undefined>(
        (widest, icon) =>
            widest === undefined || width(icon.size) > width(widest.size) ? icon : widest,
        undefined,
    )?.src;
};

/**
 * The URL of the picture someone chose for the instance, not of its generated pattern, whose path
 * is from `app/instances/routes.ts`.
 */
export const brandPicture = ({ thumbnail }: Pick<Instance, "thumbnail">): string | undefined =>
    new URL(thumbnail.url).pathname === "/instance/thumbnail.png" ? undefined : thumbnail.url;
