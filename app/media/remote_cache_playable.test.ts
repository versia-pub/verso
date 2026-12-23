import { assert, assertEquals } from "@std/assert";
import { ffmpegPlayable } from "../adapters/ffmpeg_playable.ts";
import { createInstance } from "../instances/testing.ts";
import { drain } from "../jobs/worker.ts";
import { bytesSource } from "../kernel/files.ts";
import type { PlayableProcessor } from "../kernel/playable.ts";
import { queues } from "../queues.ts";
import { createTestContext } from "../testing/context.ts";
import { fakeTransport } from "../testing/fake_transport.ts";
import { captureLogs } from "../testing/logs.ts";
import { animAvif, flacWithCover, h264Mp4, silenceMp3 } from "../testing/playable_samples.ts";
import { findMedia, type RemoteMedia } from "./media_queries.ts";
import { saveRemoteMedia } from "./remote_cache.ts";

/** Caches `bytes` as the remote file `media` describes, and returns its row. */
const cached = async (
    bytes: Uint8Array<ArrayBuffer>,
    media: Omit<RemoteMedia, "url">,
    playable?: PlayableProcessor,
) => {
    const headers = { "content-type": "application/octet-stream" };
    await using test = await createTestContext({
        transport: fakeTransport({ "b.example": () => new Response(bytes, { headers }) }),
        playable,
    });
    await createInstance(test.ctx, "b.example");
    const url = "https://b.example/file";
    const id = await saveRemoteMedia(test.ctx, "b.example", null, { url, ...media });
    await drain(test.ctx, queues);

    const row = await findMedia(test.ctx, id);
    assert(row);
    // Whatever is found, the file is stored as fetched, as the type its instance gave.
    assertEquals(
        [row.sha256, row.size, row.cached_type],
        [(await bytesSource(bytes)).sha256, bytes.length, media.mediaType],
    );

    return row;
};

Deno.test("cached video and audio have the size, length and preview their file gives", async () => {
    const video = await h264Mp4();
    const claimed = { size: 1, width: 4000, height: 3000, duration: 99 };
    const cases = [
        ["video with no claims", video, { mediaType: "video/mp4" }, [64, 48], [64, 48]],
        ["video", video, { mediaType: "video/mp4", ...claimed }, [64, 48], [64, 48]],
        ["cover art", await flacWithCover(), { mediaType: "audio/flac" }, [null, null], [64, 48]],
        ["no cover art", silenceMp3, { mediaType: "audio/mpeg" }, [null, null], [null, null]],
    ] as const;

    for (const [name, bytes, media, size, preview] of cases) {
        const row = await cached(bytes, media);

        assertEquals([row.width, row.height], [...size], name);
        assertEquals([row.preview_width, row.preview_height], [...preview], name);
        const made = [row.preview_sha256, row.blurhash, row.thumbhash].map((value) => !!value);
        assertEquals(made, Array(3).fill(preview[0] !== null), name);
        assert(row.duration !== null && row.duration < 5, `${name}: ${row.duration}`);
    }
});

Deno.test("the thumbhash an instance gave for a video is kept over that of its still", async () => {
    const row = await cached(await h264Mp4(), { mediaType: "video/mp4", thumbhash: "given" });

    assert(row.preview_sha256);
    assertEquals(row.thumbhash, "given");
});

Deno.test("video that can't be inspected is cached with no preview, which is logged", async () => {
    const throwing = {
        ...ffmpegPlayable({ maxPixels: 8_294_400 }),
        inspect: () => Promise.reject(new Error("ffmpeg broke")),
    };
    const cases = [
        ["not video", new TextEncoder().encode("Hello"), undefined],
        ["an animated image", animAvif, undefined],
        ["ffmpeg failing", await h264Mp4(), throwing],
    ] as const;

    for (const [name, bytes, playable] of cases) {
        await using logs = await captureLogs();
        const media = { mediaType: "video/mp4", width: 4, height: 3, duration: 2 };

        const row = await cached(bytes, media, playable);

        assertEquals([row.width, row.height, row.duration], [4, 3, 2], name);
        assertEquals(row.preview_sha256, null, name);
        const warned = logs.records.filter((record) => record.level === "warning");
        assertEquals(warned.map((record) => record.properties.id), [row.id], name);
    }
});
