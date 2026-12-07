/**
 * The words the composer uses for a draft's media, poll and content warning.
 * @module
 */
import type { PendingUpload } from "./composer-state.svelte.ts";
import type { Draft } from "./drafts.ts";

/** The dialogs a media's menu opens. */
export type MediaDialogKind = "description" | "focus" | "preview";

type Noun = { readonly one: string; readonly other: string };

const nouns: Readonly<Record<string, Noun>> = {
    image: { one: "image", other: "images" },
    gifv: { one: "GIF", other: "GIFs" },
    video: { one: "video", other: "videos" },
    audio: { one: "audio", other: "audio" },
};
const fallback: Noun = { one: "file", other: "files" };

/** The order the kinds of media are listed in. */
const order = ["image", "gifv", "video", "audio", "unknown"];

const plurals = new Intl.PluralRules("en");

/** What one media of `type` is called: "image", "GIF", "video", "audio" or "file". */
export const mediaNoun = (type: string): string => (nouns[type] ?? fallback).one;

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

/** A short line on what `draft` holds besides text, like "2 images · Poll", or "" if nothing. */
export const draftSummary = (draft: Pick<Draft, "media" | "poll" | "spoiler">): string => {
    const counts = new Map<string, number>();
    for (const { type } of draft.media) {
        const kind = order.includes(type) ? type : "unknown";
        counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }

    const parts = order.flatMap((kind) => {
        const count = counts.get(kind);
        if (count === undefined) return [];

        const noun = nouns[kind] ?? fallback;

        return [`${count} ${plurals.select(count) === "one" ? noun.one : noun.other}`];
    });

    if (draft.poll !== null) parts.push("Poll");
    if (draft.spoiler !== "") parts.push("Content warning");

    return parts.join(" · ");
};
