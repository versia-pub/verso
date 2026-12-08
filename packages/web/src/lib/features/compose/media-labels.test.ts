import { assertEquals } from "@std/assert";
import { capitalised, mediaNoun, pendingStatus, showsPreview } from "./media-labels.ts";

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
