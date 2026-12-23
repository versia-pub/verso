import type { MediaAttachment } from "../../api/mod.ts";
import type { Uploads } from "./media.ts";

/** A file being uploaded. */
export type PendingUpload = {
    readonly key: string;
    readonly name: string;
    readonly type: string;
    /** An object URL of the file. */
    readonly preview: string;
    readonly stage: "uploading" | "processing";
};

/** What `PendingUploads.add` reports back. */
export type UploadHandlers = {
    readonly onUploaded: (attachment: MediaAttachment) => void;
    readonly onError: (message: string) => void;
};

/** The files being uploaded, and the means to stop them. */
export class PendingUploads {
    readonly #aborts = new Map<string, AbortController>();

    /** The files being uploaded, oldest first. */
    items = $state<PendingUpload[]>([]);

    /** Uploads `file`, which is listed until it is done, failed or stopped. */
    async add(uploads: Uploads, file: File, handlers: UploadHandlers): Promise<void> {
        const key = crypto.randomUUID();
        const controller = new AbortController();
        const preview = URL.createObjectURL(file);
        const { name, type } = file;

        this.#aborts.set(key, controller);
        this.items = [...this.items, { key, name, type, preview, stage: "uploading" }];

        try {
            const attachment = await uploads.upload(file, {
                signal: controller.signal,
                onProcessing: () => {
                    this.items = this.items.map((item) =>
                        item.key === key ? { ...item, stage: "processing" } : item
                    );
                },
            });

            handlers.onUploaded(attachment);
        } catch (error) {
            if (!controller.signal.aborted) {
                const reason = error instanceof Error && error.message !== ""
                    ? error.message
                    : "something went wrong";
                handlers.onError(`Couldn't upload ${name}: ${reason}`);
            }
        } finally {
            this.#aborts.delete(key);
            this.items = this.items.filter((item) => item.key !== key);
            URL.revokeObjectURL(preview);
        }
    }

    /** Stops the upload `key` and takes it off the list. */
    cancel(key: string): void {
        this.#aborts.get(key)?.abort();
        this.items = this.items.filter((item) => item.key !== key);
    }

    /** Stops every upload and frees the previews. */
    destroy(): void {
        for (const controller of this.#aborts.values()) controller.abort();
        for (const { preview } of this.items) URL.revokeObjectURL(preview);
    }
}
