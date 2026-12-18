import { assertEquals, assertNotEquals, assertRejects } from "@std/assert";
import { bytesSource, fileKeyOf, type FileStore, isFileKey, memoryFiles } from "./files.ts";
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
