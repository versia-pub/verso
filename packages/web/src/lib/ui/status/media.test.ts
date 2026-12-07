import { assertEquals } from "@std/assert";
import type { MediaAttachment } from "../../api/mod.ts";
import { hasPicture, mediaHidden, mediaLayout } from "./media.ts";

const media = (type: MediaAttachment["type"], id: string): MediaAttachment => ({
    id,
    type,
    url: null,
    preview_url: null,
    remote_url: null,
    meta: null,
    description: null,
    blurhash: null,
});

Deno.test("up to four pictures are laid out by their number, and the rest are counted", () => {
    const images = ["1", "2", "3", "4", "5", "6"].map((id) => media("image", id));

    assertEquals(mediaLayout(images.slice(0, 1)).layout, "1");
    assertEquals(mediaLayout(images.slice(0, 3)).layout, "3");
    assertEquals(mediaLayout(images.slice(0, 4)).more, 0);
    assertEquals(mediaLayout(images).layout, "4");
    assertEquals(mediaLayout(images).shown.map(({ id }) => id), ["1", "2", "3", "4"]);
    assertEquals(mediaLayout(images).more, 2);
});

Deno.test("media with no picture is laid out in one column", () => {
    assertEquals(mediaLayout([media("image", "1"), media("audio", "2")]).layout, "flow");
    assertEquals(mediaLayout([media("unknown", "1")]).layout, "flow");
});

Deno.test("a gifv or a video has a picture, and a grid of them is laid out by number", () => {
    assertEquals(hasPicture("gifv"), true);
    assertEquals(hasPicture("video"), true);
    assertEquals(mediaLayout([media("video", "1"), media("gifv", "2")]).layout, "2");
});

Deno.test("no media is laid out as one cell", () => {
    assertEquals(mediaLayout([]).layout, "1");
});

Deno.test("sensitive media is hidden unless a content warning covers it", () => {
    assertEquals(mediaHidden(true, ""), true);
    assertEquals(mediaHidden(true, "Spoilers"), false);
    assertEquals(mediaHidden(false, ""), false);
});
