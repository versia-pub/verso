/**
 * The limits the request schemas read, with the names the server's config gives them.
 * @module
 */

/** Limits on what a request may carry. */
export type Limits = {
    readonly attachments: number;
    readonly media_description: number;
    readonly poll_options: number;
    readonly poll_option: number;
    readonly poll_min_seconds: number;
    readonly poll_max_seconds: number;
};

/** Limits on uploads. */
export type MediaLimits = {
    readonly max_upload_bytes: number;
};
