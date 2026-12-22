/**
 * Sending a draft: moving its media to the account that posts it, describing it and submitting.
 * @module
 */
import type { Client } from "../../api/mod.ts";
import { rehost } from "./attachments.ts";
import type { Draft } from "./drafts.ts";
import type { ComposeLimits } from "./limits.ts";
import { Uploads } from "./media.ts";
import { canSubmit, submit, type Submitted } from "./submit.ts";

export type SendOptions = {
    /** The client of the account that posts it. */
    readonly client: Pick<Client, "media" | "statuses">;
    readonly accountId: string;
    readonly limits: ComposeLimits;
    readonly idempotencyKey: string;
    /** Called before submitting when media had to move. `dropped` attachments were left out. */
    readonly onRehosted: (draft: Draft, dropped: number) => void;
};

/** What to say when the posting account can't have `dropped` of the attachments. */
export const droppedMessage = (dropped: number): string =>
    dropped === 1
        ? "1 attachment couldn't be moved to this account and was left out."
        : `${dropped} attachments couldn't be moved to this account and were left out.`;

/** The file at `url`, which throws if the server doesn't send it. */
const fetchFile = async (url: string): Promise<Blob> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Couldn't fetch ${url}`);

    return await response.blob();
};

/**
 * A function that sends `draft` each time it is called. A later call starts from the media an
 * earlier one moved, so nothing is uploaded twice.
 */
export const sender = (draft: Draft, options: SendOptions): () => Promise<Submitted> => {
    const { client, accountId, limits, idempotencyKey, onRehosted } = options;
    let latest = draft;

    return async () => {
        const uploads = new Uploads(client.media);

        if (latest.media.some((item) => item.accountId !== accountId)) {
            const { media, dropped, error } = await rehost(
                latest.media,
                accountId,
                (blob, description) => uploads.upload(blob, { description }),
                fetchFile,
            );
            latest = { ...latest, media };
            onRehosted(latest, dropped);
            if (error !== undefined) throw error;
        }
        if (!canSubmit(latest, limits)) throw new Error("nothing is left to post");

        await Promise.all(
            latest.media.map(({ id, description, focus }) =>
                uploads.describe(id, description, focus)
            ),
        );

        return await submit(client.statuses, latest, { idempotencyKey });
    };
};
