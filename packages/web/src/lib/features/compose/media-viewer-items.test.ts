import { assertEquals } from "@std/assert";
import type { MediaAttachment } from "../../api/mod.ts";
import type { Draft } from "./drafts.ts";
import { draftViewer } from "./media-viewer-items.ts";

type DraftMedia = Draft["media"][number];

const media = (id: string, fields: Partial<DraftMedia> = {}): DraftMedia => ({
    id,
    description: "",
    previewUrl: `https://social.example/${id}-small.png`,
    type: "image",
    url: `https://social.example/${id}.png`,
    accountId: "1",
    focus: null,
    ...fields,
});

Deno.test("a draft's picture is given to the viewer as an attachment", () => {
    const item: MediaAttachment = {
        id: "a",
        type: "image",
        url: "https://social.example/a.png",
        remote_url: null,
        preview_url: "https://social.example/a-small.png",
        description: "A cat",
        meta: null,
        blurhash: null,
    };

    assertEquals(draftViewer([media("a", { description: "A cat" })], "a"), {
        items: [item],
        index: 0,
    });
});

Deno.test("the index counts only the media that show a preview, in order", () => {
    const list = [
        media("audio", { type: "audio" }),
        media("a"),
        media("video", { type: "video" }),
        media("bare", { previewUrl: null }),
        media("b", { type: "gifv" }),
    ];

    const shown = draftViewer(list, "b");

    assertEquals(shown?.items.map(({ id }) => id), ["a", "b"]);
    assertEquals(shown?.items.map(({ type }) => type), ["image", "gifv"]);
    assertEquals(shown?.index, 1);
});

Deno.test("nothing opens for a media that isn't one of the pictures", () => {
    const video = media("video", { type: "video" });

    assertEquals(draftViewer([media("a"), video], "video"), undefined);
    assertEquals(draftViewer([media("a")], "gone"), undefined);
    assertEquals(draftViewer([], "a"), undefined);
});

Deno.test("an empty or blank description and an empty url are null", () => {
    for (const description of ["", " \n\t "]) {
        const item = draftViewer([media("a", { description, url: "" })], "a")?.items[0];

        assertEquals(item?.description, null);
        assertEquals(item?.url, null);
    }
});

Deno.test("a description is kept as written", () => {
    const description = " A cat 🐈‍⬛\nasleep on a sill\n";

    assertEquals(
        draftViewer([media("a", { description })], "a")?.items[0]?.description,
        description,
    );
});
