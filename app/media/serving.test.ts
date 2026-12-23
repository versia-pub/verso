import { assert, assertEquals } from "@std/assert";
import { filesystemFiles } from "../adapters/filesystem_files.ts";
import { s3Files } from "../adapters/s3_files.ts";
import { Limits, MediaLimits } from "../config/config_sections.ts";
import { createInstance } from "../instances/testing.ts";
import { fakeClock } from "../kernel/clock.ts";
import { bytesSource, type FileStore } from "../kernel/files.ts";
import { createTestApp } from "../testing/app.ts";
import { createTestContext } from "../testing/context.ts";
import { fakeBucket, fakeS3 } from "../testing/fake_s3.ts";
import { fakeTransport } from "../testing/fake_transport.ts";
import { saveRemoteMedia } from "./remote_cache.ts";
import { mediaRoutes } from "./routes.ts";

const digits = new TextEncoder().encode("0123456789");

/** Longer than a stream reads ahead, so a file not read to its end stays open. */
const large = Uint8Array.from({ length: 300_000 }, (_, i) => i % 251);

/** A test that also fails if it leaves a file open. */
const closing = (name: string, fn: () => Promise<void>) =>
    Deno.test({ name, sanitizeResources: true, fn });

/** The app serving files from `files`, with `keep` to put one there as cached media. */
const open = async (files: FileStore) => {
    const test = await createTestContext({ files });
    const routes = mediaRoutes(MediaLimits.parse({}), Limits.parse({}));
    const app = createTestApp(test.ctx, routes, { checkResponses: true });
    await createInstance(test.ctx, "b.example");

    const keep = async (bytes: Uint8Array<ArrayBuffer>, type = "video/mp4") => {
        const key = await files.put(await bytesSource(bytes), type);
        const id = await saveRemoteMedia(test.ctx, "b.example", null, {
            url: `https://b.example/${key}`,
            mediaType: "video/mp4",
        });
        await test.ctx.db.updateTable("media")
            .set({ sha256: key, cached_type: type, processed_at: test.clock.now() })
            .where("id", "=", id)
            .execute();

        return key;
    };

    const get = async (key: string, headers: Record<string, string> = {}, method = "GET") => {
        const response = await app.request(`/media/${key}`, { method, headers });
        const header = (name: string) => response.headers.get(name);

        return {
            status: response.status,
            range: header("content-range"),
            length: header("content-length"),
            body: await response.text(),
        };
    };

    return { ...test, app, files, keep, get };
};

/** The stores an instance can use, each new and empty. */
const stores: Record<string, () => Promise<{ files: FileStore } & AsyncDisposable>> = {
    "on the filesystem": async () => {
        const root = await Deno.makeTempDir();
        return {
            files: filesystemFiles(root),
            [Symbol.asyncDispose]: () => Deno.remove(root, { recursive: true }),
        };
    },
    "in S3": () =>
        Promise.resolve({
            files: s3Files(fakeBucket, fakeTransport({ "s3.test": fakeS3() }), fakeClock()),
            [Symbol.asyncDispose]: () => Promise.resolve(),
        }),
};

const whole = { status: 200, range: null, length: "10", body: "0123456789" };

const part = (start: number, end: number) => ({
    status: 206,
    range: `bytes ${start}-${end}/10`,
    length: String(end - start + 1),
    body: "0123456789".slice(start, end + 1),
});

const outside = (size: number) => ({
    status: 416,
    range: `bytes */${size}`,
    body: '{"error":"Range not satisfiable"}',
});

const thirtyDigits = "9".repeat(30);

for (const [name, store] of Object.entries(stores)) {
    closing(`${name}: a range of one part gets that part`, async () => {
        await using kept = await store();
        await using test = await open(kept.files);
        const key = await test.keep(digits);

        const cases: [string, ReturnType<typeof part>][] = [
            ["bytes=0-0", part(0, 0)],
            ["bytes=0-", part(0, 9)],
            ["bytes=5-9", part(5, 9)],
            ["bytes=5-999999", part(5, 9)],
            ["bytes=-5", part(5, 9)],
            ["bytes=-999999", part(0, 9)],
            [`bytes=0-${thirtyDigits}`, part(0, 9)],
            [`bytes=-${thirtyDigits}`, part(0, 9)],
            ["BYTES=0-1", part(0, 1)],
            ["  bytes=0-1  ", part(0, 1)],
            ["bytes= 0-1", part(0, 1)],
        ];

        for (const [range, expected] of cases) {
            assertEquals(await test.get(key, { range }), expected, range);
        }
        assertEquals(await test.get(key, { RaNgE: "bytes=2-3" }), part(2, 3));
    });

    closing(`${name}: a range outside the file is unsatisfiable, and not cached`, async () => {
        await using kept = await store();
        await using test = await open(kept.files);
        const key = await test.keep(digits);

        for (const range of ["bytes=-0", "bytes=10-", "bytes=10-20", `bytes=${thirtyDigits}-`]) {
            const { length: _, ...reply } = await test.get(key, { range });
            assertEquals(reply, outside(10), range);
        }

        const response = await test.app.request(`/media/${key}`, {
            headers: { range: "bytes=-0" },
        });
        assertEquals(response.headers.get("cache-control"), "no-store");
        await response.body?.cancel();
    });

    closing(`${name}: a range that can't be read is ignored`, async () => {
        await using kept = await store();
        await using test = await open(kept.files);
        const key = await test.keep(digits);

        const ignored = [
            "bytes=9-5",
            "bytes=a-b",
            "bytes=-a",
            "bytes=-",
            "bytes=0-1,3-4",
            "bytes=0 - 1",
            "bytes =0-1",
            "items=0-5",
            "0-5",
            "",
            "   ",
        ];

        for (const range of ignored) {
            assertEquals(await test.get(key, { range }), whole, JSON.stringify(range));
        }
    });

    closing(`${name}: a part is typed, named and cached as the whole file is`, async () => {
        await using kept = await store();
        await using test = await open(kept.files);
        const video = await test.keep(digits);
        const other = await test.keep(large, "application/octet-stream");
        const headers = async (key: string, range?: string) => {
            const response = await test.app.request(`/media/${key}`, {
                headers: range === undefined ? {} : { range },
            });
            await response.body?.cancel();

            return Object.fromEntries(
                [
                    "content-type",
                    "content-disposition",
                    "cache-control",
                    "accept-ranges",
                    "etag",
                ].map((name) => [name, response.headers.get(name)]),
            );
        };
        const shared = (key: string) => ({
            "cache-control": "public, max-age=31536000, immutable",
            "accept-ranges": "bytes",
            etag: `"${key}"`,
        });

        for (const range of [undefined, "bytes=0-1"]) {
            assertEquals(await headers(video, range), {
                ...shared(video),
                "content-type": "video/mp4",
                "content-disposition": null,
            });
            assertEquals(await headers(other, range), {
                ...shared(other),
                "content-type": "application/octet-stream",
                "content-disposition": "attachment",
            });
        }
    });

    closing(`${name}: an empty file is served whole, and no range of it`, async () => {
        await using kept = await store();
        await using test = await open(kept.files);
        const key = await test.keep(new Uint8Array());
        const empty = { status: 200, range: null, length: "0", body: "" };

        assertEquals(await test.get(key), empty);
        assertEquals(await test.get(key, {}, "HEAD"), empty);
        for (const range of ["bytes=0-", "bytes=0-0", "bytes=-5"]) {
            const { length: _, ...reply } = await test.get(key, { range });
            assertEquals(reply, outside(0), range);
        }
    });

    closing(`${name}: a range of a file that isn't there finds nothing`, async () => {
        await using kept = await store();
        await using test = await open(kept.files);
        const key = await test.keep(digits);
        await kept.files.delete(key);

        for (const missing of [key, "0".repeat(64), "nope"]) {
            assertEquals((await test.get(missing, { range: "bytes=0-1" })).status, 404, missing);
        }
    });

    closing(`${name}: a range is used only if If-Range is the file's etag`, async () => {
        await using kept = await store();
        await using test = await open(kept.files);
        const key = await test.keep(digits);
        const range = "bytes=0-1";

        assertEquals(await test.get(key, { range, "if-range": `"${key}"` }), part(0, 1));
        for (
            const other of [key, `W/"${key}"`, '"other"', "Wed, 21 Oct 2015 07:28:00 GMT", ""]
        ) {
            assertEquals(await test.get(key, { range, "if-range": other }), whole, other);
        }
        assertEquals(await test.get(key, { "if-range": `"${key}"` }), whole);
    });

    closing(
        `${name}: a HEAD gets the whole file's headers and no body, whatever its range`,
        async () => {
            await using kept = await store();
            await using test = await open(kept.files);
            const key = await test.keep(large);
            const headers = { status: 200, range: null, length: "300000", body: "" };

            for (const range of [undefined, "bytes=0-1", "bytes=-0"]) {
                const given: Record<string, string> = range === undefined ? {} : { range };
                assertEquals(await test.get(key, given, "HEAD"), headers, range);
            }
        },
    );

    closing(`${name}: a body cancelled part way lets the file go`, async () => {
        await using kept = await store();
        await using test = await open(kept.files);
        const key = await test.keep(large);

        for (const headers of [{}, { range: "bytes=5-299000" }] as Record<string, string>[]) {
            const unread = await test.app.request(`/media/${key}`, { headers });
            await unread.body?.cancel();

            const begun = await test.app.request(`/media/${key}`, { headers });
            const reader = begun.body?.getReader();
            assert(reader);
            assert((await reader.read()).value);
            await reader.cancel();
        }
    });
}
