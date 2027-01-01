import { assertEquals } from "@std/assert";
import { loadPictures } from "./instance_pictures.ts";

/** The start of a PNG, up to its width and height. */
const png = (width: number, height: number) =>
    Uint8Array.of(
        ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52],
        ...[0, 0, 0, width, 0, 0, 0, height],
    );

const text = (value: string) => new TextEncoder().encode(value);

/** Loads the pictures at these paths, where only `files` exist. */
const load = (
    paths: { icon?: string; thumbnail?: string },
    files: Record<string, Uint8Array<ArrayBuffer>>,
) => loadPictures(paths, {
    env: () => undefined,
    readFile: () => Promise.reject(new Error("No such file")),
    readBytes: (path) =>
        Object.hasOwn(files, path)
            ? Promise.resolve(files[path])
            : Promise.reject(new Error("No such file")),
});

Deno.test("a square PNG icon and a picture in a web format are loaded", async () => {
    const icon = png(64, 64);
    const thumbnail = text("GIF89a");

    const result = await load({ icon: "i", thumbnail: "t" }, { i: icon, t: thumbnail });

    assertEquals(result, {
        ok: true,
        pictures: {
            icon: { bytes: icon, mediaType: "image/png", width: 64, height: 64 },
            thumbnail: { bytes: thumbnail, mediaType: "image/gif" },
        },
    });
});

Deno.test("an icon that isn't a square PNG is refused, saying why", async () => {
    for (
        const [file, message] of [
            [text("Not a picture, but long enough to hold a header"), "i isn't a PNG"],
            [png(1, 1).subarray(0, 23), "i isn't a PNG"],
            [png(0, 64), "i isn't a PNG"],
            [png(64, 0), "i isn't a PNG"],
            [Uint8Array.of(0xff, 0xd8, 0xff, 0xe0), "i isn't a PNG"],
            [png(64, 32), "The icon must be square, but i is 64x32"],
        ] as const
    ) {
        const result = await load({ icon: "i" }, { i: file });

        assertEquals(result, { ok: false, error: `✖ ${message}\n  → at instance.icon` });
    }
});

Deno.test("a picture in a format not every browser shows is refused", async () => {
    for (
        const file of [
            text('<svg xmlns="http://www.w3.org/2000/svg"/>'),
            text("\0\0\0\x14ftypheic\0\0\0\0heic"),
        ]
    ) {
        const result = await load({ thumbnail: "t" }, { t: file });

        assertEquals(result, {
            ok: false,
            error: "✖ t isn't a PNG, JPEG, WebP, GIF or AVIF image\n  → at instance.thumbnail",
        });
    }
});

Deno.test("a file that can't be read is refused", async () => {
    const result = await load({ icon: "i" }, {});

    assertEquals(result, {
        ok: false,
        error: "✖ Can't read i: Error: No such file\n  → at instance.icon",
    });
});

Deno.test("a wrong icon and a wrong picture are both reported", async () => {
    const result = await load({ icon: "i", thumbnail: "t" }, { i: text("no"), t: text("no") });

    assertEquals(result, {
        ok: false,
        error: "✖ i isn't a PNG\n  → at instance.icon\n" +
            "✖ t isn't a PNG, JPEG, WebP, GIF or AVIF image\n  → at instance.thumbnail",
    });
});
