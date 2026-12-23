import { assert, assertEquals, assertNotEquals, assertRejects } from "@std/assert";
import {
    type ByteRange,
    bytesSource,
    fileKeyOf,
    type FileStore,
    isFileKey,
    memoryFiles,
    resolveRange,
    sliceStream,
} from "./files.ts";
import { fakeBucket, fakeS3 } from "../testing/fake_s3.ts";
import { fakeClock } from "./clock.ts";
import { fakeTransport } from "../testing/fake_transport.ts";
import { filesystemFiles } from "../adapters/filesystem_files.ts";
import { s3Files } from "../adapters/s3_files.ts";

const bytes = new TextEncoder().encode("Hello");

/** The SHA-256 of "Hello", from `printf Hello | sha256sum`. */
const helloKey = "185f8db32271fe25f561a6fc938b2e264306ec304eda518007d1764826381969";

const read = async (store: FileStore, key: string) => {
    const file = await store.get(key);
    return file && new Uint8Array(await new Response(file).arrayBuffer());
};

/** A store in a new temporary directory, removed afterwards. */
const temporary = async () => {
    const root = await Deno.makeTempDir();
    return {
        root,
        store: filesystemFiles(root),
        [Symbol.asyncDispose]: () => Deno.remove(root, { recursive: true }),
    };
};

/** The part of a file `range` asks for, with its bytes as text. */
const readPart = async (store: FileStore, key: string, range?: ByteRange) => {
    const part = await store.read(key, range);
    if (part === undefined || "unsatisfiable" in part) return part;

    const { stream, ...rest } = part;
    return { ...rest, text: await new Response(stream).text() };
};

/** A test that also fails if it leaves a file open. */
const closing = (name: string, fn: () => Promise<void>) =>
    Deno.test({ name, sanitizeResources: true, fn });

/** What every store does, given a new, empty one. */
const contract = (name: string, open: () => Promise<FileStore & AsyncDisposable>) => {
    Deno.test(`${name}: a store says whether it keeps a file, without reading it`, async () => {
        await using store = await open();
        const key = await store.put(await bytesSource(bytes), "text/plain");

        assertEquals(await store.has(key), true);
        await store.delete(key);
        assertEquals(await store.has(key), false);
        await assertRejects(() => store.has("../etc/passwd"), TypeError);
    });

    Deno.test(`${name}: a file is kept under the SHA-256 of its bytes, once`, async () => {
        await using store = await open();
        const key = await store.put(await bytesSource(bytes), "text/plain");

        assertEquals(key, helloKey);
        assertEquals(await store.put(await bytesSource(bytes.slice()), "text/plain"), key);
        assertEquals(await read(store, key), bytes);

        const other = await store.put(
            await bytesSource(new TextEncoder().encode("Hello!")),
            "text/plain",
        );
        assertNotEquals(other, key);
        assertEquals(await read(store, other), new TextEncoder().encode("Hello!"));
    });

    Deno.test(`${name}: a file is kept as it was put, whatever happens to its bytes`, async () => {
        await using store = await open();
        const changing = bytes.slice();
        const key = await store.put(await bytesSource(changing), "text/plain");
        changing[0] = 0;

        // Whoever reads it gets their own copy of the bytes.
        const chunk = (await (await store.get(key))?.getReader().read())?.value;
        assertEquals(chunk, bytes);
        if (chunk) chunk[0] = 0;
        assertEquals(await read(store, key), bytes);
    });

    Deno.test(`${name}: a file removed is gone, and removing it again does nothing`, async () => {
        await using store = await open();
        const key = await store.put(await bytesSource(bytes), "text/plain");
        const other = await store.put(
            await bytesSource(new Uint8Array([1, 2, 3])),
            "application/octet-stream",
        );

        await store.delete(key);
        assertEquals(await read(store, key), undefined);
        assertEquals(await read(store, other), new Uint8Array([1, 2, 3]));
        await store.delete(key);

        assertEquals(await store.put(await bytesSource(bytes), "text/plain"), key);
        assertEquals(await read(store, key), bytes);
    });

    closing(`${name}: part of a file is read, with where it is in the file`, async () => {
        await using store = await open();
        const key = await store.put(await bytesSource(bytes), "text/plain");
        const part = (start: number, end: number, text: string) => ({ size: 5, start, end, text });

        assertEquals(await readPart(store, key), part(0, 4, "Hello"));
        assertEquals(await readPart(store, key, { start: 0, end: 0 }), part(0, 0, "H"));
        assertEquals(await readPart(store, key, { start: 1, end: 3 }), part(1, 3, "ell"));
        assertEquals(await readPart(store, key, { start: 4 }), part(4, 4, "o"));
        assertEquals(await readPart(store, key, { start: 2, end: 99 }), part(2, 4, "llo"));
        assertEquals(await readPart(store, key, { suffix: 2 }), part(3, 4, "lo"));
        assertEquals(await readPart(store, key, { suffix: 99 }), part(0, 4, "Hello"));
    });

    closing(
        `${name}: a range outside a file gives its size, and a missing file nothing`,
        async () => {
            await using store = await open();
            const key = await store.put(await bytesSource(bytes), "text/plain");

            assertEquals(await store.read(key, { start: 5 }), { unsatisfiable: 5 });
            assertEquals(await store.read(key, { suffix: 0 }), { unsatisfiable: 5 });
            assertEquals(await store.read("0".repeat(64)), undefined);
            assertEquals(await store.read("0".repeat(64), { start: 0 }), undefined);
            await assertRejects(() => store.read("../etc/passwd"), TypeError);
        },
    );

    closing(`${name}: all of an empty file can be read, but no range of it`, async () => {
        await using store = await open();
        const key = await store.put(await bytesSource(new Uint8Array()), "text/plain");

        assertEquals(await readPart(store, key), { size: 0, start: 0, end: -1, text: "" });
        for (const range of [{ start: 0 }, { start: 0, end: 0 }, { suffix: 5 }]) {
            assertEquals(await store.read(key, range), { unsatisfiable: 0 });
        }
    });

    closing(`${name}: a part of a large file is read, or let go of unread`, async () => {
        await using store = await open();
        const large = Uint8Array.from({ length: 300_000 }, (_, i) => i % 251);
        const key = await store.put(await bytesSource(large), "application/octet-stream");
        const range = { start: 70_000, end: 250_000 };

        const part = await store.read(key, range);
        assert(part && "stream" in part);
        assertEquals(await new Response(part.stream).bytes(), large.slice(70_000, 250_001));

        const unread = await store.read(key, range);
        assert(unread && "stream" in unread);
        await unread.stream.cancel();
    });

    Deno.test(`${name}: a key that isn't a SHA-256 in lowercase hex is refused`, async () => {
        await using store = await open();
        await store.put(await bytesSource(bytes), "text/plain");

        for (const key of ["../" + helloKey.slice(3), helloKey.toUpperCase(), helloKey.slice(1)]) {
            await assertRejects(() => store.get(key), TypeError);
            await assertRejects(() => store.delete(key), TypeError);
        }

        assertEquals(await read(store, helloKey), bytes);
    });
};

contract("in memory", () => {
    const store = memoryFiles();
    return Promise.resolve({ ...store, [Symbol.asyncDispose]: () => Promise.resolve() });
});

contract("on the filesystem", async () => {
    const test = await temporary();
    return { ...test.store, [Symbol.asyncDispose]: test[Symbol.asyncDispose] };
});

contract("in S3", () => {
    const transport = fakeTransport({ "s3.test": fakeS3() });
    const store = s3Files(fakeBucket, transport, fakeClock());
    return Promise.resolve({ ...store, [Symbol.asyncDispose]: () => Promise.resolve() });
});

Deno.test("a key is a SHA-256 in lowercase hex", async () => {
    assertEquals(await fileKeyOf(bytes), helloKey);
    assertEquals(isFileKey(helloKey), true);

    for (
        const key of ["", helloKey.slice(1), `${helloKey}0`, helloKey.toUpperCase(), ` ${helloKey}`]
    ) {
        assertEquals(isFileKey(key), false, key);
    }

    assertEquals(isFileKey(helloKey.replace("f", "g")), false);
});

Deno.test("on the filesystem, a file is in a directory for its first two digits, written once", async () => {
    await using test = await temporary();
    const key = await test.store.put(await bytesSource(bytes), "text/plain");
    const path = `${test.root}/18/${key}`;
    const written = await Deno.stat(path);

    await test.store.put(await bytesSource(bytes), "text/plain");
    assertEquals((await Deno.stat(path)).ino, written.ino);
    assertEquals(await Deno.readFile(path), bytes);

    // What was written on the way is gone.
    assertEquals(await Array.fromAsync(Deno.readDir(`${test.root}/tmp`)), []);
});

Deno.test("on the filesystem, a file that can't be moved into place leaves nothing behind", async () => {
    await using test = await temporary();
    await Deno.mkdir(`${test.root}/18`, { mode: 0o555 });

    await assertRejects(
        async () => test.store.put(await bytesSource(bytes), "text/plain"),
        Deno.errors.PermissionDenied,
    );

    assertEquals(await Array.fromAsync(Deno.readDir(`${test.root}/tmp`)), []);
    await Deno.chmod(`${test.root}/18`, 0o755);
});

Deno.test("on the filesystem, a file that can't be removed says so", async () => {
    await using test = await temporary();
    const key = await test.store.put(await bytesSource(bytes), "text/plain");
    await Deno.chmod(`${test.root}/18`, 0o555);

    await assertRejects(() => test.store.delete(key), Deno.errors.PermissionDenied);
    await Deno.chmod(`${test.root}/18`, 0o755);
    assertEquals(await read(test.store, key), bytes);
});

closing("on the filesystem, a file cut short while it is read is an error", async () => {
    await using test = await temporary();
    const key = await test.store.put(await bytesSource(new Uint8Array(300_000)), "text/plain");

    const part = await test.store.read(key);
    assert(part && "stream" in part);
    await Deno.truncate(`${test.root}/${key.slice(0, 2)}/${key}`, 100_000);

    await assertRejects(() => new Response(part.stream).bytes(), Error, "ended at byte 100000");
});

Deno.test("a range is resolved against a file's size", () => {
    assertEquals(resolveRange(10), { start: 0, end: 9 });
    assertEquals(resolveRange(0), { start: 0, end: -1 });
    assertEquals(resolveRange(10, { start: 9 }), { start: 9, end: 9 });
    assertEquals(resolveRange(10, { start: 5, end: Number.MAX_SAFE_INTEGER }), {
        start: 5,
        end: 9,
    });
    assertEquals(resolveRange(10, { suffix: Number.MAX_SAFE_INTEGER }), { start: 0, end: 9 });

    assertEquals(resolveRange(10, { start: 10 }), undefined);
    assertEquals(resolveRange(10, { start: 9, end: 5 }), undefined);
    assertEquals(resolveRange(10, { suffix: 0 }), undefined);
    assertEquals(resolveRange(0, { start: 0 }), undefined);
    assertEquals(resolveRange(0, { suffix: 1 }), undefined);
});

Deno.test("a stream is sliced across its chunks, and cancelled after the slice", async () => {
    let cancelled = false;
    const source = () => {
        let next = 0;
        return new ReadableStream<Uint8Array>({
            pull: (controller) => {
                if (next === 8) return controller.close();
                controller.enqueue(new Uint8Array([next++, next++]));
            },
            cancel: () => void (cancelled = true),
        });
    };
    const slice = (start: number, end: number) =>
        new Response(sliceStream(source(), { start, end })).bytes();

    assertEquals(await slice(3, 4), new Uint8Array([3, 4]));
    assertEquals(cancelled, true);
    assertEquals(await slice(0, 7), new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]));
    await assertRejects(() => slice(6, 8), Error, "ended at byte 8");
});

Deno.test("checking a directory makes it, and fails if Verso can't write to it", async () => {
    await using test = await temporary();
    const root = `${test.root}/media/files`;

    await filesystemFiles(root).check();
    assertEquals((await Deno.stat(`${root}/tmp`)).isDirectory, true);
    assertEquals(await Array.fromAsync(Deno.readDir(`${root}/tmp`)), []);

    await Deno.writeFile(`${test.root}/file`, bytes);
    await assertRejects(() => filesystemFiles(`${test.root}/file`).check());

    // One that is already there is still checked.
    await Deno.chmod(`${root}/tmp`, 0o555);
    await assertRejects(() => filesystemFiles(root).check(), Deno.errors.PermissionDenied);
    await Deno.chmod(`${root}/tmp`, 0o755);
});
