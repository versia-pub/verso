import { assertEquals } from "@std/assert";
import { postSentence, replyExcerpt } from "./reply-excerpt.ts";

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

Deno.test("a blank warning is no warning", () => {
    assertEquals(
        replyExcerpt({ spoiler_text: "  ", content: "<p>Hi</p>", media_attachments: [] }),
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

const shown = (parts: { content?: string; spoiler_text?: string; types?: string[]; poll?: true }) =>
    ({
        account: { display_name: "Ada", username: "ada" },
        content: parts.content ?? "",
        spoiler_text: parts.spoiler_text ?? "",
        media_attachments: media(...parts.types ?? []),
        poll: parts.poll ? {} : null,
    }) as never;

Deno.test("a shown post is said with its author and warning, text, media or poll", () => {
    const say = (parts: Parameters<typeof shown>[0]) => postSentence("Quoting", shown(parts));

    assertEquals(
        say({ spoiler_text: "Spoilers", content: "<p>Hidden</p>" }),
        "Quoting Ada: Content warning: Spoilers",
    );
    assertEquals(
        say({ content: "<p>Hi 👋 :wave:<br>all</p><p>Bye</p>" }),
        "Quoting Ada: Hi 👋 :wave: all Bye",
    );
    assertEquals(say({ spoiler_text: "  ", content: "<p>Hi</p>" }), "Quoting Ada: Hi");
    assertEquals(say({ types: ["image"] }), "Quoting Ada: Image");
    assertEquals(say({ poll: true }), "Quoting Ada: Poll");
    assertEquals(
        say({ content: "<p>Look</p>", types: ["image", "image"] }),
        "Quoting Ada: Look (2 attachments)",
    );
    assertEquals(
        say({ spoiler_text: "Spoilers", poll: true }),
        "Quoting Ada: Content warning: Spoilers",
    );
    assertEquals(say({}), "Quoting Ada");
});

Deno.test("a handle follows the author's name", () => {
    const say = (content: string) =>
        postSentence("Reporting", shown({ content }), "@ada@remote.test");

    assertEquals(say("<p>Hi</p>"), "Reporting Ada @ada@remote.test Hi");
    assertEquals(say(""), "Reporting Ada @ada@remote.test");
});
