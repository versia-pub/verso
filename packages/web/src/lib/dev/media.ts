/**
 * Uploads and emojis that are processed after they are made, which seeds wait for.
 * @module
 */
import type { Client, MediaAttachment } from "../api/mod.ts";
import { wait } from "../timers.ts";
import { makePicture, type PictureOptions } from "./picture.ts";

/** How long and how often to look, in milliseconds. */
export type Patience = { readonly timeoutMs: number; readonly intervalMs: number };

const defaultPatience: Patience = { timeoutMs: 30_000, intervalMs: 250 };

/** Calls `read` until it gives something, or throws, naming `what`, once `patience` runs out. */
export const waitFor = async <T>(
    what: string,
    read: () => Promise<T | undefined>,
    patience: Patience = defaultPatience,
): Promise<T> => {
    const until = Date.now() + patience.timeoutMs;

    for (;;) {
        const found = await read();
        if (found !== undefined) return found;

        if (Date.now() >= until) throw new Error(`Gave up waiting for ${what}.`);
        await wait(patience.intervalMs);
    }
};

/** Uploads `file` as the owner of `client` and waits until it is processed. */
export const uploadFile = async (
    client: Client,
    file: Blob,
    description?: string,
    patience?: Patience,
): Promise<MediaAttachment> => {
    const upload = await client.media.upload({ file, description });

    return await waitFor(`the upload ${upload.id} to be processed`, async () => {
        const media = await client.media.get(upload.id);

        return media.url === null ? undefined : media;
    }, patience);
};

/** Uploads a picture as the owner of `client` and waits until it is processed. */
export const uploadPicture = (
    client: Client,
    picture: PictureOptions,
    description?: string,
    patience?: Patience,
): Promise<MediaAttachment> => uploadFile(client, makePicture(picture), description, patience);

/**
 * The shortcode of the custom emoji `shortcode` that the owner of `client` may use, which is made
 * and waited for if there is none.
 */
export const ensureEmoji = async (
    client: Client,
    shortcode: string,
    picture: PictureOptions,
    patience?: Patience,
): Promise<string> => {
    const known = (await client.emojis.list()).some((emoji) => emoji.shortcode === shortcode);
    if (known) return shortcode;

    const emoji = await client.emojis.create({ shortcode, element: makePicture(picture) });
    await waitFor(`the emoji ${shortcode} to be processed`, async () => {
        const made = await client.emojis.get(emoji.id);

        return made.url === null ? undefined : made;
    }, patience);

    return shortcode;
};
