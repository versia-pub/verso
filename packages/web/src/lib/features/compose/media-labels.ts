/**
 * The words the composer uses for a draft's media.
 * @module
 */
import type { PendingUpload } from "./composer-uploads.svelte.ts";

/** What a media's menu offers. */
export type MediaAction = "edit" | "preview" | "remove";

const nouns: Readonly<Record<string, string>> = {
    image: "image",
    gifv: "GIF",
    video: "video",
    audio: "audio",
};

/** What one media of `type` is called: "image", "GIF", "video", "audio" or "file". */
export const mediaNoun = (type: string): string => nouns[type] ?? "file";

/** `text` with its first letter in upper case. */
export const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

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

const sizeFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

/** `bytes` for people to read, like "9.4 MB", or in whole KB under 1 MB. */
export const fileSize = (bytes: number): string => {
    const kilobytes = Math.max(1, Math.round(bytes / 1024));

    return kilobytes < 1024 ? `${kilobytes} KB` : `${sizeFormat.format(bytes / 1_048_576)} MB`;
};
