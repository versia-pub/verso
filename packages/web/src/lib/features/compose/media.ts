/**
 * Uploads media for a status, and waits for the server to process it.
 * @module
 */
import type { Client, MediaAttachment } from "../../api/mod.ts";
import { wait } from "../../session/context.ts";
import { type Focus, focusParam } from "./focus.ts";

/** The calls uploads make. */
export type MediaApi = Pick<Client["media"], "upload" | "get" | "update" | "delete">;

/** The longest wait between checks, in seconds. */
const maxDelay = 8;

/** What `Uploads.upload` takes besides the file. */
export type UploadOptions = {
    readonly description?: string;
    readonly signal?: AbortSignal;
    readonly onProcessing?: () => void;
};

/** Uploads, describes and removes media. */
export class Uploads {
    readonly #api: MediaApi;
    readonly #sleep: (ms: number) => Promise<void>;

    constructor(api: MediaApi, sleep: (ms: number) => Promise<void> = wait) {
        this.#api = api;
        this.#sleep = sleep;
    }

    /**
     * Uploads `file` and returns the attachment once it is processed. Calls `onProcessing` once if
     * the server has the file but is still processing it, which can take long for video. Throws if
     * the server can't process it, or when `signal` aborts.
     */
    async upload(
        file: Blob,
        { description, signal, onProcessing }: UploadOptions = {},
    ): Promise<MediaAttachment> {
        signal?.throwIfAborted();
        let attachment = await this.#api.upload({ file, description }, { signal });
        if (attachment.url === null) onProcessing?.();
        let delay = 1;

        while (attachment.url === null) {
            signal?.throwIfAborted();
            await this.#sleep(delay * 1000);
            delay = Math.min(delay * 2, maxDelay);

            attachment = await this.#api.get(attachment.id, { signal });
        }

        return attachment;
    }

    /** Changes the description and focus point of the upload `id`. */
    describe(id: string, description: string, focus: Focus | null): Promise<MediaAttachment> {
        return this.#api.update(id, { description, focus: focusParam(focus) });
    }

    /** Deletes the upload `id`. */
    remove(id: string): Promise<void> {
        return this.#api.delete(id);
    }
}
