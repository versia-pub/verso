import { assert, assertEquals, assertNotEquals, assertRejects } from "@std/assert";
import { encode } from "fast-png";
import { createLocalAccount } from "../accounts/testing.ts";
import { ffmpegPlayable } from "../adapters/ffmpeg_playable.ts";
import { vipsImages } from "../adapters/vips_images.ts";
import { tokenFor } from "../auth/testing.ts";
import { Limits, MediaLimits } from "../config/config_sections.ts";
import { drain } from "../jobs/worker.ts";
import { Unprocessable } from "../kernel/errors.ts";
import { type FileStore, memoryFiles } from "../kernel/files.ts";
import { postNote } from "../notes/testing.ts";
import { queues } from "../queues.ts";
import { createTestApp } from "../testing/app.ts";
import { createTestContext, type TestContextOptions } from "../testing/context.ts";
import { forgetfulFiles } from "../testing/files.ts";
import { sidewaysJpeg } from "../testing/image_samples.ts";
import { flacWithCover, h264Mp4, silenceMp3, silentMp4 } from "../testing/playable_samples.ts";
import { removeUnusedMedia } from "./cleanup.ts";
import { findMedia } from "./media_queries.ts";
import { mediaRoutes } from "./routes.ts";
import { deleteUploads } from "./uploads.ts";

const vips = vipsImages({ maxPixels: 8_294_400 });
const ffmpeg = ffmpegPlayable({ maxPixels: 8_294_400 });

/** A `width`×`height` PNG, its top half of one colour and its bottom half of another. */
const png = (width: number, height: number, top: number[], bottom = top) =>
    new Uint8Array(encode({
        width,
        height,
        data: new Uint8Array(width * height * 4).map((_, i) =>
            [...i < width * height * 2 ? top : bottom, 255][i % 4]
        ),
        channels: 4,
    }));

const red = png(8, 8, [200, 30, 30]);
const green = png(8, 8, [30, 200, 30]);
const blue = png(8, 8, [30, 30, 200]);
const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);

/** A form's fields, with files as their bytes unless they need a type. */
type Fields = Record<string, string | Uint8Array<ArrayBuffer> | File>;

const open = async (options: TestContextOptions = {}, limits = MediaLimits.parse({})) => {
    /** The keys of the files stored. */
    const stored = new Set<string>();
    const memory = memoryFiles();
    const files: FileStore = {
        ...memory,
        put: (file, mediaType) => {
            stored.add(file.sha256);
            return memory.put(file, mediaType);
        },
        delete: (key) => {
            stored.delete(key);
            return memory.delete(key);
        },
    };
    const test = await createTestContext({ files, settings: { media: limits }, ...options });
    const app = createTestApp(test.ctx, mediaRoutes(limits, Limits.parse({})), {
        checkResponses: true,
    });
    await createLocalAccount(test.ctx, "alice");
    await createLocalAccount(test.ctx, "bob");

    const request = async (
        method: string,
        path: string,
        fields?: Fields,
        as = "alice",
    ) => {
        const form = fields && new FormData();
        for (const [name, value] of Object.entries(fields ?? {})) {
            form?.append(name, value instanceof Uint8Array ? new Blob([value]) : value);
        }

        const response = await app.request(path, {
            method,
            body: form,
            headers: { authorization: `Bearer ${await tokenFor(test.ctx, as)}` },
        });

        return { status: response.status, body: await response.json() };
    };

    const upload = (bytes: Uint8Array<ArrayBuffer>, type: string, fields: Fields = {}) =>
        request("POST", "/api/v2/media", {
            file: new File([bytes], "upload", { type }),
            ...fields,
        });
    const get = (id: string) => request("GET", `/api/v1/media/${id}`);
    const put = (id: string, fields: Fields, as?: string) =>
        request("PUT", `/api/v1/media/${id}`, fields, as);
    const process = () => drain(test.ctx, queues);

    /** What the thumbnail or processing set of the media `id`. */
    const previewOf = async (id: string) => {
        const row = await findMedia(test.ctx, id);
        assert(row);

        return [
            row.preview_sha256,
            row.preview_width,
            row.preview_height,
            row.thumbhash,
            row.blurhash,
        ];
    };

    /** The file at `url` as served, as text. */
    const served = async (url: string) => {
        const response = await app.request(new URL(url).pathname);

        return new TextDecoder("latin1").decode(await response.arrayBuffer());
    };

    return { ...test, stored, upload, get, put, process, previewOf, served };
};

Deno.test("a thumbnail is video's or audio's preview, without metadata, once processed too", async () => {
    const cases = [
        ["video", "video/mp4", await h264Mp4()],
        ["audio with cover art", "audio/flac", await flacWithCover()],
        ["audio without cover art", "audio/mpeg", silenceMp3],
    ] as const;

    for (const [name, type, bytes] of cases) {
        await using test = await open();

        const { status, body } = await test.upload(bytes, type, { thumbnail: sidewaysJpeg });
        const before = await test.previewOf(body.id);
        await test.process();
        const after = await test.get(body.id);

        assertEquals([status, after.status], [202, 200], name);
        // Turned upright, as its EXIF says.
        assertEquals([body.meta.small.width, body.meta.small.height], [2, 3], name);
        assert(before.every((column) => column !== null), name);
        assertEquals(await test.previewOf(body.id), before, name);
        assertEquals(after.body.preview_url, body.preview_url, name);
        assert(!/exif/i.test(await test.served(body.preview_url)), name);
        // The file and the thumbnail's preview: neither the original nor a made preview is left.
        assertEquals(test.stored.size, 2, name);
    }
});

Deno.test("a thumbnail given while video is processed is kept", async () => {
    let during = () => Promise.resolve();
    await using test = await open({
        playable: {
            ...ffmpeg,
            process: async (input) => {
                const result = await ffmpeg.process(input);
                await during();

                return result;
            },
        },
    });
    const { body } = await test.upload(await h264Mp4(), "video/mp4");
    let given: unknown[] = [];
    during = async () => {
        assertEquals((await test.put(body.id, { thumbnail: red })).status, 206);
        given = await test.previewOf(body.id);
    };

    await test.process();

    assert(given[0]);
    assertEquals(await test.previewOf(body.id), given);
    assertEquals(test.stored.size, 2);
});

Deno.test("a thumbnail removed before its media used it is stored again", async () => {
    const files = forgetfulFiles();
    await using test = await open({ files });

    const { body } = await test.upload(await h264Mp4(), "video/mp4", { thumbnail: red });
    const [uploaded] = await test.previewOf(body.id);
    await test.put(body.id, { thumbnail: green });
    const [replaced] = await test.previewOf(body.id);

    assertNotEquals(uploaded, replaced);
    assert(await files.has(String(uploaded)));
    assert(await files.has(String(replaced)));
});

Deno.test("a new thumbnail replaces the old one, whose file goes unless other media uses it", async () => {
    await using test = await open();
    const mp4 = await h264Mp4();
    const first = (await test.upload(mp4, "video/mp4", { thumbnail: red })).body.id;
    const second = (await test.upload(mp4, "video/mp4", { thumbnail: red })).body.id;
    await test.process();
    const [shared] = await test.previewOf(first);
    const replace = async (id: string, thumbnail: Uint8Array<ArrayBuffer>) => {
        const { status, body } = await test.put(id, { thumbnail, description: `New for ${id}` });
        assertEquals([status, body.description], [200, `New for ${id}`]);
        await test.process();

        return String((await test.previewOf(id))[0]);
    };

    const replaced = await replace(first, green);
    assertNotEquals(replaced, shared);
    assert(test.stored.has(String(shared)));

    const latest = await replace(first, blue);
    assert(!test.stored.has(replaced));

    await replace(second, blue);
    assert(!test.stored.has(String(shared)));
    assert(test.stored.has(latest));

    // Another account's media isn't found, and nothing is stored for it.
    const count = test.stored.size;
    assertEquals((await test.put(first, { thumbnail: red }, "bob")).status, 404);
    assertEquals(test.stored.size, count);
});

Deno.test("the same video uploaded with different thumbnails keeps each its own", async () => {
    await using test = await open();
    const mp4 = await h264Mp4();
    const first = (await test.upload(mp4, "video/mp4", { thumbnail: red })).body;
    const second = (await test.upload(mp4, "video/mp4", { thumbnail: green })).body;

    await test.process();

    assertNotEquals(first.preview_url, second.preview_url);
    for (const body of [first, second]) {
        const after = await test.get(body.id);

        assertEquals([after.status, after.body.preview_url], [200, body.preview_url]);
    }
});

Deno.test("a thumbnail given with an image or an ordinary file isn't even read", async () => {
    await using test = await open();

    for (const [type, bytes, status] of [["image/png", red, 202], ["a/b", zip, 200]] as const) {
        const uploaded = await test.upload(bytes, type, { thumbnail: zip });

        assertEquals([uploaded.status, uploaded.body.preview_url], [status, null], type);
    }
});

Deno.test("an image or an ordinary file can't be given a thumbnail", async () => {
    await using test = await open();

    for (const [type, bytes] of [["image/png", red], ["a/b", zip]] as const) {
        const { id } = (await test.upload(bytes, type)).body;
        await test.process();
        const before = await test.get(id);

        const refused = await test.put(id, { thumbnail: green, description: "New" });

        assertEquals(refused.status, 422, type);
        assertEquals(await test.get(id), before, type);
    }
});

Deno.test("a thumbnail that isn't an image Verso can process is refused, storing nothing", async () => {
    const broken = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new TextEncoder().encode("oops")]);
    await using test = await open();
    const mp4 = await h264Mp4();

    for (const [name, thumbnail] of [["not an image", zip], ["broken", broken]] as const) {
        assertEquals((await test.upload(mp4, "video/mp4", { thumbnail })).status, 422, name);
        assertEquals(test.stored.size, 0, name);
    }

    const { id } = (await test.upload(mp4, "video/mp4")).body;
    await test.process();
    const before = await test.get(id);
    const count = test.stored.size;

    for (const thumbnail of [zip, broken]) {
        assertEquals((await test.put(id, { thumbnail, description: "New" })).status, 422);
    }

    assertEquals(await test.get(id), before);
    assertEquals(test.stored.size, count);
});

Deno.test("a thumbnail is at most as large as an image upload, and an empty one is none", async () => {
    const limit = 400_000;
    await using test = await open(
        {},
        MediaLimits.parse({ max_upload_bytes: limit, max_file_bytes: limit }),
    );
    // Images may have bytes after their end.
    const sized = (length: number) => {
        const bytes = new Uint8Array(length);
        bytes.set(red);

        return bytes;
    };
    const video = new Uint8Array(limit);

    const largest = await test.upload(video, "video/mp4", { thumbnail: sized(limit) });
    const none = await test.upload(video, "video/mp4", { thumbnail: "" });

    assertEquals([largest.status, none.status, none.body.preview_url], [202, 202, null]);
    assertEquals((await test.put(none.body.id, { thumbnail: sized(limit) })).status, 206);
    const unchanged = await test.put(largest.body.id, { thumbnail: "" });
    assertEquals([unchanged.status, unchanged.body.preview_url], [206, largest.body.preview_url]);

    const thumbnail = sized(limit + 1);
    assertEquals((await test.upload(video, "video/mp4", { thumbnail })).status, 422);
    assertEquals((await test.put(none.body.id, { thumbnail })).status, 422);
});

/** `frames`, a PNG of 8×8 pictures below each other, as an animated GIF. */
const animated = async (frames: Uint8Array) => {
    const dir = await Deno.makeTempDir();
    try {
        await Deno.writeFile(`${dir}/in.png`, frames);
        const args = ["copy", `${dir}/in.png`, `${dir}/out.gif[page_height=8]`];
        const run = await new Deno.Command("vips", { args }).output();
        assert(run.success, new TextDecoder().decode(run.stderr));

        return await Deno.readFile(`${dir}/out.gif`);
    } finally {
        await Deno.remove(dir, { recursive: true });
    }
};

Deno.test("an animated thumbnail becomes a still preview", async () => {
    const thumbnail = await animated(png(8, 16, [200, 30, 30], [30, 30, 200]));
    await using test = await open();

    const { body } = await test.upload(silenceMp3, "audio/mpeg", { thumbnail });
    const preview = await test.served(body.preview_url);

    assertEquals([preview.slice(8, 12), preview.includes("ANIM")], ["WEBP", false]);
    assertEquals([body.meta.small.width, body.meta.small.height], [8, 8]);
});

Deno.test("a thumbnail for media deleted while it is processed leaves no files", async () => {
    let during = () => Promise.resolve();
    await using test = await open({
        images: {
            ...vips,
            process: async (...args) => {
                await during();

                return await vips.process(...args);
            },
        },
    });
    const { id } = (await test.upload(await silentMp4(), "video/mp4")).body;
    during = async () => void await deleteUploads(test.ctx, "alice", [id]);

    const reply = await test.put(id, { thumbnail: red });

    assertEquals(reply.status, 404);
    await test.process();
    assertEquals(test.stored.size, 0);
});

Deno.test("media in a status, or that couldn't be processed, can't be given a thumbnail", async () => {
    await using test = await open();
    const mp4 = await silentMp4();
    const attached = (await test.upload(mp4, "video/mp4")).body.id;
    const failed = (await test.upload(mp4.slice(0, mp4.length / 2), "video/mp4")).body.id;
    await test.process();
    await postNote(test.ctx, "alice", {
        text: "",
        format: "text/plain",
        spoilerText: "",
        visibility: "public",
        mediaIds: [attached],
    });
    const before = await test.previewOf(attached);
    const count = test.stored.size;

    assertEquals((await test.put(attached, { thumbnail: red })).status, 404);
    assertEquals((await test.put(failed, { thumbnail: red })).status, 422);

    assertEquals(await test.previewOf(attached), before);
    assertEquals(test.stored.size, count);
});

Deno.test("failed video isn't shown or attached with its thumbnail, and is cleaned up with it", async () => {
    await using test = await open();
    const mp4 = await silentMp4();
    const { id } = (await test.upload(mp4.slice(0, mp4.length / 2), "video/mp4", {
        thumbnail: red,
    })).body;
    await test.process();

    assertEquals((await test.get(id)).status, 422);
    await assertRejects(
        () =>
            postNote(test.ctx, "alice", {
                text: "",
                format: "text/plain",
                spoilerText: "",
                visibility: "public",
                mediaIds: [id],
            }),
        Unprocessable,
    );

    test.clock.advance(48 * 60 * 60_000);
    await removeUnusedMedia(test.ctx);

    assertEquals(test.stored.size, 0);
});
