/**
 * What the instance allows in a status, with Mastodon's defaults until it is known.
 * @module
 */
import type { Instance } from "../../api/mod.ts";

/** What a status may hold. Sizes are in bytes and times in seconds. */
export type ComposeLimits = {
    readonly characters: number;
    readonly mediaAttachments: number;
    /** `undefined` when the instance doesn't say, like before Mastodon 4.4. */
    readonly descriptionCharacters: number | undefined;
    readonly pollOptions: number;
    readonly pollOptionCharacters: number;
    readonly pollMinExpiry: number;
    readonly pollMaxExpiry: number;
    readonly imageSizeLimit: number;
    readonly videoSizeLimit: number;
    /** `undefined` when the instance isn't known, and callers then allow any file. */
    readonly supportedMimeTypes: readonly string[] | undefined;
};

/** The parts of an instance that hold limits. */
type Configured = {
    readonly configuration: Pick<
        Instance["configuration"],
        "statuses" | "media_attachments" | "polls"
    >;
};

/** The limits of `instance`, or Mastodon's defaults if it isn't known. */
export const composeLimits = (instance: Configured | undefined): ComposeLimits => {
    if (instance === undefined) {
        return {
            characters: 500,
            mediaAttachments: 4,
            descriptionCharacters: undefined,
            pollOptions: 4,
            pollOptionCharacters: 50,
            pollMinExpiry: 300,
            pollMaxExpiry: 2_629_746,
            imageSizeLimit: 16_777_216,
            videoSizeLimit: 103_809_024,
            supportedMimeTypes: undefined,
        };
    }

    const { statuses, media_attachments: media, polls } = instance.configuration;

    return {
        characters: statuses.max_characters,
        mediaAttachments: statuses.max_media_attachments,
        descriptionCharacters: media.description_limit,
        pollOptions: polls.max_options,
        pollOptionCharacters: polls.max_characters_per_option,
        pollMinExpiry: polls.min_expiration,
        pollMaxExpiry: polls.max_expiration,
        imageSizeLimit: media.image_size_limit,
        videoSizeLimit: media.video_size_limit,
        supportedMimeTypes: media.supported_mime_types,
    };
};
