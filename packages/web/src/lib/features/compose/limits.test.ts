import { assertEquals } from "@std/assert";
import { composeLimits } from "./limits.ts";

Deno.test("limits come from the instance's configuration", () => {
    const limits = composeLimits({
        configuration: {
            statuses: {
                max_characters: 5000,
                max_media_attachments: 8,
                characters_reserved_per_url: 20,
            },
            media_attachments: {
                supported_mime_types: ["image/png"],
                description_limit: 1500,
                image_size_limit: 1,
                image_matrix_limit: 2,
                video_size_limit: 3,
                video_frame_rate_limit: 4,
                video_matrix_limit: 5,
            },
            polls: {
                max_options: 6,
                max_characters_per_option: 7,
                min_expiration: 8,
                max_expiration: 9,
            },
        },
    });

    assertEquals(limits, {
        characters: 5000,
        mediaAttachments: 8,
        descriptionCharacters: 1500,
        pollOptions: 6,
        pollOptionCharacters: 7,
        pollMinExpiry: 8,
        pollMaxExpiry: 9,
        imageSizeLimit: 1,
        videoSizeLimit: 3,
        supportedMimeTypes: ["image/png"],
    });
});

Deno.test("limits are Mastodon's defaults until the instance is known", () => {
    const limits = composeLimits(undefined);

    assertEquals(limits.characters, 500);
    assertEquals(limits.mediaAttachments, 4);
    assertEquals(limits.descriptionCharacters, undefined);
    assertEquals(limits.pollOptions, 4);
    assertEquals(limits.pollOptionCharacters, 50);
    assertEquals(limits.pollMinExpiry, 300);
    assertEquals(limits.pollMaxExpiry, 2_629_746);
    assertEquals(limits.supportedMimeTypes, undefined);
});
