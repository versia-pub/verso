import { MediaAttachment } from "../media_attachment.ts";
import type { MediaCreate, MediaUpdate } from "../requests/media.ts";
import { type CallOptions, type Http, path } from "./http.ts";

/** Uploading files to attach to statuses. */
export class MediaMethods {
    constructor(private readonly http: Http) {}

    /**
     * Uploads a file to attach to a status. Pictures are processed after this returns, and until
     * they are, the attachment's `url` is `null`.
     * @see https://docs.joinmastodon.org/methods/media/#v2
     */
    upload(upload: MediaCreate, options?: CallOptions): Promise<MediaAttachment> {
        return this.http.json(MediaAttachment, "POST", "/api/v2/media", {
            ...options,
            form: upload,
        });
    }

    /**
     * Changes the description, focus point or thumbnail of an upload, until it is attached to a
     * status.
     * @see https://docs.joinmastodon.org/methods/media/#update
     */
    update(
        id: string,
        changes: MediaUpdate,
        options?: CallOptions,
    ): Promise<MediaAttachment> {
        return this.http.json(MediaAttachment, "PUT", path`/api/v1/media/${id}`, {
            ...options,
            // Only a form can carry a file.
            ...changes.thumbnail ? { form: changes } : { json: changes },
        });
    }

    /**
     * Deletes an upload that isn't attached to a status.
     * @see https://docs.joinmastodon.org/methods/media/#delete
     */
    async delete(id: string, options?: CallOptions): Promise<void> {
        await this.http.send("DELETE", path`/api/v1/media/${id}`, options);
    }

    /**
     * One of the viewer's uploads. Its `url` is `null` until it is processed.
     * @see https://docs.joinmastodon.org/methods/media/#get
     */
    get(id: string, options?: CallOptions): Promise<MediaAttachment> {
        return this.http.json(MediaAttachment, "GET", path`/api/v1/media/${id}`, options);
    }
}
