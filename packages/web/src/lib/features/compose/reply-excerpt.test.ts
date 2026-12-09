import { assertEquals } from "@std/assert";
import { attachmentLabel, replyExcerpt } from "./reply-excerpt.ts";

const media = (...types: string[]) => types.map((type) => ({ type })) as never;

Deno.test("a content warning hides the text", () => {
    assertEquals(
        replyExcerpt({
            spoiler_text: "Spiders",
            content: "<p>Eight legs</p>",
            media_attachments: [],
        }),
        { warning: "Spiders", text: "" },
    );
});

Deno.test("without a warning, the text is shown", () => {
    assertEquals(
        replyExcerpt({ spoiler_text: "", content: "<p>Hi</p>", media_attachments: media("image") }),
        { text: "Hi" },
    );
});

Deno.test("a post with only media is named by its media", () => {
    const post = (...types: string[]) => ({
        spoiler_text: "",
        content: "",
        media_attachments: media(...types),
    });

    assertEquals(replyExcerpt(post("gifv")), { text: "GIF" });
    assertEquals(replyExcerpt(post("image")), { text: "Image" });
    assertEquals(replyExcerpt(post("image", "video")), { text: "2 attachments" });
    assertEquals(replyExcerpt(post()), { text: "" });
});

Deno.test("attachments are named by their type, or counted when there are several", () => {
    assertEquals(attachmentLabel(media()), undefined);
    assertEquals(attachmentLabel(media("image")), "Image");
    assertEquals(attachmentLabel(media("gifv")), "GIF");
    assertEquals(attachmentLabel(media("video")), "Video");
    assertEquals(attachmentLabel(media("audio")), "Audio");
    assertEquals(attachmentLabel(media("unknown")), "File");
    assertEquals(attachmentLabel(media("image", "video", "audio")), "3 attachments");
});
