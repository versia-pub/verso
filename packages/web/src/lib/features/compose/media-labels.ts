/**
 * The words the composer uses for a draft's media.
 * @module
 */
import type { PendingUpload } from "./composer-uploads.svelte.ts";

/** What a media's menu offers. */
export type MediaAction = "edit" | "preview" | "remove";

/** Whether a finished media shows its preview image, rather than an icon for its type. */
export const showsPreview = (type: string, previewUrl: string | null): boolean =>
    previewUrl !== null && type !== "video" && type !== "audio";

/** What to announce about `pending`, a line per file: "Uploading a.jpg…" or "Processing a.jpg…". */
export const pendingStatus = (
    pending: readonly Pick<PendingUpload, "name" | "stage">[],
): string[] =>
    pending.map(({ name, stage }) =>
        `${stage === "uploading" ? "Uploading" : "Processing"} ${name}…`
    );

/** `bytes` for people to read, like "9.4 MB", or in whole KB under 1 MB. */
export const fileSize = (bytes: number, locale?: string): string => {
    const kilobytes = Math.max(1, Math.round(bytes / 1024));

    return kilobytes < 1024
        ? `${kilobytes} KB`
        : `${(bytes / 1_048_576).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
};
