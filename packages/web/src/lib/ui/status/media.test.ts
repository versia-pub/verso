import { assertEquals } from "@std/assert";
import type { MediaAttachment } from "../../api/mod.ts";
import { mediaAttachment, status } from "../../api/testing.ts";
import {
    compactMedia,
    hasPicture,
    mediaHidden,
    mediaLayout,
    moreStart,
    viewerIndex,
    viewerItems,
} from "./media.ts";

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

const picture = (id: string): MediaAttachment =>
    mediaAttachment({ id, preview_url: `https://example.com/${id}.png` });

const bare = (type: MediaAttachment["type"], id: string): MediaAttachment =>
    mediaAttachment({ id, type, preview_url: null });

const compact = (items: MediaAttachment[], sensitive = false) =>
    compactMedia(status({ media_attachments: items, sensitive }));

const thumbIds = (items: MediaAttachment[]) => {
    const result = compact(items);

    return result.kind === "thumbs" ? result.items.map(({ id }) => id) : result.kind;
};

Deno.test("a compact post with no media shows none, even when marked sensitive", () => {
    assertEquals(compact([]), { kind: "none" });
    assertEquals(compact([], true), { kind: "none" });
});

Deno.test("media with a preview shows as thumbnails, four at most", () => {
    assertEquals(thumbIds([picture("1")]), ["1"]);
    assertEquals(thumbIds(["1", "2", "3", "4", "5"].map(picture)), ["1", "2", "3", "4"]);
});

Deno.test("media without a preview is left out of the thumbnails and their four", () => {
    assertEquals(thumbIds([picture("1"), bare("audio", "2")]), ["1"]);
    assertEquals(
        thumbIds([bare("image", "0"), ...["1", "2", "3", "4"].map(picture)]),
        ["1", "2", "3", "4"],
    );
});

Deno.test("media with no preview at all is named by its type, or counted", () => {
    assertEquals(compact([bare("image", "1")]), { kind: "label", label: "Image" });
    assertEquals(compact([bare("audio", "1")]), { kind: "label", label: "Audio" });
    assertEquals(compact([bare("unknown", "1")]), { kind: "label", label: "File" });
    assertEquals(compact([bare("audio", "1"), bare("audio", "2")]), {
        kind: "label",
        label: "2 attachments",
    });
});

Deno.test("sensitive media with a preview is covered, and without one is only named", () => {
    assertEquals(compact([picture("1"), picture("2")], true), { kind: "hidden" });
    assertEquals(compact([picture("1"), bare("audio", "2")], true), { kind: "hidden" });
    assertEquals(compact([bare("audio", "1")], true), { kind: "label", label: "Audio" });
});

Deno.test("a compact post does not cover media that its content warning already covers", () => {
    const warned = status({
        media_attachments: [picture("1")],
        sensitive: true,
        spoiler_text: "Spoilers",
    });

    assertEquals(compactMedia(warned), { kind: "thumbs", items: warned.media_attachments });
});

Deno.test("the viewer holds the images and gifs of a status, in order", () => {
    const items = [
        media("video", "1"),
        media("image", "2"),
        media("audio", "3"),
        media("gifv", "4"),
        media("unknown", "5"),
        media("image", "6"),
    ];

    assertEquals(viewerItems(items).map(({ id }) => id), ["2", "4", "6"]);
    assertEquals(viewerItems([]), []);
    assertEquals(viewerItems([media("video", "1"), media("audio", "2")]), []);
});

Deno.test("an attachment's place in the viewer ignores what the viewer leaves out", () => {
    const items = [media("video", "1"), media("image", "2"), media("gifv", "3")];

    assertEquals(viewerIndex(items, items[1]), 0);
    assertEquals(viewerIndex(items, items[2]), 1);
    assertEquals(viewerIndex(items, items[0]), undefined);
    assertEquals(viewerIndex([], media("image", "9")), undefined);
    assertEquals(viewerIndex(items, media("image", "9")), undefined);
});

Deno.test("an attachment with only a remote address is still in the viewer", () => {
    const remote = { ...media("image", "1"), remote_url: "https://far.example/1.png" };

    assertEquals(viewerItems([remote]), [remote]);
    assertEquals(viewerIndex([remote], remote), 0);
});

Deno.test("the more tile opens at the first image or gif past the shown ones", () => {
    const images = ["1", "2", "3", "4", "5"].map((id) => media("image", id));

    assertEquals(moreStart(images), 3);
    assertEquals(moreStart(images.slice(0, 3)), undefined);
    assertEquals(moreStart(images.slice(0, 4)), 3);
    assertEquals(moreStart([]), undefined);
});

Deno.test("the more tile counts only what the viewer holds before the shown ones end", () => {
    const items = [
        media("video", "1"),
        media("image", "2"),
        media("audio", "3"),
        media("video", "4"),
        media("video", "5"),
        media("gifv", "6"),
    ];

    // The viewer holds "2" and "6"; "6" is the first at position 3 or later.
    assertEquals(moreStart(items), 1);
    assertEquals(moreStart([...items.slice(0, 5)]), undefined);
    assertEquals(
        moreStart([media("image", "1"), media("image", "2"), media("image", "3")]),
        undefined,
    );
    assertEquals(moreStart(["1", "2", "3", "4", "5"].map((id) => media("video", id))), undefined);
});
