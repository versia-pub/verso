import { assertEquals } from "@std/assert";
import { fileOf, loadedRatio, ratioOf, slideForKey } from "./slide.ts";

Deno.test("the arrow keys move one slide and stop at the ends", () => {
    assertEquals(slideForKey("ArrowRight", 0, 3, false), 1);
    assertEquals(slideForKey("ArrowRight", 2, 3, false), 2);
    assertEquals(slideForKey("ArrowLeft", 1, 3, false), 0);
    assertEquals(slideForKey("ArrowLeft", 0, 3, false), 0);
});

Deno.test("the arrow keys swap in a right-to-left page", () => {
    assertEquals(slideForKey("ArrowLeft", 0, 3, true), 1);
    assertEquals(slideForKey("ArrowRight", 1, 3, true), 0);
});

Deno.test("Home and End go to the first and last slide, and other keys go nowhere", () => {
    assertEquals(slideForKey("Home", 2, 3, false), 0);
    assertEquals(slideForKey("End", 0, 3, true), 2);
    assertEquals(slideForKey("a", 0, 3, false), undefined);
    assertEquals(slideForKey("ArrowDown", 0, 3, false), undefined);
});

Deno.test("a picture's ratio comes from its size, else its aspect, else is unknown", () => {
    const size = { size: "", aspect: 0 };

    assertEquals(ratioOf({ meta: { original: { width: 400, height: 200, ...size } } }), 2);
    assertEquals(ratioOf({ meta: { original: { aspect: 1.5 } } }), 1.5);
    assertEquals(ratioOf({ meta: { original: { width: 0, height: 0, aspect: 0.5 } } }), 0.5);
    assertEquals(ratioOf({ meta: { original: { width: 400, height: 0 } } }), undefined);
    assertEquals(ratioOf({ meta: { original: { aspect: 0 } } }), undefined);
    assertEquals(ratioOf({ meta: { original: {} } }), undefined);
    assertEquals(ratioOf({ meta: {} }), undefined);
    assertEquals(ratioOf({ meta: null }), undefined);
});

Deno.test("a loaded picture or video has the ratio of its size, and none before it has one", () => {
    const image = (naturalWidth: number, naturalHeight: number) =>
        ({ naturalWidth, naturalHeight }) as HTMLImageElement;
    const video = (videoWidth: number, videoHeight: number) =>
        ({ videoWidth, videoHeight }) as HTMLVideoElement;

    assertEquals(loadedRatio(image(300, 600)), 0.5);
    assertEquals(loadedRatio(video(1920, 1080)), 1920 / 1080);
    assertEquals(loadedRatio(image(0, 0)), undefined);
    assertEquals(loadedRatio(image(300, 0)), undefined);
    assertEquals(loadedRatio(video(0, 1080)), undefined);
});

Deno.test("an attachment's file is its url, else its remote url, else none", () => {
    assertEquals(fileOf({ url: "a", remote_url: "b" }), "a");
    assertEquals(fileOf({ url: null, remote_url: "b" }), "b");
    assertEquals(fileOf({ url: null, remote_url: null }), undefined);
});
