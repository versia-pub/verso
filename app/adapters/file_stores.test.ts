import { assertEquals } from "@std/assert";
import { fakeBucket, fakeS3 } from "../testing/fake_s3.ts";
import { fakeClock } from "../kernel/clock.ts";
import { fakeTransport } from "../testing/fake_transport.ts";
import { filesFor } from "./file_stores.ts";
import { bytesSource, fileKeyOf } from "../kernel/files.ts";

const bytes = new TextEncoder().encode("Hello");

const s3Storage = {
    endpoint: fakeBucket.endpoint,
    region: fakeBucket.region,
    bucket: fakeBucket.bucket,
    prefix: "verso",
    access_key_id: fakeBucket.accessKeyId,
    secret_access_key: fakeBucket.secretAccessKey,
    public_url: "https://cdn.test",
    timeout_seconds: 120,
};

Deno.test("the configured store is the one files are kept in", async () => {
    const root = await Deno.makeTempDir();
    try {
        const key = await filesFor({ filesystem: root }, fakeTransport(), fakeClock())
            .put(await bytesSource(bytes), "text/plain");

        assertEquals(await Deno.readFile(`${root}/${key.slice(0, 2)}/${key}`), bytes);
    } finally {
        await Deno.remove(root, { recursive: true });
    }

    const s3 = fakeS3();
    const transport = fakeTransport({ "s3.test": s3 });
    const store = filesFor({ s3: s3Storage }, transport, fakeClock());
    const key = await store.put(await bytesSource(bytes), "text/plain");

    assertEquals([...s3.objects.keys()], [`verso/${key}`]);
    assertEquals(store.publicUrl?.(key), `https://cdn.test/${key}`);
    assertEquals(
        transport.sent[0].headers.get("authorization")?.split(", ")[0],
        "AWS4-HMAC-SHA256 Credential=GK0123/20260101/garage/s3/aws4_request",
    );
});

Deno.test("S3's timeout covers all of a get, but only the answer to a read", async () => {
    const signals: AbortSignal[] = [];
    const store = filesFor(
        { s3: { ...s3Storage, timeout_seconds: 0.2 } },
        (request) => {
            signals.push(request.signal);
            return Promise.resolve(new Response(bytes, { headers: { "content-length": "5" } }));
        },
        fakeClock(),
    );
    const key = await fileKeyOf(bytes);

    await store.get(key);
    await store.read(key);
    await new Promise((resolve) => setTimeout(resolve, 300));

    assertEquals(signals.map((signal) => signal.aborted), [true, false]);
});
