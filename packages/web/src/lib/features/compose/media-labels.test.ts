import { assertEquals } from "@std/assert";
import { capitalised, fileSize, mediaNoun, pendingStatus, showsPreview } from "./media-labels.ts";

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

Deno.test("a file's size is in whole KB under 1 MB and in MB from there", () => {
    assertEquals(
        [0, 1, 1_535, 1_536, 1_047_552, 1_048_063].map(fileSize),
        ["1 KB", "1 KB", "1 KB", "2 KB", "1023 KB", "1023 KB"],
    );
    assertEquals(
        [1_048_064, 1_048_576, 9_856_614, 104_857_600].map(fileSize),
        ["1 MB", "1 MB", "9.4 MB", "100 MB"],
    );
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
