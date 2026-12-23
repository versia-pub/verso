/**
 * Events about media for the rest of Verso: uploads processed.
 * @module
 */

/**
 * A local image, video or audio upload finished processing: it was stored, or it couldn't be
 * processed and was removed.
 */
export type MediaProcessed = {
    readonly type: "media.processed";
    readonly mediaId: string;
    /** Whether it was stored. */
    readonly stored: boolean;
};
