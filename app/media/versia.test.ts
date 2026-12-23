import { assertEquals } from "@std/assert";
import { createTestContext } from "../testing/context.ts";
import { findMedia } from "./media_queries.ts";
import { pictureTypes } from "./uploads.ts";
import { remoteMedia, versiaMedia } from "./versia.ts";

Deno.test("media that isn't at a web address isn't taken", () => {
    assertEquals(
        remoteMedia({ url: "data:image/png;base64,AA", media_type: "image/png" }, () => true),
        null,
    );
    assertEquals(
        remoteMedia({ url: "ftp://b.example/bob.png", media_type: "image/png" }, () => true),
        null,
    );
});

Deno.test("a remote media's hash is stored in lowercase", () => {
    const hash = "AB".repeat(32);

    const media = remoteMedia({
        url: "https://b.example/bob.webp",
        media_type: "image/webp",
        hash,
    }, () => true);

    assertEquals(media?.sha256, hash.toLowerCase());
});

const pictures = (mediaType: string) => pictureTypes.has(mediaType);

Deno.test("media is stored with what it says, and left out if its type isn't taken", () => {
    const hash = "AB".repeat(32);

    assertEquals(
        remoteMedia({
            url: "https://b.example/bob.webp",
            media_type: "image/webp",
            description: "Bob",
            size: 1234,
            hash: hash.toLowerCase(),
            thumbhash: "1QcSHQRnh493V4dIh4eXh1h4kJUI",
            width: 64,
            height: 48,
            duration: 1.5,
        }, pictures),
        {
            url: "https://b.example/bob.webp",
            mediaType: "image/webp",
            description: "Bob",
            size: 1234,
            sha256: hash.toLowerCase(),
            thumbhash: "1QcSHQRnh493V4dIh4eXh1h4kJUI",
            width: 64,
            height: 48,
            duration: 1.5,
        },
    );
    assertEquals(
        remoteMedia({ url: "https://b.example/sea.svg", media_type: "image/svg+xml" }, pictures),
        null,
    );
    assertEquals(remoteMedia(undefined, pictures), null);
    assertEquals(remoteMedia(null, pictures), null);
});

Deno.test("a media type is taken and stored in lowercase", () => {
    const media = { url: "https://b.example/bob.webp", media_type: "IMAGE/WebP" };

    assertEquals(remoteMedia(media, pictures)?.mediaType, "image/webp");
});

Deno.test("media that is too large to store is left out, or isn't taken", () => {
    const url = "https://b.example/bob.webp";
    const largest = 2 ** 31 - 1;
    const media = { url, media_type: "image/webp" };

    const kept = remoteMedia({ ...media, size: largest, width: largest, height: 1 }, pictures);
    assertEquals([kept?.size, kept?.width, kept?.height], [largest, largest, 1]);

    const tooLarge = remoteMedia({
        ...media,
        size: largest + 1,
        width: largest + 1,
        height: largest + 1,
        duration: largest + 1,
        thumbhash: "a".repeat(101),
    }, pictures);
    assertEquals(
        [tooLarge?.url, tooLarge?.size, tooLarge?.width, tooLarge?.height, tooLarge?.thumbhash],
        [url, undefined, undefined, undefined, undefined],
    );
    assertEquals(tooLarge?.duration, undefined);
    assertEquals(remoteMedia({ ...media, duration: 1e-50 }, pictures)?.duration, undefined);
    assertEquals(remoteMedia({ ...media, duration: 0.001 }, pictures)?.duration, 0.001);

    const longUrl = `https://b.example/${"a".repeat(2048 - 18)}`;
    assertEquals(
        remoteMedia({ ...media, thumbhash: "a".repeat(100) }, pictures)?.thumbhash,
        "a".repeat(100),
    );
    assertEquals(remoteMedia({ ...media, url: longUrl }, pictures)?.url, longUrl);
    assertEquals(remoteMedia({ ...media, url: `${longUrl}a` }, pictures), null);

    const type = `application/${"a".repeat(255 - 12)}`;
    assertEquals(remoteMedia({ url, media_type: type }, () => true)?.mediaType, type);
    assertEquals(remoteMedia({ url, media_type: `${type}a` }, () => true), null);
});

Deno.test("local media is given to Versia as its file, once processed", async () => {
    await using test = await createTestContext();
    const insert = async (changes: { processed_at: Date | null; sha256: string | null }) => {
        const id = test.ctx.ids();
        await test.ctx.db.insertInto("media")
            .values({
                id,
                instance_id: null,
                media_type: "image/png",
                preview_sha256: "c".repeat(64),
                size: 10,
                width: 64,
                height: 48,
                duration: 1.5,
                thumbhash: "1QcSHQRnh493V4dIh4eXh1h4kJUI",
                description: "Me",
                created_at: test.clock.now(),
                ...changes,
            })
            .execute();
        const row = await findMedia(test.ctx, id);
        if (row === undefined) throw new Error("The media wasn't saved");

        return row;
    };

    const processed = await insert({ processed_at: test.clock.now(), sha256: "ab".repeat(32) });
    assertEquals(versiaMedia(test.ctx, processed), {
        url: `https://social.example/media/${"ab".repeat(32)}`,
        media_type: "image/png",
        description: "Me",
        size: 10,
        hash: "ab".repeat(32),
        thumbhash: "1QcSHQRnh493V4dIh4eXh1h4kJUI",
        width: 64,
        height: 48,
        duration: 1.5,
    });

    assertEquals(
        versiaMedia(test.ctx, await insert({ processed_at: null, sha256: "ab" })),
        undefined,
    );
    assertEquals(
        versiaMedia(test.ctx, await insert({ processed_at: test.clock.now(), sha256: null })),
        undefined,
    );
});
