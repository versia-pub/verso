import { assertEquals } from "@std/assert";
import {
    capitalised,
    draftSummary,
    mediaNoun,
    pendingStatus,
    showsPreview,
} from "./media-labels.ts";

const item = (type: string) => ({
    id: type,
    description: "",
    previewUrl: null,
    type,
    url: "",
    accountId: "1",
    focus: null,
});

Deno.test("a draft with nothing extra has no summary", () => {
    assertEquals(draftSummary({ media: [], poll: null, spoiler: "" }), "");
});

Deno.test("the summary counts each kind of media, then the poll and the warning", () => {
    const poll = { options: ["a", "b"], expiresIn: 300, multiple: false };

    assertEquals(
        draftSummary({
            media: [item("video"), item("image"), item("image")],
            poll: null,
            spoiler: "",
        }),
        "2 images · 1 video",
    );
    assertEquals(draftSummary({ media: [], poll, spoiler: "Spoilers" }), "Poll · Content warning");
    assertEquals(
        draftSummary({
            media: [item("gifv"), item("gifv"), item("audio"), item("unknown"), item("image")],
            poll: null,
            spoiler: "",
        }),
        "1 image · 2 GIFs · 1 audio · 1 file",
    );
    assertEquals(draftSummary({ media: [item("foo")], poll: null, spoiler: "" }), "1 file");
});

Deno.test("a label starts with a capital, keeping the rest as it is", () => {
    assertEquals(capitalised("image"), "Image");
    assertEquals(capitalised("GIF"), "GIF");
    assertEquals(capitalised(""), "");
});

Deno.test("a media is named by its type, and a preview shows for pictures only", () => {
    assertEquals(mediaNoun("gifv"), "GIF");
    assertEquals(mediaNoun("something-new"), "file");
    assertEquals(showsPreview("image", "https://x/p.png"), true);
    assertEquals(showsPreview("image", null), false);
    assertEquals(showsPreview("video", "https://x/p.png"), false);
    assertEquals(showsPreview("audio", "https://x/p.png"), false);
});

Deno.test("each pending file is announced by name with its stage", () => {
    assertEquals(pendingStatus([]), []);
    assertEquals(
        pendingStatus([
            { name: "a.jpg", stage: "processing" },
            { name: "b.mp4", stage: "uploading" },
        ]),
        ["Processing a.jpg…", "Uploading b.mp4…"],
    );
});
