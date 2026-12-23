import { assert, assertEquals, assertRejects } from "@std/assert";
import { createLocalAccount } from "../accounts/testing.ts";
import { ffmpegPlayable } from "../adapters/ffmpeg_playable.ts";
import { vipsImages } from "../adapters/vips_images.ts";
import { drain } from "../jobs/worker.ts";
import { Unprocessable } from "../kernel/errors.ts";
import { fileKeyOf, type FileStore, memoryFiles } from "../kernel/files.ts";
import type { PlayableProcessor } from "../kernel/playable.ts";
import { postNote } from "../notes/testing.ts";
import { queues } from "../queues.ts";
import { createTestContext, type TestContextOptions } from "../testing/context.ts";
import { flacWithCover, h264Mp4, silenceMp3, silentMp4 } from "../testing/playable_samples.ts";
import { findMedia, type MediaRow } from "./media_queries.ts";
import { renderAttachment } from "./render.ts";
import { serveFile } from "./serving.ts";
import { deleteUploads, upload } from "./uploads.ts";

const ffmpeg = ffmpegPlayable({ maxPixels: 8_294_400 });

const bytesOf = (text: string) => new TextEncoder().encode(text);

const open = async (options: TestContextOptions = {}) => {
    /** The type each file that is stored was put with, by its key. */
    const stored = new Map<string, string>();
    const memory = memoryFiles();
    const files: FileStore = {
        ...memory,
        put: (file, mediaType) => {
            stored.set(file.sha256, mediaType);
            return memory.put(file, mediaType);
        },
        delete: (key) => {
            stored.delete(key);
            return memory.delete(key);
        },
    };
    const test = await createTestContext({ files, ...options });
    await createLocalAccount(test.ctx, "alice");

    const add = (bytes: Uint8Array<ArrayBuffer>, mediaType: string) =>
        upload(test.ctx, "alice", { file: new Blob([bytes]), mediaType });
    const find = async ({ id }: MediaRow) => {
        const row = await findMedia(test.ctx, id);
        assert(row);

        return row;
    };
    /** Uploads `bytes` and runs the jobs, returning the upload as it was and as it is now. */
    const processed = async (bytes: Uint8Array<ArrayBuffer>, mediaType: string) => {
        const before = await add(bytes, mediaType);
        await drain(test.ctx, queues);

        return { before, row: await find(before) };
    };

    return { ...test, stored, add, find, processed };
};

Deno.test("video is processed whatever type it is declared, and its upload is never served", async () => {
    await using test = await open();
    const mp4 = await h264Mp4();
    const uploadKey = await fileKeyOf(mp4);

    for (const declared of ["video/mp4", "application/octet-stream", "image/png"]) {
        const before = await test.add(mp4, declared);
        const waiting = renderAttachment(test.ctx, before);

        assertEquals([before.media_type, before.processed_at], ["video/mp4", null], declared);
        assertEquals([waiting.type, waiting.url, waiting.meta], ["video", null, null]);
        assertEquals(test.stored.get(uploadKey), "application/octet-stream");
        assertEquals(await serveFile(test.ctx, uploadKey), undefined);

        await drain(test.ctx, queues);
        const row = await test.find(before);
        const { type, meta, preview_url } = renderAttachment(test.ctx, row);

        assert(row.sha256 !== null && row.size !== null && row.duration !== null);
        assertEquals([row.media_type, row.width, row.height], ["video/mp4", 64, 48]);
        assert(Math.abs(row.duration - 1) < 0.1, `${row.duration}`);
        assert(row.thumbhash !== null && row.blurhash !== null);
        assertEquals(type, "video");
        assertEquals(preview_url, `https://social.example/media/${row.preview_sha256}`);
        assertEquals(meta, {
            original: {
                width: 64,
                height: 48,
                size: "64x48",
                aspect: 64 / 48,
                duration: row.duration,
                bitrate: Math.round(row.size * 8 / row.duration),
            },
            small: { width: 64, height: 48, size: "64x48", aspect: 64 / 48 },
        });
        assertEquals(test.stored.get(row.sha256), "video/mp4");
        assertEquals(test.stored.has(uploadKey), false);
    }
});

Deno.test("a silent video is a video", async () => {
    await using test = await open();

    const { row } = await test.processed(await silentMp4(), "video/mp4");

    assertEquals(renderAttachment(test.ctx, row).type, "video");
});

Deno.test("audio has a preview only if it has cover art", async () => {
    await using test = await open();
    const { row: covered } = await test.processed(await flacWithCover(), "audio/flac");
    const { row: plain } = await test.processed(silenceMp3, "audio/mpeg");
    const [withArt, without] = [covered, plain].map((row) => renderAttachment(test.ctx, row));

    assertEquals([withArt.type, without.type], ["audio", "audio"]);
    assertEquals([covered.width, covered.height, covered.media_type], [null, null, "audio/flac"]);
    assertEquals(withArt.meta?.small, { width: 64, height: 48, size: "64x48", aspect: 64 / 48 });
    assertEquals(Object.keys(withArt.meta?.original ?? {}), ["duration", "bitrate"]);
    assertEquals(Object.keys(without.meta ?? {}), ["original"]);
    assertEquals([without.preview_url, without.blurhash], [null, null]);
});

Deno.test("a declared type is read without parameters or capitals, and only if well formed", async () => {
    await using test = await open();
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);

    for (
        const [bytes, declared, mediaType] of [
            [zip, "video/webm;codecs=vp9", "video/webm"],
            [zip, "AUDIO/Ogg ; codecs=opus", "audio/ogg"],
            [zip, "video/", "application/octet-stream"],
            [zip, "a video, I think", "application/octet-stream"],
            [zip, "image/svg+xml", "application/octet-stream"],
            [bytesOf("%PDF-1.7"), "Application/PDF;version=1.7", "application/pdf"],
            [new Uint8Array(), "text/plain;charset=utf-8", "text/plain"],
        ] as const
    ) {
        assertEquals((await test.add(bytes, declared)).media_type, mediaType, declared);
    }
});

Deno.test("a file declared as video that holds none becomes an ordinary one", async () => {
    await using test = await open();

    for (const bytes of [bytesOf("export const a = 1;\n"), new Uint8Array()]) {
        const { before, row } = await test.processed(bytes, "video/mp2t");
        const served = await serveFile(test.ctx, before.upload_sha256 ?? "");

        assertEquals(
            [row.sha256, row.media_type, row.processed_at],
            [before.sha256, "application/octet-stream", test.clock.now()],
        );
        assertEquals(renderAttachment(test.ctx, row).type, "unknown");
        assert(served !== undefined && "part" in served && served.download);
        await served.part.stream.cancel();
    }
});

Deno.test("video that is broken or too large is marked failed, and nothing of it is stored", async () => {
    const tooLarge: PlayableProcessor = {
        ...ffmpeg,
        process: async (input) => {
            await input.cancel();
            return { ok: false, reason: "too-large" };
        },
    };
    const mp4 = await h264Mp4();

    for (
        const [bytes, playable] of [
            [mp4.slice(0, mp4.length / 2), ffmpeg],
            [mp4, tooLarge],
        ] as const
    ) {
        await using test = await open({ playable });

        const { row } = await test.processed(bytes, "video/mp4");

        assertEquals([row.sha256, row.size, row.processed_at], [null, null, test.clock.now()]);
        assertEquals(test.stored.size, 0);
    }
});

Deno.test("processing that throws is tried three times, then the video is marked failed", async () => {
    for (const [failures, kept] of [[2, true], [3, false]] as const) {
        let calls = 0;
        const playable: PlayableProcessor = {
            ...ffmpeg,
            process: async (input) => {
                if (++calls > failures) return await ffmpeg.process(input);
                await input.cancel();
                throw new Error("No ffmpeg");
            },
        };
        await using test = await open({ playable });
        const { before } = await test.processed(await silentMp4(), "video/mp4");

        for (let attempt = 1; attempt < 3; attempt++) {
            test.clock.advance(24 * 60 * 60_000);
            await drain(test.ctx, queues);
        }

        assertEquals(calls, 3);
        assertEquals((await test.find(before)).sha256 !== null, kept);
    }
});

Deno.test("a video whose still vips can't read is kept without a preview", async () => {
    const images = vipsImages({ maxPixels: 8_294_400 });
    await using test = await open({
        images: {
            ...images,
            process: async (input) => {
                await input.cancel();
                throw new Error("No vips");
            },
        },
    });

    const { row } = await test.processed(await silentMp4(), "video/mp4");

    assertEquals([row.media_type, row.width, row.preview_sha256], ["video/mp4", 64, null]);
    assert(row.sha256 !== null);
});

Deno.test("a video uploaded again while it waits is processed for each, keeping their upload", async () => {
    let calls = 0;
    await using test = await open({
        playable: { ...ffmpeg, process: (input) => (calls++, ffmpeg.process(input)) },
    });
    const mp4 = await h264Mp4();
    const first = await test.add(mp4, "video/mp4");
    const second = await test.add(mp4, "video/mp4");

    await drain(test.ctx, queues);

    assertEquals(calls, 2);
    for (const upload of [first, second]) assert((await test.find(upload)).sha256 !== null);
    assertEquals(await test.ctx.files.has(first.upload_sha256 ?? ""), false);
});

Deno.test("uploading a stored video again doesn't change the type it is stored with", async () => {
    await using test = await open();
    const { row } = await test.processed(await h264Mp4(), "video/mp4");
    const key = row.sha256 ?? "";
    const served = await new Response(await test.ctx.files.get(key)).bytes();

    const again = await test.add(served, "video/mp4");

    assertEquals(again.sha256, key);
    assertEquals(test.stored.get(key), "video/mp4");
});

Deno.test("a run that stopped after processing a video only removes its upload when retried", async () => {
    const mp4 = await silentMp4();

    for (const [bytes, playable] of [[mp4, true], [mp4.slice(0, mp4.length / 2), false]] as const) {
        let calls = 0;
        let crashes = 1;
        const memory = memoryFiles();
        await using test = await open({
            files: {
                ...memory,
                delete: (key) => {
                    if (crashes-- > 0) throw new Error("Crashed");
                    return memory.delete(key);
                },
            },
            playable: { ...ffmpeg, process: (input) => (calls++, ffmpeg.process(input)) },
        });
        const { before, row } = await test.processed(bytes, "video/mp4");
        assertEquals(await test.ctx.files.has(before.upload_sha256 ?? ""), true);

        test.clock.advance(24 * 60 * 60_000);
        await drain(test.ctx, queues);

        assertEquals(await test.ctx.files.has(before.upload_sha256 ?? ""), false);
        assertEquals(row.sha256 !== null && await test.ctx.files.has(row.sha256), playable);
        assertEquals(calls, 1);
    }
});

Deno.test("what a run stored that was removed before the video used it is stored again", async () => {
    let removed = 1;
    const memory = memoryFiles();
    await using test = await open({
        files: {
            ...memory,
            put: (file, mediaType) =>
                mediaType === "video/mp4" && removed-- > 0
                    ? Promise.resolve(file.sha256)
                    : memory.put(file, mediaType),
        },
    });

    const { row } = await test.processed(await silentMp4(), "video/mp4");

    assertEquals(await test.ctx.files.has(row.sha256 ?? ""), true);
});

Deno.test("a video that can't be stored is marked failed, and its upload removed", async () => {
    const memory = memoryFiles();
    await using test = await open({
        files: {
            ...memory,
            put: (file, mediaType) => {
                if (mediaType === "video/mp4") throw new Error("Disk full");
                return memory.put(file, mediaType);
            },
        },
    });
    const { before } = await test.processed(await silentMp4(), "video/mp4");

    for (let attempt = 1; attempt < 3; attempt++) {
        test.clock.advance(24 * 60 * 60_000);
        await drain(test.ctx, queues);
    }

    const row = await test.find(before);
    assertEquals([row.sha256, row.processed_at], [null, test.clock.now()]);
    assertEquals(await test.ctx.files.has(before.upload_sha256 ?? ""), false);
});

Deno.test("a video deleted while it is processed leaves no files", async () => {
    let remove = () => Promise.resolve();
    await using test = await open({
        playable: {
            ...ffmpeg,
            process: async (input) => {
                const result = await ffmpeg.process(input);
                await remove();
                return result;
            },
        },
    });
    const row = await test.add(await silentMp4(), "video/mp4");
    remove = async () => void await deleteUploads(test.ctx, "alice", [row.id]);

    await drain(test.ctx, queues);

    assertEquals(await findMedia(test.ctx, row.id), undefined);
    assertEquals(test.stored.size, 0);
});

Deno.test("a video can be attached to a status only once it is processed", async () => {
    await using test = await open();
    const row = await test.add(await silentMp4(), "video/mp4");
    const post = () =>
        postNote(test.ctx, "alice", {
            text: "",
            format: "text/plain",
            spoilerText: "",
            visibility: "public",
            mediaIds: [row.id],
        });

    const refused = await assertRejects(post, Unprocessable);
    assertEquals(refused.description, `Media still being processed: ${row.id}`);
    await drain(test.ctx, queues);

    assert(await post());
});
