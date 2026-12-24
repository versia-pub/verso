/**
 * Posting or scheduling a draft, and whether it may be.
 * @module
 */
import type { Client, ScheduledStatus, Status, StatusCreate } from "../../api/mod.ts";
import type { Draft } from "./drafts.ts";
import { countText } from "./count.ts";
import type { ComposeLimits } from "./limits.ts";

/** The calls submitting makes. */
export type SubmitApi = Pick<Client["statuses"], "post" | "schedule">;

/** What submitting made. */
export type Submitted =
    | { readonly kind: "posted"; readonly status: Status }
    | { readonly kind: "scheduled"; readonly scheduled: ScheduledStatus };

/** The options of the draft's poll that aren't blank. */
export const filledOptions = (draft: Draft): string[] =>
    (draft.poll?.options ?? []).filter((option) => option.trim() !== "");

/** `draft` as the API takes it. */
export const toStatusDraft = (draft: Draft): StatusCreate => {
    const poll: StatusCreate["poll"] | undefined = draft.poll === null ? undefined : {
        options: filledOptions(draft),
        expires_in: draft.poll.expiresIn,
        multiple: draft.poll.multiple,
    };

    return {
        status: draft.text,
        content_type: "text/markdown",
        visibility: draft.visibility,
        media_ids: draft.media.map(({ id }) => id),
        ...(draft.spoiler === "" ? {} : { spoiler_text: draft.spoiler }),
        ...(draft.sensitive ? { sensitive: true } : {}),
        ...(draft.language === null ? {} : { language: draft.language }),
        ...(draft.inReplyToId === null ? {} : { in_reply_to_id: draft.inReplyToId }),
        ...(draft.quotedStatusId === null ? {} : { quoted_status_id: draft.quotedStatusId }),
        ...(poll === undefined ? {} : { poll }),
    };
};

/** Schedules `draft` if it has a time, and posts it otherwise. */
export const submit = async (
    api: SubmitApi,
    draft: Draft,
    options?: { readonly signal?: AbortSignal; readonly idempotencyKey?: string },
): Promise<Submitted> => {
    const body = toStatusDraft(draft);

    if (draft.scheduledAt !== null) {
        return {
            kind: "scheduled",
            scheduled: await api.schedule(body, draft.scheduledAt, options),
        };
    }

    return { kind: "posted", status: await api.post(body, options) };
};

/** Whether the text and attachments of `draft` fit `limits`. */
export const withinLimits = (draft: Draft, limits: ComposeLimits): boolean =>
    countText(draft.text) + countText(draft.spoiler) <= limits.characters &&
    draft.media.length <= limits.mediaAttachments;

/** Whether `draft` has something to post, within `limits`. */
export const canSubmit = (draft: Draft, limits: ComposeLimits): boolean => {
    const options = filledOptions(draft);
    const hasPoll = draft.poll !== null;
    const hasMedia = draft.media.length > 0;
    const pollReady = options.length >= 2;
    const hasContent = draft.text.trim() !== "" || hasMedia || pollReady ||
        draft.quotedStatusId !== null;
    const pollFits = options.length <= limits.pollOptions &&
        options.every((option) => countText(option) <= limits.pollOptionCharacters);

    return hasContent && withinLimits(draft, limits) &&
        !(hasPoll && (hasMedia || !pollReady || !pollFits));
};
