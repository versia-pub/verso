/**
 * Saving the edit of a published status: whether it may be saved, and what is sent.
 * @module
 */
import type { Status, StatusUpdate } from "../../api/mod.ts";
import type { Draft } from "./drafts.ts";
import { focusParam } from "./focus.ts";
import type { ComposeLimits } from "./limits.ts";
import { withinLimits } from "./submit.ts";

type DraftMedia = Draft["media"][number];

const sameMedia = (a: DraftMedia, b: DraftMedia): boolean =>
    a.id === b.id && a.description === b.description && a.focus?.x === b.focus?.x &&
    a.focus?.y === b.focus?.y;

/** Whether saving `a` over `b` would change nothing. */
export const sameContent = (a: Draft, b: Draft): boolean =>
    a.text.trimEnd() === b.text.trimEnd() && a.spoiler === b.spoiler &&
    a.sensitive === b.sensitive && a.language === b.language && a.media.length === b.media.length &&
    a.media.every((item, index) => {
        const other = b.media[index];

        return other !== undefined && sameMedia(item, other);
    });

/** Whether `status` still says what it did when `draft`, a kept edit of it, began. */
export const keptState = (
    draft: Draft,
    status: Pick<Status, "edited_at">,
): "kept" | "outdated" => draft.editing?.base === status.edited_at ? "kept" : "outdated";

/** The saves the server hasn't answered, by the id of their status. */
const saves = new Map<string, Promise<unknown>>();

/** Returns `save`, which `saveAnswered` waits for while it runs. */
export const trackSave = <T>(statusId: string, save: Promise<T>): Promise<T> => {
    const tracked = save.finally(() => saves.delete(statusId));
    saves.set(statusId, tracked);

    return tracked;
};

/** Resolves once the server has answered the save of `statusId` that is under way, if one is. */
export const saveAnswered = async (statusId: string): Promise<void> => {
    await saves.get(statusId)?.catch(() => {});
};

/** `draft` as the API takes an edit. It never has a poll, so the status's poll stays. */
export const toStatusUpdate = (draft: Draft): StatusUpdate => ({
    status: draft.text,
    content_type: "text/markdown",
    spoiler_text: draft.spoiler,
    sensitive: draft.sensitive,
    ...(draft.language === null ? {} : { language: draft.language }),
    media_ids: draft.media.map(({ id }) => id),
    media_attributes: draft.media.map(({ id, description, focus }) => {
        const point = focusParam(focus);

        return { id, description, ...(point === undefined ? {} : { focus: point }) };
    }),
});

/** Whether the server would take `draft` as an edit, within `limits`. A poll isn't content. */
export const canSave = (draft: Draft, limits: ComposeLimits): boolean =>
    (draft.text.trim() !== "" || draft.media.length > 0 || draft.quotedStatusId !== null) &&
    withinLimits(draft, limits);
