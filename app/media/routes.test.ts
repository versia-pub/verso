import type { Scope } from "@versia/client-api";
import { assert, assertEquals } from "@std/assert";
import { encode } from "fast-png";
import { createLocalAccount } from "../accounts/testing.ts";
import { tokenFor } from "../auth/testing.ts";
import { queues } from "../queues.ts";
import { drain } from "../jobs/worker.ts";
import { Limits, MediaLimits } from "../config/config_sections.ts";
import { bytesSource, type FileStore, memoryFiles } from "../kernel/files.ts";
import { createTestApp } from "../testing/app.ts";
import { createTestContext } from "../testing/context.ts";
import { h264Mp4, silenceMp3 } from "../testing/playable_samples.ts";
import { createInstance } from "../instances/testing.ts";
import { createNote } from "../notes/testing.ts";
import { insertAttachments } from "./attachment_queries.ts";
import { findMedia } from "./media_queries.ts";
import { saveRemoteMedia } from "./remote_cache.ts";
import { mediaRoutes } from "./routes.ts";
import { uploadPicture } from "./uploads.ts";

/** A `width`×`height` PNG, entirely red. */
const png = (width: number, height: number) =>
    new Uint8Array(encode({
        width,
        height,
        data: new Uint8Array(width * height * 4).map((_, i) => [200, 30, 30, 255][i % 4]),
        channels: 4,
    }));

const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);

const open = async (
    limits = MediaLimits.parse({}),
    files?: FileStore,
    textLimits = Limits.parse({}),
) => {
    const test = await createTestContext({ files, settings: { media: limits } });
    const app = createTestApp(test.ctx, mediaRoutes(limits, textLimits), { checkResponses: true });
    await createLocalAccount(test.ctx, "alice");
    await createLocalAccount(test.ctx, "bob");

    const request = async (
        method: string,
        path: string,
        options: { form?: FormData; json?: unknown; as?: string; scopes?: Scope[] } = {},
    ) => {
        const token = await tokenFor(test.ctx, options.as ?? "alice", options.scopes);
        const response = await app.request(path, {
            method,
            body: options.form ??
                (options.json === undefined ? undefined : JSON.stringify(options.json)),
            headers: {
                authorization: `Bearer ${token}`,
                ...options.json !== undefined && { "content-type": "application/json" },
            },
        });

        return { status: response.status, body: await response.json() };
    };

    /** Uploads `bytes` as a file of `type`, with any other form fields. */
    const upload = (bytes: Uint8Array<ArrayBuffer>, type: string, fields = {}, as?: string) => {
        const form = new FormData();
        form.append("file", new File([bytes], "upload", { type }));
        for (const [name, value] of Object.entries(fields)) form.append(name, String(value));

        return request("POST", "/api/v2/media", { form, as });
    };

    /** The file at `url` as served, with the headers that describe how it is served. */
    const download = async (url: string) => {
        const response = await app.request(new URL(url).pathname);

        return {
            status: response.status,
            type: response.headers.get("content-type"),
            disposition: response.headers.get("content-disposition"),
            cache: response.headers.get("cache-control"),
            bytes: new Uint8Array(await response.arrayBuffer()),
        };
    };

    return { ...test, app, request, upload, download };
};

const sha256Of = async (bytes: Uint8Array<ArrayBuffer>) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toHex();

Deno.test("a file that isn't a picture is ready at once, as a file", async () => {
    await using test = await open();

    const uploaded = await test.upload(zip, "application/zip", { description: "My notes" });

    assertEquals(uploaded, {
        status: 200,
        body: {
            id: uploaded.body.id,
            type: "unknown",
            url: `https://social.example/media/${await sha256Of(zip)}`,
            preview_url: null,
            remote_url: null,
            meta: null,
            description: "My notes",
            blurhash: null,
        },
    });
    assertEquals(await test.request("GET", `/api/v1/media/${uploaded.body.id}`), uploaded);
    assertEquals((await findMedia(test.ctx, uploaded.body.id))?.media_type, "application/zip");
});

Deno.test("an upload is deleted with its file, unless a status uses it", async () => {
    const files = memoryFiles();
    await using test = await open(undefined, files);
    const [mine, twin, used] = [
        await test.upload(zip, "application/zip"),
        await test.upload(zip, "application/zip"),
        await test.upload(new Uint8Array([9, 9, 9]), "application/zip"),
    ];
    const note = await createNote(test.ctx, "alice");
    await insertAttachments(test.ctx, note.id, [used.body.id]);
    const key = await sha256Of(zip);

    assertEquals(
        (await test.request("DELETE", `/api/v1/media/${mine.body.id}`, { as: "bob" })).status,
        404,
    );
    assertEquals((await test.request("DELETE", "/api/v1/media/missing")).status, 404);
    assertEquals((await test.request("DELETE", `/api/v1/media/${used.body.id}`)).status, 422);
    assertEquals((await findMedia(test.ctx, used.body.id))?.id, used.body.id);

    assertEquals(await test.request("DELETE", `/api/v1/media/${mine.body.id}`), {
        status: 200,
        body: {},
    });
    assertEquals(await findMedia(test.ctx, mine.body.id), undefined);
    assertEquals((await test.request("GET", `/api/v1/media/${mine.body.id}`)).status, 404);
    // An identical upload still has the file.
    assertEquals(await files.has(key), true);

    assertEquals((await test.request("DELETE", `/api/v1/media/${twin.body.id}`)).status, 200);
    assertEquals(await files.has(key), false);
});

Deno.test("deleting an upload deletes its preview and original too", async () => {
    const files = memoryFiles();
    await using test = await open(undefined, files);
    const { body } = await test.upload(zip, "application/zip");
    const stored = async (bytes: number[]) =>
        await files.put(await bytesSource(new Uint8Array(bytes)), "application/zip");
    const [preview, original] = [await stored([1]), await stored([2])];
    await test.ctx.db.updateTable("media")
        .set({ preview_sha256: preview, upload_sha256: original })
        .where("id", "=", body.id)
        .execute();

    assertEquals((await test.request("DELETE", `/api/v1/media/${body.id}`)).status, 200);

    assertEquals([await files.has(preview), await files.has(original)], [false, false]);
    assertEquals(await files.has(await sha256Of(zip)), false);
});

Deno.test("a picture scaled down to fit a box, such as an avatar, isn't deleted as media", async () => {
    await using test = await open();
    const avatar = await uploadPicture(test.ctx, "alice", {
        file: new Blob([png(8, 8)]),
        mediaType: "image/png",
    }, { width: 4, height: 4 });

    assertEquals((await test.request("DELETE", `/api/v1/media/${avatar?.id}`)).status, 404);
    assertEquals((await findMedia(test.ctx, avatar?.id ?? ""))?.id, avatar?.id);
});

Deno.test("deleting an upload needs the write:media scope", async () => {
    await using test = await open();
    const { body } = await test.upload(zip, "application/zip");

    const response = await test.request("DELETE", `/api/v1/media/${body.id}`, {
        scopes: ["read:media" as Scope],
    });

    assertEquals(response.status, 403);
});

Deno.test("a picture is answered with 202, then 206, until it is processed", async () => {
    await using test = await open();

    const uploaded = await test.upload(png(40, 30), "image/png", { focus: "0.5,-0.25" });

    assertEquals(uploaded.status, 202);
    assertEquals(uploaded.body.type, "image");
    assertEquals(uploaded.body.url, null);
    assertEquals(uploaded.body.meta, { focus: { x: 0.5, y: -0.25 } });

    const path = `/api/v1/media/${uploaded.body.id}`;
    assertEquals(await test.request("GET", path), { ...uploaded, status: 206 });

    await drain(test.ctx, queues);
    const processed = await test.request("GET", path);

    assertEquals([processed.status, processed.body.type], [200, "image"]);
    assert(processed.body.url.startsWith("https://social.example/media/"));
    assert(processed.body.preview_url.startsWith("https://social.example/media/"));
    assertEquals(processed.body.meta, {
        original: { width: 40, height: 30, size: "40x30", aspect: 40 / 30 },
        small: { width: 40, height: 30, size: "40x30", aspect: 40 / 30 },
        focus: { x: 0.5, y: -0.25 },
    });
    assert(processed.body.blurhash);
});

Deno.test("an upload's description and focus can be changed by whoever uploaded it", async () => {
    await using test = await open();
    const { body } = await test.upload(zip, "application/zip", { description: "My notes" });
    const path = `/api/v1/media/${body.id}`;

    const changed = await test.request("PUT", path, { json: { focus: "0,1" } });

    assertEquals(changed.status, 200);
    assertEquals([changed.body.description, changed.body.meta], ["My notes", {
        focus: { x: 0, y: 1 },
    }]);

    const cleared = await test.request("PUT", path, { json: { description: "" } });

    assertEquals([cleared.body.description, cleared.body.meta], [null, { focus: { x: 0, y: 1 } }]);
    assertEquals((await test.request("PUT", path, { json: {} })).body, cleared.body);

    // No other account can see or change it.
    assertEquals((await test.request("GET", path, { as: "bob" })).status, 404);
    assertEquals((await test.request("PUT", path, { as: "bob", json: {} })).status, 404);
    assertEquals((await test.request("GET", "/api/v1/media/nope")).status, 404);
});

Deno.test("a picture is answered with 206 when it is changed while it is processed", async () => {
    await using test = await open();
    const { body } = await test.upload(png(4, 4), "image/png");

    const changed = await test.request("PUT", `/api/v1/media/${body.id}`, {
        json: { description: "Red" },
    });

    assertEquals([changed.status, changed.body.description], [206, "Red"]);
});

Deno.test("a picture that couldn't be processed is answered with 422", async () => {
    await using test = await open();
    const broken = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new TextEncoder().encode("oops")]);
    const { body } = await test.upload(broken, "image/jpeg");
    await drain(test.ctx, queues);
    const path = `/api/v1/media/${body.id}`;

    const refused = async (method: string, json?: unknown) => {
        const reply = await test.request(method, path, { json });
        return [reply.status, reply.body.error_description];
    };

    const error = [422, "Error processing thumbnail for uploaded media"];

    assertEquals(await refused("GET"), error);
    assertEquals(await refused("PUT", { description: "Hi" }), error);
});

Deno.test("what is uploaded is checked", async () => {
    await using test = await open(
        MediaLimits.parse({ max_upload_bytes: 100, max_file_bytes: 100_000 }),
    );
    const refused = async (fields: Record<string, string>) =>
        (await test.upload(zip, "application/zip", fields)).status;

    for (const point of ["1", "0.5,2", "a,b", "-1.5,0", "0,0,0"]) {
        assertEquals(await refused({ focus: point }), 422, point);
    }

    assertEquals(await refused({ focus: "-1,1.0" }), 200);
    assertEquals(await refused({ description: "x".repeat(4001) }), 422);
    assertEquals(await refused({ description: "x".repeat(4000) }), 200);
    assertEquals(await refused({ thumbnail: "x" }), 422);
    assertEquals((await test.request("POST", "/api/v2/media", { json: {} })).status, 422);

    // A file over the limit is rejected, and a body far over it isn't even read.
    assertEquals((await test.upload(new Uint8Array(100_000), "application/zip")).status, 200);
    assertEquals((await test.upload(new Uint8Array(100_001), "application/zip")).status, 422);
    assertEquals((await test.upload(new Uint8Array(100_000 + 65 * 1024), "a/b")).status, 413);
});

Deno.test("images and other files are each held to their own limit, told apart by their bytes", async () => {
    const picture = png(4, 4);
    const other = new Uint8Array(picture.length);
    // Audio by its first bytes, which are all an upload looks at.
    const audio = new Uint8Array(picture.length);
    audio.set(silenceMp3.subarray(0, picture.length));
    await using images = await open(
        MediaLimits.parse({
            max_upload_bytes: picture.length - 1,
            max_file_bytes: picture.length,
        }),
    );
    await using files = await open(
        MediaLimits.parse({
            max_upload_bytes: picture.length,
            max_file_bytes: picture.length - 1,
        }),
    );
    const status = async (test: typeof images, bytes: Uint8Array<ArrayBuffer>) =>
        (await test.upload(bytes, "application/zip")).status;

    const statuses = (test: typeof images) =>
        Promise.all([picture, audio, other].map((bytes) => status(test, bytes)));

    assertEquals(await statuses(images), [422, 202, 200]);
    assertEquals(await statuses(files), [202, 422, 422]);
});

Deno.test("a description is at most as long as config allows", async () => {
    await using test = await open(
        MediaLimits.parse({}),
        undefined,
        Limits.parse({ media_description: 10 }),
    );
    const described = async (description: string) =>
        (await test.upload(zip, "application/zip", { description })).status;

    assertEquals(await described("x".repeat(10)), 200);
    assertEquals(await described("x".repeat(11)), 422);
});

Deno.test("uploading needs the write:media scope", async () => {
    await using test = await open();
    const form = new FormData();
    form.append("file", new File([zip], "notes.zip"));

    const reply = await test.request("POST", "/api/v2/media", { form, scopes: ["read"] });

    assertEquals(reply.status, 403);
});

Deno.test("a file that isn't a picture is served to be saved, and cached for good", async () => {
    await using test = await open();
    const { body } = await test.upload(zip, "application/zip");

    assertEquals(await test.download(body.url), {
        status: 200,
        type: "application/octet-stream",
        disposition: "attachment",
        cache: "public, max-age=31536000, immutable",
        bytes: zip,
    });
});

Deno.test("video and audio are served as what processing made them, to be played", async () => {
    await using test = await open();

    for (
        const [bytes, type] of [
            [await h264Mp4(), "video/mp4"],
            [silenceMp3, "audio/mpeg"],
        ] as const
    ) {
        const { status, body } = await test.upload(bytes, type);
        await drain(test.ctx, queues);
        const processed = (await test.request("GET", `/api/v1/media/${body.id}`)).body;
        const served = await test.download(processed.url);

        assertEquals([status, processed.type], [202, type.split("/")[0]]);
        assertEquals([served.status, served.type, served.disposition], [200, type, null]);
    }
});

Deno.test("a file that says it is a picture, but isn't, is offered as a file", async () => {
    await using test = await open();

    const { body } = await test.upload(zip, "image/png");

    assertEquals(body.type, "unknown");
    assertEquals((await test.download(body.url)).type, "application/octet-stream");
});

Deno.test("a picture is served once it is processed, with its preview", async () => {
    await using test = await open();
    const picture = png(40, 30);
    const { body } = await test.upload(picture, "image/png");
    const raw = `https://social.example/media/${await sha256Of(picture)}`;

    // The original upload may hold metadata, so it isn't served while it is being processed.
    assertEquals((await test.download(raw)).status, 404);

    await drain(test.ctx, queues);
    const processed = (await test.request("GET", `/api/v1/media/${body.id}`)).body;
    const original = await test.download(processed.url);
    const preview = await test.download(processed.preview_url);

    assertEquals([original.status, original.type, original.disposition], [200, "image/png", null]);
    assertEquals(original.cache, "public, max-age=31536000, immutable");
    assertEquals([preview.status, preview.type, preview.disposition], [200, "image/webp", null]);
});

Deno.test("only files that are kept or cached are served", async () => {
    await using test = await open();
    const key = await test.ctx.files.put(await bytesSource(zip), "application/zip");
    await createInstance(test.ctx, "b.example");
    // Remote media isn't served by the hash its instance gave.
    await saveRemoteMedia(test.ctx, "b.example", null, {
        url: "https://b.example/notes.zip",
        mediaType: "application/zip",
        sha256: key,
    });

    const { body } = await test.upload(png(4, 4), "image/png");
    await drain(test.ctx, queues);
    const kept = (await test.request("GET", `/api/v1/media/${body.id}`)).body.url.slice(-64);
    await test.ctx.files.delete(kept);

    for (const path of [key, "0".repeat(64), "nope", "../config.toml", kept]) {
        const missing = await test.download(`https://social.example/media/${path}`);
        assertEquals([missing.status, missing.cache], [404, "no-store"], path);
    }
});

Deno.test("another instance's file is served once cached, as what it was cached as", async () => {
    await using test = await open();
    await createInstance(test.ctx, "b.example");
    const picture = png(4, 4);
    const key = await test.ctx.files.put(await bytesSource(picture), "image/png");
    const preview = await test.ctx.files.put(await bytesSource(png(2, 2)), "image/webp");
    const sound = await test.ctx.files.put(await bytesSource(zip), "audio/ogg");
    const cache = async (
        mediaType: string,
        cached: { sha256: string; preview_sha256?: string; cached_type?: string },
    ) => {
        const id = await saveRemoteMedia(test.ctx, "b.example", null, {
            url: "https://b.example/file",
            mediaType,
        });
        await test.ctx.db.updateTable("media")
            .set({ ...cached, processed_at: test.clock.now() })
            .where("id", "=", id)
            .execute();
    };
    const served = async (key: string) => {
        const { status, type, disposition } = await test.download(
            `https://social.example/media/${key}`,
        );

        return { status, type, disposition };
    };

    // Not cached yet.
    await cache("image/jpeg", { sha256: key, preview_sha256: preview });
    await test.ctx.db.updateTable("media").set({ processed_at: null }).execute();
    assertEquals((await served(key)).status, 404);

    // Its instance said it was a JPEG, but it is a PNG.
    await test.ctx.db.updateTable("media")
        .set({ cached_type: "image/png", processed_at: test.clock.now() })
        .execute();
    assertEquals(await served(key), { status: 200, type: "image/png", disposition: null });
    assertEquals(await served(preview), { status: 200, type: "image/webp", disposition: null });
    assertEquals(
        (await test.download(`https://social.example/media/${key}`)).bytes,
        picture,
    );

    await cache("audio/ogg", { sha256: sound, cached_type: "audio/ogg" });

    assertEquals(await served(sound), { status: 200, type: "audio/ogg", disposition: null });

    // Never as what its instance said it is, without the type it was cached as.
    const html = new TextEncoder().encode("<script>alert(1)</script>");
    const page = await test.ctx.files.put(await bytesSource(html), "text/html");
    await cache("text/html", { sha256: page });

    assertEquals(await served(page), {
        status: 200,
        type: "application/octet-stream",
        disposition: "attachment",
    });
});

Deno.test("files a store serves itself are at its URL, which Verso's redirects to", async () => {
    const files = { ...memoryFiles(), publicUrl: (key: string) => `https://cdn.test/${key}` };
    await using test = await open(undefined, files);
    const { body } = await test.upload(zip, "application/zip");
    const key = await sha256Of(zip);

    assertEquals(body.url, `https://cdn.test/${key}`);

    const response = await test.app.request(`/media/${key}`);
    assertEquals(response.status, 302);
    assertEquals(response.headers.get("location"), `https://cdn.test/${key}`);
    assertEquals(
        (await test.download(`https://social.example/media/${"0".repeat(64)}`)).status,
        404,
    );
});
