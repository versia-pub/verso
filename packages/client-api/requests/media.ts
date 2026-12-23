import { z } from "zod";
import { type Body, Text } from "./fields.ts";
import type { Limits, MediaLimits } from "./limits.ts";

/** Media alt text, at most as long as `limits` allow. */
export const MediaDescription = (limits: Limits): z.ZodType<string, string> =>
    Text(limits.media_description).meta({
        description: "A plain-text description of the media, for accessibility purposes.",
    });

/** A focus point, like `0.5,-0.25`, from -1 to 1 on each axis. */
export const FocusPoint = z.string()
    .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/, { error: "Must be two numbers, such as 0.5,-0.25" })
    .transform((point) => point.split(",").map(Number))
    .refine((point) => point.every((n) => n >= -1 && n <= 1), {
        error: "Must be from -1 to 1 on each axis",
    })
    .transform(([x, y]) => ({ x, y }))
    .meta({
        description: "Two floating points (x,y), comma-delimited, ranging from -1.0 to 1.0.",
    });

/** A picture to show video or audio as, or an empty string for none. */
const Thumbnail = (media: MediaLimits) =>
    z.union([
        z.literal("").transform(() => undefined),
        z.file().max(media.max_upload_bytes, {
            error: `Must be at most ${media.max_upload_bytes} bytes`,
        }),
    ]).optional().meta({
        description: "The custom thumbnail of the media to be attached, encoded using " +
            "multipart form data.",
    });

/**
 * The body of a request that uploads media.
 * @see https://docs.joinmastodon.org/methods/media/#v2
 */
// deno-lint-ignore explicit-module-boundary-types -- the client derives its types from the schema
export const MediaCreate = (media: MediaLimits, limits: Limits) => {
    // The server holds images and other files to their own limit, once it can tell them apart.
    const maxBytes = Math.max(media.max_upload_bytes, media.max_file_bytes);

    return z.object({
        file: z.file().max(maxBytes, { error: `Must be at most ${maxBytes} bytes` }).meta({
            description: "The file to be attached, encoded using multipart form data. The " +
                "file must have a MIME type.",
        }),
        thumbnail: Thumbnail(media),
        description: MediaDescription(limits).optional(),
        focus: FocusPoint.optional(),
    });
};
export type MediaCreate = Body<ReturnType<typeof MediaCreate>>;

/**
 * The body of a request that changes the description, focus point or thumbnail of media.
 * @see https://docs.joinmastodon.org/methods/media/#update
 */
// deno-lint-ignore explicit-module-boundary-types -- the client derives its types from the schema
export const MediaUpdate = (media: MediaLimits, limits: Limits) =>
    z.object({
        thumbnail: Thumbnail(media),
        description: MediaDescription(limits).optional(),
        focus: FocusPoint.optional(),
    });
export type MediaUpdate = Body<ReturnType<typeof MediaUpdate>>;
