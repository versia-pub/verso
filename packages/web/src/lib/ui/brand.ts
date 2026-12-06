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
