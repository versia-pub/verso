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
    readonly display_name: number;
    readonly note: number;
    readonly fields: number;
    readonly field_name: number;
    readonly field_value: number;
};

/** Limits on uploads. */
export type MediaLimits = {
    readonly max_upload_bytes: number;
    readonly max_file_bytes: number;
    readonly max_emoji_bytes: number;
};
