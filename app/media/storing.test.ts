import { assert, assertEquals } from "@std/assert";
import { encode } from "fast-png";
import { type FileStore, memoryFiles } from "../kernel/files.ts";
import { createTestContext } from "../testing/context.ts";
import { storeImage, storePreview } from "./storing.ts";

const png = new Uint8Array(encode({
    width: 1280,
    height: 720,
    data: new Uint8Array(1280 * 720 * 4).fill(200),
    channels: 4,
}));

Deno.test("an image is stored with its preview, or only its preview, each as its own type and size", async () => {
    const memory = memoryFiles();
    const puts: string[][] = [];
    const files: FileStore = {
        ...memory,
        put: (file, mediaType) => {
            puts.push([file.sha256, mediaType]);
            return memory.put(file, mediaType);
        },
    };
    await using test = await createTestContext({ files });
    const processed = await test.ctx.images.process(ReadableStream.from([png]));
    assert(processed.ok);
    const { preview } = processed.image;

    const both = await storeImage(test.ctx, processed.image);
    const only = await storePreview(test.ctx, processed.image);

    const { sha256, preview_sha256 } = both.columns;
    const storedPreview = [String(preview_sha256), "image/webp"];
    assertEquals(puts, [[String(sha256), "image/png"], storedPreview, storedPreview]);
    assert(preview.width < 1280);
    assertEquals([both.columns.width, both.columns.height], [1280, 720]);
    for (const { columns } of [both, only]) {
        assertEquals([columns.preview_width, columns.preview_height], [
            preview.width,
            preview.height,
        ]);
    }
});
