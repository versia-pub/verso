import { assert, assertEquals, assertRejects } from "@std/assert";
import { fakeBucket, fakeS3 } from "../testing/fake_s3.ts";
import { fakeClock } from "../kernel/clock.ts";
import { fakeTransport } from "../testing/fake_transport.ts";
import { bytesSource, fileKeyOf } from "../kernel/files.ts";
import { s3Files } from "./s3_files.ts";

const bytes = new TextEncoder().encode("Hello");

/** A store in the fake bucket, as of 2026-01-01, with `bucket` changing how the server responds. */
const open = (bucket: Partial<typeof fakeBucket> = {}) => {
    const s3 = fakeS3();
    const transport = fakeTransport({ "s3.test": s3 });
    const store = s3Files({ ...fakeBucket, ...bucket }, transport, fakeClock());
    return { s3, transport, store };
};

Deno.test("a file is an object named by its key, with its type, put signed", async () => {
    const { s3, transport, store } = open();
    const key = await store.put(await bytesSource(bytes), "image/png");

    assertEquals([...s3.objects.keys()], [key]);
    assertEquals(s3.objects.get(key)?.type, "image/png");

    const [put] = transport.sent;
    assertEquals([put.method, put.url], ["PUT", `https://s3.test/media/${key}`]);
    assertEquals(put.headers.get("x-amz-content-sha256"), key);
    assertEquals(put.headers.get("x-amz-date"), "20260101T000000Z");

    const authorization = put.headers.get("authorization") ?? "";
    assertEquals(
        authorization.split(", ")[0],
        "AWS4-HMAC-SHA256 Credential=GK0123/20260101/garage/s3/aws4_request",
    );
    assertEquals(
        authorization.split(", ")[1],
        "SignedHeaders=cache-control;host;x-amz-content-sha256;x-amz-date",
    );

    assertEquals(put.headers.get("cache-control"), "public, max-age=31536000, immutable");
    assertEquals(put.headers.get("content-disposition"), null);
});

Deno.test("a file that may not be shown is put to be saved, if the bucket serves it", async () => {
    const { transport, store } = open();

    await store.put(await bytesSource(bytes), "application/octet-stream");

    assertEquals(transport.sent[0].headers.get("content-disposition"), "attachment");
});

Deno.test("a bucket with a public URL serves its files there", () => {
    assertEquals(open().store.publicUrl, undefined);

    for (const url of ["https://cdn.test/media", "https://cdn.test/media/"]) {
        const { store } = open({ publicUrl: url });
        assertEquals(store.publicUrl?.("ab"), "https://cdn.test/media/ab", url);
    }
});

Deno.test("an endpoint with a path or a trailing slash has the bucket after it", async () => {
    for (
        const [endpoint, url] of [
            ["https://s3.test/", "https://s3.test/media/"],
            ["https://s3.test/storage/v1", "https://s3.test/storage/v1/media/"],
            ["https://s3.test/storage/v1/", "https://s3.test/storage/v1/media/"],
        ]
    ) {
        const { transport, store } = open({ endpoint });
        await store.delete(await fileKeyOf(bytes)).catch(() => {});
        assertEquals(transport.sent[0].url, `${url}${await fileKeyOf(bytes)}`, endpoint);
    }
});

Deno.test("with a prefix, every object's name starts with it, the check's too", async () => {
    const { s3, transport, store } = open({ prefix: "verso/media" });
    const key = await store.put(await bytesSource(bytes), "text/plain");
    await store.check();

    assertEquals([...s3.objects.keys()], [`verso/media/${key}`]);
    assertEquals(await new Response(await store.get(key)).text(), "Hello");

    assertEquals(transport.sent.map((request) => new URL(request.url).pathname), [
        `/media/verso/media/${key}`,
        "/media/verso/media/verso-check",
        "/media/verso/media/verso-check",
        `/media/verso/media/${key}`,
    ]);
});

Deno.test("what the server refuses is an error saying what it answered", async () => {
    const { store, s3 } = open({ accessKeyId: "wrong" });
    const key = await fileKeyOf(bytes);

    const error = await assertRejects(
        async () => store.put(await bytesSource(bytes), "text/plain"),
        Error,
    );
    assertEquals(
        error.message,
        `S3 answered 403 to PUT ${key}: <Error><Code>SignatureDoesNotMatch</Code></Error>`,
    );

    await assertRejects(() => store.get(key), Error, "S3 answered 403 to GET");
    await assertRejects(() => store.has(key), Error, "S3 answered 403 to HEAD");
    await assertRejects(() => store.delete(key), Error, "S3 answered 403 to DELETE");

    assertEquals(s3.objects.size, 0);

    // A server that responds to the removal of a missing object with 404 has still removed it.
    const { store: other, transport } = open();
    transport.servers.set("s3.test", () => new Response("Not here", { status: 404 }));
    await other.delete(key);

    // Only so much of what a server says is retained, in case it's a whole page.
    transport.servers.set("s3.test", () => new Response("a".repeat(600), { status: 502 }));
    const long = await assertRejects(() => other.get(key), Error);
    assertEquals(long.message, `S3 answered 502 to GET ${key}: ${"a".repeat(500)}`);
});

Deno.test("what a server answers to a put or removal is let go of, so its connection is", async () => {
    const { store, transport } = open();
    let cancelled = 0;
    transport.servers.set("s3.test", () =>
        new Response(
            new ReadableStream({
                cancel: () => {
                    cancelled++;
                },
            }),
            { status: 200 },
        ));

    await store.put(await bytesSource(bytes), "text/plain");
    await store.delete(await fileKeyOf(bytes));
    assertEquals(cancelled, 2);
});

Deno.test("a server that can't be reached is an error", async () => {
    const { store, transport } = open();
    transport.down.add("s3.test");

    await assertRejects(
        async () => store.put(await bytesSource(bytes), "text/plain"),
        TypeError,
        "Can't reach s3.test",
    );
    await assertRejects(() => store.check(), TypeError, "Can't reach s3.test");
});

Deno.test("checking a bucket puts an object and removes it, and fails if it can't", async () => {
    const { store, s3, transport } = open();
    await store.check();

    assertEquals(transport.sent.map((request) => [request.method, request.url]), [
        ["PUT", "https://s3.test/media/verso-check"],
        ["DELETE", "https://s3.test/media/verso-check"],
    ]);
    assertEquals(s3.objects.size, 0);

    await assertRejects(() => open({ accessKeyId: "wrong" }).store.check(), Error, "403 to PUT");
    await assertRejects(
        () => open({ secretAccessKey: "wrong" }).store.check(),
        Error,
        "SignatureDoesNotMatch",
    );

    // One that can put but not remove isn't one Verso can use either.
    const { store: other, transport: refusing } = open();
    refusing.servers.set(
        "s3.test",
        (request) =>
            request.method === "DELETE"
                ? new Response("No", { status: 403 })
                : new Response(null, { status: 200 }),
    );
    await assertRejects(() => other.check(), Error, "S3 answered 403 to DELETE verso-check: No");
});

/** A store whose server answers every GET with `response`, and whether its body was let go of. */
const answering = (status: number, headers: Record<string, string> = {}) => {
    const answer = { cancelled: false };
    const body = new ReadableStream<Uint8Array>({
        start: (controller) => controller.enqueue(bytes.slice()),
        cancel: () => void (answer.cancelled = true),
    });
    const transport = fakeTransport({ "s3.test": () => new Response(body, { status, headers }) });

    return { answer, store: s3Files(fakeBucket, transport, fakeClock()) };
};

Deno.test("a part of a file is asked of the bucket with Range", async () => {
    const { transport, store } = open();
    const key = await store.put(await bytesSource(bytes), "text/plain");
    const asked = async (range?: Parameters<typeof store.read>[1]) => {
        const part = await store.read(key, range);
        if (part && "stream" in part) await part.stream.cancel();

        return transport.sent.at(-1)?.headers.get("range");
    };

    assertEquals(await asked({ start: 1, end: 3 }), "bytes=1-3");
    assertEquals(await asked({ start: 2 }), "bytes=2-");
    assertEquals(await asked({ suffix: 2 }), "bytes=-2");
    assertEquals(await asked(), null);
});

Deno.test("a part is right from a server that ignores Range", async () => {
    const whole = () =>
        new Response(bytes.slice(), { headers: { "content-length": String(bytes.length) } });
    const store = s3Files(fakeBucket, fakeTransport({ "s3.test": whole }), fakeClock());
    const key = await fileKeyOf(bytes);

    const part = await store.read(key, { start: 1, end: 3 });
    assert(part && "stream" in part);
    assertEquals([part.size, part.start, part.end], [5, 1, 3]);
    assertEquals(await new Response(part.stream).text(), "ell");
    assertEquals(await store.read(key, { start: 5 }), { unsatisfiable: 5 });
});

Deno.test("a read cancelled part way lets the bucket's answer go", async () => {
    const cases: [number, Record<string, string>][] = [
        [200, { "content-length": "5" }],
        [206, { "content-range": "bytes 0-4/5" }],
    ];

    for (const [status, headers] of cases) {
        const { answer, store } = answering(status, headers);
        const part = await store.read(await fileKeyOf(bytes), { start: 0 });
        assert(part && "stream" in part);
        await part.stream.cancel();

        assertEquals(answer.cancelled, true, String(status));
    }
});

Deno.test("a 416's body is let go of", async () => {
    const { answer, store } = answering(416, { "content-range": "bytes */5" });

    assertEquals(await store.read(await fileKeyOf(bytes), { start: 9 }), { unsatisfiable: 5 });
    assertEquals(answer.cancelled, true);
});

Deno.test("a 416 that doesn't give the file's size has it asked for", async () => {
    const s3 = fakeS3();
    const sizeless = async (request: Request) => {
        const response = await s3(request);
        response.headers.delete("content-range");
        return response;
    };
    const store = s3Files(fakeBucket, fakeTransport({ "s3.test": sizeless }), fakeClock());
    const key = await store.put(await bytesSource(bytes), "text/plain");

    assertEquals(await store.read(key, { start: 99 }), { unsatisfiable: bytes.length });
});

Deno.test("a server that doesn't say which part it sent, or of how much, is an error", async () => {
    const key = await fileKeyOf(bytes);
    const cases: [number, Record<string, string>, string][] = [
        [200, {}, "content-length: null"],
        [200, { "content-length": "many" }, 'content-length: "many"'],
        [206, {}, "content-range: null"],
        [206, { "content-range": "bytes 0-4/*" }, "content-range"],
        [206, { "content-range": "bytes 3-1/5" }, "content-range"],
        [206, { "content-range": "bytes 0-5/5" }, "content-range"],
    ];

    for (const [status, headers, message] of cases) {
        const { answer, store } = answering(status, headers);
        await assertRejects(() => store.read(key, { start: 0 }), Error, message);
        assertEquals(answer.cancelled, true, `${status} ${message}`);
    }
});

Deno.test("a refused read is an error saying what the server answered", async () => {
    const refuses = () => new Response("<Error>AccessDenied</Error>", { status: 403 });
    const store = s3Files(fakeBucket, fakeTransport({ "s3.test": refuses }), fakeClock());

    await assertRejects(
        async () => await store.read(await fileKeyOf(bytes)),
        Error,
        "403 to GET",
    );
});
