import { assertEquals } from "@std/assert";
import { decode } from "fast-png";
import { makePicture } from "./picture.ts";

Deno.test("a picture is a PNG of the size asked, fading from one colour to the other", async () => {
    const blob = makePicture({ width: 30, height: 20, from: [255, 0, 0], to: [0, 0, 255] });

    const png = decode(new Uint8Array(await blob.arrayBuffer()));

    assertEquals(blob.type, "image/png");
    assertEquals([png.width, png.height, png.channels], [30, 20, 3]);
    assertEquals([...png.data.slice(0, 3)], [255, 0, 0]);
    assertEquals([...png.data.slice(-3)], [0, 0, 255]);
});

Deno.test("a picture one pixel wide has no division by zero", async () => {
    const blob = makePicture({ width: 1, height: 1, from: [10, 20, 30], to: [0, 0, 0] });

    const png = decode(new Uint8Array(await blob.arrayBuffer()));

    assertEquals([...png.data], [10, 20, 30]);
});
